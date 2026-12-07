import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

/**
 * PostgREST answers PGRST202 when a call names a function, or a set of parameters, that the database does
 * not have. This compares every `.rpc()` call and the hand-maintained types with what the migrations create.
 */

interface Param {
  name: string
  optional: boolean
}

const root = process.cwd()
const files = (dir: string, match: RegExp): string[] =>
  readdirSync(join(root, dir), { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && match.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()

/** The text inside the parenthesis that opens at `open`, respecting nesting and quoted defaults. */
function enclosed(sql: string, open: number) {
  let depth = 0
  let quoted = false
  for (let i = open; i < sql.length; i++) {
    const c = sql[i]
    if (c === "'") quoted = !quoted
    if (quoted) continue
    if (c === '(') depth++
    if (c === ')' && --depth === 0) return sql.slice(open + 1, i)
  }
  throw new Error('Unclosed parameter list')
}

function splitParams(list: string) {
  const parts: string[] = []
  let depth = 0
  let quoted = false
  let current = ''
  for (const c of list) {
    if (c === "'") quoted = !quoted
    if (!quoted && (c === '(' || c === '[' || c === '{')) depth++
    if (!quoted && (c === ')' || c === ']' || c === '}')) depth--
    if (c === ',' && !depth && !quoted) {
      parts.push(current)
      current = ''
    } else current += c
  }
  return [...parts, current].map((part) => part.trim()).filter(Boolean)
}

function accepts(params: Param[], args: string[]) {
  return (
    args.every((arg) => params.some((p) => p.name === arg)) && params.every((p) => p.optional || args.includes(p.name))
  )
}

function sqlFunctions() {
  const functions = new Map<string, Param[][]>()
  const overloads: string[] = []
  for (const file of files('supabase/migrations', /\.sql$/)) {
    const sql = readFileSync(file, 'utf8').replace(/--.*$/gm, '')
    for (const match of sql.matchAll(/^(create(?: or replace)?|drop) function (?:if exists )?public\.(\w+)\s*\(/gim)) {
      const [text, verb, name] = match as unknown as [string, string, string]
      if (verb.toLowerCase() === 'drop') {
        functions.delete(name)
        continue
      }
      const params = splitParams(enclosed(sql, match.index + text.length - 1))
        .filter((part) => !/^out\s/i.test(part))
        .map((part) => ({ name: part.split(/\s+/)[0]!, optional: /\sdefault\s/i.test(part) }))
      const previous = functions.get(name) ?? []
      // A second signature without a drop would leave two functions behind, which PostgREST cannot choose between.
      const signatures = previous.filter(
        (signature) => signature.map((p) => p.name).join() !== params.map((p) => p.name).join(),
      )
      if (
        signatures.some(
          (signature) =>
            accepts(
              signature,
              params.filter((p) => !p.optional).map((p) => p.name),
            ) ||
            accepts(
              params,
              signature.filter((p) => !p.optional).map((p) => p.name),
            ),
        )
      )
        overloads.push(name)
      functions.set(name, [...signatures, params])
    }
  }
  return { functions, overloads }
}

const parse = (file: string, text: string) => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)

function walk(node: ts.Node, visit: (node: ts.Node) => void) {
  visit(node)
  node.forEachChild((child) => walk(child, visit))
}

interface Call {
  at: string
  name: string
  args: string[]
}

function rpcCalls() {
  const typedFunctions = declaredFunctions()
  const calls: Call[] = []
  const unreadable: string[] = []
  for (const file of [...files('app', /\.(ts|vue)$/), ...files('server', /\.ts$/)]) {
    let text = readFileSync(file, 'utf8')
    if (file.endsWith('.vue'))
      text = [...text.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n')
    const source = parse(file, text)
    const objects = new Map<string, ts.ObjectLiteralExpression>()
    walk(source, (node) => {
      if (ts.isVariableDeclaration(node) && node.initializer && ts.isObjectLiteralExpression(node.initializer))
        objects.set(node.name.getText(), node.initializer)
    })
    walk(source, (node) => {
      if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return
      if (node.expression.name.text !== 'rpc') return
      const [name, args] = node.arguments
      const at = file.slice(root.length + 1)
      if (!name || !ts.isStringLiteral(name)) return void unreadable.push(`${at}: function name is not a literal`)
      const object = args && (ts.isObjectLiteralExpression(args) ? args : objects.get(args.getText()))
      if (args && !object) {
        let parent: ts.Node | undefined = node.parent
        while (parent && !ts.isArrowFunction(parent)) parent = parent.parent
        const parameter = parent?.parameters.find((item) => item.name.getText() === args.getText())
        const declared = typedFunctions.get(name.text)
        const expected = "Database['public']['Functions']['" + name.text + "']['Args']"
        if (parameter?.type?.getText() === expected && declared?.length === 1) {
          calls.push({ at, name: name.text, args: declared[0]!.map((item) => item.name) })
          return
        }
        return void unreadable.push(`${at}: ${name.text} arguments are not a resolvable object literal`)
      }
      // A spread is followed when it names an object literal declared in the same file.
      const keys = (object: ts.ObjectLiteralExpression): string[] =>
        object.properties.flatMap((property) => {
          if (ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property))
            return [property.name.getText()]
          const spread = ts.isSpreadAssignment(property) && objects.get(property.expression.getText())
          if (spread) return keys(spread)
          unreadable.push(`${at}: ${name.text} has arguments this test cannot follow`)
          return []
        })
      calls.push({ at, name: name.text, args: object ? keys(object) : [] })
    })
  }
  return { calls, unreadable }
}

function declaredFunctions() {
  const file = join(root, 'shared/types/database.types.ts')
  const declared = new Map<string, Param[][]>()
  const member = (type: ts.TypeNode | undefined, name: string) =>
    type && ts.isTypeLiteralNode(type)
      ? type.members.find((m): m is ts.PropertySignature => ts.isPropertySignature(m) && m.name.getText() === name)
          ?.type
      : undefined
  walk(parse(file, readFileSync(file, 'utf8')), (node) => {
    if (!ts.isTypeAliasDeclaration(node) || node.name.text !== 'Database') return
    const functions = member(member(node.type, 'public'), 'Functions')
    if (!functions || !ts.isTypeLiteralNode(functions)) return
    for (const entry of functions.members) {
      if (!ts.isPropertySignature(entry)) continue
      const args = member(entry.type, 'Args')
      declared.set(
        entry.name.getText(),
        (args && ts.isUnionTypeNode(args) ? args.types : [args]).map((signature) =>
          signature && ts.isTypeLiteralNode(signature)
            ? signature.members
                .filter(ts.isPropertySignature)
                .map((a) => ({ name: a.name.getText(), optional: !!a.questionToken }))
            : [],
        ),
      )
    }
  })
  return declared
}

const describeParams = (params: Param[]) =>
  params
    .map((p) => `${p.name}${p.optional ? '?' : ''}`)
    .sort()
    .join(', ')

const describeSignatures = (signatures: Param[][]) => signatures.map(describeParams).sort().join(') or (')

describe('database function calls', () => {
  const { functions, overloads } = sqlFunctions()
  const { calls, unreadable } = rpcCalls()

  it('reads the migrations and the calls', () => {
    expect(functions.size).toBeGreaterThan(30)
    expect(calls.length).toBeGreaterThan(30)
    expect(unreadable).toEqual([])
    expect(overloads).toEqual([])
  })

  it('only calls functions the migrations create, with parameters they accept', () => {
    const problems = calls.flatMap(({ at, name, args }) => {
      const params = functions.get(name)
      if (!params) return [`${at}: ${name} is not created by any migration`]
      return params.some((signature) => accepts(signature, args))
        ? []
        : [`${at}: ${name} accepts no signature with (${args.join(', ')})`]
    })
    expect(problems).toEqual([])
  })

  it('keeps database.types.ts in step with the migrations', () => {
    const declared = declaredFunctions()
    expect(declared.size).toBeGreaterThan(30)
    const problems = [...declared].flatMap(([name, params]) => {
      const sql = functions.get(name)
      if (!sql) return [`${name} is typed but no migration creates it`]
      return describeSignatures(sql) === describeSignatures(params)
        ? []
        : [`${name}: SQL (${describeSignatures(sql)}) differs from types (${describeSignatures(params)})`]
    })
    expect(problems).toEqual([])
  })
})
