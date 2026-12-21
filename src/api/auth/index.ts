import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'
import { AuthLogin } from './login'
import { AuthTokenRefresh } from './authTokenRefresh'
import { AuthTempToken } from './authTempToken'
import { ExternalLoginApi } from './externalLogin'

export const AuthApi: ExpressInitializer = {
  init: (express: Express): void => {
    AuthLogin.init(express)
    AuthTokenRefresh.init(express)
    AuthTempToken.init(express)
    ExternalLoginApi.init(express)
  },
}
