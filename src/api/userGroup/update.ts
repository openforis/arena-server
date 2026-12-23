import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'
import { Requests } from '../../utils'

import { ApiEndpoint } from '../endpoint'
import { ApiAuthMiddleware } from '../middleware'
import { getUserGroupService } from '../services'
import { getUserGroupBelongingToSurvey, sanitizeReadableGroupUuids } from './common'

const { requireUserGroupManagePermission } = ApiAuthMiddleware

export const UserGroupUpdate: ExpressInitializer = {
  init: (express: Express): void => {
    express.put(
      ApiEndpoint.userGroup.userGroup(':surveyId', ':groupUuid'),
      requireUserGroupManagePermission,
      async (req, res) => {
        const { surveyId, groupUuid } = Requests.getParams(req)
        const { props } = req.body

        const { surveyUuid } = await getUserGroupBelongingToSurvey({ res, surveyId, groupUuid })
        const propsSanitized = await sanitizeReadableGroupUuids({ surveyUuid, groupUuid, props })

        const userGroupUpdated = await getUserGroupService().update({ uuid: groupUuid, props: propsSanitized ?? props })

        res.json(userGroupUpdated)
      }
    )
  },
}
