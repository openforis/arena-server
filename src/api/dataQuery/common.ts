import { ServiceRegistry } from '@openforis/arena-core'

import { type DataQueryService, ServerServiceType } from '../../service'

export const getDataQueryService = (): DataQueryService =>
  ServiceRegistry.getInstance().getService(ServerServiceType.dataQuery) as DataQueryService
