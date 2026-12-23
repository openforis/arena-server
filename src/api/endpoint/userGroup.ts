import { getApiPathSurvey } from './common'
import type { ArenaUuid } from '@openforis/arena-core'

const moduleName = 'user-groups'

export const userGroup = {
  userGroups: (surveyId: string): string => getApiPathSurvey(surveyId, moduleName),
  userGroupsCount: (surveyId: string): string => getApiPathSurvey(surveyId, moduleName, 'count'),
  userGroup: (surveyId: string, groupUuid: ArenaUuid): string => getApiPathSurvey(surveyId, moduleName, groupUuid),
  userGroupMembers: (surveyId: string, groupUuid: ArenaUuid): string =>
    getApiPathSurvey(surveyId, moduleName, groupUuid, 'members'),
  userGroupMember: (surveyId: string, groupUuid: ArenaUuid, userUuid: ArenaUuid): string =>
    getApiPathSurvey(surveyId, moduleName, groupUuid, 'members', userUuid),
}
