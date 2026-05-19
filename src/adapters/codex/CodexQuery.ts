import { mapToCodexApprovalPolicy } from '@/config/PermissionMode'
import type { PermissionMode } from '@/core/types'

export interface CodexSpawnOptions {
  prompt: string
  cwd: string
  model?: string
  permissionMode?: string
  resume?: string
}

export function buildCodexArgs(options: CodexSpawnOptions): string[] {
  if ('fallbackModel' in options) {
    throw new Error('fallbackModel is forbidden because fallback can hide real backend failures')
  }

  const args = options.resume
    ? ['exec', 'resume', options.resume, '--json']
    : ['exec', '--json', '--cd', options.cwd]

  if (options.model) {
    args.push('--model', options.model)
  }

  if (options.permissionMode) {
    const approval = mapToCodexApprovalPolicy(options.permissionMode as PermissionMode)
    if (approval.dangerouslyBypassApprovalsAndSandbox) {
      args.push('--dangerously-bypass-approvals-and-sandbox')
    } else {
      args.push('--ask-for-approval', approval.approvalPolicy)
      args.push('--sandbox', approval.sandbox)
    }
  }

  args.push(options.prompt.trim())
  return args
}
