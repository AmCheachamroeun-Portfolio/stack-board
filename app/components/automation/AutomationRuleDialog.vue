<script setup lang="ts">
import { Plus, Trash2 } from '@lucide/vue'
import { PRIORITIES, type Priority } from '#shared/constants'
import type { ActionType, AutomationRule, TriggerConfig, TriggerType } from '#shared/types/automation'
import {
  ACTIONS,
  CONDITIONS,
  fromDraft,
  MAX_ACTIONS,
  MAX_MESSAGE,
  RECIPIENTS,
  toDraft,
  TRIGGERS,
  type ActionDraft,
} from '#shared/utils/automation'
import { t } from '#shared/utils/i18n'
import { useRuleActions } from '~/features/automation/queries'
import { useProjectContext } from '~/features/projects/context'

/** Creates a rule, or edits one. Mounted anew each time it opens. */
const props = defineProps<{ rule: AutomationRule | null }>()
const emit = defineEmits<{ close: [] }>()
const { projectId, board } = useProjectContext()
const actions = useRuleActions(projectId)

const blankAction = (): ActionDraft => ({ type: 'notify', target: 'assignees', message: '' })
const form = reactive({
  name: props.rule?.name ?? '',
  trigger: (props.rule?.trigger_type ?? 'status_changed') as TriggerType,
  column: props.rule?.trigger_config.column ?? '',
  priority: (props.rule?.trigger_config.priority ?? '') as Priority | '',
  user: props.rule?.trigger_config.user ?? '',
  actions: props.rule?.actions.map(toDraft) ?? [blankAction()],
})
const errors = reactive({ name: '', actions: '' })
const conditions = computed(() => CONDITIONS[form.trigger])

function retype(action: ActionDraft, type: ActionType) {
  if (action.type === type) return
  const labels = ['add_label', 'remove_label']
  // A chosen label still makes sense when switching between adding and removing it.
  if (!(labels.includes(type) && labels.includes(action.type))) action.target = type === 'notify' ? 'assignees' : ''
  action.type = type
}

const saving = computed(() => actions.create.isPending.value || actions.update.isPending.value)

async function submit() {
  if (saving.value) return
  const name = form.name.trim()
  errors.name = name ? '' : t('Name the rule.')
  const built = form.actions.map(fromDraft)
  const complete = built.filter((a) => a !== null)
  errors.actions =
    complete.length !== built.length
      ? t('Finish every action, or remove it.')
      : new Set(complete.map((a) => JSON.stringify(a))).size !== complete.length
        ? t('The same action appears twice.')
        : ''
  if (errors.name || errors.actions) return
  const config: TriggerConfig = {}
  if (conditions.value.includes('column') && form.column) config.column = form.column
  if (conditions.value.includes('priority') && form.priority) config.priority = form.priority
  if (conditions.value.includes('user') && form.user) config.user = form.user
  const input = {
    name,
    enabled: props.rule?.enabled ?? true,
    trigger_type: form.trigger,
    trigger_config: config,
    actions: complete,
  }
  try {
    if (props.rule) await actions.update.mutateAsync({ ...input, id: props.rule.id })
    else await actions.create.mutateAsync(input)
    emit('close')
  } catch {
    // The toast explains; the rule stays on screen.
  }
}
</script>

<template>
  <UiDialog :open="true" wide :title="rule ? t('Edit rule') : t('New rule')" @update:open="emit('close')">
    <form id="rule-form" class="flex flex-col gap-4" @submit.prevent="submit">
      <UiField v-slot="{ id, invalid }" :label="t('Name')" :error="errors.name">
        <UiInput :id="id" v-model="form.name" maxlength="80" :aria-invalid="invalid" />
      </UiField>

      <fieldset class="flex flex-col gap-2">
        <legend class="mb-1 text-xs font-semibold">{{ t('When') }}</legend>
        <UiSelect v-model="form.trigger" :aria-label="t('Trigger')">
          <option v-for="(text, value) in TRIGGERS" :key="value" :value="value">{{ t(text) }}</option>
        </UiSelect>
        <div v-if="conditions.length" class="grid gap-2 sm:grid-cols-2">
          <UiSelect v-if="conditions.includes('column')" v-model="form.column" :aria-label="t('Column condition')">
            <option value="">{{ t('Any column') }}</option>
            <option v-for="c in board.columns" :key="c.id" :value="c.id">{{ c.name }}</option>
          </UiSelect>
          <UiSelect
            v-if="conditions.includes('priority')"
            v-model="form.priority"
            :aria-label="t('Priority condition')"
          >
            <option value="">{{ t('Any priority') }}</option>
            <option v-for="p in PRIORITIES" :key="p.value" :value="p.value">{{ t(p.label) }}</option>
          </UiSelect>
          <UiSelect v-if="conditions.includes('user')" v-model="form.user" :aria-label="t('Person condition')">
            <option value="">{{ t('Anyone added or removed') }}</option>
            <option v-for="m in board.members" :key="m.user_id" :value="m.user_id">
              {{ t('{name} is assigned', { name: m.full_name }) }}
            </option>
          </UiSelect>
        </div>
        <p v-if="form.trigger === 'due_date_reached'" class="text-xs text-muted">
          {{ t('Checked every fifteen minutes. Tasks already overdue when the rule is switched on are left alone.') }}
        </p>
      </fieldset>

      <fieldset class="flex flex-col gap-2">
        <legend class="mb-1 text-xs font-semibold">{{ t('Then') }}</legend>
        <div v-for="(action, index) in form.actions" :key="index" class="flex flex-wrap items-center gap-2">
          <UiSelect
            :model-value="action.type"
            class="w-52 max-sm:w-full"
            :aria-label="t('Action {number}', { number: index + 1 })"
            @update:model-value="retype(action, $event as ActionType)"
          >
            <option v-for="(text, value) in ACTIONS" :key="value" :value="value">{{ t(text) }}</option>
          </UiSelect>
          <UiSelect
            v-model="action.target"
            class="min-w-0 flex-1"
            :aria-label="t('Value of action {number}', { number: index + 1 })"
          >
            <option v-if="action.type !== 'notify'" value="">{{ t('Choose…') }}</option>
            <template v-if="action.type === 'move'">
              <option v-for="c in board.columns" :key="c.id" :value="c.id">{{ c.name }}</option>
            </template>
            <template v-else-if="action.type === 'priority'">
              <option v-for="p in PRIORITIES" :key="p.value" :value="p.value">{{ t(p.label) }}</option>
            </template>
            <template v-else-if="action.type === 'add_label' || action.type === 'remove_label'">
              <option v-for="l in board.labels" :key="l.id" :value="l.id">{{ l.name }}</option>
            </template>
            <template v-else>
              <template v-if="action.type === 'notify'">
                <option v-for="[value, text] in RECIPIENTS" :key="value" :value="value">{{ t(text) }}</option>
              </template>
              <option v-for="m in board.members" :key="m.user_id" :value="m.user_id">{{ m.full_name }}</option>
            </template>
          </UiSelect>
          <UiButton
            variant="ghost"
            size="icon-sm"
            :disabled="form.actions.length === 1"
            :aria-label="t('Remove action {number}', { number: index + 1 })"
            @click="form.actions.splice(index, 1)"
            ><Trash2
          /></UiButton>
          <UiInput
            v-if="action.type === 'notify'"
            v-model="action.message"
            class="basis-full"
            :maxlength="MAX_MESSAGE"
            :placeholder="t('Message (optional)')"
            :aria-label="t('Message of action {number}', { number: index + 1 })"
          />
        </div>
        <p v-if="errors.actions" class="text-xs text-destructive" role="alert">{{ errors.actions }}</p>
        <UiButton
          v-if="form.actions.length < MAX_ACTIONS"
          variant="ghost"
          size="sm"
          class="self-start"
          @click="form.actions.push(blankAction())"
          ><Plus />{{ t('Add action') }}</UiButton
        >
      </fieldset>

      <p class="rounded-lg bg-active px-3 py-2 text-xs text-muted">
        {{
          t(
            'The rule acts with your permissions. A change made by a rule never starts another rule, and nobody is notified about their own change.',
          )
        }}
      </p>
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="emit('close')">{{ t('Cancel') }}</UiButton>
      <UiButton type="submit" form="rule-form" variant="primary" :loading="saving">{{ t('Save rule') }}</UiButton>
    </template>
  </UiDialog>
</template>
