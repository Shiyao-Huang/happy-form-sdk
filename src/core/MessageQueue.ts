/**
 * Immutable message queue with mode-aware batching.
 * Extracted from happy-cli MessageQueue2, decoupled from logger.
 */

interface QueueItem<T> {
  message: string
  mode: T
  modeHash: string
  isolate: boolean
}

export type MessageCallback<T> = (message: string, mode: T) => void
export type BatchResult<T> = {
  message: string
  mode: T
  hash: string
  isolate: boolean
} | null

export class MessageQueue<T> {
  private queue: QueueItem<T>[] = []
  private waiter: ((hasMessages: boolean) => void) | null = null
  private closed = false
  private onMessageHandler: MessageCallback<T> | null = null
  private modeHasher: (mode: T) => string

  constructor(
    modeHasher: (mode: T) => string,
    onMessageHandler: MessageCallback<T> | null = null,
  ) {
    this.modeHasher = modeHasher
    this.onMessageHandler = onMessageHandler
  }

  /** Push a message to the queue */
  push(message: string, mode: T): void {
    this.assertOpen()
    const modeHash = this.modeHasher(mode)

    this.queue.push({ message, mode, modeHash, isolate: false })
    this.notifyHandler(message, mode)
    this.notifyWaiter()
  }

  /** Push an isolated message, clearing any pending messages */
  pushIsolate(message: string, mode: T): void {
    this.assertOpen()
    const modeHash = this.modeHasher(mode)

    this.queue = [{ message, mode, modeHash, isolate: true }]
    this.notifyHandler(message, mode)
    this.notifyWaiter()
  }

  /** Push a message to the front of the queue */
  unshift(message: string, mode: T): void {
    this.assertOpen()
    const modeHash = this.modeHasher(mode)

    this.queue.unshift({ message, mode, modeHash, isolate: false })
    this.notifyHandler(message, mode)
    this.notifyWaiter()
  }

  /** Reset queue to empty state, un-closing it */
  reset(): void {
    this.queue = []
    this.closed = false
    this.waiter = null
  }

  /** Close the queue - no more messages can be pushed */
  close(): void {
    this.closed = true
    if (this.waiter) {
      const w = this.waiter
      this.waiter = null
      w(false)
    }
  }

  isClosed(): boolean {
    return this.closed
  }

  size(): number {
    return this.queue.length
  }

  /** Wait for a batch of same-mode messages */
  async waitForBatch(abortSignal?: AbortSignal): Promise<BatchResult<T>> {
    if (this.queue.length > 0) {
      return this.collectBatch()
    }

    if (this.closed || abortSignal?.aborted) {
      return null
    }

    const hasMessages = await this.waitForMessages(abortSignal)
    if (!hasMessages) return null

    return this.collectBatch()
  }

  private assertOpen(): void {
    if (this.closed) {
      throw new Error('Cannot push to closed queue')
    }
  }

  private notifyHandler(message: string, mode: T): void {
    this.onMessageHandler?.(message, mode)
  }

  private notifyWaiter(): void {
    if (this.waiter) {
      const w = this.waiter
      this.waiter = null
      w(true)
    }
  }

  private collectBatch(): BatchResult<T> {
    if (this.queue.length === 0) return null

    const first = this.queue[0]
    const messages: string[] = []

    if (first.isolate) {
      const item = this.queue.shift()!
      messages.push(item.message)
    } else {
      while (
        this.queue.length > 0 &&
        this.queue[0].modeHash === first.modeHash &&
        !this.queue[0].isolate
      ) {
        messages.push(this.queue.shift()!.message)
      }
    }

    return {
      message: messages.join('\n'),
      mode: first.mode,
      hash: first.modeHash,
      isolate: first.isolate,
    }
  }

  private waitForMessages(abortSignal?: AbortSignal): Promise<boolean> {
    return new Promise((resolve) => {
      let abortHandler: (() => void) | null = null

      if (abortSignal) {
        abortHandler = () => {
          if (this.waiter === waiterFunc) {
            this.waiter = null
          }
          resolve(false)
        }
        abortSignal.addEventListener('abort', abortHandler)
      }

      const waiterFunc = (hasMessages: boolean) => {
        if (abortHandler && abortSignal) {
          abortSignal.removeEventListener('abort', abortHandler)
        }
        resolve(hasMessages)
      }

      if (this.queue.length > 0) {
        if (abortHandler && abortSignal) {
          abortSignal.removeEventListener('abort', abortHandler)
        }
        resolve(true)
        return
      }

      if (this.closed || abortSignal?.aborted) {
        if (abortHandler && abortSignal) {
          abortSignal.removeEventListener('abort', abortHandler)
        }
        resolve(false)
        return
      }

      this.waiter = waiterFunc
    })
  }
}
