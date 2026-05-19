import { z } from 'zod'
import type { AgentProvider } from '@/core/types'
import type { ProcessRunner } from '@/core/AgentProcess'

/** Provider-specific configuration */
export interface ClaudeProviderSettings {
  executable?: string
  jsRuntime?: 'node' | 'bun'
  processRunner?: ProcessRunner
  startupTimeoutMs?: number
}

export interface CodexProviderSettings {
  command?: string
  mcpCommand?: string
  processRunner?: ProcessRunner
  startupTimeoutMs?: number
}

export interface ProviderSettings {
  claude?: ClaudeProviderSettings
  codex?: CodexProviderSettings
}

/** Dynamic switch rule for automatic provider routing */
export interface ProviderSwitchRule {
  condition: 'model-name' | 'permission-mode' | 'manual'
  provider: AgentProvider
  pattern?: string
}

/** Full provider configuration */
export interface ProviderConfig {
  defaultProvider: AgentProvider
  providers: ProviderSettings
  switchRules: readonly ProviderSwitchRule[]
}

/** Validate provider value */
const ValidProvider = z.enum(['claude', 'codex'])

/**
 * Create a validated ProviderConfig.
 * Throws on invalid defaultProvider.
 */
export function createProviderConfig(input: {
  defaultProvider: AgentProvider
  providers?: ProviderSettings
  switchRules?: ProviderSwitchRule[]
}): ProviderConfig {
  ValidProvider.parse(input.defaultProvider)

  return Object.freeze({
    defaultProvider: input.defaultProvider,
    providers: Object.freeze(input.providers ?? {}),
    switchRules: Object.freeze(input.switchRules ?? []),
  })
}

/**
 * Resolve which provider to use based on config rules and runtime context.
 *
 * Priority:
 * 1. Manual provider override (explicit `provider` field)
 * 2. Model-name pattern matching via switchRules
 * 3. Default provider from config
 */
export function resolveProvider(
  config: ProviderConfig,
  context?: { provider?: AgentProvider; model?: string },
): AgentProvider {
  if (context?.provider) {
    return context.provider
  }

  if (context?.model) {
    for (const rule of config.switchRules) {
      if (rule.condition === 'model-name' && rule.pattern) {
        const regex = globToRegex(rule.pattern)
        if (regex.test(context.model)) {
          return rule.provider
        }
      }
    }
  }

  return config.defaultProvider
}

/** Convert a simple glob pattern (e.g. "o3-*") to a RegExp */
function globToRegex(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.')
  return new RegExp(`^${escaped}$`)
}
