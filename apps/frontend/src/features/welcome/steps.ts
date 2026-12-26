import type { LoginStart } from '@/api/desktop'

/**
 * The greeting, then one question at a time.
 */
export const WELCOME_STEPS = ['welcome', 'quit', 'login'] as const
export type WelcomeStep = typeof WELCOME_STEPS[number]

/**
 * The choices about login that make sense: starting in the background needs a server that outlives the app.
 */
export function loginStartsFor(choices: readonly LoginStart[], keepRunning: boolean): LoginStart[] {
  return choices.filter((choice) => keepRunning || choice !== 'background')
}
