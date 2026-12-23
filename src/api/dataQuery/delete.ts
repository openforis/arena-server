import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'
import { Requests } from '../../utils'

import { ApiEndpoint } from '../endpoint'
import { ApiAuthMiddleware } from '../middleware'
import { getDataQueryService } from '../services'

const { requireSurveyViewPermission } = ApiAuthMiddleware

export const DataQueryDelete: ExpressInitializer = {
  init: (express: Express): void => {
    express.delete(
      ApiEndpoint.dataQuery.dataQuery(':surveyId', ':queryUuid'),
      requireSurveyViewPermission,
      async (req, res) => {
        const { surveyId, queryUuid } = Requests.getParams(req)

        const querySummaryUpdated = await getDataQueryService().deleteItem({ surveyId, uuid: queryUuid })

        res.json(querySummaryUpdated)
      }
    )
  },
}
