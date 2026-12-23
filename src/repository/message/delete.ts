import { ArenaMessage, ArenaUuid } from '@openforis/arena-core'

import { BaseProtocol, DB, SqlDeleteBuilder } from '../../db'
import { TableMessage } from '../../db/table/schemaPublic/message'
import { transformCallback } from './utils'

/**
 * Deletes a message by UUID.
 *
 * @param uuid - The message UUID.
 * @param client - Database client.
 */
export const deleteByUuid = (uuid: ArenaUuid, client: BaseProtocol = DB): Promise<ArenaMessage | null> => {
  const table = new TableMessage()

  const values = { [table.uuid.columnName]: uuid }

  const sql = new SqlDeleteBuilder()
    .deleteFrom(table)
    .where(values)
    .returning(...table.columns)
    .build()

  return client.oneOrNone<ArenaMessage>(sql, values, transformCallback)
}
