import { DB } from '../../../db'
import { DBMigrator } from '../../../db/dbMigrator'
import {
  deleteOldUserSignIns,
  fetchUserSessions,
  fetchUserSignIns,
  recordUserSignIn,
  userSignInRetentionDays,
} from '../../../service/userActivity'
import { UserAuthTokenServiceServer } from '../../../service/userAuthToken'
import { deleteTestUser, insertTestUser } from '../../connectedSocket/tests/testUtils'

const mobileAppInfo = { appId: 'am', version: '2.1.0', platform: 'android' as const }

const setSignInsAge = (userUuid: string, days: number): Promise<null> =>
  DB.none(
    `UPDATE user_sign_in SET date_created = (now() AT TIME ZONE 'UTC') - ($2 * INTERVAL '1 day') WHERE user_uuid = $1`,
    [userUuid, days]
  )

describe('User sign-ins and sessions', () => {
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

  test('a sign-in is recorded with provider, app, IP address, its country and user agent', async () => {
    await recordUserSignIn({
      userUuid,
      authProvider: 'google',
      appInfo: { ...mobileAppInfo, extra: 'ignored' } as any,
      ipAddress: '8.8.8.8',
      userAgent: 'okhttp/4.12',
    })

    const [signIn] = await fetchUserSignIns({ userUuid })
    expect(signIn.authProvider).toBe('google')
    expect(signIn.appInfo).toEqual(mobileAppInfo)
    expect(signIn.ipAddress).toBe('8.8.8.8')
    expect(signIn.country).toMatch(/^[A-Z]{2}$/)
    expect(signIn.userAgent).toBe('okhttp/4.12')
    expect(signIn.dateCreated).toBeInstanceOf(Date)
  })

  test('a sign-in with email and password has no provider; missing values are null', async () => {
    await recordUserSignIn({ userUuid, appInfo: { appId: ' ', version: '1' }, ipAddress: '', userAgent: null })

    const [signIn] = await fetchUserSignIns({ userUuid })
    expect(signIn.authProvider).toBeNull()
    expect(signIn.appInfo).toBeNull()
    expect(signIn.ipAddress).toBeNull()
    expect(signIn.country).toBeNull()
    expect(signIn.userAgent).toBeNull()
  })

  test('sign-ins are returned the most recent first, up to the limit', async () => {
    for (const authProvider of ['first', 'second', 'third']) {
      await recordUserSignIn({ userUuid, authProvider })
    }
    const signIns = await fetchUserSignIns({ userUuid, limit: 2 })
    expect(signIns.map((signIn) => signIn.authProvider)).toEqual(['third', 'second'])
  })

  test('sign-ins older than the retention period are deleted', async () => {
    await recordUserSignIn({ userUuid, authProvider: 'old' })
    await setSignInsAge(userUuid, userSignInRetentionDays + 1)
    await recordUserSignIn({ userUuid, authProvider: 'recent' })

    await expect(deleteOldUserSignIns()).resolves.toBeGreaterThanOrEqual(1)

    const signIns = await fetchUserSignIns({ userUuid })
    expect(signIns.map((signIn) => signIn.authProvider)).toEqual(['recent'])
  })

  test('sessions are the valid refresh tokens, with app and IP address', async () => {
    const props = { appInfo: mobileAppInfo, ipAddress: '2001:4860:4860::8888', userAgent: 'okhttp/4.12' }
    const { refreshToken: revokedToken } = await UserAuthTokenServiceServer.createUserAuthTokens({ userUuid, props })
    await UserAuthTokenServiceServer.revoke({ tokenUuid: revokedToken.uuid })
    const { refreshToken } = await UserAuthTokenServiceServer.createUserAuthTokens({ userUuid, props })

    const sessions = await fetchUserSessions({ userUuid })
    expect(sessions).toHaveLength(1)
    const [session] = sessions
    expect(session.uuid).toBe(refreshToken.uuid)
    expect(session.appInfo).toEqual(mobileAppInfo)
    expect(session.ipAddress).toBe('2001:4860:4860::8888')
    expect(session.country).toMatch(/^[A-Z]{2}$/)
    expect(session.userAgent).toBe('okhttp/4.12')
    expect(session.expiresAt.getTime()).toBeGreaterThan(Date.now())
  })
})
