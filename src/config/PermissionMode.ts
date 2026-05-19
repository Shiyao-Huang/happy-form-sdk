import type { PermissionMode } from '@/core/types'

/** Claude-compatible permission modes (4 modes) */
export type ClaudeSdkPermissionMode =
  | 'default'
  | 'acceptEdits'
  | 'bypassPermissions'
  | 'plan'

/** Codex approval policy type */
export interface CodexApprovalConfig {
  approvalPolicy: string
  sandbox: string
  dangerouslyBypassApprovalsAndSandbox?: boolean
}

/**
 * Map any PermissionMode (7 modes) to a Claude-compatible mode (4 modes).
 * Codex modes are mapped to their Claude equivalents:
 * - yolo → bypassPermissions (skip all permissions)
 * - safe-yolo → default (ask for permissions)
 * - read-only → default (Claude doesn't support read-only)
 *
 * Claude modes pass through unchanged.
 */
export function mapToClaudeMode(mode: PermissionMode): ClaudeSdkPermissionMode {
  const codexToClaude: Record<string, ClaudeSdkPermissionMode> = {
    'yolo': 'bypassPermissions',
    'safe-yolo': 'default',
    'read-only': 'default',
  }
  return codexToClaude[mode] ?? (mode as ClaudeSdkPermissionMode)
}

/**
 * Map any PermissionMode to Codex approval policy + sandbox settings.
 *
 * Mapping:
 * - yolo, bypassPermissions → Codex bypass flag
 * - safe-yolo, acceptEdits → no approval prompts, workspace sandbox
 * - read-only → no approval prompts, read-only sandbox
 * - default, plan → ask on request, workspace sandbox
 */
export function mapToCodexApprovalPolicy(mode: PermissionMode): CodexApprovalConfig {
  const mapping: Record<string, CodexApprovalConfig> = {
    'yolo': {
      approvalPolicy: 'never',
      sandbox: 'danger-full-access',
      dangerouslyBypassApprovalsAndSandbox: true,
    },
    'bypassPermissions': {
      approvalPolicy: 'never',
      sandbox: 'danger-full-access',
      dangerouslyBypassApprovalsAndSandbox: true,
    },
    'safe-yolo': { approvalPolicy: 'never', sandbox: 'workspace-write' },
    'acceptEdits': { approvalPolicy: 'never', sandbox: 'workspace-write' },
    'default': { approvalPolicy: 'on-request', sandbox: 'workspace-write' },
    'plan': { approvalPolicy: 'on-request', sandbox: 'workspace-write' },
    'read-only': { approvalPolicy: 'never', sandbox: 'read-only' },
  }
  return mapping[mode]
}
