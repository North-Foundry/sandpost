import { computed, onScopeDispose, ref, watch, type ComputedRef, type Ref } from 'vue'
import type { SandpostAdminClient } from '@/api/contracts'
import type { LogEntry, LogFile, LogHour, LogLevel, LogSource } from '@/api/logs'

/**
 * How long typing must pause before a search starts, in milliseconds.
 */
const SEARCH_DELAY = 300

/**
 * Which levels a choice of the filter includes.
 */
export const LEVEL_CHOICES = {
  all: undefined,
  information: ['error', 'warn', 'info'],
  warnings: ['error', 'warn'],
  errors: ['error']
} as const satisfies Record<string, readonly LogLevel[] | undefined>
export type LevelChoice = keyof typeof LEVEL_CHOICES

/**
 * The log page's choices and what they show.
 */
export interface Logs {
  enabled: Ref<boolean>,
  files: Ref<LogFile[]>,

  /**
   * Days that have logs, newest first.
   */
  dates: ComputedRef<string[]>,

  /**
   * Hours of the chosen day that have logs, newest first.
   */
  hours: ComputedRef<number[]>,
  date: Ref<string>,
  hour: Ref<number>,

  /**
   * The chosen hour; absent when there are no logs.
   */
  current: ComputedRef<LogHour | null>,
  source: Ref<LogSource | ''>,
  levels: Ref<LevelChoice>,
  text: Ref<string>,
  entries: Ref<LogEntry[]>,
  hasOlder: ComputedRef<boolean>,
  loading: Ref<boolean>,
  loadingOlder: Ref<boolean>,
  failure: Ref<unknown>,

  /**
   * Read the list of files and the entries again.
   */
  refresh: () => Promise<void>,
  loadOlder: () => Promise<void>
}

/**
 * Follow the choices of the log page, ignoring answers that a later choice has overtaken.
 */
export function useLogs(client: Pick<SandpostAdminClient['logs'], 'overview' | 'entries'>): Logs {
  const enabled = ref(true)
  const files = ref<LogFile[]>([])
  const date = ref('')
  const hour = ref(0)
  const source = ref<LogSource | ''>('')
  const levels = ref<LevelChoice>('all')
  const text = ref('')
  const entries = ref<LogEntry[]>([])
  const older = ref<number | null>(null)
  const loading = ref(true)
  const loadingOlder = ref(false)
  const failure = ref<unknown>(null)
  let request = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  const dates = computed(() => [...new Set(files.value.map((file) => file.date))])
  const hours = computed(() => [...new Set(files.value.filter((file) => file.date === date.value).map((file) => file.hour))])
  const current = computed(() => hours.value.includes(hour.value) ? { date: date.value, hour: hour.value } : null)

  /**
   * Ask for a page with the current choices.
   */
  const read = (chosen: LogHour, before?: number) => client.entries({
    ...chosen, source: source.value || undefined, levels: LEVEL_CHOICES[levels.value]?.slice(), text: text.value.trim() || undefined, before
  })

  /**
   * Read the newest entries of the chosen hour.
   */
  async function load(): Promise<void> {
    clearTimeout(timer)
    const mine = ++request
    const chosen = current.value
    loading.value = true
    try {
      const page = chosen ? await read(chosen) : { entries: [], older: null }
      if (mine !== request) return
      entries.value = page.entries
      older.value = page.older
      failure.value = null
    }
    catch (error) {
      if (mine !== request) return
      failure.value = error
    }
    loading.value = false
  }

  /**
   * Read the list of files, keeping the chosen hour while it exists, then the entries.
   */
  async function refresh(): Promise<void> {
    const mine = ++request
    loading.value = true
    try {
      const overview = await client.overview()
      if (mine !== request) return
      enabled.value = overview.enabled
      files.value = overview.files
      if (!current.value && overview.files[0]) ({ date: date.value, hour: hour.value } = overview.files[0])
    }
    catch (error) {
      if (mine !== request) return
      failure.value = error
      loading.value = false
      return
    }
    await load()
  }

  /**
   * Append the page before the entries on screen.
   */
  async function loadOlder(): Promise<void> {
    if (older.value === null || loadingOlder.value || !current.value) return
    const mine = request
    loadingOlder.value = true
    try {
      const page = await read(current.value, older.value)
      if (mine !== request) return
      entries.value = [...entries.value, ...page.entries]
      older.value = page.older
    }
    catch (error) {
      if (mine === request) failure.value = error
    }
    finally {
      loadingOlder.value = false
    }
  }

  // Another day starts from its newest hour.
  watch(date, () => { if (!hours.value.includes(hour.value)) hour.value = hours.value[0] ?? 0 }, { flush: 'sync' })
  watch([date, hour, source, levels], () => { if (files.value.length) void load() })
  watch(text, () => {
    clearTimeout(timer)
    timer = setTimeout(() => void load(), SEARCH_DELAY)
  })
  onScopeDispose(() => { request += 1; clearTimeout(timer) })

  return {
    enabled, files, dates, hours, date, hour, current, source, levels, text, entries,
    hasOlder: computed(() => older.value !== null), loading, loadingOlder, failure, refresh, loadOlder
  }
}
