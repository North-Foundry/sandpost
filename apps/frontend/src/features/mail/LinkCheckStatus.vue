<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, ref } from 'vue'
import { LinkIcon, RotateCwIcon } from '@lucide/vue'
import type { LinkCheckReport, LinkOutcome } from '@/api/contracts'
import { cn } from '@/lib/utils'
import { formatFullDate } from '@/utils/format'
import { Button } from '@north-foundry/web-ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@north-foundry/web-ui/popover'
import { Separator } from '@north-foundry/web-ui/separator'
import { Spinner } from '@north-foundry/web-ui/spinner'
import {
  OUTCOMES_BY_CONCERN,
  TONE_DOTS,
  displayUrl,
  formatRelativeTime,
  outcomeTone,
  problemCount,
  shortStatus,
  sortByConcern,
  summaryParts,
  type LinkTone
} from './linkCheck'

const props = defineProps<{
  report: LinkCheckReport | null,
  running: boolean,
  error: string,
  now: number
}>()
const emit = defineEmits<{
  /**
   * Requests a new check of the message's links.
   */
  (event: 'check'): void,

  /**
   * Requests the Links tab with every link's full result.
   */
  (event: 'details'): void
}>()
const { t, locale } = useI18n()
const open = ref(false)

const hasLinks = computed(() => Boolean(props.report?.urls.length))
const checked = computed(() => props.report?.checkedAt !== null && props.report?.checkedAt !== undefined)

/**
 * The most concerning outcome present, which colors the summary's single status dot.
 */
const worstTone = computed<LinkTone | null>(() => {
  const present = new Set(props.report?.links.map((link) => link.outcome))
  const worst = OUTCOMES_BY_CONCERN.find((outcome) => present.has(outcome))
  return worst ? outcomeTone(worst) : null
})

/**
 * Count labels such as "4 healthy" or "2 server errors", in reading order.
 */
const countLabels = computed(() => props.report
  ? summaryParts(props.report).map(({ outcome, count }) => ({ outcome, label: countLabel(outcome, count) }))
  : [])

const totalLabel = computed(() => props.report
  ? t(props.report.summary.total === 1 ? 'mail.links.total_one' : 'mail.links.total_other', { count: props.report.summary.total })
  : '')

const checkedRelative = computed(() => props.report?.checkedAt
  ? formatRelativeTime(props.report.checkedAt, props.now, locale.value)
  : '')
const checkedAbsolute = computed(() => props.report?.checkedAt ? formatFullDate(props.report.checkedAt * 1000) : '')

const problems = computed(() => props.report ? problemCount(props.report) : 0)

/**
 * The text of the button, for example "7 links · 3 problems". Without problems it names the
 * inconclusive or the healthy links, so the result never depends on the color of the dot alone.
 */
const shortSummary = computed(() => {
  const total = props.report?.summary.total ?? 0
  const result = problems.value
    ? t(problems.value === 1 ? 'mail.links.problems_one' : 'mail.links.problems_other', { count: problems.value })
    : countLabels.value.at(-1)?.label
  return [t(total === 1 ? 'mail.links.short_one' : 'mail.links.short_other', { count: total }), result].filter(Boolean).join(' · ')
})

/**
 * The full summary for screen readers, for example "7 links checked · 4 healthy · 2 broken · 1 failed".
 */
const summary = computed(() => [totalLabel.value, ...countLabels.value.map(({ label }) => label)].join(' · '))

/**
 * Checked links, most concerning first, each with only its color and short status.
 */
const rows = computed(() => sortByConcern(props.report?.links ?? []).map((link) => ({
  link,
  tone: outcomeTone(link.outcome),
  status: shortStatus(link, t)
})))

/**
 * Return the label of one outcome count, choosing the plural form where the language needs one.
 */
function countLabel(outcome: LinkOutcome, count: number): string {
  if (outcome === 'server_error') {
    return t(count === 1 ? 'mail.links.count.server_error_one' : 'mail.links.count.server_error_other', { count })
  }
  return t(`mail.links.count.${outcome}`, { count })
}
</script>

<template>
  <div
    v-if="hasLinks"
    class="flex min-w-0 shrink-0 items-center justify-end gap-1.5"
  >
    <span
      v-if="!checked && props.running"
      class="flex items-center gap-1.5 px-1"
      role="status"
    >
      <Spinner
        size="xs"
        aria-hidden="true"
      />{{ t('mail.links.checking') }}
    </span>
    <template v-else-if="!checked">
      <span
        v-if="props.error"
        class="truncate text-destructive"
        role="alert"
        :title="props.error"
      >{{ props.error }}</span>
      <Button
        variant="ghost"
        size="sm"
        class="shrink-0"
        :title="t('mail.links.checkTitle')"
        @click="emit('check')"
      >
        <LinkIcon />{{ t('mail.links.check') }}
      </Button>
    </template>

    <Popover
      v-else-if="checked && props.report"
      v-model:open="open"
    >
      <PopoverTrigger as-child>
        <Button
          variant="ghost"
          size="sm"
          class="min-w-0 max-w-full"
          :aria-label="`${t('mail.links.summaryLabel')}: ${summary}`"
        >
          <Spinner
            v-if="props.running"
            size="xs"
            aria-hidden="true"
          />
          <span
            v-else-if="worstTone"
            :class="cn('size-1.5 shrink-0 rounded-full', TONE_DOTS[worstTone])"
            aria-hidden="true"
          />
          <span
            class="truncate"
            aria-hidden="true"
          >{{ shortSummary }}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        class="flex w-80 flex-col gap-3"
      >
        <div class="flex flex-col">
          <p class="font-medium">{{ t('mail.links.title') }}</p>
          <p class="text-micro text-muted-foreground">
            <time
              :datetime="new Date(props.report.checkedAt! * 1000).toISOString()"
              :title="checkedAbsolute"
            >{{ t('mail.links.checkedAt', { time: checkedRelative }) }}</time>
          </p>
        </div>
        <p
          v-if="props.error"
          class="text-micro text-destructive"
          role="alert"
        >
          {{ props.error }}
        </p>
        <Separator />
        <ul
          class="flex max-h-64 flex-col gap-2 overflow-y-auto"
          :aria-label="t('mail.links.summaryLabel')"
        >
          <li
            v-for="row in rows"
            :key="row.link.url"
            class="flex items-center gap-2.5"
          >
            <span
              :class="cn('size-1.5 shrink-0 rounded-full', TONE_DOTS[row.tone])"
              aria-hidden="true"
            />
            <span
              class="min-w-0 flex-1 truncate text-micro"
              :title="row.link.url"
            >{{ displayUrl(row.link.url) }}</span>
            <span class="shrink-0 text-micro text-muted-foreground tabular-nums">
              <span class="sr-only">{{ t(`mail.links.outcome.${row.link.outcome}`) }}: </span>{{ row.status }}
            </span>
          </li>
        </ul>
        <Separator />
        <div class="flex flex-wrap justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            :disabled="props.running"
            @click="emit('check')"
          >
            <Spinner
              v-if="props.running"
              aria-hidden="true"
            /><RotateCwIcon v-else />
            {{ props.running ? t('mail.links.checking') : t('mail.links.recheck') }}
          </Button>
          <Button
            variant="outline"
            size="sm"
            @click="open = false; emit('details')"
          >
            {{ t('mail.links.viewDetails') }}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  </div>
</template>
