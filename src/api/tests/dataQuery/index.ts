import { ApiEndpoint } from '../../endpoint'
import { ApiTest } from '../utils/apiTest'

declare global {
  var api: ApiTest
}

const dataQueryApiTests = (): void =>
  describe(`Data queries ${ApiEndpoint.dataQuery.dataQueries(':surveyId')}`, () => {
    test('Rejects a survey id that is not an integer', async () => {
      await globalThis.api.login()

      const surveyId = encodeURIComponent('1.data_query; SELECT 1; --')
      const { status } = await globalThis.api.get(ApiEndpoint.dataQuery.dataQueries(surveyId))

      expect(status).toBeGreaterThanOrEqual(400)
    })

    // the error is thrown by the async permission middleware: Express must forward it to the error middleware
    test('Sends an error response for a survey that does not exist', async () => {
      await globalThis.api.login()

      const { status, body } = await globalThis.api.get(ApiEndpoint.dataQuery.dataQueries('999999'))

      expect(status).toBe(500)
      expect(body.status).toBe('error')
    })
  })

export default dataQueryApiTests
