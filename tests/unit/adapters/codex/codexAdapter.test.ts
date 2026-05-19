import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CodexAdapter } from '@/adapters/codex/CodexAdapter'
import { TestProcessRunner } from '../processTestDouble'

describe('CodexAdapter', () => {
  let adapter: CodexAdapter
  let processRunner: TestProcessRunner

  beforeEach(() => {
    processRunner = new TestProcessRunner()
    adapter = new CodexAdapter({ processRunner, startupTimeoutMs: 100 })
  })

  it('implements AgentBackend interface', () => {
    expect(typeof adapter.startSession).toBe('function')
    expect(typeof adapter.continueSession).toBe('function')
    expect(typeof adapter.cancel).toBe('function')
    expect(typeof adapter.closeSession).toBe('function')
    expect(typeof adapter.archiveSession).toBe('function')
    expect(typeof adapter.resumeSession).toBe('function')
    expect(typeof adapter.onMessage).toBe('function')
    expect(typeof adapter.respondToPermission).toBe('function')
    expect(typeof adapter.dispose).toBe('function')
  })

  it('starts the real Codex command and returns the backend sessionId', async () => {
    const pending = adapter.startSession('hello', {
      cwd: '/tmp',
      model: 'o3-mini',
      permissionMode: 'yolo',
    })

    expect(processRunner.lastCall.command).toBe('codex')
    expect(processRunner.lastCall.args).toContain('exec')
    expect(processRunner.lastCall.args).toContain('--json')
    expect(processRunner.lastCall.args).toContain('--model')
    expect(processRunner.lastCall.args).toContain('o3-mini')
    expect(processRunner.lastCall.args).toContain('--dangerously-bypass-approvals-and-sandbox')
    processRunner.lastCall.process.stdout.write('{"type":"session.started","session_id":"codex-real-1"}\n')

    const result = await pending
    expect(result.sessionId).toBe('codex-real-1')
  })

  it('rejects when Codex exits without reporting a real sessionId', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stderr.write('not logged in\n')
    processRunner.lastCall.process.exit(1)

    await expect(pending).rejects.toThrow('did not report a real sessionId')
  })

  it('bridges stdout, parsed JSON events, stderr, and exit signals', async () => {
    const handler = vi.fn()
    adapter.onMessage(handler)
    const pending = adapter.startSession('hello', { cwd: '/tmp' })

    processRunner.lastCall.process.stdout.write('{"session_id":"codex-real-2"}\n')
    await pending
    processRunner.lastCall.process.stderr.write('warn\n')
    processRunner.lastCall.process.exit(0)

    expect(handler).toHaveBeenCalledWith(expect.objectContaining({
      type: 'stdout',
      provider: 'codex',
      chunk: expect.stringContaining('session_id'),
    }))
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({
      type: 'agent_event',
      provider: 'codex',
      sessionId: 'codex-real-2',
      event: expect.objectContaining({ session_id: 'codex-real-2' }),
    }))
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({
      type: 'stderr',
      provider: 'codex',
      chunk: 'warn\n',
    }))
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({
      type: 'exit',
      provider: 'codex',
      sessionId: 'codex-real-2',
      code: 0,
    }))
  })

  it('does not accept fallback model configuration', async () => {
    await expect(adapter.startSession('hello', {
      cwd: '/tmp',
      fallbackModel: 'o3-mini',
    } as any)).rejects.toThrow('fallbackModel is forbidden')
    expect(processRunner.calls).toHaveLength(0)
  })

  it('closeSession kills the process and marks the session closed', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"codex-close-1"}\n')
    const { sessionId } = await pending

    await adapter.closeSession(sessionId)

    expect(processRunner.lastCall.process.killed).toBe(true)
    expect(adapter.getSessionStatus(sessionId)?.state).toBe('closed')
  })

  it('archiveSession kills the process and preserves archive state', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"codex-archive-1"}\n')
    const { sessionId } = await pending

    await adapter.archiveSession(sessionId, 'done')

    expect(processRunner.lastCall.process.killed).toBe(true)
    expect(adapter.getSessionStatus(sessionId)).toEqual(expect.objectContaining({
      state: 'archived',
      archiveReason: 'done',
    }))
  })

  it('resumeSession starts Codex exec resume', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"codex-resume-1"}\n')
    const { sessionId } = await pending

    const resumed = adapter.resumeSession(sessionId, 'next', { cwd: '/tmp' })
    expect(processRunner.lastCall.args).toEqual(expect.arrayContaining(['exec', 'resume', sessionId]))
    processRunner.lastCall.process.stdout.write('{"session_id":"codex-resume-1"}\n')
    await expect(resumed).resolves.toEqual({ sessionId })
  })

  it('startSession returns a sessionId', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"codex-real-3"}\n')
    const result = await pending
    expect(result.sessionId).toBeDefined()
    expect(typeof result.sessionId).toBe('string')
  })

  it('onMessage registers handler', () => {
    const handler = vi.fn()
    adapter.onMessage(handler)
    expect(adapter.hasMessageHandler()).toBe(true)
  })

  it('cancel resolves without error', async () => {
    const pending = adapter.startSession('test', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"codex-cancel-1"}\n')
    const { sessionId } = await pending
    await expect(adapter.cancel(sessionId)).resolves.toBeUndefined()
  })

  it('dispose cleans up resources', async () => {
    const pending = adapter.startSession('test', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"codex-dispose-1"}\n')
    await pending
    await expect(adapter.dispose()).resolves.toBeUndefined()
    expect(adapter.isDisposed()).toBe(true)
  })

  it('throws on startSession after dispose', async () => {
    await adapter.dispose()
    await expect(
      adapter.startSession('test', { cwd: '/tmp' }),
    ).rejects.toThrow('disposed')
  })

  it('continueSession throws if no active session', async () => {
    await expect(
      adapter.continueSession('nonexistent', 'follow up'),
    ).rejects.toThrow()
  })

  it('continueSession resumes an existing session', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"codex-continue-1"}\n')
    const { sessionId } = await pending

    const resumePending = adapter.continueSession(sessionId, 'follow up')
    // Should have spawned a second process with exec resume
    expect(processRunner.calls).toHaveLength(2)
    expect(processRunner.calls[1]!.args).toContain('resume')
    expect(processRunner.calls[1]!.args).toContain(sessionId)
    // Emit session_id on the second process to resolve
    processRunner.calls[1]!.process.stdout.write('{"session_id":"codex-continue-1"}\n')
    await resumePending
  })

  it('resumeSession throws if session not found', async () => {
    await expect(
      adapter.resumeSession('nonexistent', 'next', { cwd: '/tmp' }),
    ).rejects.toThrow('No active session')
  })

  it('dispose closes multiple active sessions', async () => {
    const p1 = adapter.startSession('a', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"codex-s1"}\n')
    await p1

    const p2 = adapter.startSession('b', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"codex-s2"}\n')
    await p2

    await adapter.dispose()
    expect(adapter.isDisposed()).toBe(true)
    expect(adapter.getSessionStatus('codex-s1')).toEqual(expect.objectContaining({ state: 'closed' }))
    expect(adapter.getSessionStatus('codex-s2')).toEqual(expect.objectContaining({ state: 'closed' }))
  })

  it('hasMessageHandler returns false when no handler registered', () => {
    expect(adapter.hasMessageHandler()).toBe(false)
  })

  it('isDisposed returns false before dispose', () => {
    expect(adapter.isDisposed()).toBe(false)
  })

  it('getSessionStatus returns null for unknown session', () => {
    expect(adapter.getSessionStatus('unknown')).toBeNull()
  })

  it('accumulates stderr after session is active', async () => {
    const handler = vi.fn()
    adapter.onMessage(handler)

    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"codex-stderr-1"}\n')
    await pending

    processRunner.lastCall.process.stderr.write('error line\n')
    processRunner.lastCall.process.stderr.write('another error\n')

    expect(handler).toHaveBeenCalledWith(expect.objectContaining({
      type: 'stderr',
      provider: 'codex',
      chunk: 'error line\n',
    }))
  })

  it('respondToPermission writes to active process stdin', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"codex-perm-1"}\n')
    await pending
    const writes: string[] = []
    processRunner.lastCall.process.stdin.on('data', (chunk) => writes.push(String(chunk)))

    await adapter.respondToPermission('req-1', true)

    expect(writes.join('')).toContain('"requestId":"req-1"')
    expect(writes.join('')).toContain('"approved":true')
  })

  it('respondToPermission rejects when no active session', async () => {
    await expect(adapter.respondToPermission('req-1', true)).rejects.toThrow('No active session')
  })

  it('handles process error event', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.emit('error', new Error('spawn failed'))

    await expect(pending).rejects.toThrow('failed to start')
  })

  it('extracts session_id from nested JSON', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"data":{"session_id":"nested-codex-1"}}\n')

    const result = await pending
    expect(result.sessionId).toBe('nested-codex-1')
  })

  it('handles multiple JSON events in single chunk', async () => {
    const handler = vi.fn()
    adapter.onMessage(handler)

    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"codex-multi"}\n{"type":"message","text":"hi"}\n')

    const result = await pending
    expect(result.sessionId).toBe('codex-multi')
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({
      type: 'agent_event',
      event: expect.objectContaining({ type: 'message' }),
    }))
  })

  it('resumes session with specific provider', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"codex-resume-spec-1"}\n')
    const { sessionId } = await pending

    const resumed = adapter.resumeSession(sessionId, 'next', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"codex-resume-spec-1"}\n')
    await expect(resumed).resolves.toEqual({ sessionId })
  })

  it('uses default options when none provided', () => {
    const defaultAdapter = new CodexAdapter()
    expect(defaultAdapter.isDisposed()).toBe(false)
    expect(defaultAdapter.hasMessageHandler()).toBe(false)
  })

  it('rejects on startup timeout when process hangs', async () => {
    const slowAdapter = new CodexAdapter({ processRunner, startupTimeoutMs: 50 })
    const pending = slowAdapter.startSession('hello', { cwd: '/tmp' })
    await expect(pending).rejects.toThrow('did not report a real sessionId')
  })

  it('closeSession throws for non-existent session', async () => {
    await expect(adapter.closeSession('nonexistent')).rejects.toThrow('not found')
  })

  it('archiveSession throws for non-existent session', async () => {
    await expect(adapter.archiveSession('nonexistent')).rejects.toThrow('not found')
  })
})
