/**
 * @happy/form-sdk - Agent orchestration SDK extracted from happy-cli
 *
 * Public API entry point.
 */

// Core types
export type {
  AgentProvider,
  SessionId,
  PermissionMode,
  RunOptions,
  McpServerConfig,
} from './core/types'

export {
  AgentProviderSchema,
  PermissionModeSchema,
  RunOptionsSchema,
  McpServerConfigSchema,
} from './core/types'

// Core interfaces
export type {
  AgentBackend,
  AgentMessageHandler,
  SessionStartOptions,
  StartSessionResult,
} from './core/AgentBackend'

// Runner
export { createRunner, type Runner } from './core/AgentRunner'

// Config
export {
  mapToClaudeMode,
  mapToCodexApprovalPolicy,
} from './config/PermissionMode'

export {
  createProviderConfig,
  resolveProvider,
} from './config/ProviderConfig'

export type {
  ProviderConfig,
  ProviderSettings,
  ProviderSwitchRule,
} from './config/ProviderConfig'

// Message queue
export { MessageQueue, type MessageCallback, type BatchResult } from './core/MessageQueue'
export type {
  ProcessRunner,
  ProcessSpawnOptions,
  ProcessSessionStatus,
  SessionLifecycleState,
} from './core/AgentProcess'

// Session
export { createSession, type Session, type SessionData } from './session/Session'
export { InMemorySessionStore, type SessionStore } from './session/SessionStore'

// Adapters
export { ClaudeAdapter } from './adapters/claude'
export { buildClaudeArgs, type ClaudeSpawnOptions } from './adapters/claude'
export { CodexAdapter } from './adapters/codex'
export { buildCodexArgs, type CodexSpawnOptions } from './adapters/codex'
