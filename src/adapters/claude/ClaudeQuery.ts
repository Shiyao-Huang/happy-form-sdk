/**
 * Claude Query - builds CLI arguments for Claude Code process spawning.
 * Extracted from happy-cli claude/sdk/query.ts, decoupled from process management.
 */

export interface ClaudeSpawnOptions {
  prompt: string
  cwd: string
  model?: string
  permissionMode?: string
  customSystemPrompt?: string
  appendSystemPrompt?: string
  allowedTools?: string[]
  disallowedTools?: string[]
  mcpServers?: Record<string, unknown>
  resume?: string
  continue?: boolean
  maxTurns?: number
  streamInput?: boolean
  settingsPath?: string
}

/**
 * Build CLI arguments for spawning Claude Code.
 * Returns the argument array suitable for child_process.spawn.
 */
export function buildClaudeArgs(options: ClaudeSpawnOptions): string[] {
  if ('fallbackModel' in options) {
    throw new Error('fallbackModel is forbidden because fallback can hide real backend failures')
  }

  const args = ['--output-format', 'stream-json', '--verbose']

  if (options.customSystemPrompt) {
    args.push('--system-prompt', options.customSystemPrompt)
  }
  if (options.appendSystemPrompt) {
    args.push('--append-system-prompt', options.appendSystemPrompt)
  }
  if (options.maxTurns) {
    args.push('--max-turns', options.maxTurns.toString())
  }
  if (options.model) {
    args.push('--model', options.model)
  }
  if (options.continue) {
    args.push('--continue')
  }
  if (options.resume) {
    args.push('--resume', options.resume)
  }
  if (options.allowedTools && options.allowedTools.length > 0) {
    args.push('--allowedTools', options.allowedTools.join(','))
  }
  if (options.disallowedTools && options.disallowedTools.length > 0) {
    args.push('--disallowedTools', options.disallowedTools.join(','))
  }
  if (options.mcpServers && Object.keys(options.mcpServers).length > 0) {
    args.push('--mcp-config', JSON.stringify({ mcpServers: options.mcpServers }))
  }
  if (options.permissionMode) {
    args.push('--permission-mode', options.permissionMode)
  }
  if (options.settingsPath) {
    args.push('--settings', options.settingsPath)
  }
  if (options.streamInput) {
    args.push('--input-format', 'stream-json')
  } else {
    args.push('--print', options.prompt.trim())
  }

  return args
}
