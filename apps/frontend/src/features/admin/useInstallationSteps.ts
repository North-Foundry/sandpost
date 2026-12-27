import { computed, onScopeDispose, ref, watch, type ComputedRef, type Ref } from 'vue'
import type { SpamEngineVersion, SpamEngineInstallation } from '@/api/contracts'

/**
 * Steps of an installation in the order people see them; `ready` closes it.
 */
export const INSTALLATION_STEPS = ['downloading', 'extracting', 'starting'] as const

/**
 * A step on screen.
 */
export type InstallationStep = typeof INSTALLATION_STEPS[number] | 'ready'

/**
 * Reason why an installation failed.
 */
export type InstallationFailure = Extract<SpamEngineInstallation, { stage: 'failed' }>['reason']

/**
 * Shortest time a step stays on screen, and how long the finished bar does, in milliseconds. Extracting
 * takes less than a glance, and steps that flash by look like a fault.
 */
const STEP_TIME = 500
const READY_TIME = 1000

/**
 * How full the one bar is when each step begins; the download fills it up to the next.
 */
const STEP_START: Record<InstallationStep, number> = { downloading: 0, extracting: 70, starting: 85, ready: 100 }

/**
 * The step in which each failure happens.
 */
const FAILED_STEP: Record<InstallationFailure, InstallationStep> = {
  download: 'downloading', integrity: 'downloading', package: 'extracting', write: 'extracting', start: 'starting'
}

/**
 * An installation as it is shown, a little behind the real one when that is too quick to follow.
 */
export interface InstallationSteps {
  /**
   * Whether there is something to show: progress, its end or a failure.
   */
  open: Ref<boolean>,
  step: Ref<InstallationStep>,
  failure: ComputedRef<InstallationFailure | null>,

  /**
   * How full the bar is, from 0 to 100.
   */
  percentage: ComputedRef<number>,

  /**
   * Whether the steps are still going.
   */
  busy: ComputedRef<boolean>,

  /**
   * The version to show: as it was before the installation until the steps have ended.
   */
  shown: ComputedRef<SpamEngineVersion | null>
}

/**
 * Follow the installation of a version one step at a time, without skipping any.
 */
export function useInstallationSteps(version: Ref<SpamEngineVersion | null>): InstallationSteps {
  const open = ref(false)
  const step = ref<InstallationStep>('downloading')
  const goal = ref<InstallationStep>('downloading')
  const goalFailure = ref<InstallationFailure | null>(null)
  const before = ref<SpamEngineVersion | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined

  const failure = computed(() => step.value === goal.value ? goalFailure.value : null)
  const busy = computed(() => open.value && step.value !== 'ready' && failure.value === null)
  const shown = computed(() => busy.value && before.value ? before.value : version.value)
  const percentage = computed(() => {
    const installation = version.value?.installation
    if (step.value !== 'downloading') return STEP_START[step.value]
    if (goal.value !== 'downloading') return STEP_START.extracting
    return installation?.stage === 'downloading' && installation.total > 0
      ? installation.received / installation.total * STEP_START.extracting
      : 0
  })

  /**
   * Move to the next step when the current one has been visible long enough, and close after the last.
   * A wait already running goes on, however often the version is read meanwhile.
   */
  function advance(): void {
    if (timer !== undefined) return
    if (step.value === 'ready') {
      timer = setTimeout(() => {
        timer = undefined
        open.value = false
      }, READY_TIME)
    }
    else if (step.value !== goal.value) {
      timer = setTimeout(() => {
        timer = undefined
        step.value = INSTALLATION_STEPS[INSTALLATION_STEPS.indexOf(step.value as typeof INSTALLATION_STEPS[number]) + 1] ?? 'ready'
        advance()
      }, STEP_TIME)
    }
  }

  /**
   * Show the installation from the supplied step.
   */
  function begin(first: InstallationStep, previous: SpamEngineVersion | null): void {
    clearTimeout(timer)
    timer = undefined
    before.value = previous
    step.value = first
    open.value = true
  }

  watch(version, (current, previous) => {
    const installation = current?.installation ?? null
    const following = busy.value
    if (!installation) {
      if (following) goal.value = 'ready'
      else if (step.value !== 'ready') open.value = false
    }
    else if (installation.stage === 'failed') {
      goal.value = FAILED_STEP[installation.reason]
      goalFailure.value = installation.reason
      if (!following) begin(goal.value, current)
    }
    else {
      goalFailure.value = null
      goal.value = installation.stage
      // Opened halfway, the page starts from where the installation is; otherwise from the first step.
      if (!following) begin(previous ? 'downloading' : installation.stage, previous ?? current)
    }
    if (open.value) advance()
  })

  onScopeDispose(() => clearTimeout(timer))

  return { open, step, failure, percentage, busy, shown }
}
