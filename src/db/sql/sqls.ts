import type { Column } from '../column'

export const SQLs = {
  createAlias: (name: string): string =>
    // add '_' prefix to avoid collision with reserved words
    `_${name
      .split('_')
      .map((word) => word[0])
      .join('')}`,
  /**
   * Condition on a UTC timestamp column being older than the number of milliseconds in the given query parameter.
   */
  olderThanMs: (column: Column, param: string): string =>
    `${column} < (now() AT TIME ZONE 'UTC') - ${param} * interval '1 millisecond'`,
}
