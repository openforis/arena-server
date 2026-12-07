import { JobStatus, UUIDs } from '@openforis/arena-core'

import { DB } from '../../../db'
import { DBMigrator } from '../../../db/dbMigrator'
import { ProcessEnv } from '../../../processEnv'
import { JobRepository } from '../index'
import { deleteTestSurvey, deleteTestUser, insertTestSurvey, insertTestUser } from './testUtils'

describe('JobRepository', () => {
  let userUuid: string
  let surveyId: number

  beforeAll(async () => {
    await DBMigrator.migrateSchema()
    userUuid = await insertTestUser()
    surveyId = await insertTestSurvey(userUuid)
  })

  afterAll(async () => {
    await deleteTestSurvey(surveyId)
    await deleteTestUser(userUuid)
    await DB.$pool.end()
  })

  test('insert creates a pending job, visible via getByUuid', async () => {
    const uuid = UUIDs.v4()

    const inserted = await JobRepository.insert({ uuid, userUuid, surveyId, type: 'TestJob' })
    expect(inserted.status).toBe(JobStatus.pending)

    const job = await JobRepository.getByUuid(uuid)
    expect(job).toMatchObject({ uuid, userUuid, surveyId, type: 'TestJob', status: JobStatus.pending })

    await JobRepository.updateStatus({ uuid, status: JobStatus.succeeded })
  })

  test('getByUuid returns null for an unknown job', async () => {
    await expect(JobRepository.getByUuid(UUIDs.v4())).resolves.toBeNull()
  })

  test('getActiveByUserUuid finds a pending/running job and ignores terminal ones', async () => {
    const uuid = UUIDs.v4()
    await JobRepository.insert({ uuid, userUuid, surveyId, type: 'TestJob' })

    await expect(JobRepository.getActiveByUserUuid(userUuid)).resolves.toMatchObject({ uuid })

    await JobRepository.updateStatus({ uuid, status: JobStatus.succeeded })

    await expect(JobRepository.getActiveByUserUuid(userUuid)).resolves.toBeNull()
  })

  test('getActiveBySurveyId finds a pending/running job and ignores terminal ones', async () => {
    const uuid = UUIDs.v4()
    await JobRepository.insert({ uuid, userUuid, surveyId, type: 'TestJob' })

    await expect(JobRepository.getActiveBySurveyId(surveyId)).resolves.toMatchObject({ uuid })

    await JobRepository.updateStatus({ uuid, status: JobStatus.failed })

    await expect(JobRepository.getActiveBySurveyId(surveyId)).resolves.toBeNull()
  })

  test('updateProgress refreshes processed/total', async () => {
    const uuid = UUIDs.v4()
    await JobRepository.insert({ uuid, userUuid, surveyId, type: 'TestJob' })

    await JobRepository.updateProgress({ uuid, processed: 3, total: 10 })

    const job = await JobRepository.getByUuid(uuid)
    expect(job).toMatchObject({ processed: 3, total: 10 })
  })

  test('updateStatus merges props and updates status', async () => {
    const uuid = UUIDs.v4()
    await JobRepository.insert({ uuid, userUuid, surveyId, type: 'TestJob' })

    await JobRepository.updateStatus({
      uuid,
      status: JobStatus.succeeded,
      props: { result: { count: 42 } },
    })

    const job = await JobRepository.getByUuid(uuid)
    expect(job).toMatchObject({ status: JobStatus.succeeded, props: { result: { count: 42 } } })
  })

  test('insert persists a global job with a null surveyId', async () => {
    const uuid = UUIDs.v4()

    const inserted = await JobRepository.insert({ uuid, userUuid, type: 'GlobalJob' })
    expect(inserted.surveyId).toBeNull()

    const job = await JobRepository.getByUuid(uuid)
    expect(job).toMatchObject({ uuid, userUuid, surveyId: null, type: 'GlobalJob' })

    await JobRepository.updateStatus({ uuid, status: JobStatus.succeeded })
  })

  test('insert stamps the row with this process instanceId', async () => {
    const uuid = UUIDs.v4()

    const inserted = await JobRepository.insert({ uuid, userUuid, surveyId, type: 'TestJob' })
    expect(inserted.instanceId).toBe(ProcessEnv.instanceId)

    await JobRepository.updateStatus({ uuid, status: JobStatus.succeeded })
  })

  test('failOrphanedByInstanceId fails pending/running rows owned by that instance', async () => {
    const uuidPending = UUIDs.v4()
    const uuidRunning = UUIDs.v4()
    const uuidAlreadyDone = UUIDs.v4()

    await JobRepository.insert({ uuid: uuidPending, userUuid, surveyId, type: 'TestJob' })
    await JobRepository.insert({ uuid: uuidRunning, userUuid, surveyId, type: 'TestJob' })
    await JobRepository.updateStatus({ uuid: uuidRunning, status: JobStatus.running })
    await JobRepository.insert({ uuid: uuidAlreadyDone, userUuid, surveyId, type: 'TestJob' })
    await JobRepository.updateStatus({ uuid: uuidAlreadyDone, status: JobStatus.succeeded })

    const failedCount = await JobRepository.failOrphanedByInstanceId(ProcessEnv.instanceId)
    expect(failedCount).toBeGreaterThanOrEqual(2)

    await expect(JobRepository.getByUuid(uuidPending)).resolves.toMatchObject({ status: JobStatus.failed })
    await expect(JobRepository.getByUuid(uuidRunning)).resolves.toMatchObject({ status: JobStatus.failed })
    // untouched: was already terminal before the call
    await expect(JobRepository.getByUuid(uuidAlreadyDone)).resolves.toMatchObject({ status: JobStatus.succeeded })
  })

  test('failOrphanedByInstanceId ignores rows owned by a different instance', async () => {
    const uuid = UUIDs.v4()
    await JobRepository.insert({ uuid, userUuid, surveyId, type: 'TestJob' })

    const failedCount = await JobRepository.failOrphanedByInstanceId('some-other-dyno-instance')
    expect(failedCount).toBe(0)

    await expect(JobRepository.getByUuid(uuid)).resolves.toMatchObject({ status: JobStatus.pending })

    await JobRepository.updateStatus({ uuid, status: JobStatus.succeeded })
  })

  test('insert stores the job params', async () => {
    const uuid = UUIDs.v4()
    const params = { cycle: '0', options: { includeFiles: true }, inputFileId: UUIDs.v4() }

    const inserted = await JobRepository.insert({ uuid, userUuid, surveyId, type: 'TestJob', params })
    expect(inserted.params).toEqual(params)
    await expect(JobRepository.getByUuid(uuid)).resolves.toMatchObject({ params })

    await JobRepository.updateStatus({ uuid, status: JobStatus.succeeded })
  })

  test('updateSummary stores the summary in props, keeping the other props', async () => {
    const uuid = UUIDs.v4()
    await JobRepository.insert({ uuid, userUuid, surveyId, type: 'TestJob' })
    await JobRepository.updateStatus({ uuid, status: JobStatus.running, props: { startTime: 'start' } })

    await JobRepository.updateSummary({ uuid, summary: { innerJobs: [{ type: 'InnerJob' }], currentInnerJobIndex: 0 } })
    await JobRepository.updateSummary({ uuid, summary: { innerJobs: [{ type: 'InnerJob' }], currentInnerJobIndex: 1 } })

    const job = await JobRepository.getByUuid(uuid)
    expect(job?.props).toEqual({
      startTime: 'start',
      summary: { innerJobs: [{ type: 'InnerJob' }], currentInnerJobIndex: 1 },
    })

    await JobRepository.updateStatus({ uuid, status: JobStatus.succeeded })
  })

  test('cancelPending cancels only a pending job', async () => {
    const uuidPending = UUIDs.v4()
    const uuidRunning = UUIDs.v4()
    await JobRepository.insert({ uuid: uuidPending, userUuid, surveyId, type: 'TestJob' })
    await JobRepository.insert({ uuid: uuidRunning, userUuid, surveyId, type: 'TestJob' })
    await JobRepository.updateStatus({ uuid: uuidRunning, status: JobStatus.running })

    await expect(JobRepository.cancelPending(uuidPending)).resolves.toMatchObject({ status: JobStatus.canceled })
    await expect(JobRepository.cancelPending(uuidRunning)).resolves.toBeNull()
    await expect(JobRepository.getByUuid(uuidRunning)).resolves.toMatchObject({ status: JobStatus.running })

    await JobRepository.updateStatus({ uuid: uuidRunning, status: JobStatus.succeeded })
  })

  describe('claimNext', () => {
    const instanceId = 'test-worker'
    const otherUserUuids: string[] = []
    let otherSurveyId: number

    const insertUser = async () => {
      const uuid = await insertTestUser()
      otherUserUuids.push(uuid)
      return uuid
    }

    beforeAll(async () => {
      // no other active job of this instance: the claims would pick them
      await JobRepository.failOrphanedByInstanceId(ProcessEnv.instanceId)
      await JobRepository.failOrphanedByInstanceId(instanceId)
      otherSurveyId = await insertTestSurvey(userUuid)
    })

    afterEach(async () => {
      await JobRepository.failOrphanedByInstanceId(ProcessEnv.instanceId)
      await JobRepository.failOrphanedByInstanceId(instanceId)
    })

    afterAll(async () => {
      await deleteTestSurvey(otherSurveyId)
      for (const uuid of otherUserUuids) {
        await deleteTestUser(uuid)
      }
    })

    test('returns null when no job is pending', async () => {
      await expect(JobRepository.claimNext({ instanceId })).resolves.toBeNull()
    })

    test('claims jobs without survey first, then by creation date, one per user and survey', async () => {
      const userA = userUuid
      const userB = await insertUser()
      const userC = await insertUser()
      const jobA = UUIDs.v4()
      const jobB = UUIDs.v4()
      const jobGlobal = UUIDs.v4()
      const jobGlobal2 = UUIDs.v4()
      await JobRepository.insert({ uuid: jobA, userUuid: userA, surveyId, type: 'TestJob' })
      await JobRepository.insert({ uuid: jobB, userUuid: userB, surveyId, type: 'TestJob' })
      await JobRepository.insert({ uuid: jobGlobal, userUuid: userC, type: 'GlobalJob' })

      const claimedGlobal = await JobRepository.claimNext({ instanceId })
      expect(claimedGlobal).toMatchObject({ uuid: jobGlobal, status: JobStatus.running, instanceId })

      await expect(JobRepository.claimNext({ instanceId })).resolves.toMatchObject({ uuid: jobA })
      // survey busy (jobA) and only one global job at a time
      await JobRepository.insert({ uuid: jobGlobal2, userUuid: userB, type: 'GlobalJob' })
      await expect(JobRepository.claimNext({ instanceId })).resolves.toBeNull()

      await JobRepository.updateStatus({ uuid: jobA, status: JobStatus.succeeded })
      await expect(JobRepository.claimNext({ instanceId })).resolves.toMatchObject({ uuid: jobB })
      // user B busy (jobB)
      await JobRepository.updateStatus({ uuid: jobGlobal, status: JobStatus.succeeded })
      await expect(JobRepository.claimNext({ instanceId })).resolves.toBeNull()

      await JobRepository.updateStatus({ uuid: jobB, status: JobStatus.succeeded })
      await expect(JobRepository.claimNext({ instanceId })).resolves.toMatchObject({ uuid: jobGlobal2 })
    })

    test('jobs of different users and surveys run at the same time', async () => {
      const userB = await insertUser()
      const job1 = UUIDs.v4()
      const job2 = UUIDs.v4()
      await JobRepository.insert({ uuid: job1, userUuid, surveyId, type: 'TestJob' })
      await JobRepository.insert({ uuid: job2, userUuid: userB, surveyId: otherSurveyId, type: 'TestJob' })

      await expect(JobRepository.claimNext({ instanceId })).resolves.toMatchObject({ uuid: job1 })
      await expect(JobRepository.claimNext({ instanceId })).resolves.toMatchObject({ uuid: job2 })
    })

    test('concurrent claims never run two jobs of the same survey', async () => {
      const userB = await insertUser()
      await JobRepository.insert({ uuid: UUIDs.v4(), userUuid, surveyId, type: 'TestJob' })
      await JobRepository.insert({ uuid: UUIDs.v4(), userUuid: userB, surveyId, type: 'TestJob' })

      const claimed = await Promise.all([
        JobRepository.claimNext({ instanceId: 'worker-1' }),
        JobRepository.claimNext({ instanceId: 'worker-2' }),
      ])
      expect(claimed.filter(Boolean)).toHaveLength(1)

      for (const id of ['worker-1', 'worker-2']) {
        await JobRepository.failOrphanedByInstanceId(id)
      }
    })
  })
})
