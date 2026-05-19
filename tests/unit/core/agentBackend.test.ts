import { describe, it, expect } from 'vitest'
import type {
  AgentBackend,
  SessionStartOptions,
  StartSessionResult,
  AgentMessageHandler,
} from '@/core/AgentBackend'
import type { SessionId } from '@/core/types'
import type { ProcessSessionStatus } from '@/core/AgentProcess'

describe('AgentBackend interface', () => {
  it('can be implemented as an object conforming to the interface', () => {
    const handler: AgentMessageHandler = (_msg) => {}

    const backend: AgentBackend = {
      startSession: async (_prompt: string, _opts: SessionStartOptions): Promise<StartSessionResult> => ({
        sessionId: 'test-id' as SessionId,
      }),
      continueSession: async (_sessionId: SessionId, _prompt: string) => {},
      resumeSession: async (_sessionId: SessionId) => ({ sessionId: 'test-id' as SessionId }),
      cancel: async (_sessionId: SessionId) => {},
      closeSession: async (_sessionId: SessionId) => {},
      archiveSession: async (_sessionId: SessionId, _reason?: string) => {},
      getSessionStatus: (_sessionId: SessionId): ProcessSessionStatus | null => null,
      onMessage: (h: AgentMessageHandler) => { handler === h },
      respondToPermission: async (_requestId: string, _approved: boolean) => {},
      dispose: async () => {},
    }

    expect(backend).toBeDefined()
    expect(typeof backend.startSession).toBe('function')
    expect(typeof backend.continueSession).toBe('function')
    expect(typeof backend.cancel).toBe('function')
    expect(typeof backend.onMessage).toBe('function')
    expect(typeof backend.respondToPermission).toBe('function')
    expect(typeof backend.dispose).toBe('function')
  })

  it('startSession returns sessionId', async () => {
    const backend: AgentBackend = {
      startSession: async () => ({ sessionId: 'abc-123' as SessionId }),
      continueSession: async () => {},
      resumeSession: async () => ({ sessionId: 'abc-123' as SessionId }),
      cancel: async () => {},
      closeSession: async () => {},
      archiveSession: async () => {},
      getSessionStatus: () => null,
      onMessage: () => {},
      respondToPermission: async () => {},
      dispose: async () => {},
    }

    const result = await backend.startSession('hello', { cwd: '/tmp' })
    expect(result.sessionId).toBe('abc-123')
  })
})
