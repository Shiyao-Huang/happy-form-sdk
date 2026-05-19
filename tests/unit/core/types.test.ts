import { describe, it, expect } from 'vitest'
import {
  AgentProviderSchema,
  PermissionModeSchema,
  RunOptionsSchema,
  McpServerConfigSchema,
} from '@/core/types'
import type { AgentProvider, PermissionMode, RunOptions, McpServerConfig } from '@/core/types'

describe('core/types', () => {
  describe('AgentProvider', () => {
    it('accepts valid provider values', () => {
      expect(AgentProviderSchema.parse('claude')).toBe('claude')
      expect(AgentProviderSchema.parse('codex')).toBe('codex')
    })

    it('rejects invalid provider values', () => {
      expect(() => AgentProviderSchema.parse('gemini')).toThrow()
      expect(() => AgentProviderSchema.parse('')).toThrow()
      expect(() => AgentProviderSchema.parse(123)).toThrow()
    })
  })

  describe('PermissionMode', () => {
    it('accepts all 7 valid modes', () => {
      const modes: PermissionMode[] = [
        'default', 'acceptEdits', 'bypassPermissions', 'plan',
        'read-only', 'safe-yolo', 'yolo',
      ]
      for (const mode of modes) {
        expect(PermissionModeSchema.parse(mode)).toBe(mode)
      }
    })

    it('rejects invalid modes', () => {
      expect(() => PermissionModeSchema.parse('admin')).toThrow()
      expect(() => PermissionModeSchema.parse('')).toThrow()
    })
  })

  describe('RunOptions', () => {
    it('validates minimal options (only cwd required)', () => {
      const result = RunOptionsSchema.parse({ cwd: '/tmp' })
      expect(result.cwd).toBe('/tmp')
      expect(result.provider).toBeUndefined()
    })

    it('validates full options', () => {
      const opts = {
        provider: 'claude' as AgentProvider,
        model: 'claude-sonnet-4-6',
        permissionMode: 'acceptEdits' as PermissionMode,
        cwd: '/project',
        env: { KEY: 'value' },
        allowedTools: ['Read', 'Edit'],
        disallowedTools: ['Bash'],
        customSystemPrompt: 'Be helpful',
        appendSystemPrompt: 'Be concise',
      }
      const result = RunOptionsSchema.parse(opts)
      expect(result.provider).toBe('claude')
      expect(result.model).toBe('claude-sonnet-4-6')
      expect(result.allowedTools).toEqual(['Read', 'Edit'])
    })

    it('rejects fallbackModel because runtime fallback is forbidden', () => {
      expect(() => RunOptionsSchema.parse({
        cwd: '/tmp',
        fallbackModel: 'claude-haiku-4-5',
      })).toThrow()
    })

    it('rejects options without cwd', () => {
      expect(() => RunOptionsSchema.parse({})).toThrow()
    })

    it('rejects invalid provider in options', () => {
      expect(() => RunOptionsSchema.parse({ cwd: '/tmp', provider: 'invalid' })).toThrow()
    })
  })

  describe('McpServerConfig', () => {
    it('validates stdio MCP config', () => {
      const config = {
        command: 'node',
        args: ['server.js'],
        type: 'stdio' as const,
        env: { API_KEY: 'test' },
      }
      const result = McpServerConfigSchema.parse(config)
      expect(result.type).toBe('stdio')
      expect(result.command).toBe('node')
    })

    it('validates HTTP MCP config', () => {
      const config = {
        url: 'http://localhost:3000/mcp',
        type: 'http' as const,
      }
      const result = McpServerConfigSchema.parse(config)
      expect(result.type).toBe('http')
      expect(result.url).toBe('http://localhost:3000/mcp')
    })

    it('rejects invalid type', () => {
      expect(() => McpServerConfigSchema.parse({ type: 'websocket' })).toThrow()
    })

    it('requires type field', () => {
      expect(() => McpServerConfigSchema.parse({ command: 'node' })).toThrow()
    })
  })
})
