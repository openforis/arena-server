import type { ExpressInitializer } from '../../server/expressInitializer'
import { ApiEndpoint } from '../endpoint'
import { getUserAuthTokenService } from '../services'
import { extractRefreshTokenProps, jwtRefreshTokenCookieName, setRefreshTokenCookie } from './authApiCommon'

export const AuthTokenRefresh: ExpressInitializer = {
  init: (express): void => {
    express.post(ApiEndpoint.auth.tokenRefresh(), async (req, res) => {
      const refreshToken = req.cookies?.[jwtRefreshTokenCookieName]

      const authTokenRotationResult = await getUserAuthTokenService().rotateTokens({
        refreshToken,
        refreshTokenProps: extractRefreshTokenProps({ req }),
      })
      if (!authTokenRotationResult) {
        res.status(401).json({ message: 'Invalid or revoked refresh token' })
        return
      }
      const { authToken, refreshToken: newRefreshToken } = authTokenRotationResult

      setRefreshTokenCookie({ res, refreshToken: newRefreshToken })

      res.json({ authToken: authToken.token, message: 'Token refreshed successfully' })
    })
  },
}
