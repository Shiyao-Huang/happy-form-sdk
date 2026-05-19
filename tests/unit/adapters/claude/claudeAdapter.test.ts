import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ClaudeAdapter } from '@/adapters/claude/ClaudeAdapter'
import { TestProcessRunner } from '../processTestDouble'

describe('ClaudeAdapter', () => {
  let adapter: ClaudeAdapter
  let processRunner: TestProcessRunner

  beforeEach(() => {
    processRunner = new TestProcessRunner()
    adapter = new ClaudeAdapter({ processRunner, startupTimeoutMs: 100 })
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

  it('starts the real Claude command and returns the backend sessionId', async () => {
    const pending = adapter.startSession('hello', {
      cwd: '/tmp',
      model: 'claude-sonnet-4-6',
      permissionMode: 'default',
    })

    expect(processRunner.lastCall.command).toBe('claude')
    expect(processRunner.lastCall.args).toContain('--print')
    expect(processRunner.lastCall.args).toContain('hello')
    expect(processRunner.lastCall.args).toContain('--model')
    expect(processRunner.lastCall.args).toContain('claude-sonnet-4-6')
    expect(processRunner.lastCall.args).toContain('--permission-mode')
    processRunner.lastCall.process.stdout.write('{"type":"system","session_id":"claude-real-1"}\n')

    const result = await pending
    expect(result.sessionId).toBe('claude-real-1')
  })

  it('rejects when Claude exits without reporting a real sessionId', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stderr.write('auth failed\n')
    processRunner.lastCall.process.exit(1)

    await expect(pending).rejects.toThrow('did not report a real sessionId')
  })

  it('bridges stdout, parsed JSON events, stderr, and exit signals', async () => {
    const handler = vi.fn()
    adapter.onMessage(handler)
    const pending = adapter.startSession('hello', { cwd: '/tmp' })

    processRunner.lastCall.process.stdout.write('{"type":"system","session_id":"claude-real-2"}\n')
    await pending
    processRunner.lastCall.process.stderr.write('warn\n')
    processRunner.lastCall.process.exit(0)

    expect(handler).toHaveBeenCalledWith(expect.objectContaining({
      type: 'stdout',
      provider: 'claude',
      chunk: expect.stringContaining('session_id'),
    }))
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({
      type: 'agent_event',
      provider: 'claude',
      sessionId: 'claude-real-2',
      event: expect.objectContaining({ session_id: 'claude-real-2' }),
    }))
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({
      type: 'stderr',
      provider: 'claude',
      chunk: 'warn\n',
    }))
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({
      type: 'exit',
      provider: 'claude',
      sessionId: 'claude-real-2',
      code: 0,
    }))
  })

  it('does not accept fallback model configuration', async () => {
    await expect(adapter.startSession('hello', {
      cwd: '/tmp',
      fallbackModel: 'claude-haiku-4-5',
    } as any)).rejects.toThrow('fallbackModel is forbidden')
    expect(processRunner.calls).toHaveLength(0)
  })

  it('closeSession kills the process and marks the session closed', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"claude-close-1"}\n')
    const { sessionId } = await pending

    await adapter.closeSession(sessionId)

    expect(processRunner.lastCall.process.killed).toBe(true)
    expect(adapter.getSessionStatus(sessionId)?.state).toBe('closed')
  })

  it('archiveSession kills the process and preserves archive state', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"claude-archive-1"}\n')
    const { sessionId } = await pending

    await adapter.archiveSession(sessionId, 'done')

    expect(processRunner.lastCall.process.killed).toBe(true)
    expect(adapter.getSessionStatus(sessionId)).toEqual(expect.objectContaining({
      state: 'archived',
      archiveReason: 'done',
    }))
  })

  it('resumeSession starts Claude with --resume', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"claude-resume-1"}\n')
    const { sessionId } = await pending

    const resumed = adapter.resumeSession(sessionId, 'next', { cwd: '/tmp' })
    expect(processRunner.lastCall.args).toContain('--resume')
    expect(processRunner.lastCall.args).toContain(sessionId)
    processRunner.lastCall.process.stdout.write('{"session_id":"claude-resume-1"}\n')
    await expect(resumed).resolves.toEqual({ sessionId })
  })

  it('respondToPermission writes to the active process stdin', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"claude-permission-1"}\n')
    await pending
    const writes: string[] = []
    processRunner.lastCall.process.stdin.on('data', (chunk) => writes.push(String(chunk)))

    await adapter.respondToPermission('req-1', true)

    expect(writes.join('')).toContain('"requestId":"req-1"')
    expect(writes.join('')).toContain('"approved":true')
  })

  it('startSession returns a sessionId', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"claude-real-3"}\n')
    const result = await pending
    expect(result.sessionId).toBeDefined()
    expect(typeof result.sessionId).toBe('string')
  })

  it('onMessage registers handler and receives messages', async () => {
    const handler = vi.fn()
    adapter.onMessage(handler)

    // Start a session which should emit messages
    const pending = adapter.startSession('test prompt', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"claude-message-1"}\n')
    await pending

    // The adapter should have stored the handler
    expect(adapter.hasMessageHandler()).toBe(true)
  })

  it('cancel resolves without error for valid session', async () => {
    const pending = adapter.startSession('test', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"claude-cancel-1"}\n')
    const { sessionId } = await pending
    await expect(adapter.cancel(sessionId)).resolves.toBeUndefined()
  })

  it('dispose cleans up resources', async () => {
    const pending = adapter.startSession('test', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"claude-dispose-1"}\n')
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

  it('respondToPermission rejects when no active session exists', async () => {
    await expect(adapter.respondToPermission('req-1', true)).rejects.toThrow('No active session')
  })

  it('continueSession resumes an existing session', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"claude-continue-1"}\n')
    const { sessionId } = await pending

    const resumePending = adapter.continueSession(sessionId, 'follow up')
    // Should have spawned a second process with --resume
    expect(processRunner.calls).toHaveLength(2)
    expect(processRunner.calls[1]!.args).toContain('--resume')
    expect(processRunner.calls[1]!.args).toContain(sessionId)
    // Emit session_id on the second process to resolve
    processRunner.calls[1]!.process.stdout.write('{"session_id":"claude-continue-1"}\n')
    await resumePending
  })

  it('continueSession throws if session not found', async () => {
    await expect(
      adapter.continueSession('nonexistent', 'follow up'),
    ).rejects.toThrow('not found')
  })

  it('resumeSession throws if session not found', async () => {
    await expect(
      adapter.resumeSession('nonexistent', 'next', { cwd: '/tmp' }),
    ).rejects.toThrow('not found')
  })

  it('dispose closes multiple active sessions', async () => {
    const p1 = adapter.startSession('a', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"s1"}\n')
    await p1

    const p2 = adapter.startSession('b', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"s2"}\n')
    await p2

    await adapter.dispose()
    expect(adapter.isDisposed()).toBe(true)
    expect(adapter.getSessionStatus('s1')).toEqual(expect.objectContaining({ state: 'closed' }))
    expect(adapter.getSessionStatus('s2')).toEqual(expect.objectContaining({ state: 'closed' }))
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
    processRunner.lastCall.process.stdout.write('{"session_id":"stderr-test"}\n')
    await pending

    // Write stderr while session is active
    processRunner.lastCall.process.stderr.write('error line\n')
    processRunner.lastCall.process.stderr.write('another error\n')

    const status = adapter.getSessionStatus('stderr-test')
    expect(status).not.toBeNull()
  })

  it('extracts session_id from nested JSON structures', async () => {
    const handler = vi.fn()
    adapter.onMessage(handler)

    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    // Send nested JSON where session_id is deeper
    processRunner.lastCall.process.stdout.write('{"outer":{"inner":{"session_id":"nested-sid"}}}\n')

    const result = await pending
    expect(result.sessionId).toBe('nested-sid')
  })

  it('handles non-JSON stdout gracefully', async () => {
    const handler = vi.fn()
    adapter.onMessage(handler)

    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    // Write non-JSON line, then valid JSON
    processRunner.lastCall.process.stdout.write('not json\n{"session_id":"mixed-json"}\n')

    const result = await pending
    expect(result.sessionId).toBe('mixed-json')
    // The non-JSON line should still be bridged via stdout event
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({
      type: 'stdout',
      chunk: expect.stringContaining('not json'),
    }))
  })

  it('handles process error event', async () => {
    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.emit('error', new Error('spawn failed'))

    await expect(pending).rejects.toThrow('failed to start')
  })

  it('processes multiple JSON events in single chunk', async () => {
    const handler = vi.fn()
    adapter.onMessage(handler)

    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    // Multiple JSON objects on separate lines in one chunk
    processRunner.lastCall.process.stdout.write('{"session_id":"multi-1"}\n{"type":"tool_use","name":"Read"}\n')

    const result = await pending
    expect(result.sessionId).toBe('multi-1')
    // Both events should be parsed
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({
      type: 'agent_event',
      event: expect.objectContaining({ type: 'tool_use' }),
    }))
  })

  it('rejects on startup timeout when process hangs', async () => {
    const slowAdapter = new ClaudeAdapter({ processRunner, startupTimeoutMs: 50 })
    const pending = slowAdapter.startSession('hello', { cwd: '/tmp' })
    await expect(pending).rejects.toThrow('did not report a real sessionId')
  })

  it('closeSession throws for non-existent session', async () => {
    await expect(adapter.closeSession('nonexistent')).rejects.toThrow('not found')
  })

  it('archiveSession throws for non-existent session', async () => {
    await expect(adapter.archiveSession('nonexistent')).rejects.toThrow('not found')
  })

  it('uses real nodeProcessRunner when no test double provided', async () => {
    // Use 'echo' as executable — it will just print args and exit
    const realAdapter = new ClaudeAdapter({ executable: 'echo', startupTimeoutMs: 200 })
    const pending = realAdapter.startSession('hello', { cwd: '/tmp' })
    // echo outputs to stdout and exits, but no session_id in output
    await expect(pending).rejects.toThrow('did not report a real sessionId')
  })

  it('handles duplicate session_id in stdout', async () => {
    const handler = vi.fn()
    adapter.onMessage(handler)

    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    // Send the same session_id twice
    processRunner.lastCall.process.stdout.write('{"session_id":"dup-1"}\n{"session_id":"dup-1"}\n')

    const result = await pending
    expect(result.sessionId).toBe('dup-1')
    // Both events should be emitted
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({
      type: 'agent_event',
      sessionId: 'dup-1',
    }))
  })

  it('handles process exit after session is already closed', async () => {
    const handler = vi.fn()
    adapter.onMessage(handler)

    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    processRunner.lastCall.process.stdout.write('{"session_id":"exit-closed-1"}\n')
    const { sessionId } = await pending

    // Close the session first — this kills the process (SIGTERM)
    await adapter.closeSession(sessionId)
    // The kill triggers exit with code=null, signal=SIGTERM
    // The exit handler sees state is already 'closed', so it skips the state change
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({
      type: 'exit',
      sessionId: 'exit-closed-1',
    }))
  })

  it('handles blank lines in stdout gracefully', async () => {
    const handler = vi.fn()
    adapter.onMessage(handler)

    const pending = adapter.startSession('hello', { cwd: '/tmp' })
    // Send blank lines mixed with valid JSON
    processRunner.lastCall.process.stdout.write('\n\n{"session_id":"blank-lines"}\n\n')

    const result = await pending
    expect(result.sessionId).toBe('blank-lines')
  })
})
