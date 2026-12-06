import { DB } from '../../../db'
import { DBMigrator } from '../../../db/dbMigrator'
import { lookupCountry } from '../../../service/geoIp'
import { recordUserAppUsage } from '../../../service/userAccess'
import { UserAuthTokenServiceServer } from '../../../service/userAuthToken'
import { deleteTestUser, insertTestUser } from '../../connectedSocket/tests/testUtils'
import { UserAppUsageRepository, UserAppUsageType } from '../index'

type AppUsageRow = {
  app_id: string
  app_version: string
  platform: string
  logins_count: number
  refreshes_count: number
  connections_count: number
  country: string | null
  user_agent: string | null
}

const fetchRows = (userUuid: string): Promise<AppUsageRow[]> =>
  DB.manyOrNone(
    `SELECT app_id, app_version, platform, logins_count, refreshes_count, connections_count, country, user_agent
     FROM user_app_usage WHERE user_uuid = $1 ORDER BY app_id, app_version, platform`,
    [userUuid]
  )

const webApp = { appId: 'arena', appVersion: '3.0.4', platform: 'web' }

describe('UserAppUsageRepository', () => {
  let userUuid: string

  beforeAll(async () => {
    await DBMigrator.migrateSchema()
  })

  beforeEach(async () => {
    userUuid = await insertTestUser()
  })

  afterEach(async () => {
    await deleteTestUser(userUuid)
  })

  afterAll(async () => {
    await DB.$pool.end()
  })

  test('record counts the activities of the same day and app in one row', async () => {
    await UserAppUsageRepository.record({ userUuid, type: UserAppUsageType.login, ...webApp, userAgent: 'agent 1' })
    await UserAppUsageRepository.record({ userUuid, type: UserAppUsageType.connection, ...webApp, userAgent: null })
    await UserAppUsageRepository.record({
      userUuid,
      type: UserAppUsageType.connection,
      ...webApp,
      userAgent: 'agent 2',
    })
    await UserAppUsageRepository.record({ userUuid, type: UserAppUsageType.refresh, ...webApp })

    const rows = await fetchRows(userUuid)
    expect(rows).toEqual([
      {
        app_id: 'arena',
        app_version: '3.0.4',
        platform: 'web',
        logins_count: 1,
        refreshes_count: 1,
        connections_count: 2,
        country: null,
        // a missing user agent keeps the last known one
        user_agent: 'agent 2',
      },
    ])
  })

  test('record keeps a row for every app version and platform', async () => {
    await UserAppUsageRepository.record({ userUuid, type: UserAppUsageType.login, ...webApp })
    await UserAppUsageRepository.record({
      userUuid,
      type: UserAppUsageType.login,
      appId: 'am',
      appVersion: '2.1.0',
      platform: 'android',
    })
    await UserAppUsageRepository.record({ userUuid, type: UserAppUsageType.login, ...webApp, appVersion: '3.0.5' })

    const rows = await fetchRows(userUuid)
    expect(rows.map((row) => `${row.app_id} ${row.app_version} ${row.platform}`)).toEqual([
      'am 2.1.0 android',
      'arena 3.0.4 web',
      'arena 3.0.5 web',
    ])
  })

  test('record updates the country only when known', async () => {
    await UserAppUsageRepository.record({ userUuid, type: UserAppUsageType.login, ...webApp, country: 'IT' })
    await UserAppUsageRepository.record({ userUuid, type: UserAppUsageType.connection, ...webApp, country: null })
    expect((await fetchRows(userUuid))[0].country).toBe('IT')

    await UserAppUsageRepository.record({ userUuid, type: UserAppUsageType.refresh, ...webApp, country: 'FR' })
    expect((await fetchRows(userUuid))[0].country).toBe('FR')
  })

  test('recordUserAppUsage stores the country of the IP address', async () => {
    await recordUserAppUsage({ userUuid, type: UserAppUsageType.connection, ipAddress: '8.8.8.8' })
    await recordUserAppUsage({ userUuid, type: UserAppUsageType.connection, ipAddress: '10.0.0.1' })

    const rows = await fetchRows(userUuid)
    expect(rows).toEqual([expect.objectContaining({ country: await lookupCountry('8.8.8.8'), connections_count: 2 })])
    expect(rows[0].country).toMatch(/^[A-Z]{2}$/)
  })

  test('recordUserAppUsage stores a missing app info as empty values and never throws', async () => {
    await recordUserAppUsage({ userUuid, type: UserAppUsageType.connection, appInfo: undefined })
    // unknown user: the foreign key error is only logged
    await expect(
      recordUserAppUsage({ userUuid: '00000000-0000-0000-0000-000000000000', type: UserAppUsageType.login })
    ).resolves.toBeUndefined()

    const rows = await fetchRows(userUuid)
    expect(rows).toEqual([expect.objectContaining({ app_id: '', app_version: '', platform: '', connections_count: 1 })])
  })

  test('sign-in and session refresh are recorded; a refresh without app info keeps the one of the sign-in', async () => {
    const appInfo = { appId: 'am', version: '2.1.0', platform: 'ios' as const }
    const { refreshToken } = await UserAuthTokenServiceServer.createUserAuthTokens({
      userUuid,
      props: { appInfo, userAgent: 'Arena Mobile' },
    })
    const rotated = await UserAuthTokenServiceServer.rotateTokens({
      refreshToken: refreshToken.token,
      refreshTokenProps: { userAgent: 'Arena Mobile', ipAddress: '8.8.8.8' },
    })
    expect(rotated?.refreshToken.props.appInfo).toEqual(appInfo)

    // activities are recorded without delaying the response
    await new Promise((resolve) => setTimeout(resolve, 200))
    const rows = await fetchRows(userUuid)
    expect(rows).toEqual([
      expect.objectContaining({
        app_id: 'am',
        app_version: '2.1.0',
        platform: 'ios',
        logins_count: 1,
        refreshes_count: 1,
        // the session refresh records the country of its IP address
        country: await lookupCountry('8.8.8.8'),
      }),
    ])
  })
})
