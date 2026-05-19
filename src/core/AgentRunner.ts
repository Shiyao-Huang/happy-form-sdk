/**
 * AgentRunner - high-level orchestration layer.
 * Manages provider backends, cc-switch routing, and session lifecycle.
 */

import type { AgentBackend } from './AgentBackend'
import type { AgentProvider, RunOptions, SessionId } from './types'
import type { ProviderConfig } from '@/config/ProviderConfig'
import { resolveProvider } from '@/config/ProviderConfig'
import { ClaudeAdapter } from '@/adapters/claude/ClaudeAdapter'
import { CodexAdapter } from '@/adapters/codex/CodexAdapter'
import { assertFallbackModelForbidden, type ProcessSessionStatus } from './AgentProcess'

export interface Runner {
  run(prompt: string, options?: RunOptions): AsyncIterableIterator<unknown>
  resume(sessionId: SessionId, prompt: string, options?: RunOptions): AsyncIterableIterator<unknown>
  switchProvider(provider: AgentProvider): void
  getCurrentProvider(): AgentProvider
  resolveProviderForOptions(options?: Partial<RunOptions>): AgentProvider
  cancelSession(sessionId: SessionId, provider?: AgentProvider): Promise<void>
  closeSession(sessionId: SessionId, provider?: AgentProvider): Promise<void>
  archiveSession(sessionId: SessionId, reason?: string, provider?: AgentProvider): Promise<void>
  getSessionStatus(sessionId: SessionId, provider?: AgentProvider): ProcessSessionStatus | null
  close(): Promise<void>
  isClosed(): boolean
}

/**
 * Create a new AgentRunner with the given provider configuration.
 *
 * Manages a pool of AgentBackend instances (one per provider)
 * and routes run calls to the appropriate backend based on cc-switch rules.
 */
export function createRunner(config: ProviderConfig): Runner {
  let currentProvider: AgentProvider = config.defaultProvider
  let closed = false

  const backends = new Map<AgentProvider, AgentBackend>()

  function getBackend(provider: AgentProvider): AgentBackend {
    let backend = backends.get(provider)
    if (!backend) {
      backend = createBackend(provider, config)
      backends.set(provider, backend)
    }
    return backend
  }

  function findBackendForSession(sessionId: SessionId, provider?: AgentProvider): AgentBackend {
    if (provider) {
      return getBackend(provider)
    }
    for (const backend of backends.values()) {
      if (backend.getSessionStatus(sessionId)) {
        return backend
      }
    }
    return getBackend(currentProvider)
  }

  return {
    getCurrentProvider(): AgentProvider {
      return currentProvider
    },

    switchProvider(provider: AgentProvider): void {
      currentProvider = provider
    },

    resolveProviderForOptions(options?: Partial<RunOptions>): AgentProvider {
      return resolveProvider(config, {
        provider: options?.provider,
        model: options?.model,
      })
    },

    run(prompt: string, options?: RunOptions): AsyncIterableIterator<unknown> {
      if (closed) {
        throw new Error('Runner is closed')
      }

      const resolvedProvider = resolveProvider(config, {
        provider: options?.provider ?? (currentProvider !== config.defaultProvider ? currentProvider : undefined),
        model: options?.model,
      })

      const backend = getBackend(resolvedProvider)
      const cwd = options?.cwd ?? process.cwd()

      return createRunStream(backend, prompt, {
        ...options,
        cwd,
      })
    },

    resume(sessionId: SessionId, prompt: string, options?: RunOptions): AsyncIterableIterator<unknown> {
      if (closed) {
        throw new Error('Runner is closed')
      }

      const provider = resolveProvider(config, {
        provider: options?.provider ?? (currentProvider !== config.defaultProvider ? currentProvider : undefined),
        model: options?.model,
      })
      const backend = findBackendForSession(sessionId, provider)
      const cwd = options?.cwd ?? process.cwd()
      return createResumeStream(backend, sessionId, prompt, {
        ...options,
        cwd,
      })
    },

    async cancelSession(sessionId: SessionId, provider?: AgentProvider): Promise<void> {
      await findBackendForSession(sessionId, provider).cancel(sessionId)
    },

    async closeSession(sessionId: SessionId, provider?: AgentProvider): Promise<void> {
      await findBackendForSession(sessionId, provider).closeSession(sessionId)
    },

    async archiveSession(sessionId: SessionId, reason?: string, provider?: AgentProvider): Promise<void> {
      await findBackendForSession(sessionId, provider).archiveSession(sessionId, reason)
    },

    getSessionStatus(sessionId: SessionId, provider?: AgentProvider): ProcessSessionStatus | null {
      if (provider) {
        return backends.get(provider)?.getSessionStatus(sessionId) ?? null
      }
      for (const backend of backends.values()) {
        const status = backend.getSessionStatus(sessionId)
        if (status) return status
      }
      return null
    },

    async close(): Promise<void> {
      closed = true
      for (const [, backend] of backends) {
        await backend.dispose()
      }
      backends.clear()
    },

    isClosed(): boolean {
      return closed
    },
  }
}

function createBackend(provider: AgentProvider, config: ProviderConfig): AgentBackend {
  switch (provider) {
    case 'claude':
      return new ClaudeAdapter(config.providers.claude)
    case 'codex':
      return new CodexAdapter(config.providers.codex)
  }
}

async function* createRunStream(
  backend: AgentBackend,
  prompt: string,
  options: RunOptions,
): AsyncIterableIterator<unknown> {
  assertFallbackModelForbidden(options)
  const startOpts = {
    cwd: options.cwd,
    model: options.model,
    permissionMode: options.permissionMode,
    env: options.env,
    allowedTools: options.allowedTools,
    disallowedTools: options.disallowedTools,
    customSystemPrompt: options.customSystemPrompt,
    appendSystemPrompt: options.appendSystemPrompt,
    mcpServers: options.mcpServers,
    abortSignal: options.abortSignal,
  }

  const { sessionId } = await backend.startSession(prompt, startOpts)

  yield { type: 'session_start', sessionId }

  // Backend process signals are bridged through adapter.onMessage(); the run
  // iterator keeps a compact lifecycle envelope for callers that only await runs.
  yield { type: 'result', sessionId, subtype: 'success' }
}

async function* createResumeStream(
  backend: AgentBackend,
  sessionId: SessionId,
  prompt: string,
  options: RunOptions,
): AsyncIterableIterator<unknown> {
  assertFallbackModelForbidden(options)
  const startOpts = {
    cwd: options.cwd,
    model: options.model,
    permissionMode: options.permissionMode,
    env: options.env,
    allowedTools: options.allowedTools,
    disallowedTools: options.disallowedTools,
    customSystemPrompt: options.customSystemPrompt,
    appendSystemPrompt: options.appendSystemPrompt,
    mcpServers: options.mcpServers,
    abortSignal: options.abortSignal,
  }

  const { sessionId: resumedSessionId } = await backend.resumeSession(sessionId, prompt, startOpts)

  yield { type: 'session_resume', sessionId: resumedSessionId }
  yield { type: 'result', sessionId: resumedSessionId, subtype: 'success' }
}
