import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'
import { Requests } from '../../utils'

import { ApiEndpoint } from '../endpoint'
import { getDataQueryService } from './common'
import { ApiAuthMiddleware } from '../middleware'

const { requireSurveyViewPermission } = ApiAuthMiddleware

export const DataQueryCreate: ExpressInitializer = {
  init: (express: Express): void => {
    express.post(
      ApiEndpoint.dataQuery.dataQuery(':surveyId', ':queryUuid'),
      requireSurveyViewPermission,
      async (req, res, next) => {
        try {
          const { surveyId } = Requests.getParams(req)
          const querySummary = req.body

          const service = getDataQueryService()

          const querySummaryInserted = await service.insert({ surveyId, item: querySummary })

          res.json(querySummaryInserted)
        } catch (error) {
          next(error)
        }
      }
    )
  },
}
