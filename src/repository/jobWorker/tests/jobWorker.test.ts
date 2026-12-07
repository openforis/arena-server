import { DB } from '../../../db'
import { DBMigrator } from '../../../db/dbMigrator'
import { JobWorkerRepository } from '../index'

describe('JobWorkerRepository', () => {
  const instanceId = `test-worker-${Date.now()}`

  beforeAll(async () => {
    await DBMigrator.migrateSchema()
  })

  afterAll(async () => {
    await JobWorkerRepository.deleteByInstanceId(instanceId)
    await DB.$pool.end()
  })

  test('upsert inserts and then updates the heartbeat of a worker', async () => {
    const inserted = await JobWorkerRepository.upsert({ instanceId, concurrency: 3, runningJobs: 0 })
    expect(inserted).toMatchObject({ instanceId, concurrency: 3, runningJobs: 0 })

    const updated = await JobWorkerRepository.upsert({ instanceId, concurrency: 3, runningJobs: 2 })
    expect(updated.runningJobs).toBe(2)
    expect(updated.dateCreated).toEqual(inserted.dateCreated)
    expect(updated.dateHeartbeat.getTime()).toBeGreaterThanOrEqual(inserted.dateHeartbeat.getTime())
  })

  test('fetchAlive returns the workers with a recent heartbeat', async () => {
    await JobWorkerRepository.upsert({ instanceId, concurrency: 3, runningJobs: 1 })
    const alive = await JobWorkerRepository.fetchAlive({ maxAgeSeconds: 60 })
    expect(alive.map((worker) => worker.instanceId)).toContain(instanceId)

    await DB.none(
      `UPDATE job_worker SET date_heartbeat = date_heartbeat - interval '2 minutes' WHERE instance_id = $1`,
      [instanceId]
    )
    const aliveAfter = await JobWorkerRepository.fetchAlive({ maxAgeSeconds: 60 })
    expect(aliveAfter.map((worker) => worker.instanceId)).not.toContain(instanceId)
  })

  test('deleteByInstanceId removes the worker', async () => {
    await JobWorkerRepository.deleteByInstanceId(instanceId)
    const alive = await JobWorkerRepository.fetchAlive({ maxAgeSeconds: 3600 })
    expect(alive.map((worker) => worker.instanceId)).not.toContain(instanceId)
  })
})
