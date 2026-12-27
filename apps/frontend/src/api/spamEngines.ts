import type { SpamEngineDetails, SpamEngineSettings } from './contracts'

/**
 * Rust description of a packaged engine version.
 */
interface WireSpamEnginePackage {
  version: string,
  revision: number,
  size: number | null
}

/**
 * Rust description of an engine and its state.
 */
export interface WireSpamEngineDetails {
  id: string,
  name: string,
  homepage: string,
  license: string,
  available: WireSpamEnginePackage | null,
  installed: WireSpamEnginePackage | null,
  enabled: boolean,
  default_rules: boolean,
  default_rules_optional: boolean,
  rules: { directory: string, files: string[] } | null,
  installation: SpamEngineDetails['installation']
}

/**
 * Rust body that changes an installed engine.
 */
export interface WireSpamEngineSettings {
  enabled: boolean,
  default_rules: boolean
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
export function spamEngineSettingsWire({ enabled, defaultRules }: SpamEngineSettings): WireSpamEngineSettings {
  return { enabled, default_rules: defaultRules }
}

/**
 * Report whether an installed engine has a newer package.
 */
export function hasUpdate({ installed, available }: SpamEngineDetails): boolean {
  return installed !== null && available !== null
}

/**
 * Report whether an engine is being installed now.
 */
export function isInstalling({ installation }: SpamEngineDetails): boolean {
  return installation !== null && installation.stage !== 'failed'
}
