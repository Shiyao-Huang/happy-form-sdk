import { z } from 'zod'

/** Provider identifier */
export type AgentProvider = 'claude' | 'codex'

/** Session ID type */
export type SessionId = string

/** Unified permission mode (Claude 4-mode + Codex 3-mode) */
export type PermissionMode =
  | 'default'
  | 'acceptEdits'
  | 'bypassPermissions'
  | 'plan'
  | 'read-only'
  | 'safe-yolo'
  | 'yolo'

/** Zod schema for AgentProvider validation */
export const AgentProviderSchema = z.enum(['claude', 'codex'])

/** Zod schema for PermissionMode validation */
export const PermissionModeSchema = z.enum([
  'default',
  'acceptEdits',
  'bypassPermissions',
  'plan',
  'read-only',
  'safe-yolo',
  'yolo',
])

/** MCP server configuration */
export interface McpServerConfig {
  command?: string
  args?: string[]
  url?: string
  type: 'stdio' | 'http'
  env?: Record<string, string>
}

/** Zod schema for McpServerConfig validation */
export const McpServerConfigSchema = z.object({
  command: z.string().optional(),
  args: z.array(z.string()).optional(),
  url: z.string().optional(),
  type: z.enum(['stdio', 'http']),
  env: z.record(z.string()).optional(),
})

/** Agent run options */
export interface RunOptions {
  provider?: AgentProvider
  model?: string
  permissionMode?: PermissionMode
  cwd: string
  env?: Record<string, string>
  mcpServers?: Record<string, McpServerConfig>
  allowedTools?: string[]
  disallowedTools?: string[]
  customSystemPrompt?: string
  appendSystemPrompt?: string
  abortSignal?: AbortSignal
}

/** Zod schema for RunOptions validation */
export const RunOptionsSchema = z.object({
  provider: AgentProviderSchema.optional(),
  model: z.string().optional(),
  permissionMode: PermissionModeSchema.optional(),
  cwd: z.string(),
  env: z.record(z.string()).optional(),
  mcpServers: z.record(McpServerConfigSchema).optional(),
  allowedTools: z.array(z.string()).optional(),
  disallowedTools: z.array(z.string()).optional(),
  customSystemPrompt: z.string().optional(),
  appendSystemPrompt: z.string().optional(),
  abortSignal: z.any().optional(),
}).strict()
