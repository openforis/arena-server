import { Express } from 'express'

import type { ExpressInitializer } from '../../server/expressInitializer'
import { Requests } from '../../utils'

import { ApiEndpoint } from '../endpoint'
import { ApiAuthMiddleware } from '../middleware'
import { getDataQueryService } from '../services'

const { requireSurveyViewPermission } = ApiAuthMiddleware

export const DataQueryRead: ExpressInitializer = {
  init: (express: Express): void => {
    express.get(ApiEndpoint.dataQuery.dataQueriesCount(':surveyId'), requireSurveyViewPermission, async (req, res) => {
      const { surveyId } = Requests.getParams(req)

      const count = await getDataQueryService().count({ surveyId })

      res.json({ count })
    })

    express.get(ApiEndpoint.dataQuery.dataQueries(':surveyId'), requireSurveyViewPermission, async (req, res) => {
      const { surveyId } = Requests.getParams(req)

      const list = await getDataQueryService().getAll({ surveyId })

      res.json({ list })
    })

    express.get(
      ApiEndpoint.dataQuery.dataQuery(':surveyId', ':querySummaryUuid'),
      requireSurveyViewPermission,
      async (req, res) => {
        const { surveyId, querySummaryUuid } = Requests.getParams(req)

        const dataQuerySummary = await getDataQueryService().getByUuid({ surveyId, uuid: querySummaryUuid })

        res.json(dataQuerySummary)
      }
    )
  },
}
