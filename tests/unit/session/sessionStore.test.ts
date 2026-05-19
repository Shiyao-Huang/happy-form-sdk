import { describe, it, expect, beforeEach } from 'vitest'
import { InMemorySessionStore } from '@/session/SessionStore'
import { createSession } from '@/session/Session'
import type { SessionId } from '@/core/types'

describe('InMemorySessionStore', () => {
  let store: InMemorySessionStore

  beforeEach(() => {
    store = new InMemorySessionStore()
  })

  it('stores and retrieves a session', async () => {
    const session = createSession({ cwd: '/project' })
    const withId = session.setSessionId('s1' as SessionId)
    await store.save(withId)

    const retrieved = await store.get('s1')
    expect(retrieved).not.toBeNull()
    expect(retrieved!.sessionId).toBe('s1')
    expect(retrieved!.cwd).toBe('/project')
  })

  it('returns null for unknown session', async () => {
    const result = await store.get('nonexistent')
    expect(result).toBeNull()
  })

  it('lists all stored sessions', async () => {
    const s1 = createSession({ cwd: '/a' }).setSessionId('a' as SessionId)
    const s2 = createSession({ cwd: '/b' }).setSessionId('b' as SessionId)
    await store.save(s1)
    await store.save(s2)

    const all = await store.list()
    expect(all).toHaveLength(2)
  })

  it('deletes a session', async () => {
    const session = createSession({ cwd: '/project' }).setSessionId('s1' as SessionId)
    await store.save(session)
    await store.delete('s1')

    const result = await store.get('s1')
    expect(result).toBeNull()
  })

  it('updates a session immutably', async () => {
    const s1 = createSession({ cwd: '/project' }).setSessionId('s1' as SessionId)
    await store.save(s1)

    const s2 = s1.clearSessionId().setSessionId('s1-updated' as SessionId)
    await store.save(s2)

    const retrieved = await store.get('s1-updated')
    expect(retrieved).not.toBeNull()
  })

  it('throws when saving a session with null sessionId', async () => {
    const session = createSession({ cwd: '/project' })
    expect(session.sessionId).toBeNull()
    await expect(store.save(session)).rejects.toThrow('Cannot save a session without a sessionId')
  })
})
