import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { AutomationRule, AutomationRun, RuleInput } from '#shared/types/automation'
import type { Json } from '#shared/types/database.types'
import { queryKeys } from '~/features/queryKeys'

export function useAutomationRules(projectId: Ref<string>) {
  const db = useDb()
  const query = useQuery({
    queryKey: queryKeys.automation.of(projectId),
    queryFn: async () =>
      (await unwrap(
        db
          .from('automation_rules')
          .select(
            'id, project_id, name, enabled, trigger_type, trigger_config, actions, timezone, created_by, updated_at',
          )
          .eq('project_id', projectId.value)
          .order('created_at'),
      )) as unknown as AutomationRule[],
    enabled: () => !!projectId.value,
    staleTime: 30_000,
  })
  return { query, missing: computed(() => isMissingFeature(query.error.value)) }
}

/** The last runs of one rule. Rules run inside the database, so an open history is read again now and then. */
export function useAutomationRuns(ruleId: Ref<string>) {
  const db = useDb()
  return useQuery({
    queryKey: queryKeys.automationRuns.of(ruleId),
    queryFn: async () =>
      (await unwrap(
        db
          .from('automation_runs')
          .select('id, task_id, status, detail, created_at')
          .eq('rule_id', ruleId.value)
          .order('id', { ascending: false })
          .limit(30),
      )) as AutomationRun[],
    refetchInterval: 30_000,
    refetchOnMount: 'always',
  })
}

export function useRuleActions(projectId: Ref<string>) {
  const db = useDb()
  const client = useQueryClient()
  const { announceChange } = useProjectChannel()
  const change = <V>(mutationFn: (variables: V) => Promise<unknown>) =>
    useMutation({
      scope: { id: `automation:${projectId.value}` },
      mutationFn,
      onSuccess: () => announceChange(projectId.value, 'automation'),
      onSettled: () => client.invalidateQueries({ queryKey: queryKeys.automation.of(projectId.value) }),
    })
  // The browser's zone decides when "today" begins for rules that wait for a date.
  const row = (input: RuleInput) => ({
    name: input.name,
    enabled: input.enabled,
    trigger_type: input.trigger_type,
    trigger_config: input.trigger_config as Json,
    actions: input.actions as unknown as Json,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  })
  return {
    create: change((input: RuleInput) =>
      check(db.from('automation_rules').insert({ ...row(input), project_id: projectId.value })),
    ),
    update: change((v: RuleInput & { id: string }) =>
      affected(db.from('automation_rules').update(row(v)).eq('id', v.id).select('id')),
    ),
    setEnabled: change((v: { id: string; enabled: boolean }) =>
      affected(db.from('automation_rules').update({ enabled: v.enabled }).eq('id', v.id).select('id')),
    ),
    remove: change((id: string) => affected(db.from('automation_rules').delete().eq('id', id).select('id'))),
  }
}
