import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'
import { Requests } from '../../utils'

import { ApiEndpoint } from '../endpoint'
import { getDataQueryService } from './common'
import { ApiAuthMiddleware } from '../middleware'

const { requireSurveyViewPermission } = ApiAuthMiddleware

export const DataQueryUpdate: ExpressInitializer = {
  init: (express: Express): void => {
    express.put(
      ApiEndpoint.dataQuery.dataQuery(':surveyId', ':queryUuid'),
      requireSurveyViewPermission,
      async (req, res, next) => {
        try {
          const { surveyId } = Requests.getParams(req)
          const querySummary = req.body

          const service = getDataQueryService()

          const querySummaryUpdated = await service.update({ surveyId, item: querySummary })

          res.json(querySummaryUpdated)
        } catch (error) {
          next(error)
        }
      }
    )
  },
}
