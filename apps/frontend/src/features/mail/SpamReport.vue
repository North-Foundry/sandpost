<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed } from 'vue'
import { CircleCheckIcon, CircleXIcon, TriangleAlertIcon } from '@lucide/vue'
import type { SpamEngine, SpamReport } from '@/api/contracts'
import { cn } from '@/lib/utils'
import { findingEffect, findingsByWeight, formatFindingScore, formatScore, scoreGauge, spamLevel } from './spamReport'

const props = defineProps<{ engine: SpamEngine, report: SpamReport }>()
const { t, locale } = useI18n()

/**
 * Format a number of the engine's scale in the current language.
 */
function format(value: number): string {
  return formatScore(value, props.report.score?.threshold ?? null, props.engine.score, locale.value)
}

const score = computed(() => props.report.score)
const gauge = computed(() => score.value ? scoreGauge(score.value, props.engine.score.kind) : null)
const direction = computed(() => props.engine.score.spamDirection)

/**
 * Icon, sentence and colours of every level; the sentence carries the meaning on its own.
 */
const LEVELS = {
  clear: { icon: CircleCheckIcon, message: 'mail.spam.verdictNotSpam', text: 'text-success', bar: 'bg-success' },
  near: { icon: TriangleAlertIcon, message: 'mail.spam.verdictNear', text: 'text-warning', bar: 'bg-warning' },
  spam: { icon: CircleXIcon, message: 'mail.spam.verdictSpam', text: 'text-destructive', bar: 'bg-destructive' }
} as const

/**
 * Colours of a finding's weight; its sign says the same.
 */
const EFFECTS = { towards: 'text-destructive', away: 'text-success', none: 'text-muted-foreground' }
const level = computed(() => {
  const name = spamLevel(props.report, direction.value)
  return name && LEVELS[name]
})
const findings = computed(() => findingsByWeight(props.report.findings))
const guide = computed(() => {
  if (!score.value) return ''
  const reading = t(`mail.spam.guide.${direction.value}`)
  if (score.value.threshold === null) return reading
  return `${reading} ${t(`mail.spam.threshold.${direction.value}`, { threshold: format(score.value.threshold), engine: props.engine.name })}`
})
</script>

<template>
  <div class="flex flex-col gap-3 px-4 pb-4">
    <p
      v-if="level"
      class="flex items-center gap-2 text-control font-medium"
      :class="level.text"
    >
      <component
        :is="level.icon"
        class="size-4 shrink-0"
        aria-hidden="true"
      />
      <span>
        {{ t(level.message, { engine: engine.name }) }}
        <span
          v-if="report.engineVerdict?.label"
          class="font-normal text-muted-foreground"
        >({{ report.engineVerdict.label }})</span>
      </span>
    </p>
    <p
      v-if="score"
      class="flex flex-wrap items-baseline gap-x-3"
    >
      <span class="text-title font-semibold tabular-nums">{{ format(score.value) }}</span>
      <span
        v-if="score.threshold !== null"
        class="text-control text-muted-foreground tabular-nums"
      >{{ t('mail.spam.spamThreshold', { threshold: format(score.threshold) }) }}</span>
    </p>
    <div
      v-if="gauge"
      class="flex flex-col gap-1"
      aria-hidden="true"
    >
      <div class="relative h-2 rounded-full bg-muted">
        <!-- The part of the scale where the engine calls a message spam. -->
        <span
          v-if="gauge.threshold !== null"
          class="absolute inset-y-0 rounded-full bg-destructive/20"
          :style="direction === 'higher' ? { left: `${gauge.threshold}%`, right: 0 } : { left: 0, width: `${gauge.threshold}%` }"
        />
        <span
          class="absolute inset-y-0 left-0 rounded-full"
          :class="level?.bar ?? 'bg-foreground/60'"
          :style="{ width: `${gauge.position}%` }"
        />
        <span
          v-if="gauge.threshold !== null"
          class="absolute -inset-y-1 w-0.5 bg-foreground"
          :style="{ left: `${gauge.threshold}%` }"
        />
      </div>
      <div class="relative flex justify-between text-micro text-muted-foreground tabular-nums">
        <span>{{ format(gauge.minimum) }}</span>
        <span
          v-if="gauge.threshold !== null && gauge.threshold > 15 && gauge.threshold < 85"
          class="absolute -translate-x-1/2"
          :style="{ left: `${gauge.threshold}%` }"
        >{{ t('mail.spam.thresholdMark') }}</span>
        <span>{{ format(gauge.maximum) }}</span>
      </div>
    </div>
    <p
      v-if="guide"
      class="text-control text-muted-foreground"
    >
      {{ guide }}
    </p>
  </div>

  <section
    v-if="findings.length"
    class="border-t"
    :aria-label="t('mail.spam.findings')"
  >
    <h4 class="px-4 pt-3 pb-1 text-control font-medium">{{ t('mail.spam.findings') }}</h4>
    <ul class="divide-y">
      <li
        v-for="(finding, index) in findings"
        :key="index"
        class="flex items-baseline gap-3 px-4 py-2 text-control"
      >
        <span :class="cn('w-14 shrink-0 text-right tabular-nums', EFFECTS[findingEffect(finding, direction) ?? 'none'])">{{ finding.score === null ? '' : formatFindingScore(finding.score, locale) }}</span>
        <span class="flex min-w-0 flex-col gap-0.5">
          <span class="font-mono text-micro wrap-anywhere">{{ finding.name }}</span>
          <span
            v-if="finding.description"
            class="text-muted-foreground wrap-anywhere"
          >{{ finding.description }}</span>
        </span>
      </li>
    </ul>
  </section>
</template>
