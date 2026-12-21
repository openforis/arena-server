import { DB } from '../../../../db'
import { UserTempAuthTokenServiceServer } from '../../../../service/userTempAuthToken'
import { jwtRefreshTokenCookieName } from '../../../auth/authApiCommon'
import { ApiEndpoint } from '../../../endpoint'
import { mockUser } from '../../mock/user'
import { ApiTest } from '../../utils/apiTest'

declare global {
  var api: ApiTest
}

const getRefreshTokenCookie = (setCookieHeader: string[] | string | undefined): string => {
  const cookies = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader ?? '']
  const cookie = cookies.find((value) => value.startsWith(`${jwtRefreshTokenCookieName}=`))
  if (!cookie) throw new Error('refresh token cookie not set')
  return cookie.split(';')[0]
}

const loginAndGetRefreshTokenCookie = async (): Promise<{ userUuid: string; cookie: string }> => {
  const { body, headers } = await globalThis.api.post(ApiEndpoint.auth.login()).send(mockUser).expect(200)
  return { userUuid: body.user.uuid, cookie: getRefreshTokenCookie(headers['set-cookie']) }
}

const refresh = (cookie: string) => globalThis.api.post(ApiEndpoint.auth.tokenRefresh()).set('Cookie', cookie)

const sessionTokensTests = (): void =>
  describe('Session tokens', () => {
    test('a refresh token can be used only once', async () => {
      const { cookie } = await loginAndGetRefreshTokenCookie()

      const { body, headers } = await refresh(cookie).expect(200)
      expect(body.authToken).toBeDefined()
      const newCookie = getRefreshTokenCookie(headers['set-cookie'])
      expect(newCookie).not.toBe(cookie)

      await refresh(cookie).expect(401)
      await refresh(newCookie).expect(200)
    })

    test('a refresh request without cookie is rejected', async () => {
      await globalThis.api.post(ApiEndpoint.auth.tokenRefresh()).expect(401)
    })

    test('a temporary auth token can be used only once', async () => {
      const { userUuid } = await loginAndGetRefreshTokenCookie()
      const { token } = await UserTempAuthTokenServiceServer.create({ userUuid })

      const { body } = await globalThis.api.post(ApiEndpoint.auth.loginTemp()).send({ token }).expect(200)
      expect(body.user.uuid).toBe(userUuid)

      await globalThis.api.post(ApiEndpoint.auth.loginTemp()).send({ token }).expect(401)
    })

    test('an expired temporary auth token is rejected', async () => {
      const { userUuid } = await loginAndGetRefreshTokenCookie()
      const { token } = await UserTempAuthTokenServiceServer.create({ userUuid })
      // expired in the DB (dates are stored in UTC, whatever the time zone of the machine running the tests)
      await DB.none(
        `UPDATE user_temp_auth_token SET date_expires_at = (now() AT TIME ZONE 'UTC') - INTERVAL '1 minute'
         WHERE user_uuid = $1`,
        [userUuid]
      )

      await globalThis.api.post(ApiEndpoint.auth.loginTemp()).send({ token }).expect(401)
    })
  })

export default sessionTokensTests
