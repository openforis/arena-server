import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'

import { ApiEndpoint } from '../endpoint'
import { ApiAuthMiddleware } from '../middleware'
import { getMessageService } from '../services'
import { Requests } from '../../utils'

const { requireAdminPermission, requireLoggedInUser } = ApiAuthMiddleware

export const MessageRead: ExpressInitializer = {
  init: (express: Express): void => {
    // ==== READ ====
    express.get(ApiEndpoint.message.messagesCount(), requireAdminPermission, async (_req, res) => {
      const count = await getMessageService().count()

      res.json({ count })
    })

    express.get(ApiEndpoint.message.messages(), requireAdminPermission, async (_req, res) => {
      const list = await getMessageService().getAll()

      res.json({ list })
    })

    express.get(ApiEndpoint.message.message(':uuid'), requireAdminPermission, async (req, res) => {
      const { uuid } = Requests.getParams(req)

      const message = await getMessageService().getByUuid(uuid)

      res.json({ message })
    })

    express.get(ApiEndpoint.message.messagesNotifiedToUserCount(), requireLoggedInUser, async (req, res) => {
      const user = Requests.getUser(req)

      const list = await getMessageService().getNotifiedToUser(user)

      res.json({ count: list.length })
    })

    express.get(ApiEndpoint.message.messagesNotifiedToUser(), requireLoggedInUser, async (req, res) => {
      const user = Requests.getUser(req)

      const list = await getMessageService().getNotifiedToUser(user)

      res.json({ list })
    })
  },
}
