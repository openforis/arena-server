import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'
import { Requests } from '../../utils'

import { ApiEndpoint } from '../endpoint'
import { ApiAuthMiddleware } from '../middleware'
import { getDataQueryService } from '../services'

const { requireSurveyViewPermission } = ApiAuthMiddleware

export const DataQueryCreate: ExpressInitializer = {
  init: (express: Express): void => {
    express.post(
      ApiEndpoint.dataQuery.dataQuery(':surveyId', ':queryUuid'),
      requireSurveyViewPermission,
      async (req, res) => {
        const { surveyId } = Requests.getParams(req)
        const querySummary = req.body

        const querySummaryInserted = await getDataQueryService().insert({ surveyId, item: querySummary })

        res.json(querySummaryInserted)
      }
    )
  },
}
