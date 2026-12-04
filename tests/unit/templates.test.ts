import { describe, expect, it } from 'vitest'
import { templateSchema } from '../../shared/schemas'
import { describeTemplate, toLines } from '../../shared/utils/templates'

const form = { name: 'Release', title: 'Ship it', estimate: '', points: '', checklist: '', subtasks: '' }

describe('task templates', () => {
  it('reads one entry per non-empty line', () => {
    expect(toLines('  Tag the build \r\n\n   \nWrite notes')).toEqual(['Tag the build', 'Write notes'])
  })

  it('turns the form into typed values', () => {
    expect(templateSchema.parse({ ...form, estimate: ' 1.5 ', points: '3', subtasks: 'One\nTwo' })).toMatchObject({
      estimate: 1.5,
      points: 3,
      checklist: [],
      subtasks: ['One', 'Two'],
    })
    expect(templateSchema.parse(form)).toMatchObject({ estimate: null, points: null })
  })

  it('refuses what the database would refuse', () => {
    for (const bad of [
      { name: ' ' },
      { title: '' },
      { estimate: '-1' },
      { estimate: 'soon' },
      { points: '101' },
      { points: '1.5' },
      { checklist: 'x'.repeat(301) },
      { subtasks: Array.from({ length: 31 }, (_, i) => `t${i}`).join('\n') },
    ])
      expect(templateSchema.safeParse({ ...form, ...bad }).success, JSON.stringify(bad).slice(0, 40)).toBe(false)
  })

  it('summarises what a template adds', () => {
    const empty = { checklist: [], subtasks: [], label_names: [], estimate_hours: null, description_text: '' }
    expect(describeTemplate(empty)).toBe('')
    expect(describeTemplate({ ...empty, checklist: ['a', 'b'], subtasks: ['c'], estimate_hours: 6 })).toBe(
      '2 checklist items · 1 subtask · 6h estimate',
    )
  })
})
