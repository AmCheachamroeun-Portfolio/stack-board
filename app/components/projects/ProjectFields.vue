<script setup lang="ts">
import type { z } from 'zod'
import type { projectSchema } from '#shared/schemas'

const form = defineModel<z.input<typeof projectSchema>>({ required: true })
defineProps<{ errors: Record<string, string>; lockKey?: boolean; hideSprints?: boolean }>()
</script>

<template>
  <div class="grid gap-3 sm:grid-cols-[1fr_7rem]">
    <UiField v-slot="{ id, invalid }" label="Name" :error="errors.name"
      ><UiInput :id="id" v-model="form.name" maxlength="80" :aria-invalid="invalid"
    /></UiField>
    <UiField v-slot="{ id, invalid }" label="Key" :error="errors.key" :hint="lockKey ? 'Fixed' : 'e.g. WEB-001'">
      <UiInput
        :id="id"
        v-model="form.key"
        maxlength="8"
        class="uppercase"
        :disabled="lockKey"
        :aria-invalid="invalid"
      />
    </UiField>
  </div>
  <UiField v-slot="{ id }" label="Description"
    ><UiTextarea :id="id" v-model="form.description" maxlength="2000" rows="2"
  /></UiField>
  <div class="grid gap-3 sm:grid-cols-3">
    <UiField v-slot="{ id }" label="Visibility">
      <UiSelect :id="id" v-model="form.visibility"
        ><option value="workspace">Whole workspace</option>
        <option value="restricted">Restricted</option></UiSelect
      >
    </UiField>
    <UiField v-slot="{ id }" label="Start date"
      ><UiInput
        :id="id"
        :model-value="form.startDate ?? ''"
        type="date"
        @update:model-value="form.startDate = String($event ?? '') || null"
    /></UiField>
    <UiField v-slot="{ id, invalid }" label="Deadline" :error="errors.dueDate"
      ><UiInput
        :id="id"
        :model-value="form.dueDate ?? ''"
        type="date"
        :aria-invalid="invalid"
        @update:model-value="form.dueDate = String($event ?? '') || null"
    /></UiField>
  </div>
  <div>
    <p class="mb-1 text-xs font-medium text-muted">Colour</p>
    <ColorPicker v-model="form.color" />
  </div>
  <div>
    <p class="mb-1 text-xs font-medium text-muted">Icon</p>
    <IconPicker v-model="form.icon" :color="form.color" />
  </div>
  <div v-if="!hideSprints" class="flex items-center gap-3">
    <UiSwitch v-model="form.sprints" label="Use sprints" />
    <div>
      <p class="font-medium">Use sprints</p>
      <p class="text-xs text-muted">Adds backlog planning, sprints and burndown. Leave off for simple task tracking.</p>
    </div>
  </div>
</template>
