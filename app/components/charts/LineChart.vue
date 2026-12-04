<script setup lang="ts">
import { t } from '#shared/utils/i18n'
import {
  CategoryScale,
  Chart,
  Filler,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
  type ChartData,
  type ChartOptions,
} from 'chart.js'
import { Line } from 'vue-chartjs'

export interface Series {
  name: string
  values: (number | null)[]
  token: 'viz-1' | 'viz-2' | 'viz-ref'
  dashed?: boolean
}

Chart.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Filler)

const props = defineProps<{ labels: string[]; series: Series[]; summary: string; unit: string }>()
const colorMode = useColorMode()
const root = ref<HTMLElement>()
const tokens = ref<Record<string, string>>({})
const table = ref(false)

function readTokens() {
  if (!root.value) return
  const style = getComputedStyle(root.value)
  tokens.value = Object.fromEntries(
    ['viz-1', 'viz-2', 'viz-ref', 'muted-foreground', 'border', 'elevated', 'foreground', 'surface'].map((n) => [
      n,
      style.getPropertyValue(`--${n}`).trim(),
    ]),
  )
}
onMounted(readTokens)
watch(
  () => colorMode.value,
  () => void nextTick(() => requestAnimationFrame(readTokens)),
)

const data = computed<ChartData<'line'>>(() => ({
  labels: props.labels,
  datasets: props.series.map((s) => ({
    label: s.name,
    data: s.values,
    borderColor: tokens.value[s.token],
    backgroundColor: tokens.value[s.token],
    borderWidth: 2,
    borderDash: s.dashed ? [5, 4] : [],
    pointRadius: s.dashed || props.labels.length > 20 ? 0 : 3,
    pointHoverRadius: 5,
    pointBorderColor: tokens.value.surface,
    pointBorderWidth: 1.5,
    tension: 0,
  })),
}))
const options = computed<ChartOptions<'line'>>(() => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 250 },
  interaction: { mode: 'index', intersect: false },
  plugins: {
    tooltip: {
      backgroundColor: tokens.value.elevated,
      titleColor: tokens.value.foreground,
      bodyColor: tokens.value.foreground,
      borderColor: tokens.value.border,
      borderWidth: 1,
      boxPadding: 4,
    },
  },
  scales: {
    x: {
      grid: { display: false },
      border: { color: tokens.value.border },
      ticks: { color: tokens.value['muted-foreground'], maxRotation: 0, autoSkipPadding: 12 },
    },
    y: {
      beginAtZero: true,
      grid: { color: tokens.value.border },
      border: { display: false },
      ticks: { color: tokens.value['muted-foreground'], precision: 0, maxTicksLimit: 5 },
    },
  },
}))
</script>

<template>
  <figure ref="root">
    <figcaption class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
      <span v-for="s in series" :key="s.name" class="flex items-center gap-1.5"
        ><span
          class="w-3.5 border-t-2"
          :class="s.dashed && 'border-dashed'"
          :style="{ borderColor: `var(--${s.token})` }"
        />{{ s.name }}</span
      >
      <button type="button" class="ml-auto text-primary hover:underline" :aria-expanded="table" @click="table = !table">
        {{ table ? t('Show chart') : t('Show data') }}
      </button>
    </figcaption>
    <div v-show="!table" class="mt-2 h-52">
      <Line :data="data" :options="options" :aria-label="summary" role="img" />
    </div>
    <div v-if="table" class="mt-2 h-52 overflow-auto">
      <table class="w-full text-left text-xs tabular-nums">
        <caption class="sr-only">
          {{
            summary
          }}
        </caption>
        <thead class="text-subtle">
          <tr>
            <th class="py-1 font-medium">{{ unit }}</th>
            <th v-for="s in series" :key="s.name" class="text-right font-medium">{{ s.name }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(label, i) in labels" :key="label" class="border-t">
            <th class="py-1 font-normal">{{ label }}</th>
            <td v-for="s in series" :key="s.name" class="text-right">{{ s.values[i] ?? '–' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </figure>
</template>
