import { ArenaRecordService } from '@openforis/arena-core'

import { get, getManyByUuids } from './get'

// only the methods used by the server; the app registers its own complete service
export const RecordServiceServer: Pick<ArenaRecordService, 'get' | 'getManyByUuids'> = {
  get,
  getManyByUuids,
}
