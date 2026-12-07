import { cancelPending } from './cancelPending'
import { claimNext } from './claimNext'
import { failOrphanedByInstanceId } from './failOrphanedByInstanceId'
import { getActiveByUserUuid } from './getActiveByUserUuid'
import { getActiveBySurveyId } from './getActiveBySurveyId'
import { getByUuid } from './getByUuid'
import { insert } from './insert'
import { updateProgress } from './updateProgress'
import { updateStatus } from './updateStatus'
import { updateSummary } from './updateSummary'

export const JobRepository = {
  insert,
  updateStatus,
  updateProgress,
  updateSummary,
  getByUuid,
  getActiveByUserUuid,
  getActiveBySurveyId,
  failOrphanedByInstanceId,
  claimNext,
  cancelPending,
}

export type { JobRow } from './utils'
