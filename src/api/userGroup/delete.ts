import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'
import { Requests } from '../../utils'

import { ApiEndpoint } from '../endpoint'
import { ApiAuthMiddleware } from '../middleware'
import { getUserGroupService } from '../services'
import { getUserGroupBelongingToSurvey } from './common'

const { requireUserGroupManagePermission } = ApiAuthMiddleware

export const UserGroupDelete: ExpressInitializer = {
  init: (express: Express): void => {
    express.delete(
      ApiEndpoint.userGroup.userGroup(':surveyId', ':groupUuid'),
      requireUserGroupManagePermission,
      async (req, res) => {
        const { surveyId, groupUuid } = Requests.getParams(req)

        await getUserGroupBelongingToSurvey({ res, surveyId, groupUuid })

        const userGroupDeleted = await getUserGroupService().deleteItem({ uuid: groupUuid })

        res.json(userGroupDeleted)
      }
    )

    express.delete(
      ApiEndpoint.userGroup.userGroupMember(':surveyId', ':groupUuid', ':userUuid'),
      requireUserGroupManagePermission,
      async (req, res) => {
        const { surveyId, groupUuid, userUuid } = Requests.getParams(req)

        await getUserGroupBelongingToSurvey({ res, surveyId, groupUuid })

        await getUserGroupService().removeMember({ groupUuid, userUuid })

        res.json({ groupUuid, userUuid })
      }
    )
  },
}
