import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'
import { Requests } from '../../utils'

import { ApiEndpoint } from '../endpoint'
import { ApiAuthMiddleware } from '../middleware'
import { getUserGroupService } from '../services'
import { getSurveyUuid, getUserGroupBelongingToSurvey } from './common'

const { requireSurveyViewPermission } = ApiAuthMiddleware

export const UserGroupRead: ExpressInitializer = {
  init: (express: Express): void => {
    express.get(ApiEndpoint.userGroup.userGroupsCount(':surveyId'), requireSurveyViewPermission, async (req, res) => {
      const { surveyId } = Requests.getParams(req)
      const surveyUuid = await getSurveyUuid(res, surveyId)

      const count = await getUserGroupService().count({ surveyUuid })

      res.json({ count })
    })

    express.get(ApiEndpoint.userGroup.userGroups(':surveyId'), requireSurveyViewPermission, async (req, res) => {
      const { surveyId } = Requests.getParams(req)
      const surveyUuid = await getSurveyUuid(res, surveyId)

      const list = await getUserGroupService().getAll({ surveyUuid })

      res.json({ list })
    })

    express.get(
      ApiEndpoint.userGroup.userGroup(':surveyId', ':groupUuid'),
      requireSurveyViewPermission,
      async (req, res) => {
        const { surveyId, groupUuid } = Requests.getParams(req)

        const { userGroup } = await getUserGroupBelongingToSurvey({ res, surveyId, groupUuid })

        res.json(userGroup)
      }
    )

    express.get(
      ApiEndpoint.userGroup.userGroupMembers(':surveyId', ':groupUuid'),
      requireSurveyViewPermission,
      async (req, res) => {
        const { surveyId, groupUuid } = Requests.getParams(req)

        await getUserGroupBelongingToSurvey({ res, surveyId, groupUuid })

        const list = await getUserGroupService().getMembers({ groupUuid })

        res.json({ list })
      }
    )
  },
}
