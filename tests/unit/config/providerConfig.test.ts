import { describe, it, expect } from 'vitest'
import { createProviderConfig, resolveProvider } from '@/config/ProviderConfig'
import type { ProviderConfig, AgentProvider } from '@/config/ProviderConfig'

describe('config/ProviderConfig', () => {
  describe('createProviderConfig', () => {
    it('creates config with default provider', () => {
      const config = createProviderConfig({ defaultProvider: 'claude' })
      expect(config.defaultProvider).toBe('claude')
      expect(config.providers).toEqual({})
      expect(config.switchRules).toEqual([])
    })

    it('creates config with provider settings', () => {
      const config = createProviderConfig({
        defaultProvider: 'claude',
        providers: {
          claude: { jsRuntime: 'node' },
          codex: { command: 'codex' },
        },
      })
      expect(config.providers.claude?.jsRuntime).toBe('node')
      expect(config.providers.codex?.command).toBe('codex')
    })

    it('creates config with switch rules', () => {
      const config = createProviderConfig({
        defaultProvider: 'claude',
        switchRules: [
          { condition: 'model-name', provider: 'codex', pattern: 'o3-*' },
        ],
      })
      expect(config.switchRules).toHaveLength(1)
      expect(config.switchRules[0].pattern).toBe('o3-*')
    })

    it('throws on invalid default provider', () => {
      expect(() => createProviderConfig({ defaultProvider: 'invalid' as AgentProvider })).toThrow()
    })
  })

  describe('resolveProvider', () => {
    const config = createProviderConfig({
      defaultProvider: 'claude',
      switchRules: [
        { condition: 'model-name', provider: 'codex', pattern: 'o3-*' },
        { condition: 'model-name', provider: 'claude', pattern: 'claude-*' },
      ],
    })

    it('returns default provider when no model specified', () => {
      expect(resolveProvider(config)).toBe('claude')
    })

    it('routes to codex for o3 models', () => {
      expect(resolveProvider(config, { model: 'o3-mini' })).toBe('codex')
    })

    it('routes to claude for claude models', () => {
      expect(resolveProvider(config, { model: 'claude-sonnet-4-6' })).toBe('claude')
    })

    it('returns default when no rule matches', () => {
      expect(resolveProvider(config, { model: 'gemini-pro' })).toBe('claude')
    })

    it('respects manual override', () => {
      expect(resolveProvider(config, { provider: 'codex' })).toBe('codex')
    })

    it('manual override takes precedence over model rules', () => {
      expect(resolveProvider(config, { provider: 'claude', model: 'o3-mini' })).toBe('claude')
    })
  })
})
