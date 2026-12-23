import type { ExpressInitializer } from '../../server/expressInitializer'
import { Requests } from '../../utils'
import { ApiEndpoint } from '../endpoint'
import { getUserTempAuthTokenService } from '../services'

export const AuthTempToken: ExpressInitializer = {
  init: (express): void => {
    express.post(ApiEndpoint.auth.tempAuthToken(), async (req, res) => {
      const user = Requests.getUser(req)
      const tempAuthToken = await getUserTempAuthTokenService().create({ userUuid: user.uuid })

      res.json({ tempAuthToken })
    })
  },
}
