import { describe, it, expect } from 'vitest'
import { mapToClaudeMode, mapToCodexApprovalPolicy } from '@/config/PermissionMode'
import type { PermissionMode } from '@/core/types'

describe('config/PermissionMode', () => {
  describe('mapToClaudeMode', () => {
    it('passes Claude modes through unchanged', () => {
      const claudeModes: PermissionMode[] = ['default', 'acceptEdits', 'bypassPermissions', 'plan']
      for (const mode of claudeModes) {
        expect(mapToClaudeMode(mode)).toBe(mode)
      }
    })

    it('maps Codex yolo to bypassPermissions', () => {
      expect(mapToClaudeMode('yolo')).toBe('bypassPermissions')
    })

    it('maps Codex safe-yolo to default', () => {
      expect(mapToClaudeMode('safe-yolo')).toBe('default')
    })

    it('maps Codex read-only to default', () => {
      expect(mapToClaudeMode('read-only')).toBe('default')
    })
  })

  describe('mapToCodexApprovalPolicy', () => {
    it('maps yolo to Codex bypass', () => {
      expect(mapToCodexApprovalPolicy('yolo')).toEqual({
        approvalPolicy: 'never',
        sandbox: 'danger-full-access',
        dangerouslyBypassApprovalsAndSandbox: true,
      })
    })

    it('maps safe-yolo to no-approval workspace sandbox', () => {
      expect(mapToCodexApprovalPolicy('safe-yolo')).toEqual({
        approvalPolicy: 'never',
        sandbox: 'workspace-write',
      })
    })

    it('maps read-only to read-only sandbox', () => {
      expect(mapToCodexApprovalPolicy('read-only')).toEqual({
        approvalPolicy: 'never',
        sandbox: 'read-only',
      })
    })

    it('maps default to on-request workspace sandbox', () => {
      expect(mapToCodexApprovalPolicy('default')).toEqual({
        approvalPolicy: 'on-request',
        sandbox: 'workspace-write',
      })
    })

    it('maps acceptEdits to no-approval workspace sandbox', () => {
      expect(mapToCodexApprovalPolicy('acceptEdits')).toEqual({
        approvalPolicy: 'never',
        sandbox: 'workspace-write',
      })
    })

    it('maps bypassPermissions to Codex bypass', () => {
      expect(mapToCodexApprovalPolicy('bypassPermissions')).toEqual({
        approvalPolicy: 'never',
        sandbox: 'danger-full-access',
        dangerouslyBypassApprovalsAndSandbox: true,
      })
    })

    it('maps plan to on-request workspace sandbox', () => {
      expect(mapToCodexApprovalPolicy('plan')).toEqual({
        approvalPolicy: 'on-request',
        sandbox: 'workspace-write',
      })
    })
  })
})
