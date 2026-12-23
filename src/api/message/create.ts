import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'

import { ApiEndpoint } from '../endpoint'
import { ApiAuthMiddleware } from '../middleware'
import { getMessageService } from '../services'

const { requireAdminPermission } = ApiAuthMiddleware

export const MessageCreate: ExpressInitializer = {
  init: (express: Express): void => {
    express.post(ApiEndpoint.message.message(), requireAdminPermission, async (req, res) => {
      const message = req.body

      const messageInserted = await getMessageService().create(message)

      res.json(messageInserted)
    })
  },
}
