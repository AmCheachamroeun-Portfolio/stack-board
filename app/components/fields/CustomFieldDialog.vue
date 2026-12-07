<script setup lang="ts">
import { ArrowDown, ArrowUp, Plus, Trash2 } from '@lucide/vue'
import { COLORS } from '#shared/constants'
import type { CustomField, FieldKind, FieldOption } from '#shared/types/fields'
import { FIELD_KINDS, isSelect, MAX_OPTIONS, newOption, optionsInUse } from '#shared/utils/fields'
import { t } from '#shared/utils/i18n'
import { useFieldActions } from '~/features/fields/queries'
import { useProjectContext } from '~/features/projects/context'

/** Creates a field, or edits one. Mounted anew each time it opens. */
const props = defineProps<{ field: CustomField | null }>()
const emit = defineEmits<{ close: [] }>()
const { projectId, fields } = useProjectContext()
const actions = useFieldActions(projectId)
const { confirm } = useConfirm()

const nextColor = (index: number) => COLORS[index % COLORS.length]!
const form = reactive({
  name: props.field?.name ?? '',
  kind: (props.field?.kind ?? 'text') as FieldKind,
  options: (props.field?.options.map((o) => ({ ...o })) ?? []) as FieldOption[],
  showOnCard: props.field?.show_on_card ?? false,
})
const errors = reactive({ name: '', options: '' })
watch(
  () => form.kind,
  (kind) => {
    if (isSelect(kind) && !form.options.length) form.options = [newOption(nextColor(0)), newOption(nextColor(1))]
  },
)

const addOption = () => form.options.push(newOption(nextColor(form.options.length)))
function shift(index: number, by: -1 | 1) {
  const [item] = form.options.splice(index, 1)
  form.options.splice(index + by, 0, item!)
}

const saving = computed(() => actions.create.isPending.value || actions.update.isPending.value)

async function submit() {
  const name = form.name.trim()
  const options = isSelect(form.kind)
    ? form.options.map((o) => ({ ...o, name: o.name.trim() })).filter((o) => o.name)
    : []
  const taken = fields.value.fields.some((f) => f.id !== props.field?.id && f.name.toLowerCase() === name.toLowerCase())
  errors.name = !name ? t('Name the field.') : taken ? t('Another field already has that name.') : ''
  errors.options = !isSelect(form.kind)
    ? ''
    : !options.length
      ? t('Add at least one option.')
      : new Set(options.map((o) => o.name.toLowerCase())).size !== options.length
        ? t('Option names must be different.')
        : ''
  if (errors.name || errors.options) return
  if (props.field) {
    const lost = optionsInUse(
      props.field,
      fields.value,
      options.map((o) => o.id),
    )
    if (
      lost.length &&
      !(await confirm({
        title: t('Remove options that are in use?'),
        description: t('Tasks lose these values: {names}', { names: lost.join(', ') }),
        confirmLabel: t('Remove options'),
        destructive: true,
      }))
    )
      return
  }
  const value = { name, options, show_on_card: form.showOnCard }
  try {
    if (props.field) await actions.update.mutateAsync({ id: props.field.id, ...value })
    else await actions.create.mutateAsync({ ...value, kind: form.kind })
    emit('close')
  } catch {
    // The toast explains; the dialog keeps what was typed.
  }
}
const formId = useId()
</script>

<template>
  <UiDialog :open="true" :title="field ? t('Edit field') : t('New field')" @update:open="emit('close')">
    <form :id="formId" class="flex flex-col gap-3" novalidate @submit.prevent="submit">
      <UiField :label="t('Name')" :error="errors.name">
        <template #default="{ id, invalid, described }">
          <UiInput
            :id="id"
            v-model="form.name"
            maxlength="40"
            autocomplete="off"
            :aria-invalid="invalid"
            :aria-describedby="described"
          />
        </template>
      </UiField>
      <UiField :label="t('Type')" :hint="field ? t('The type cannot be changed once the field exists.') : undefined">
        <template #default="{ id, described }">
          <UiSelect :id="id" v-model="form.kind" :disabled="!!field" :aria-describedby="described" class="w-full">
            <option v-for="k in FIELD_KINDS" :key="k.value" :value="k.value">{{ t(k.label) }}</option>
          </UiSelect>
        </template>
      </UiField>
      <fieldset v-if="isSelect(form.kind)" class="flex flex-col gap-1.5">
        <legend class="mb-1 text-xs font-medium text-muted">{{ t('Options') }}</legend>
        <div v-for="(option, index) in form.options" :key="option.id" class="flex items-center gap-1.5">
          <span class="size-2.5 shrink-0 rounded-full" :style="{ background: colorVar(option.color) }" />
          <UiInput
            v-model="option.name"
            maxlength="40"
            class="min-w-0 flex-1"
            :aria-label="t('Name of option {number}', { number: index + 1 })"
          />
          <UiSelect
            v-model="option.color"
            class="w-24 shrink-0"
            :aria-label="t('Colour of option {number}', { number: index + 1 })"
            ><option v-for="c in COLORS" :key="c" :value="c">{{ t(c) }}</option></UiSelect
          >
          <UiButton
            variant="ghost"
            size="icon-sm"
            :disabled="index === 0"
            :aria-label="t('Move option {number} up', { number: index + 1 })"
            @click="shift(index, -1)"
            ><ArrowUp
          /></UiButton>
          <UiButton
            variant="ghost"
            size="icon-sm"
            :disabled="index === form.options.length - 1"
            :aria-label="t('Move option {number} down', { number: index + 1 })"
            @click="shift(index, 1)"
            ><ArrowDown
          /></UiButton>
          <UiButton
            variant="ghost"
            size="icon-sm"
            :aria-label="t('Remove option {number}', { number: index + 1 })"
            @click="form.options.splice(index, 1)"
            ><Trash2
          /></UiButton>
        </div>
        <p v-if="errors.options" class="text-xs text-destructive" role="alert">{{ errors.options }}</p>
        <UiButton
          variant="ghost"
          size="sm"
          class="self-start"
          :disabled="form.options.length >= MAX_OPTIONS"
          @click="addOption"
          ><Plus />{{ t('Add option') }}</UiButton
        >
      </fieldset>
      <label class="flex items-center justify-between gap-3 text-[0.8125rem]">
        <span>{{ t('Show on cards and rows') }}</span>
        <UiSwitch v-model="form.showOnCard" :label="t('Show on cards and rows')" />
      </label>
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="emit('close')">{{ t('Cancel') }}</UiButton>
      <UiButton type="submit" :form="formId" variant="primary" :loading="saving">{{
        field ? t('Save field') : t('Add field')
      }}</UiButton>
    </template>
  </UiDialog>
</template>
