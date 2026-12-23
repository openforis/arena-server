import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'
import { Requests } from '../../utils'

import { ApiEndpoint } from '../endpoint'
import { ApiAuthMiddleware } from '../middleware'
import { getUserGroupService } from '../services'
import { getSurveyUuid, getUserGroupBelongingToSurvey, sanitizeReadableGroupUuids } from './common'

const { requireUserGroupManagePermission } = ApiAuthMiddleware

export const UserGroupCreate: ExpressInitializer = {
  init: (express: Express): void => {
    express.post(ApiEndpoint.userGroup.userGroups(':surveyId'), requireUserGroupManagePermission, async (req, res) => {
      const { surveyId } = Requests.getParams(req)
      const item = req.body

      const surveyUuid = await getSurveyUuid(res, surveyId)
      const props = await sanitizeReadableGroupUuids({ surveyUuid, props: item?.props })

      const userGroupInserted = await getUserGroupService().insert({ surveyUuid, item: { ...item, props } })

      res.json(userGroupInserted)
    })

    express.post(
      ApiEndpoint.userGroup.userGroupMembers(':surveyId', ':groupUuid'),
      requireUserGroupManagePermission,
      async (req, res) => {
        const { surveyId, groupUuid } = Requests.getParams(req)
        const { userUuid } = req.body

        await getUserGroupBelongingToSurvey({ res, surveyId, groupUuid })

        await getUserGroupService().addMember({ groupUuid, userUuid })

        res.json({ groupUuid, userUuid })
      }
    )
  },
}
