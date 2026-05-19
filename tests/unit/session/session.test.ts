import { describe, it, expect } from 'vitest'
import { createSession, type Session } from '@/session/Session'
import type { SessionId } from '@/core/types'

describe('Session', () => {
  it('creates a session with null sessionId', () => {
    const session = createSession({ cwd: '/project' })
    expect(session.sessionId).toBeNull()
    expect(session.cwd).toBe('/project')
  })

  it('creates a frozen (immutable) object', () => {
    const session = createSession({ cwd: '/project' })
    expect(Object.isFrozen(session)).toBe(true)
    expect(() => { (session as any).cwd = '/other' }).toThrow()
  })

  it('updates sessionId immutably via setSessionId', () => {
    const s1 = createSession({ cwd: '/project' })
    const s2 = s1.setSessionId('abc-123' as SessionId)
    expect(s1.sessionId).toBeNull()
    expect(s2.sessionId).toBe('abc-123')
    expect(s2.cwd).toBe('/project')
  })

  it('adds session found callback', () => {
    const received: string[] = []
    const session = createSession({ cwd: '/project' })
    const updated = session.addSessionFoundCallback((id) => received.push(id))

    updated.setSessionId('test-id' as SessionId)
    // Callbacks are triggered on setSessionId
    expect(received).toEqual(['test-id'])
  })

  it('removes session found callback', () => {
    let callCount = 0
    const cb = () => { callCount++ }
    const session = createSession({ cwd: '/project' })
    const withCb = session.addSessionFoundCallback(cb)
    const withoutCb = withCb.removeSessionFoundCallback(cb)

    withoutCb.setSessionId('test-id' as SessionId)
    expect(callCount).toBe(0)
  })

  it('clears sessionId immutably', () => {
    const s1 = createSession({ cwd: '/project' })
    const s2 = s1.setSessionId('abc' as SessionId)
    const s3 = s2.clearSessionId()
    expect(s2.sessionId).toBe('abc')
    expect(s3.sessionId).toBeNull()
  })

  it('preserves cwd through transformations', () => {
    const s1 = createSession({ cwd: '/original' })
    const s2 = s1.setSessionId('x' as SessionId)
    const s3 = s2.clearSessionId()
    expect(s3.cwd).toBe('/original')
  })
})
