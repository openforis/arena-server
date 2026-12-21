import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'
import { InfoRead } from './read'

export const InfoApi: ExpressInitializer = {
  init: (express: Express): void => {
    InfoRead.init(express)
  },
}
