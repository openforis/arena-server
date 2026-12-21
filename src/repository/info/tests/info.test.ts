import { UUIDs } from '@openforis/arena-core'

import { DB } from '../../../db'
import { DBMigrator } from '../../../db/dbMigrator'
import { InfoRepository } from '../index'
import { InfoItemKey } from '../types'

describe('InfoRepository.upsert', () => {
  // own key: appVersion is updated by the server of the API tests (running in parallel)
  const key = `test-${UUIDs.v4()}` as InfoItemKey

  beforeAll(async () => {
    await DBMigrator.migrateSchema()
  })

  afterAll(async () => {
    await InfoRepository.deleteItem(key)
    await DB.$pool.end()
  })

  test('inserts a new item', async () => {
    const item = await InfoRepository.upsert({ key, value: '1' })

    expect(item).toMatchObject({ key, value: '1' })
  })

  test('returns the existing item without updating it when the value does not change', async () => {
    const existing = await InfoRepository.getByKey(key)

    const item = await InfoRepository.upsert({ key, value: '1' })

    expect(item).toEqual(existing)
  })

  test('updates the value when it changes', async () => {
    await InfoRepository.upsert({ key, value: '2' })

    expect((await InfoRepository.getByKey(key))?.value).toBe('2')
  })
})
