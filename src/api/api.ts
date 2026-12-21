import { Express } from 'express'

import type { ExpressInitializer } from '../server/expressInitializer'

import { AccountApi } from './account'
import { AuthApi } from './auth'
import { DataQueryApi } from './dataQuery'
import { InfoApi } from './info'
import { MessageApi } from './message'
import { User2FAAuthApi } from './user2FAAuth'
import { UserGroupApi } from './userGroup'

export const Api: ExpressInitializer = {
  init: (express: Express): void => {
    AccountApi.init(express)
    AuthApi.init(express)
    DataQueryApi.init(express)
    InfoApi.init(express)
    MessageApi.init(express)
    User2FAAuthApi.init(express)
    UserGroupApi.init(express)
  },
}
