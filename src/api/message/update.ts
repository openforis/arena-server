import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'

import { ApiEndpoint } from '../endpoint'
import { ApiAuthMiddleware } from '../middleware'
import { getMessageService } from '../services'
import { Requests } from '../../utils'

const { requireAdminPermission } = ApiAuthMiddleware

export const MessageUpdate: ExpressInitializer = {
  init: (express: Express): void => {
    express.put(ApiEndpoint.message.message(':uuid'), requireAdminPermission, async (req, res) => {
      const { uuid } = Requests.getParams(req)
      const message = req.body

      if (!message || typeof message !== 'object' || Array.isArray(message)) {
        res.status(400).json({ error: 'Invalid message payload' })
        return
      }

      const messageUpdated = await getMessageService().update(uuid, message)

      res.json(messageUpdated)
    })
  },
}
