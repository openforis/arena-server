import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'
import { Requests } from '../../utils'

import { ApiEndpoint } from '../endpoint'
import { ApiAuthMiddleware } from '../middleware'
import { getSurveyUuid, getUserGroupBelongingToSurvey, getUserGroupService } from './common'

const { requireSurveyViewPermission } = ApiAuthMiddleware

export const UserGroupRead: ExpressInitializer = {
  init: (express: Express): void => {
    express.get(
      ApiEndpoint.userGroup.userGroupsCount(':surveyId'),
      requireSurveyViewPermission,
      async (req, res, next) => {
        try {
          const { surveyId } = Requests.getParams(req)
          const surveyUuid = await getSurveyUuid(res, surveyId)

          const service = getUserGroupService()
          const count = await service.count({ surveyUuid })

          res.json({ count })
        } catch (error) {
          next(error)
        }
      }
    )

    express.get(ApiEndpoint.userGroup.userGroups(':surveyId'), requireSurveyViewPermission, async (req, res, next) => {
      try {
        const { surveyId } = Requests.getParams(req)
        const surveyUuid = await getSurveyUuid(res, surveyId)

        const service = getUserGroupService()
        const list = await service.getAll({ surveyUuid })

        res.json({ list })
      } catch (error) {
        next(error)
      }
    })

    express.get(
      ApiEndpoint.userGroup.userGroup(':surveyId', ':groupUuid'),
      requireSurveyViewPermission,
      async (req, res, next) => {
        try {
          const { surveyId, groupUuid } = Requests.getParams(req)

          const { userGroup } = await getUserGroupBelongingToSurvey({ res, surveyId, groupUuid })

          res.json(userGroup)
        } catch (error) {
          next(error)
        }
      }
    )

    express.get(
      ApiEndpoint.userGroup.userGroupMembers(':surveyId', ':groupUuid'),
      requireSurveyViewPermission,
      async (req, res, next) => {
        try {
          const { surveyId, groupUuid } = Requests.getParams(req)

          await getUserGroupBelongingToSurvey({ res, surveyId, groupUuid })

          const service = getUserGroupService()
          const list = await service.getMembers({ groupUuid })

          res.json({ list })
        } catch (error) {
          next(error)
        }
      }
    )
  },
}
