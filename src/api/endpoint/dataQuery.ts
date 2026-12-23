import { getApiPathSurvey } from './common'
import type { ArenaUuid } from '@openforis/arena-core'

const moduleName = 'data_queries'

export const dataQuery = {
  dataQueriesCount: (surveyId: string): string => getApiPathSurvey(surveyId, moduleName, 'count'),
  dataQueries: (surveyId: string): string => getApiPathSurvey(surveyId, moduleName),
  dataQuery: (surveyId: string, querySummaryUuid: ArenaUuid): string =>
    getApiPathSurvey(surveyId, moduleName, querySummaryUuid),
}
