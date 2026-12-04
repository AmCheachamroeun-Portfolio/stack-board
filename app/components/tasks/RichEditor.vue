<script setup lang="ts">
import { computePosition, flip, offset, shift } from '@floating-ui/dom'
import { Bold, Code, Heading2, Italic, Link2, List, ListChecks, ListOrdered, Quote } from '@lucide/vue'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import Mention from '@tiptap/extension-mention'
import { Placeholder } from '@tiptap/extensions'
import StarterKit from '@tiptap/starter-kit'
import { EditorContent, useEditor, VueRenderer } from '@tiptap/vue-3'
import type { Json } from '#shared/types/database.types'
import type { Member } from '#shared/types/models'
import { t } from '#shared/utils/i18n'
import { docToText, isSafeUrl, type DocNode } from '#shared/utils/richtext'
import MentionList from './MentionList.vue'

const props = withDefaults(
  defineProps<{
    content?: Json | null
    editable?: boolean
    members?: Member[]
    placeholder?: string
    label: string
    compact?: boolean
  }>(),
  { content: null, editable: true, members: () => [], placeholder: '', compact: false },
)
const emit = defineEmits<{ change: [value: { json: Json; text: string; empty: boolean }]; submit: [] }>()
const linking = ref<string | null>(null)

const mention = Mention.configure({
  HTMLAttributes: { class: 'mention' },
  suggestion: {
    items: ({ query }) =>
      props.members
        .filter((m) => m.full_name.toLowerCase().includes(query.toLowerCase()))
        .slice(0, 6)
        .map((m) => ({ id: m.user_id, label: m.full_name })),
    render: () => {
      let renderer: VueRenderer | null = null
      const place = (rect?: (() => DOMRect | null) | null) => {
        const element = renderer?.element as HTMLElement | undefined
        const box = rect?.()
        if (!element || !box) return
        void computePosition({ getBoundingClientRect: () => box }, element, {
          placement: 'bottom-start',
          strategy: 'fixed',
          middleware: [offset(4), flip(), shift({ padding: 8 })],
        }).then(({ x, y }) => Object.assign(element.style, { left: `${x}px`, top: `${y}px` }))
      }
      const destroy = () => {
        ;(renderer?.element as HTMLElement | undefined)?.remove()
        renderer?.destroy()
        renderer = null
      }
      return {
        onStart: (p) => {
          renderer = new VueRenderer(MentionList, { props: p, editor: p.editor })
          const element = renderer.element as HTMLElement
          Object.assign(element.style, { position: 'fixed', zIndex: '60', pointerEvents: 'auto' })
          document.body.appendChild(element)
          place(p.clientRect)
        },
        onUpdate: (p) => {
          renderer?.updateProps(p)
          place(p.clientRect)
        },
        onKeyDown: ({ event }) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            destroy()
            return true
          }
          return (renderer?.ref as InstanceType<typeof MentionList> | undefined)?.onKeyDown(event) ?? false
        },
        onExit: destroy,
      }
    },
  },
})

const editor = useEditor({
  content: (props.content as object) ?? '',
  editable: props.editable,
  extensions: [
    StarterKit.configure({
      link: {
        openOnClick: !props.editable,
        autolink: true,
        isAllowedUri: (url) => isSafeUrl(url),
        HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
      },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Placeholder.configure({ placeholder: props.placeholder }),
    mention,
  ],
  editorProps: {
    attributes: { 'aria-label': props.label, ...(props.editable && { role: 'textbox', 'aria-multiline': 'true' }) },
    handleKeyDown: (_view, event) => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        emit('submit')
        return true
      }
      return false
    },
  },
  onUpdate: ({ editor: e }) => {
    const json = e.getJSON()
    emit('change', { json: json as Json, text: docToText(json as DocNode).trim(), empty: e.isEmpty })
  },
})
watch(
  () => props.editable,
  (value) => editor.value?.setEditable(value, false),
)
defineExpose({
  reset: (value: Json | null) => editor.value?.commands.setContent((value as object) ?? '', { emitUpdate: false }),
})

function applyLink() {
  const url = linking.value?.trim() ?? ''
  linking.value = null
  const chain = editor.value!.chain().focus().extendMarkRange('link')
  if (!url) chain.unsetLink().run()
  else if (isSafeUrl(url)) chain.setLink({ href: url }).run()
  else if (isSafeUrl(`https://${url}`)) chain.setLink({ href: `https://${url}` }).run()
}
const tools = [
  { label: t('Bold'), icon: Bold, active: 'bold', run: () => editor.value!.chain().focus().toggleBold().run() },
  { label: t('Italic'), icon: Italic, active: 'italic', run: () => editor.value!.chain().focus().toggleItalic().run() },
  {
    label: t('Heading'),
    icon: Heading2,
    active: 'heading',
    run: () => editor.value!.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    label: t('Bulleted list'),
    icon: List,
    active: 'bulletList',
    run: () => editor.value!.chain().focus().toggleBulletList().run(),
  },
  {
    label: t('Numbered list'),
    icon: ListOrdered,
    active: 'orderedList',
    run: () => editor.value!.chain().focus().toggleOrderedList().run(),
  },
  {
    label: t('Checklist'),
    icon: ListChecks,
    active: 'taskList',
    run: () => editor.value!.chain().focus().toggleTaskList().run(),
  },
  {
    label: t('Quote'),
    icon: Quote,
    active: 'blockquote',
    run: () => editor.value!.chain().focus().toggleBlockquote().run(),
  },
  {
    label: t('Code block'),
    icon: Code,
    active: 'codeBlock',
    run: () => editor.value!.chain().focus().toggleCodeBlock().run(),
  },
  {
    label: t('Link'),
    icon: Link2,
    active: 'link',
    run: () => {
      linking.value = String(editor.value!.getAttributes('link').href ?? '')
    },
  },
]
</script>

<template>
  <div
    class="prose-sb"
    :class="
      editable &&
      'rounded-lg border border-border-strong bg-surface focus-within:border-ring focus-within:ring-3 focus-within:ring-primary-soft'
    "
  >
    <div
      v-if="editable && editor"
      class="flex flex-wrap items-center gap-px border-b px-1 py-0.5"
      role="toolbar"
      :aria-label="t('{name} formatting', { name: label })"
    >
      <UiButton
        v-for="tool in tools"
        :key="tool.label"
        variant="ghost"
        size="icon-sm"
        :aria-label="tool.label"
        :title="tool.label"
        :aria-pressed="editor.isActive(tool.active)"
        class="aria-pressed:bg-active aria-pressed:text-foreground"
        @click="tool.run"
        ><component :is="tool.icon"
      /></UiButton>
      <form v-if="linking !== null" class="flex w-full gap-1 py-1" @submit.prevent="applyLink">
        <UiInput
          v-model="linking"
          autofocus
          class="h-7"
          :placeholder="t('https://… (empty removes the link)')"
          :aria-label="t('Link address')"
          @keydown.esc.stop.prevent="linking = null"
        />
        <UiButton type="submit" size="sm">{{ t('Apply') }}</UiButton>
      </form>
    </div>
    <EditorContent
      :editor="editor"
      :class="editable && ['px-2.5 py-1.5 [&_.ProseMirror]:min-h-16', compact && '[&_.ProseMirror]:min-h-9']"
    />
  </div>
</template>
