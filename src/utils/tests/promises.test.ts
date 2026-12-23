import { createConcurrencyLimiter, mapWithConcurrency } from '../promises'

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const trackConcurrency = () => {
  let running = 0
  let maxRunning = 0
  const run = async <R>(value: R): Promise<R> => {
    running++
    maxRunning = Math.max(maxRunning, running)
    await delay(5)
    running--
    return value
  }
  return { run, getMaxRunning: () => maxRunning }
}

describe('mapWithConcurrency', () => {
  test('keeps the order of the items and limits the concurrent calls', async () => {
    const { run, getMaxRunning } = trackConcurrency()

    const results = await mapWithConcurrency([1, 2, 3, 4, 5], 2, (item) => run(item * 10))

    expect(results).toEqual([10, 20, 30, 40, 50])
    expect(getMaxRunning()).toBe(2)
  })

  test('works with no items', async () => {
    expect(await mapWithConcurrency([], 3, async (item) => item)).toEqual([])
  })
})

describe('createConcurrencyLimiter', () => {
  test('limits the concurrent calls, also when one of them fails', async () => {
    const { run, getMaxRunning } = trackConcurrency()
    const limit = createConcurrencyLimiter(2)

    const results = await Promise.allSettled([
      limit(() => run(1)),
      limit(() => Promise.reject(new Error('failed'))),
      limit(() => run(3)),
      limit(() => run(4)),
    ])

    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected', 'fulfilled', 'fulfilled'])
    expect(getMaxRunning()).toBeLessThanOrEqual(2)
  })
})
