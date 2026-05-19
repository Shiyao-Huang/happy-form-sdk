import type { PermissionMode, SessionId } from './types'
import type { ProcessSessionStatus } from './AgentProcess'

/** Handler for agent messages */
export type AgentMessageHandler = (message: unknown) => void

/** Options for starting a new session */
export interface SessionStartOptions {
  cwd: string
  model?: string
  permissionMode?: PermissionMode | string
  env?: Record<string, string>
  allowedTools?: string[]
  disallowedTools?: string[]
  customSystemPrompt?: string
  appendSystemPrompt?: string
  mcpServers?: Record<string, unknown>
  abortSignal?: AbortSignal
}

/** Result of starting a new session */
export interface StartSessionResult {
  sessionId: SessionId
}

/**
 * AgentBackend - unified interface for provider-specific adapters.
 *
 * Each provider (Claude, Codex) implements this interface to provide
 * a consistent API for session management and message handling.
 */
export interface AgentBackend {
  /** Start a new session with the given prompt */
  startSession(
    prompt: string,
    options: SessionStartOptions,
  ): Promise<StartSessionResult>

  /** Continue an existing session with a new prompt */
  continueSession(sessionId: SessionId, prompt: string): Promise<void>

  /** Resume an existing session and return the backend-confirmed session id */
  resumeSession(
    sessionId: SessionId,
    prompt: string,
    options: SessionStartOptions,
  ): Promise<StartSessionResult>

  /** Cancel the current operation for a session */
  cancel(sessionId: SessionId): Promise<void>

  /** Close a session without deleting its local status record */
  closeSession(sessionId: SessionId): Promise<void>

  /** Archive a session while preserving its local status record */
  archiveSession(sessionId: SessionId, reason?: string): Promise<void>

  /** Return local lifecycle status for a session */
  getSessionStatus(sessionId: SessionId): ProcessSessionStatus | null

  /** Register a message handler */
  onMessage(handler: AgentMessageHandler): void

  /** Respond to a permission request */
  respondToPermission(requestId: string, approved: boolean): Promise<void>

  /** Clean up resources */
  dispose(): Promise<void>
}
