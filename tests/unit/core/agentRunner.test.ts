import { describe, it, expect, vi } from 'vitest'
import { createRunner } from '@/core/AgentRunner'
import { createProviderConfig } from '@/config/ProviderConfig'
import type { AgentProvider, RunOptions } from '@/core/types'
import { TestProcessRunner } from '../adapters/processTestDouble'

describe('AgentRunner', () => {
  const config = createProviderConfig({
    defaultProvider: 'claude',
    switchRules: [
      { condition: 'model-name', provider: 'codex', pattern: 'o3-*' },
    ],
  })

  describe('createRunner', () => {
    it('creates a runner with default config', () => {
      const runner = createRunner(config)
      expect(runner.getCurrentProvider()).toBe('claude')
    })

    it('creates a runner with custom default provider', () => {
      const codexConfig = createProviderConfig({ defaultProvider: 'codex' })
      const runner = createRunner(codexConfig)
      expect(runner.getCurrentProvider()).toBe('codex')
    })
  })

  describe('switchProvider', () => {
    it('switches provider at runtime', () => {
      const runner = createRunner(config)
      expect(runner.getCurrentProvider()).toBe('claude')
      runner.switchProvider('codex')
      expect(runner.getCurrentProvider()).toBe('codex')
    })

    it('can switch back and forth', () => {
      const runner = createRunner(config)
      runner.switchProvider('codex')
      expect(runner.getCurrentProvider()).toBe('codex')
      runner.switchProvider('claude')
      expect(runner.getCurrentProvider()).toBe('claude')
    })
  })

  describe('run', () => {
    it('returns an async iterable', () => {
      const runner = createRunner(config)
      const result = runner.run('hello', { cwd: '/tmp' })
      expect(typeof result[Symbol.asyncIterator]).toBe('function')
    })

    it('uses resolved provider based on model', () => {
      const runner = createRunner(config)
      // o3-mini should route to codex
      const provider = runner.resolveProviderForOptions({ model: 'o3-mini' })
      expect(provider).toBe('codex')
    })

    it('uses explicit provider override', () => {
      const runner = createRunner(config)
      const provider = runner.resolveProviderForOptions({ provider: 'codex', model: 'claude-sonnet-4-6' })
      expect(provider).toBe('codex')
    })

    it('opens a real backend session through the runner and exposes lifecycle controls', async () => {
      const processRunner = new TestProcessRunner()
      const runner = createRunner(createProviderConfig({
        defaultProvider: 'claude',
        providers: { claude: { processRunner, startupTimeoutMs: 100 } },
      }))

      const stream = runner.run('hello', { cwd: '/tmp' })
      const first = stream.next()
      processRunner.lastCall.process.stdout.write('{"session_id":"runner-session-1"}\n')

      await expect(first).resolves.toEqual({
        done: false,
        value: { type: 'session_start', sessionId: 'runner-session-1' },
      })

      // Consume the result yield
      const second = await stream.next()
      expect(second).toEqual({
        done: false,
        value: { type: 'result', sessionId: 'runner-session-1', subtype: 'success' },
      })

      // Close the generator to mark all lines as covered
      await stream.return()

      expect(runner.getSessionStatus('runner-session-1')).toEqual(expect.objectContaining({
        state: 'active',
        provider: 'claude',
      }))

      await runner.archiveSession('runner-session-1', 'finished')
      expect(runner.getSessionStatus('runner-session-1')).toEqual(expect.objectContaining({
        state: 'archived',
        archiveReason: 'finished',
      }))
    })

    it('resumes a session through the runner', async () => {
      const processRunner = new TestProcessRunner()
      const runner = createRunner(createProviderConfig({
        defaultProvider: 'claude',
        providers: { claude: { processRunner, startupTimeoutMs: 100 } },
      }))

      const stream = runner.run('hello', { cwd: '/tmp' })
      const first = stream.next()
      processRunner.lastCall.process.stdout.write('{"session_id":"runner-resume-1"}\n')
      await first

      const resumed = runner.resume('runner-resume-1', 'next', { cwd: '/tmp' })
      const resumeFirst = resumed.next()
      expect(processRunner.lastCall.args).toContain('--resume')
      expect(processRunner.lastCall.args).toContain('runner-resume-1')
      processRunner.lastCall.process.stdout.write('{"session_id":"runner-resume-1"}\n')

      await expect(resumeFirst).resolves.toEqual({
        done: false,
        value: { type: 'session_resume', sessionId: 'runner-resume-1' },
      })

      // Consume the result yield
      const resumeSecond = await resumed.next()
      expect(resumeSecond).toEqual({
        done: false,
        value: { type: 'result', sessionId: 'runner-resume-1', subtype: 'success' },
      })

      // Close the generator
      await resumed.return()
    })
  })

  describe('close', () => {
    it('disposes all backends', async () => {
      const processRunner = new TestProcessRunner()
      const runner = createRunner(createProviderConfig({
        defaultProvider: 'claude',
        providers: { claude: { processRunner, startupTimeoutMs: 100 } },
      }))

      // Create an active session so the backend has state to dispose
      const stream = runner.run('hello', { cwd: '/tmp' })
      const first = stream.next()
      processRunner.lastCall.process.stdout.write('{"session_id":"close-backend-1"}\n')
      await first

      await runner.close()
      expect(runner.isClosed()).toBe(true)
    })

    it('throws on run after close', () => {
      const runner = createRunner(config)
      runner.close()
      expect(() => runner.run('hello', { cwd: '/tmp' })).toThrow('closed')
    })
  })

  describe('run with switched provider', () => {
    it('uses switched provider when no explicit override', async () => {
      const processRunner = new TestProcessRunner()
      const runner = createRunner(createProviderConfig({
        defaultProvider: 'claude',
        providers: {
          claude: { processRunner, startupTimeoutMs: 100 },
          codex: { processRunner, startupTimeoutMs: 100 },
        },
      }))
      runner.switchProvider('codex')

      const stream = runner.run('hello', { cwd: '/tmp' })
      const first = stream.next()
      // Should spawn codex because provider was switched
      expect(processRunner.lastCall.command).toBe('codex')
      processRunner.lastCall.process.stdout.write('{"session_id":"switched-1"}\n')
      await first
      // Consume result yield
      await stream.next()
    })
  })

  describe('resume', () => {
    it('throws on resume after close', async () => {
      const runner = createRunner(config)
      await runner.close()
      expect(() => runner.resume('s1', 'hello', { cwd: '/tmp' })).toThrow('closed')
    })

    it('uses explicit provider for resume when session is on that backend', async () => {
      const processRunner = new TestProcessRunner()
      const runner = createRunner(createProviderConfig({
        defaultProvider: 'claude',
        providers: { claude: { processRunner, startupTimeoutMs: 100 } },
      }))

      // Start with claude
      const stream = runner.run('hello', { cwd: '/tmp' })
      const first = stream.next()
      processRunner.lastCall.process.stdout.write('{"session_id":"resume-prov-1"}\n')
      await first
      await stream.next() // consume result yield

      // Resume with explicit provider
      const resumed = runner.resume('resume-prov-1', 'next', { cwd: '/tmp', provider: 'claude' })
      const resumeFirst = resumed.next()
      expect(processRunner.lastCall.args).toContain('--resume')
      processRunner.lastCall.process.stdout.write('{"session_id":"resume-prov-1"}\n')
      await resumeFirst
      await resumed.next() // consume result yield
    })
  })

  describe('cancelSession', () => {
    it('cancels a session through the runner', async () => {
      const processRunner = new TestProcessRunner()
      const runner = createRunner(createProviderConfig({
        defaultProvider: 'claude',
        providers: { claude: { processRunner, startupTimeoutMs: 100 } },
      }))

      const stream = runner.run('hello', { cwd: '/tmp' })
      const first = stream.next()
      processRunner.lastCall.process.stdout.write('{"session_id":"cancel-1"}\n')
      await first

      await runner.cancelSession('cancel-1')
      expect(runner.getSessionStatus('cancel-1')).toEqual(expect.objectContaining({ state: 'closed' }))
    })
  })

  describe('closeSession', () => {
    it('closes a session through the runner', async () => {
      const processRunner = new TestProcessRunner()
      const runner = createRunner(createProviderConfig({
        defaultProvider: 'claude',
        providers: { claude: { processRunner, startupTimeoutMs: 100 } },
      }))

      const stream = runner.run('hello', { cwd: '/tmp' })
      const first = stream.next()
      processRunner.lastCall.process.stdout.write('{"session_id":"close-1"}\n')
      await first

      await runner.closeSession('close-1')
      expect(runner.getSessionStatus('close-1')).toEqual(expect.objectContaining({ state: 'closed' }))
    })
  })

  describe('archiveSession', () => {
    it('archives a session through the runner', async () => {
      const processRunner = new TestProcessRunner()
      const runner = createRunner(createProviderConfig({
        defaultProvider: 'claude',
        providers: { claude: { processRunner, startupTimeoutMs: 100 } },
      }))

      const stream = runner.run('hello', { cwd: '/tmp' })
      const first = stream.next()
      processRunner.lastCall.process.stdout.write('{"session_id":"archive-runner-1"}\n')
      await first

      await runner.archiveSession('archive-runner-1', 'done')
      expect(runner.getSessionStatus('archive-runner-1')).toEqual(expect.objectContaining({
        state: 'archived',
        archiveReason: 'done',
      }))
    })
  })

  describe('getSessionStatus', () => {
    it('returns null for unknown session', () => {
      const runner = createRunner(config)
      expect(runner.getSessionStatus('unknown')).toBeNull()
    })

    it('finds session across backends without explicit provider', async () => {
      const processRunner = new TestProcessRunner()
      const runner = createRunner(createProviderConfig({
        defaultProvider: 'claude',
        providers: { claude: { processRunner, startupTimeoutMs: 100 } },
      }))

      const stream = runner.run('hello', { cwd: '/tmp' })
      const first = stream.next()
      processRunner.lastCall.process.stdout.write('{"session_id":"status-1"}\n')
      await first

      // No provider specified, should still find the session
      const status = runner.getSessionStatus('status-1')
      expect(status).toEqual(expect.objectContaining({ sessionId: 'status-1', state: 'active' }))
    })

    it('returns null when querying with wrong provider', async () => {
      const processRunner = new TestProcessRunner()
      const runner = createRunner(createProviderConfig({
        defaultProvider: 'claude',
        providers: {
          claude: { processRunner, startupTimeoutMs: 100 },
          codex: { processRunner, startupTimeoutMs: 100 },
        },
      }))

      const stream = runner.run('hello', { cwd: '/tmp' })
      const first = stream.next()
      processRunner.lastCall.process.stdout.write('{"session_id":"cross-1"}\n')
      await first

      // Session was on claude backend, ask codex -> null
      expect(runner.getSessionStatus('cross-1', 'codex')).toBeNull()
    })
  })

  describe('isClosed', () => {
    it('returns false before close', () => {
      const runner = createRunner(config)
      expect(runner.isClosed()).toBe(false)
    })
  })

  describe('findBackendForSession fallback', () => {
    it('falls back to current provider when session not found in any backend', async () => {
      const processRunner = new TestProcessRunner()
      const runner = createRunner(createProviderConfig({
        defaultProvider: 'claude',
        providers: { claude: { processRunner, startupTimeoutMs: 100 } },
      }))

      // cancelSession without provider for unknown session triggers the fallback
      // It creates a backend, then closeProcessSession throws because session doesn't exist
      await expect(runner.cancelSession('unknown-no-provider')).rejects.toThrow()
    })
  })
})
