import { describe, it, expect } from 'vitest'
import { buildClaudeArgs, type ClaudeSpawnOptions } from '@/adapters/claude/ClaudeQuery'

describe('ClaudeQuery', () => {
  describe('buildClaudeArgs', () => {
    it('builds minimal args with prompt', () => {
      const opts: ClaudeSpawnOptions = {
        prompt: 'hello',
        cwd: '/tmp',
      }
      const args = buildClaudeArgs(opts)
      expect(args).toContain('--output-format')
      expect(args).toContain('stream-json')
      expect(args).toContain('--print')
      expect(args).toContain('hello')
    })

    it('includes model when specified', () => {
      const args = buildClaudeArgs({ prompt: 'test', cwd: '/tmp', model: 'claude-sonnet-4-6' })
      expect(args).toContain('--model')
      expect(args).toContain('claude-sonnet-4-6')
    })

    it('includes permission mode', () => {
      const args = buildClaudeArgs({ prompt: 'test', cwd: '/tmp', permissionMode: 'bypassPermissions' })
      expect(args).toContain('--permission-mode')
      expect(args).toContain('bypassPermissions')
    })

    it('includes system prompts', () => {
      const args = buildClaudeArgs({
        prompt: 'test',
        cwd: '/tmp',
        customSystemPrompt: 'Be helpful',
        appendSystemPrompt: 'Be concise',
      })
      expect(args).toContain('--system-prompt')
      expect(args).toContain('Be helpful')
      expect(args).toContain('--append-system-prompt')
      expect(args).toContain('Be concise')
    })

    it('includes allowed/disallowed tools', () => {
      const args = buildClaudeArgs({
        prompt: 'test',
        cwd: '/tmp',
        allowedTools: ['Read', 'Edit'],
        disallowedTools: ['Bash'],
      })
      expect(args).toContain('--allowedTools')
      expect(args).toContain('Read,Edit')
      expect(args).toContain('--disallowedTools')
      expect(args).toContain('Bash')
    })

    it('includes resume flag', () => {
      const args = buildClaudeArgs({ prompt: 'test', cwd: '/tmp', resume: 'session-123' })
      expect(args).toContain('--resume')
      expect(args).toContain('session-123')
    })

    it('includes continue flag', () => {
      const args = buildClaudeArgs({ prompt: 'test', cwd: '/tmp', continue: true })
      expect(args).toContain('--continue')
    })

    it('includes mcp config', () => {
      const mcpServers = { myServer: { command: 'node', type: 'stdio' as const } }
      const args = buildClaudeArgs({ prompt: 'test', cwd: '/tmp', mcpServers })
      expect(args).toContain('--mcp-config')
    })

    it('uses stream-json input for non-string prompts', () => {
      const args = buildClaudeArgs({ prompt: 'test', cwd: '/tmp', streamInput: true })
      expect(args).toContain('--input-format')
      expect(args).toContain('stream-json')
      expect(args).not.toContain('--print')
    })

    it('includes maxTurns when specified', () => {
      const args = buildClaudeArgs({ prompt: 'test', cwd: '/tmp', maxTurns: 5 })
      expect(args).toContain('--max-turns')
      expect(args).toContain('5')
    })

    it('includes settingsPath when specified', () => {
      const args = buildClaudeArgs({ prompt: 'test', cwd: '/tmp', settingsPath: '/my/settings.json' })
      expect(args).toContain('--settings')
      expect(args).toContain('/my/settings.json')
    })

    it('omits mcpServers when empty object', () => {
      const args = buildClaudeArgs({ prompt: 'test', cwd: '/tmp', mcpServers: {} })
      expect(args).not.toContain('--mcp-config')
    })

    it('omits allowedTools when empty array', () => {
      const args = buildClaudeArgs({ prompt: 'test', cwd: '/tmp', allowedTools: [] })
      expect(args).not.toContain('--allowedTools')
    })

    it('omits disallowedTools when empty array', () => {
      const args = buildClaudeArgs({ prompt: 'test', cwd: '/tmp', disallowedTools: [] })
      expect(args).not.toContain('--disallowedTools')
    })

    it('trims prompt when using --print', () => {
      const args = buildClaudeArgs({ prompt: '  hello world  ', cwd: '/tmp' })
      expect(args).toContain('hello world')
      expect(args).not.toContain('  hello world  ')
    })

    it('rejects fallback model because it hides real backend failures', () => {
      expect(() => buildClaudeArgs({
        prompt: 'test',
        cwd: '/tmp',
        model: 'claude-sonnet-4-6',
        fallbackModel: 'claude-haiku-4-5',
      } as any)).toThrow('fallbackModel is forbidden')
    })
  })
})
