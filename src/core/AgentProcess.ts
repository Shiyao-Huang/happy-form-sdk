import { spawn } from 'node:child_process'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import type { EventEmitter } from 'node:events'
import type { Readable, Writable } from 'node:stream'
import type { AgentProvider, PermissionMode, SessionId } from './types'
import type { AgentMessageHandler } from './AgentBackend'

export interface ProcessSpawnOptions {
  cwd: string
  env?: Record<string, string>
  signal?: AbortSignal
}

export interface AgentProcess extends EventEmitter {
  stdout?: Readable
  stderr?: Readable
  stdin?: Writable
  kill(signal?: NodeJS.Signals | number): boolean
}

export interface ProcessRunner {
  spawn(command: string, args: string[], options: ProcessSpawnOptions): AgentProcess
}

export const nodeProcessRunner: ProcessRunner = {
  spawn(command: string, args: string[], options: ProcessSpawnOptions): AgentProcess {
    return spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      signal: options.signal,
      stdio: 'pipe',
    }) as ChildProcessWithoutNullStreams
  },
}

export type SessionLifecycleState = 'starting' | 'active' | 'closed' | 'archived'

export interface ProcessSessionStatus {
  sessionId: SessionId
  provider: AgentProvider
  state: SessionLifecycleState
  cwd: string
  command: string
  args: readonly string[]
  permissionMode?: PermissionMode | string
  createdAt: Date
  updatedAt: Date
  exitCode?: number | null
  exitSignal?: NodeJS.Signals | string | null
  archiveReason?: string
}

export interface ProcessSessionRecord extends ProcessSessionStatus {
  process: AgentProcess
  stderr: string
}

export interface LaunchProcessSessionOptions {
  provider: AgentProvider
  command: string
  args: string[]
  cwd: string
  env?: Record<string, string>
  permissionMode?: PermissionMode | string
  abortSignal?: AbortSignal
  startupTimeoutMs: number
  processRunner: ProcessRunner
  sessions: Map<SessionId, ProcessSessionRecord>
  getMessageHandler: () => AgentMessageHandler | null
}

export function assertFallbackModelForbidden(options: unknown): void {
  if (options && typeof options === 'object' && 'fallbackModel' in options) {
    throw new Error('fallbackModel is forbidden because fallback can hide real backend failures')
  }
}

export function launchProcessSession(options: LaunchProcessSessionOptions): Promise<{ sessionId: SessionId }> {
  const env = mergeProcessEnv(options.env)
  const child = options.processRunner.spawn(options.command, options.args, {
    cwd: options.cwd,
    env,
    signal: options.abortSignal,
  })

  let resolved = false
  let sessionId: SessionId | null = null
  let stderr = ''
  let stdoutLineBuffer = ''

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      if (resolved) return
      child.kill('SIGTERM')
      reject(new Error(`${label(options.provider)} did not report a real sessionId before startup timeout`))
    }, options.startupTimeoutMs)

    const settleSession = (id: SessionId): void => {
      if (sessionId === null) {
        sessionId = id
      }
      const existing = options.sessions.get(id)
      if (!existing || existing.state === 'closed' || existing.state === 'archived') {
        options.sessions.set(id, {
          sessionId: id,
          provider: options.provider,
          state: 'active',
          cwd: options.cwd,
          command: options.command,
          args: Object.freeze([...options.args]),
          permissionMode: options.permissionMode,
          createdAt: existing?.createdAt ?? new Date(),
          updatedAt: new Date(),
          process: child,
          stderr,
        })
      } else {
        existing.state = 'active'
        existing.process = child
        existing.args = Object.freeze([...options.args])
        existing.updatedAt = new Date()
      }
      if (!resolved) {
        resolved = true
        clearTimeout(timeout)
        resolve({ sessionId: id })
      }
    }

    child.stdout?.on('data', (data: Buffer | string) => {
      const chunk = String(data)
      emit(options.getMessageHandler(), {
        type: 'stdout',
        provider: options.provider,
        sessionId,
        chunk,
      })
      stdoutLineBuffer += chunk
      stdoutLineBuffer = consumeJsonLines(stdoutLineBuffer, (event) => {
        const id = extractSessionId(event)
        if (id) {
          settleSession(id)
        }
        emit(options.getMessageHandler(), {
          type: 'agent_event',
          provider: options.provider,
          sessionId: id ?? sessionId,
          event,
        })
      })
    })

    child.stderr?.on('data', (data: Buffer | string) => {
      const chunk = String(data)
      stderr += chunk
      if (sessionId) {
        const record = options.sessions.get(sessionId)
        if (record) {
          record.stderr = stderr
          record.updatedAt = new Date()
        }
      }
      emit(options.getMessageHandler(), {
        type: 'stderr',
        provider: options.provider,
        sessionId,
        chunk,
      })
    })

    child.once('error', (error: Error) => {
      if (!resolved) {
        clearTimeout(timeout)
        reject(new Error(`${label(options.provider)} failed to start ${options.command}: ${error.message}`))
      }
    })

    child.once('exit', (code: number | null, signal: NodeJS.Signals | null) => {
      clearTimeout(timeout)
      if (sessionId) {
        const record = options.sessions.get(sessionId)
        if (record) {
          if (record.state === 'active' || record.state === 'starting') {
            record.state = 'closed'
          }
          record.exitCode = code
          record.exitSignal = signal
          record.updatedAt = new Date()
        }
      }
      emit(options.getMessageHandler(), {
        type: 'exit',
        provider: options.provider,
        sessionId,
        code,
        signal,
      })
      if (!resolved) {
        reject(new Error(
          `${label(options.provider)} did not report a real sessionId before exit` +
          ` (command=${options.command}, code=${code ?? 'null'}, signal=${signal ?? 'null'}, stderr=${stderr.trim()})`,
        ))
      }
    })
  })
}

export function closeProcessSession(
  sessions: Map<SessionId, ProcessSessionRecord>,
  sessionId: SessionId,
  state: 'closed' | 'archived',
  archiveReason?: string,
): void {
  const record = sessions.get(sessionId)
  if (!record) {
    throw new Error(`Session ${sessionId} not found`)
  }
  if (record.state !== 'closed' && record.state !== 'archived') {
    record.process.kill('SIGTERM')
  }
  record.state = state
  record.archiveReason = archiveReason
  record.updatedAt = new Date()
}

export function writePermissionResponse(
  sessions: Map<SessionId, ProcessSessionRecord>,
  requestId: string,
  approved: boolean,
): void {
  const active = [...sessions.values()].find((session) => session.state === 'active' && session.process.stdin)
  if (!active?.process.stdin) {
    throw new Error('No active session is available for permission response')
  }
  active.process.stdin.write(JSON.stringify({
    type: 'permission_response',
    requestId,
    approved,
  }) + '\n')
  active.updatedAt = new Date()
}

function consumeJsonLines(buffer: string, onEvent: (event: unknown) => void): string {
  const lines = buffer.split(/\r?\n/)
  const rest = lines.pop() ?? ''
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try {
      onEvent(JSON.parse(trimmed) as unknown)
    } catch {
      // Non-JSON stdout is still bridged through the raw stdout event.
    }
  }
  return rest
}

function extractSessionId(value: unknown, depth = 0): SessionId | null {
  if (!value || typeof value !== 'object' || depth > 6) {
    return null
  }
  const record = value as Record<string, unknown>
  const direct = record.session_id ?? record.sessionId
  if (typeof direct === 'string' && direct.length > 0) {
    return direct as SessionId
  }
  for (const nested of Object.values(record)) {
    const id = extractSessionId(nested, depth + 1)
    if (id) return id
  }
  return null
}

function mergeProcessEnv(extraEnv?: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === 'string') {
      env[key] = value
    }
  }
  return { ...env, ...extraEnv }
}

function emit(handler: AgentMessageHandler | null, message: unknown): void {
  handler?.(message)
}

function label(provider: AgentProvider): string {
  return provider === 'claude' ? 'Claude Code' : 'Codex'
}
