import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'
import { Requests } from '../../utils'

import { ApiEndpoint } from '../endpoint'
import { getDataQueryService } from './common'
import { ApiAuthMiddleware } from '../middleware'

const { requireSurveyViewPermission } = ApiAuthMiddleware

export const DataQueryDelete: ExpressInitializer = {
  init: (express: Express): void => {
    express.delete(
      ApiEndpoint.dataQuery.dataQuery(':surveyId', ':queryUuid'),
      requireSurveyViewPermission,
      async (req, res, next) => {
        try {
          const { surveyId, queryUuid } = Requests.getParams(req)

          const service = getDataQueryService()

          const querySummaryUpdated = await service.deleteItem({ surveyId, uuid: queryUuid })

          res.json(querySummaryUpdated)
        } catch (error) {
          next(error)
        }
      }
    )
  },
}
