import {
  ArenaRecordService,
  ArenaSurveyService,
  ArenaUserAuthTokenService,
  ArenaUserService,
  ServiceRegistry,
  ServiceType,
} from '@openforis/arena-core'

import { ServerServiceType } from '../service'
import type {
  AuthProviderService,
  DataQueryService,
  MessageService,
  SurveyDataMigrationService,
  User2FAService,
  UserAccessService,
  UserGroupService,
  UserTempAuthTokenService,
} from '../service'

// resolved at every call: the app using this library registers its own implementation of some services
const serviceGetter =
  <S>(type: ServiceType | ServerServiceType) =>
  (): S =>
    ServiceRegistry.getInstance().getService(type) as S

export const getRecordService = serviceGetter<ArenaRecordService>(ServiceType.record)
export const getSurveyService = serviceGetter<ArenaSurveyService>(ServiceType.survey)
export const getUserService = serviceGetter<ArenaUserService>(ServiceType.user)
export const getUserAuthTokenService = serviceGetter<ArenaUserAuthTokenService>(ServiceType.userAuthToken)

export const getAuthProviderService = serviceGetter<AuthProviderService>(ServerServiceType.authProvider)
export const getDataQueryService = serviceGetter<DataQueryService>(ServerServiceType.dataQuery)
export const getMessageService = serviceGetter<MessageService>(ServerServiceType.message)
export const getSurveyDataMigrationService = serviceGetter<SurveyDataMigrationService>(
  ServerServiceType.surveyDataMigration
)
export const getUser2FAService = serviceGetter<User2FAService>(ServerServiceType.user2FA)
export const getUserAccessService = serviceGetter<UserAccessService>(ServerServiceType.userAccess)
export const getUserGroupService = serviceGetter<UserGroupService>(ServerServiceType.userGroup)
export const getUserTempAuthTokenService = serviceGetter<UserTempAuthTokenService>(ServerServiceType.userTempAuthToken)
