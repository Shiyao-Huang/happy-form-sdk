/**
 * ClaudeAdapter - AgentBackend implementation for Claude Code.
 * Manages Claude process lifecycle, message routing, and permission handling.
 */

import type { AgentBackend, AgentMessageHandler, SessionStartOptions, StartSessionResult } from '@/core/AgentBackend'
import type { PermissionMode, SessionId } from '@/core/types'
import { mapToClaudeMode } from '@/config/PermissionMode'
import { buildClaudeArgs } from './ClaudeQuery'
import {
  assertFallbackModelForbidden,
  closeProcessSession,
  launchProcessSession,
  nodeProcessRunner,
  writePermissionResponse,
  type ProcessRunner,
  type ProcessSessionRecord,
  type ProcessSessionStatus,
} from '@/core/AgentProcess'

export interface ClaudeAdapterOptions {
  executable?: string
  processRunner?: ProcessRunner
  startupTimeoutMs?: number
}

export class ClaudeAdapter implements AgentBackend {
  private sessions = new Map<SessionId, ProcessSessionRecord>()
  private messageHandler: AgentMessageHandler | null = null
  private _disposed = false
  private readonly executable: string
  private readonly processRunner: ProcessRunner
  private readonly startupTimeoutMs: number

  constructor(options: ClaudeAdapterOptions = {}) {
    this.executable = options.executable ?? 'claude'
    this.processRunner = options.processRunner ?? nodeProcessRunner
    this.startupTimeoutMs = options.startupTimeoutMs ?? 30_000
  }

  async startSession(
    prompt: string,
    options: SessionStartOptions,
  ): Promise<StartSessionResult> {
    this.assertNotDisposed()
    return this.launch(prompt, options)
  }

  async resumeSession(
    sessionId: SessionId,
    prompt: string,
    options: SessionStartOptions,
  ): Promise<StartSessionResult> {
    this.assertNotDisposed()
    const existing = this.sessions.get(sessionId)
    if (!existing) {
      throw new Error(`Session ${sessionId} not found`)
    }
    return this.launch(prompt, options, sessionId)
  }

  async continueSession(sessionId: SessionId, prompt: string): Promise<void> {
    const existing = this.sessions.get(sessionId)
    if (!existing) {
      throw new Error(`Session ${sessionId} not found`)
    }
    await this.resumeSession(sessionId, prompt, {
      cwd: existing.cwd,
      permissionMode: existing.permissionMode,
    })
  }

  async cancel(sessionId: SessionId): Promise<void> {
    await this.closeSession(sessionId)
  }

  async closeSession(sessionId: SessionId): Promise<void> {
    closeProcessSession(this.sessions, sessionId, 'closed')
  }

  async archiveSession(sessionId: SessionId, reason?: string): Promise<void> {
    closeProcessSession(this.sessions, sessionId, 'archived', reason)
  }

  getSessionStatus(sessionId: SessionId): ProcessSessionStatus | null {
    const record = this.sessions.get(sessionId)
    if (!record) return null
    const { process: _process, stderr: _stderr, ...status } = record
    return { ...status }
  }

  onMessage(handler: AgentMessageHandler): void {
    this.messageHandler = handler
  }

  async respondToPermission(requestId: string, approved: boolean): Promise<void> {
    writePermissionResponse(this.sessions, requestId, approved)
  }

  async dispose(): Promise<void> {
    for (const [id, session] of this.sessions) {
      if (session.state !== 'closed' && session.state !== 'archived') {
        closeProcessSession(this.sessions, id, 'closed')
      }
    }
    this.messageHandler = null
    this._disposed = true
  }

  hasMessageHandler(): boolean {
    return this.messageHandler !== null
  }

  isDisposed(): boolean {
    return this._disposed
  }

  private async launch(
    prompt: string,
    options: SessionStartOptions,
    resume?: SessionId,
  ): Promise<StartSessionResult> {
    assertFallbackModelForbidden(options)
    const permissionMode = options.permissionMode
      ? mapToClaudeMode(options.permissionMode as PermissionMode)
      : undefined

    const args = buildClaudeArgs({
      prompt,
      cwd: options.cwd,
      model: options.model,
      permissionMode,
      allowedTools: options.allowedTools,
      disallowedTools: options.disallowedTools,
      customSystemPrompt: options.customSystemPrompt,
      appendSystemPrompt: options.appendSystemPrompt,
      mcpServers: options.mcpServers,
      resume,
    })

    return launchProcessSession({
      provider: 'claude',
      command: this.executable,
      args,
      cwd: options.cwd,
      env: options.env,
      permissionMode: options.permissionMode,
      abortSignal: options.abortSignal,
      startupTimeoutMs: this.startupTimeoutMs,
      processRunner: this.processRunner,
      sessions: this.sessions,
      getMessageHandler: () => this.messageHandler,
    })
  }

  private assertNotDisposed(): void {
    if (this._disposed) {
      throw new Error('ClaudeAdapter has been disposed')
    }
  }
}
