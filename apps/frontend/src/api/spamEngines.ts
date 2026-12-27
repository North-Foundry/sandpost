import type { SpamEngineDetails, SpamEngineSettings, SpamEngineVersion } from './contracts'

/**
 * Rust description of an engine and its state.
 */
export interface WireSpamEngineDetails extends Omit<SpamEngineDetails, 'defaultRules' | 'defaultRulesOptional'> {
  default_rules: boolean,
  default_rules_optional: boolean
}

/**
 * Rust body that changes an engine; a null version keeps the current one.
 */
export interface WireSpamEngineSettings {
  enabled: boolean,
  default_rules: boolean,
  version: string | null
}

/**
 * Convert an engine to the camel-case frontend contract.
 */
export function normalizeSpamEngine({ default_rules, default_rules_optional, ...engine }: WireSpamEngineDetails): SpamEngineDetails {
  return { ...engine, defaultRules: default_rules, defaultRulesOptional: default_rules_optional }
}

/**
 * Convert the choices about an engine to the body Rust accepts.
 */
export function spamEngineSettingsWire({ enabled, defaultRules, version }: SpamEngineSettings): WireSpamEngineSettings {
  return { enabled, default_rules: defaultRules, version: version ?? null }
}

/**
 * Name an engine with its version, when it has one.
 */
export function engineLabel({ name, version }: { name: string, version: string | null }): string {
  return version ? `${name} ${version}` : name
}

/**
 * Report whether the version in use has a newer package.
 */
export function hasUpdate({ version, versions }: SpamEngineDetails): boolean {
  return versions.some((candidate) => candidate.version === version && candidate.available !== null)
}

/**
 * Report whether a version of an engine is being installed now.
 */
export function isInstalling({ versions }: Pick<SpamEngineDetails, 'versions'>): boolean {
  return versions.some(({ installation }: SpamEngineVersion) => installation !== null && installation.stage !== 'failed')
}
