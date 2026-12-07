<script setup lang="ts">
import type { Json } from '#shared/types/database.types'
import type { Comment, TaskDetail } from '#shared/types/models'
import { formatDateTime } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { useProjectContext } from '~/features/projects/context'

const props = defineProps<{ task: TaskDetail }>()
const emit = defineEmits<{ dirty: [value: boolean] }>()
const { board, tasks } = useProjectContext()
const { dateStyle, timeFormat } = usePrefs()
const { confirm } = useConfirm()
const tab = ref<'comments' | 'activity'>('comments')

type Draft = { json: Json; text: string; empty: boolean } | null
const draft = shallowRef<Draft>(null)
const replyTo = ref<Comment | null>(null)
const editing = shallowRef<{ id: string; draft: Draft } | null>(null)
const composer = ref<{ reset: (v: null) => void }>()
watch([draft, editing], () => emit('dirty', (!!draft.value && !draft.value.empty) || !!editing.value?.draft))

const threads = computed(() =>
  props.task.comments
    .filter((c) => !c.parent_id)
    .map((c) => ({ root: c, replies: props.task.comments.filter((r) => r.parent_id === c.id) })),
)
const author = (id: string | null) => board.value.members.find((m) => m.user_id === id)

async function post() {
  const value = draft.value
  if (!value || value.empty || !value.text || tasks.comment.isPending.value) return
  await tasks.comment.mutateAsync({
    taskId: props.task.id,
    body: value.json,
    text: value.text,
    parentId: replyTo.value?.id,
  })
  draft.value = null
  replyTo.value = null
  composer.value?.reset(null)
}
async function saveEdit() {
  const value = editing.value
  if (value?.draft && !value.draft.empty)
    await tasks.comment.mutateAsync({
      taskId: props.task.id,
      id: value.id,
      body: value.draft.json,
      text: value.draft.text,
    })
  editing.value = null
}
async function remove(comment: Comment) {
  if (
    await confirm({
      title: t('Delete comment?'),
      description: t('Replies to it are removed too.'),
      confirmLabel: t('Delete'),
      destructive: true,
    })
  )
    tasks.comment.mutate({ taskId: props.task.id, id: comment.id, remove: true })
}
</script>

<template>
  <section>
    <div class="flex gap-1 border-b" role="tablist" :aria-label="t('Discussion')">
      <button
        v-for="name in ['comments', 'activity'] as const"
        :key="name"
        type="button"
        role="tab"
        :aria-selected="tab === name"
        class="-mb-px border-b-2 border-transparent px-2 py-1.5 text-xs font-medium text-muted capitalize aria-selected:border-primary aria-selected:text-foreground"
        @click="tab = name"
      >
        {{ name }}
      </button>
    </div>
    <div v-show="tab === 'comments'" class="pt-3" role="tabpanel">
      <p v-if="!threads.length" class="pb-2 text-xs text-subtle">{{ t('No comments yet.') }}</p>
      <div v-for="thread in threads" :key="thread.root.id" class="mb-3">
        <article
          v-for="comment in [thread.root, ...thread.replies]"
          :key="comment.id"
          class="mb-2 flex gap-2"
          :class="comment.parent_id && 'ml-8'"
        >
          <UserAvatar
            :name="author(comment.author_id)?.full_name ?? t('Former member')"
            :path="author(comment.author_id)?.avatar_path"
            :size="24"
          />
          <div class="min-w-0 flex-1">
            <p class="text-xs">
              <strong>{{ author(comment.author_id)?.full_name ?? t('Former member') }}</strong>
              <time class="ml-1.5 text-subtle" :datetime="comment.created_at">{{
                formatDateTime(comment.created_at, dateStyle, timeFormat)
              }}</time><span v-if="comment.edited_at" class="text-subtle"> {{ t('· edited') }}</span>
            </p>
            <template v-if="editing?.id === comment.id">
              <LazyRichEditor
                :content="comment.body"
                :members="board.members"
                :label="t('Edit comment')"
                compact
                @change="editing = { id: comment.id, draft: $event }"
                @submit="saveEdit"
              />
              <div class="mt-1 flex gap-1">
                <UiButton size="sm" variant="primary" @click="saveEdit">{{ t('Save') }}</UiButton><UiButton
                  size="sm"
                  variant="ghost"
                  @click="editing = null"
                  >{{ t('Cancel') }}</UiButton
                >
              </div>
            </template>
            <LazyRichEditor
              v-else
              :key="comment.updated_at"
              :content="comment.body"
              :editable="false"
              :label="t('Comment')"
            />
            <div v-if="board.can_edit && editing?.id !== comment.id" class="flex gap-2 text-[0.6875rem] text-subtle">
              <button type="button" class="hover:text-foreground" @click="replyTo = thread.root">
                {{ t('Reply') }}
              </button>
              <button
                v-if="comment.author_id === tasks.userId.value"
                type="button"
                class="hover:text-foreground"
                @click="editing = { id: comment.id, draft: null }"
              >
                {{ t('Edit') }}
              </button>
              <button
                v-if="comment.author_id === tasks.userId.value || board.can_manage"
                type="button"
                class="hover:text-destructive"
                @click="remove(comment)"
              >
                {{ t('Delete') }}
              </button>
            </div>
          </div>
        </article>
      </div>
      <div v-if="board.can_edit">
        <p v-if="replyTo" class="mb-1 text-xs text-muted">
          {{ t('Replying to {name}', { name: author(replyTo.author_id)?.full_name ?? '' }) }} ·
          <button type="button" class="text-primary" @click="replyTo = null">{{ t('cancel') }}</button>
        </p>
        <LazyRichEditor
          ref="composer"
          :members="board.members"
          :label="t('New comment')"
          :placeholder="t('Comment. Type @ to mention someone.')"
          compact
          @change="draft = $event"
          @submit="post"
        />
        <div class="mt-1.5 flex justify-end">
          <UiButton
            size="sm"
            variant="primary"
            :disabled="!draft || draft.empty"
            :loading="tasks.comment.isPending.value"
            @click="post"
            >{{ t('Comment') }}</UiButton
          >
        </div>
      </div>
    </div>
    <ol v-show="tab === 'activity'" class="flex flex-col gap-2 pt-3" role="tabpanel">
      <li v-for="entry in task.activity" :key="entry.id" class="text-xs text-muted">
        <strong class="text-foreground">{{ author(entry.actor_id)?.full_name ?? t('Someone') }}</strong>
        {{ activityText(entry.action, entry.meta) }}
        <time class="text-subtle" :datetime="entry.created_at"
          >· {{ formatDateTime(entry.created_at, dateStyle, timeFormat) }}</time
        >
      </li>
    </ol>
  </section>
</template>
