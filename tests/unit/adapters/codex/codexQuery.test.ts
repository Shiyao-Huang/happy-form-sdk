import { describe, it, expect } from 'vitest'
import { buildCodexArgs } from '@/adapters/codex/CodexQuery'

describe('CodexQuery', () => {
  describe('buildCodexArgs', () => {
    it('builds minimal args without resume', () => {
      const args = buildCodexArgs({ prompt: 'hello', cwd: '/tmp' })
      expect(args).toContain('exec')
      expect(args).toContain('--json')
      expect(args).toContain('--cd')
      expect(args).toContain('/tmp')
      expect(args).toContain('hello')
    })

    it('builds resume args', () => {
      const args = buildCodexArgs({ prompt: 'next', cwd: '/tmp', resume: 'session-123' })
      expect(args).toContain('exec')
      expect(args).toContain('resume')
      expect(args).toContain('session-123')
      expect(args).toContain('--json')
    })

    it('includes model when specified', () => {
      const args = buildCodexArgs({ prompt: 'test', cwd: '/tmp', model: 'o3-mini' })
      expect(args).toContain('--model')
      expect(args).toContain('o3-mini')
    })

    it('includes bypass flags for yolo mode', () => {
      const args = buildCodexArgs({ prompt: 'test', cwd: '/tmp', permissionMode: 'yolo' })
      expect(args).toContain('--dangerously-bypass-approvals-and-sandbox')
      expect(args).not.toContain('--ask-for-approval')
    })

    it('includes approval and sandbox flags for default mode', () => {
      const args = buildCodexArgs({ prompt: 'test', cwd: '/tmp', permissionMode: 'default' })
      expect(args).toContain('--ask-for-approval')
      expect(args).toContain('--sandbox')
      expect(args).not.toContain('--dangerously-bypass-approvals-and-sandbox')
    })

    it('includes approval and sandbox flags for plan mode', () => {
      const args = buildCodexArgs({ prompt: 'test', cwd: '/tmp', permissionMode: 'plan' })
      expect(args).toContain('--ask-for-approval')
      expect(args).toContain('on-request')
      expect(args).toContain('workspace-write')
    })

    it('trims prompt', () => {
      const args = buildCodexArgs({ prompt: '  hello  ', cwd: '/tmp' })
      expect(args).toContain('hello')
    })

    it('rejects fallbackModel', () => {
      expect(() => buildCodexArgs({
        prompt: 'test',
        cwd: '/tmp',
        fallbackModel: 'o3-mini',
      } as any)).toThrow('fallbackModel is forbidden')
    })
  })
})
