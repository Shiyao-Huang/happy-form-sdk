import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import type { AgentProcess, ProcessRunner, ProcessSpawnOptions } from '@/core/AgentProcess'

export class TestAgentProcess extends EventEmitter implements AgentProcess {
  readonly stdout = new PassThrough()
  readonly stderr = new PassThrough()
  readonly stdin = new PassThrough()
  killed = false
  killSignal: NodeJS.Signals | number | undefined

  kill(signal?: NodeJS.Signals | number): boolean {
    this.killed = true
    this.killSignal = signal
    this.emit('exit', null, signal ?? 'SIGTERM')
    return true
  }

  exit(code: number | null, signal: NodeJS.Signals | null = null): void {
    this.emit('exit', code, signal)
  }
}

export interface SpawnCall {
  command: string
  args: string[]
  options: ProcessSpawnOptions
  process: TestAgentProcess
}

export class TestProcessRunner implements ProcessRunner {
  readonly calls: SpawnCall[] = []

  spawn(command: string, args: string[], options: ProcessSpawnOptions): AgentProcess {
    const process = new TestAgentProcess()
    this.calls.push({ command, args, options, process })
    return process
  }

  get lastCall(): SpawnCall {
    const call = this.calls.at(-1)
    if (!call) {
      throw new Error('No process has been spawned')
    }
    return call
  }
}
