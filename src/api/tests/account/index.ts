import { ApiEndpoint } from '../../endpoint'
import { ApiTest } from '../utils/apiTest'

declare global {
  var api: ApiTest
}

// the sign-in is recorded after the response is sent: retried until it is there
const fetchSignInsUntilNotEmpty = async (attemptsLeft = 20): Promise<any[]> => {
  const { body } = await globalThis.api.get(ApiEndpoint.account.signIns()).expect(200)
  if (body.list.length > 0 || attemptsLeft <= 1) return body.list
  await new Promise((resolve) => setTimeout(resolve, 100))
  return fetchSignInsUntilNotEmpty(attemptsLeft - 1)
}

const accountApiTests = (): void =>
  describe('Account activity', () => {
    test('sign-ins of the current user, with email and password', async () => {
      await globalThis.api.login()

      const signIns = await fetchSignInsUntilNotEmpty()
      expect(signIns.length).toBeGreaterThan(0)
      const [latest] = signIns
      expect(latest.authProvider).toBeNull()
      expect(latest.ipAddress).toBeTruthy()
      expect(latest.dateCreated).toBeDefined()
    })

    test('sign-ins limit', async () => {
      await globalThis.api.login()
      await globalThis.api.login()
      await fetchSignInsUntilNotEmpty()

      const { body } = await globalThis.api.get(`${ApiEndpoint.account.signIns()}?limit=1`).expect(200)
      expect(body.list).toHaveLength(1)
    })

    test('open sessions of the current user', async () => {
      await globalThis.api.login()

      const { body } = await globalThis.api.get(ApiEndpoint.account.sessions()).expect(200)
      expect(body.list.length).toBeGreaterThan(0)
      const [session] = body.list
      expect(session.uuid).toBeDefined()
      expect(session.ipAddress).toBeTruthy()
      expect(session.lastActivityAt).toBeDefined()
      expect(session.expiresAt).toBeDefined()
    })

    test('not available without authentication', async () => {
      await globalThis.api.getRaw(ApiEndpoint.account.signIns()).set('Accept', 'application/json').expect(401)
      await globalThis.api.getRaw(ApiEndpoint.account.sessions()).set('Accept', 'application/json').expect(401)
    })
  })

export default accountApiTests
