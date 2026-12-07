<script setup lang="ts">
import { History, Pencil, Plus, Trash2 } from '@lucide/vue'
import type { AutomationRule } from '#shared/types/automation'
import { describeAction, describeTrigger, MAX_RULES } from '#shared/utils/automation'
import { t } from '#shared/utils/i18n'
import { useAutomationRules, useRuleActions } from '~/features/automation/queries'
import { useProjectContext } from '~/features/projects/context'

/** A project's automation rules, on its settings page. Everyone with access can read them. */
const { projectId, board } = useProjectContext()
const { query, missing } = useAutomationRules(projectId)
const actions = useRuleActions(projectId)
const { confirm } = useConfirm()
const list = computed(() => query.data.value ?? [])
const locked = computed(() => !board.value.can_manage || !board.value.can_edit)
/** Undefined while closed; null for a new rule. */
const editing = ref<AutomationRule | null>()
const history = ref<string | null>(null)

const then = (rule: AutomationRule) => rule.actions.map((a) => describeAction(a, board.value)).join(' · ')
const author = (rule: AutomationRule) => board.value.members.find((m) => m.user_id === rule.created_by)?.full_name

async function remove(rule: AutomationRule) {
  if (
    await confirm({
      title: t('Delete the rule “{name}”?', { name: rule.name }),
      description: t('Its history is removed too. Changes it already made stay.'),
      confirmLabel: t('Delete'),
      destructive: true,
    })
  )
    actions.remove.mutate(rule.id)
}
</script>

<template>
  <section v-if="!missing" aria-labelledby="automation-heading">
    <div class="flex flex-wrap items-center gap-2">
      <h2 id="automation-heading" class="mr-auto font-semibold">{{ t('Automation') }}</h2>
      <UiButton
        v-if="!locked"
        size="sm"
        :disabled="!query.data.value || list.length >= MAX_RULES"
        @click="editing = null"
        ><Plus />{{ t('New rule') }}</UiButton
      >
    </div>
    <p class="mt-0.5 text-xs text-muted">{{ t('When something happens to a task, do something about it.') }}</p>
    <p v-if="query.error.value && !query.data.value" class="mt-2 text-xs text-destructive" role="alert">
      {{ t('Rules could not be loaded.') }}
      <button type="button" class="underline" @click="query.refetch()">{{ t('Retry') }}</button>
    </p>
    <UiSkeleton v-else-if="!query.data.value" class="mt-2 h-8" />
    <p v-else-if="!list.length" class="mt-2 text-xs text-subtle">{{ t('No rules yet.') }}</p>
    <ul v-else class="mt-2 divide-y">
      <li v-for="rule in list" :key="rule.id" class="py-2">
        <div class="flex flex-wrap items-start gap-2">
          <UiSwitch
            class="mt-0.5"
            :model-value="rule.enabled"
            :disabled="locked || actions.setEnabled.isPending.value"
            :label="t('Rule “{name}” is on', { name: rule.name })"
            @update:model-value="actions.setEnabled.mutate({ id: rule.id, enabled: $event === true })"
          />
          <div class="min-w-0 flex-1 text-xs">
            <p class="text-[0.8125rem] font-medium break-words" :class="!rule.enabled && 'text-muted'">
              {{ rule.name }}
            </p>
            <p class="break-words text-muted">{{ describeTrigger(rule.trigger_type, rule.trigger_config, board) }}</p>
            <p class="break-words text-muted">→ {{ then(rule) }}</p>
            <p v-if="author(rule)" class="text-[0.6875rem] text-subtle">
              {{ t('Runs with the permissions of {name}', { name: author(rule)! }) }}
            </p>
          </div>
          <UiButton
            variant="ghost"
            size="icon-sm"
            :aria-expanded="history === rule.id"
            :aria-label="t('History of {name}', { name: rule.name })"
            @click="history = history === rule.id ? null : rule.id"
            ><History
          /></UiButton>
          <template v-if="!locked">
            <UiButton
              variant="ghost"
              size="icon-sm"
              :aria-label="t('Edit {name}', { name: rule.name })"
              @click="editing = rule"
              ><Pencil
            /></UiButton>
            <UiButton
              variant="ghost"
              size="icon-sm"
              :aria-label="t('Delete {name}', { name: rule.name })"
              @click="remove(rule)"
              ><Trash2
            /></UiButton>
          </template>
        </div>
        <AutomationRuns v-if="history === rule.id" class="mt-2" :rule-id="rule.id" />
      </li>
    </ul>
    <AutomationRuleDialog v-if="editing !== undefined" :rule="editing" @close="editing = undefined" />
  </section>
</template>
