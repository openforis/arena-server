import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'
import { Requests } from '../../utils'

import { ApiEndpoint } from '../endpoint'
import { ApiAuthMiddleware } from '../middleware'
import { getMessageService } from '../services'

const { requireAdminPermission } = ApiAuthMiddleware

export const MessageDelete: ExpressInitializer = {
  init: (express: Express): void => {
    express.delete(ApiEndpoint.message.message(':uuid'), requireAdminPermission, async (req, res) => {
      const { uuid } = Requests.getParams(req)

      await getMessageService().deleteByUuid(uuid)

      res.json({ success: true })
    })
  },
}
