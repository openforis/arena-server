import { ServiceRegistry, ServiceType } from '@openforis/arena-core'
import {
  DataQueryServiceServer,
  InfoServiceServer,
  MessageServiceServer,
  RecordServiceServer,
  SurveyServiceServer,
  SurveyDataMigrationServiceServer,
  UserAuthTokenServiceServer,
  UserTempAuthTokenServiceServer,
  UserServiceServer,
  User2FAServiceServer,
  UserGroupServiceServer,
  AuthProviderServiceServer,
  UserActivityServiceServer,
} from '../../service'
import { ServerServiceType } from './serverServiceType'

export const registerServices = (): ServiceRegistry =>
  ServiceRegistry.getInstance()
    .registerService(ServiceType.info, InfoServiceServer)
    .registerService(ServiceType.record, RecordServiceServer)
    .registerService(ServiceType.survey, SurveyServiceServer)
    .registerService(ServiceType.userAuthToken, UserAuthTokenServiceServer)
    .registerService(ServiceType.user, UserServiceServer)
    .registerService(ServerServiceType.dataQuery, DataQueryServiceServer)
    .registerService(ServerServiceType.message, MessageServiceServer)
    .registerService(ServerServiceType.surveyDataMigration, SurveyDataMigrationServiceServer)
    .registerService(ServerServiceType.userTempAuthToken, UserTempAuthTokenServiceServer)
    .registerService(ServerServiceType.user2FA, User2FAServiceServer)
    .registerService(ServerServiceType.userGroup, UserGroupServiceServer)
    .registerService(ServerServiceType.authProvider, AuthProviderServiceServer)
    .registerService(ServerServiceType.userActivity, UserActivityServiceServer)
