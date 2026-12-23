import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'
import { Requests } from '../../utils'

import { ApiEndpoint } from '../endpoint'
import { ApiAuthMiddleware } from '../middleware'
import { getDataQueryService } from '../services'

const { requireSurveyViewPermission } = ApiAuthMiddleware

export const DataQueryUpdate: ExpressInitializer = {
  init: (express: Express): void => {
    express.put(
      ApiEndpoint.dataQuery.dataQuery(':surveyId', ':queryUuid'),
      requireSurveyViewPermission,
      async (req, res) => {
        const { surveyId } = Requests.getParams(req)
        const querySummary = req.body

        const querySummaryUpdated = await getDataQueryService().update({ surveyId, item: querySummary })

        res.json(querySummaryUpdated)
      }
    )
  },
}
