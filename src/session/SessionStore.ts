/**
 * Session persistence interface and in-memory implementation.
 */

import type { SessionId } from '@/core/types'
import type { Session } from './Session'

export interface SessionStore {
  save(session: Session): Promise<void>
  get(sessionId: SessionId): Promise<Session | null>
  list(): Promise<readonly Session[]>
  delete(sessionId: SessionId): Promise<void>
}

/**
 * In-memory session store for testing and simple use cases.
 */
export class InMemorySessionStore implements SessionStore {
  private sessions = new Map<SessionId, Session>()

  async save(session: Session): Promise<void> {
    const id = session.sessionId
    if (id === null) {
      throw new Error('Cannot save a session without a sessionId')
    }
    this.sessions.set(id, session)
  }

  async get(sessionId: SessionId): Promise<Session | null> {
    return this.sessions.get(sessionId) ?? null
  }

  async list(): Promise<readonly Session[]> {
    return Object.freeze([...this.sessions.values()])
  }

  async delete(sessionId: SessionId): Promise<void> {
    this.sessions.delete(sessionId)
  }
}
