<script setup lang="ts">
import type { TaskDetail } from '#shared/types/models'
import { t } from '#shared/utils/i18n'
import { useArchivedFieldValues, useFieldActions } from '~/features/fields/queries'
import { useProjectContext } from '~/features/projects/context'

/** The custom fields of one task, in the order the project defines them. */
const props = defineProps<{ task: TaskDetail }>()
const { projectId, board, fields } = useProjectContext()
const actions = useFieldActions(projectId)
const archived = useArchivedFieldValues(
  projectId,
  computed(() => (props.task.archived_at ? props.task.id : null)),
)
const values = computed(() => (props.task.archived_at ? archived.data.value : fields.value.values[props.task.id]) ?? {})
const locked = computed(() => !board.value.can_edit || !!props.task.archived_at)
</script>

<template>
  <section v-if="fields.fields.length" aria-labelledby="fields-heading">
    <h3 id="fields-heading" class="mb-1 text-xs font-semibold">{{ t('Custom fields') }}</h3>
    <ErrorState v-if="archived.error.value" :error="archived.error.value" @retry="archived.refetch()" />
    <UiSkeleton v-else-if="archived.isLoading.value" class="h-8" />
    <dl v-else class="flex flex-col gap-0.5 text-[0.8125rem]">
      <div
        v-for="field in fields.fields"
        :key="field.id"
        class="grid min-h-8 grid-cols-[6.5rem_1fr] items-center gap-2"
      >
        <dt class="break-words text-muted">{{ field.name }}</dt>
        <dd class="min-w-0">
          <!-- Keyed by task, so that a half typed value never follows the person to another one. -->
          <FieldValueEditor
            :key="`${task.id}:${field.id}`"
            :field="field"
            :value="values[field.id]"
            :disabled="locked"
            @change="actions.setValue.mutate({ taskId: task.id, fieldId: field.id, value: $event })"
          />
        </dd>
      </div>
    </dl>
  </section>
</template>
