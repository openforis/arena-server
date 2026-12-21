import { Express, Request, Response } from 'express'

import { ArenaUser, ServiceRegistry } from '@openforis/arena-core'

import type { ExpressInitializer } from '../../server/expressInitializer'
import { UserAccessService, ServerServiceType } from '../../service'
import { Requests } from '../../utils'
import { ApiEndpoint } from '../endpoint'

const maxSignInsLimit = 100

const getUserAccessService = (): UserAccessService =>
  ServiceRegistry.getInstance().getService(ServerServiceType.userAccess) as UserAccessService

const parseLimit = (value: unknown): number | undefined => {
  const limit = Number(value)
  return Number.isInteger(limit) && limit > 0 ? Math.min(limit, maxSignInsLimit) : undefined
}

// activity of the account of the current user only
export const AccountApi: ExpressInitializer = {
  init: (express: Express): void => {
    express.get(ApiEndpoint.account.signIns(), async (req: Request, res: Response) => {
      const user: ArenaUser = Requests.getUser(req)
      const { limit } = Requests.getParams(req)
      const list = await getUserAccessService().fetchUserSignIns({ userUuid: user.uuid, limit: parseLimit(limit) })
      res.json({ list })
    })

    express.get(ApiEndpoint.account.sessions(), async (req: Request, res: Response) => {
      const user: ArenaUser = Requests.getUser(req)
      const list = await getUserAccessService().fetchUserSessions({ userUuid: user.uuid })
      res.json({ list })
    })
  },
}
