/**
 * Maps the items with an async function, running at most `concurrency` calls at the same time.
 * The results keep the order of the items.
 */
export const mapWithConcurrency = async <T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> => {
  const results: R[] = new Array(items.length)
  let nextIndex = 0
  const worker = async (): Promise<void> => {
    while (nextIndex < items.length) {
      const index = nextIndex++
      results[index] = await fn(items[index], index)
    }
  }
  const workersCount = Math.max(1, Math.min(concurrency, items.length))
  await Promise.all(Array.from({ length: workersCount }, worker))
  return results
}

/**
 * Limits the number of async calls running at the same time: the returned function queues the calls beyond the limit.
 */
export const createConcurrencyLimiter = (concurrency: number) => {
  let running = 0
  const queue: Array<() => void> = []
  const next = (): void => {
    running--
    queue.shift()?.()
  }
  return async <R>(fn: () => Promise<R>): Promise<R> => {
    if (running >= concurrency) {
      await new Promise<void>((resolve) => queue.push(resolve))
    }
    running++
    try {
      return await fn()
    } finally {
      next()
    }
  }
}
