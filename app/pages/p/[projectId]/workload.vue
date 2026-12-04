<script setup lang="ts">
import { useProjectContext } from '~/features/projects/context'

const { projectId, board } = useProjectContext()
</script>

<template>
  <WorkloadView :project="projectId" :workspace-id="board.project.workspace_id" />
</template>
