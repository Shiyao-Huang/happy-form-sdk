import { describe, it, expect } from 'vitest'
import { MessageQueue } from '@/core/MessageQueue'

describe('MessageQueue', () => {
  const hashMode = (m: { id: string }) => m.id

  it('pushes and retrieves messages', async () => {
    const q = new MessageQueue(hashMode)
    q.push('hello', { id: 'a' })

    const batch = await q.waitForBatch()
    expect(batch).not.toBeNull()
    expect(batch!.message).toBe('hello')
    expect(batch!.mode).toEqual({ id: 'a' })
  })

  it('batches messages with same mode hash', async () => {
    const q = new MessageQueue(hashMode)
    q.push('msg1', { id: 'a' })
    q.push('msg2', { id: 'a' })

    const batch = await q.waitForBatch()
    expect(batch!.message).toBe('msg1\nmsg2')
  })

  it('does not batch messages with different mode hash', async () => {
    const q = new MessageQueue(hashMode)
    q.push('msg1', { id: 'a' })
    q.push('msg2', { id: 'b' })

    const batch = await q.waitForBatch()
    expect(batch!.message).toBe('msg1')
  })

  it('returns null when closed with no messages', async () => {
    const q = new MessageQueue(hashMode)
    q.close()
    const batch = await q.waitForBatch()
    expect(batch).toBeNull()
  })

  it('throws on push when closed', () => {
    const q = new MessageQueue(hashMode)
    q.close()
    expect(() => q.push('hello', { id: 'a' })).toThrow('Cannot push to closed queue')
  })

  it('pushIsolate clears pending and delivers alone', async () => {
    const q = new MessageQueue(hashMode)
    q.push('pending1', { id: 'a' })
    q.push('pending2', { id: 'a' })
    q.pushIsolate('isolated', { id: 'b' })

    const batch = await q.waitForBatch()
    expect(batch!.message).toBe('isolated')
    expect(batch!.isolate).toBe(true)
  })

  it('unshift places message at front', async () => {
    const q = new MessageQueue(hashMode)
    q.push('second', { id: 'a' })
    q.unshift('first', { id: 'a' })

    const batch = await q.waitForBatch()
    expect(batch!.message).toBe('first\nsecond')
  })

  it('resets queue to empty state', async () => {
    const q = new MessageQueue(hashMode)
    q.push('msg', { id: 'a' })
    q.close()
    q.reset()

    expect(q.isClosed()).toBe(false)
    expect(q.size()).toBe(0)
  })

  it('reports correct size', () => {
    const q = new MessageQueue(hashMode)
    expect(q.size()).toBe(0)
    q.push('a', { id: 'x' })
    q.push('b', { id: 'x' })
    expect(q.size()).toBe(2)
  })

  it('isClosed reports state correctly', () => {
    const q = new MessageQueue(hashMode)
    expect(q.isClosed()).toBe(false)
    q.close()
    expect(q.isClosed()).toBe(true)
  })

  it('triggers onMessage callback on push', () => {
    const received: Array<{ msg: string; mode: { id: string } }> = []
    const q = new MessageQueue(hashMode, (msg, mode) => {
      received.push({ msg, mode })
    })
    q.push('hello', { id: 'a' })
    expect(received).toEqual([{ msg: 'hello', mode: { id: 'a' } }])
  })

  it('waitForBatch returns null on abort', async () => {
    const q = new MessageQueue(hashMode)
    const controller = new AbortController()
    controller.abort()

    const batch = await q.waitForBatch(controller.signal)
    expect(batch).toBeNull()
  })

  it('waitForBatch returns null when abort fires while waiting', async () => {
    const q = new MessageQueue(hashMode)
    const controller = new AbortController()

    const pending = q.waitForBatch(controller.signal)
    controller.abort()
    const batch = await pending
    expect(batch).toBeNull()
  })

  it('waitForBatch resolves when message arrives while waiting', async () => {
    const q = new MessageQueue(hashMode)

    const pending = q.waitForBatch()
    // Push after waitForBatch started waiting
    q.push('delayed', { id: 'a' })
    const batch = await pending
    expect(batch).not.toBeNull()
    expect(batch!.message).toBe('delayed')
  })

  it('waitForBatch returns null when closed while waiting', async () => {
    const q = new MessageQueue(hashMode)

    const pending = q.waitForBatch()
    q.close()
    const batch = await pending
    expect(batch).toBeNull()
  })

  it('close wakes up waiting waiter with false', async () => {
    const q = new MessageQueue(hashMode)
    const pending = q.waitForBatch()
    q.close()
    await expect(pending).resolves.toEqual(null)
  })

  it('collectBatch returns null on empty queue after drain', async () => {
    const q = new MessageQueue(hashMode)
    q.push('msg', { id: 'a' })
    const batch1 = await q.waitForBatch()
    expect(batch1!.message).toBe('msg')
    // queue is now empty, push to unblock next waitForBatch
    const pending = q.waitForBatch()
    q.push('after-empty', { id: 'b' })
    const result = await pending
    expect(result!.message).toBe('after-empty')
  })

  it('collectBatch isolates first message when isolate=true', async () => {
    const q = new MessageQueue(hashMode)
    q.pushIsolate('solo', { id: 'a' })
    const batch = await q.waitForBatch()
    expect(batch!.message).toBe('solo')
    expect(batch!.isolate).toBe(true)
    // queue should be empty after isolate consumed
    expect(q.size()).toBe(0)
  })

  it('pushIsolate clears pending messages then adds itself', async () => {
    const q = new MessageQueue(hashMode)
    q.push('msg1', { id: 'a' })
    q.pushIsolate('isolated', { id: 'a' })
    // pushIsolate clears queue, so only 'isolated' remains
    const batch1 = await q.waitForBatch()
    expect(batch1!.message).toBe('isolated')
    expect(batch1!.isolate).toBe(true)
  })

  it('throws on pushIsolate when closed', () => {
    const q = new MessageQueue(hashMode)
    q.close()
    expect(() => q.pushIsolate('x', { id: 'a' })).toThrow('Cannot push to closed queue')
  })

  it('throws on unshift when closed', () => {
    const q = new MessageQueue(hashMode)
    q.close()
    expect(() => q.unshift('x', { id: 'a' })).toThrow('Cannot push to closed queue')
  })

  it('triggers onMessage callback on pushIsolate', () => {
    const received: Array<{ msg: string; mode: { id: string } }> = []
    const q = new MessageQueue(hashMode, (msg, mode) => {
      received.push({ msg, mode })
    })
    q.pushIsolate('solo', { id: 'a' })
    expect(received).toEqual([{ msg: 'solo', mode: { id: 'a' } }])
  })

  it('triggers onMessage callback on unshift', () => {
    const received: Array<{ msg: string; mode: { id: string } }> = []
    const q = new MessageQueue(hashMode, (msg, mode) => {
      received.push({ msg, mode })
    })
    q.unshift('first', { id: 'a' })
    expect(received).toEqual([{ msg: 'first', mode: { id: 'a' } }])
  })

  it('waitForBatch with abort signal resolves null if already aborted and queue empty', async () => {
    const q = new MessageQueue(hashMode)
    const ac = new AbortController()
    ac.abort()
    const result = await q.waitForBatch(ac.signal)
    expect(result).toBeNull()
  })
})
