/**
 * Immutable Session state for Form SDK.
 * Unlike happy-cli's mutable Session class, this uses frozen objects
 * and returns new instances on every state change.
 */

import type { SessionId } from '@/core/types'

export interface SessionData {
  readonly sessionId: SessionId | null
  readonly cwd: string
  readonly callbacks: ReadonlyArray<(sessionId: string) => void>
}

export interface Session extends SessionData {
  setSessionId(id: SessionId): Session
  clearSessionId(): Session
  addSessionFoundCallback(callback: (sessionId: string) => void): Session
  removeSessionFoundCallback(callback: (sessionId: string) => void): Session
}

/** Create a new immutable Session */
export function createSession(opts: { cwd: string }): Session {
  return makeSession({
    sessionId: null,
    cwd: opts.cwd,
    callbacks: [],
  })
}

function makeSession(data: SessionData): Session {
  const frozen = Object.freeze({ ...data })

  return Object.freeze({
    ...frozen,

    setSessionId(id: SessionId): Session {
      const next = makeSession({ ...frozen, sessionId: id })
      for (const cb of frozen.callbacks) {
        cb(id)
      }
      return next
    },

    clearSessionId(): Session {
      return makeSession({ ...frozen, sessionId: null })
    },

    addSessionFoundCallback(callback: (sessionId: string) => void): Session {
      return makeSession({
        ...frozen,
        callbacks: Object.freeze([...frozen.callbacks, callback]),
      })
    },

    removeSessionFoundCallback(callback: (sessionId: string) => void): Session {
      return makeSession({
        ...frozen,
        callbacks: Object.freeze(frozen.callbacks.filter((cb) => cb !== callback)),
      })
    },
  })
}
