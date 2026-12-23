import { BaseProtocol, DB, TableInfo } from '../../db'
import { InfoItem } from './types'
import { transformCallback } from './utils'

/**
 * Inserts or updates an info record, in a single query.
 * If a record with the same key_name exists, it will be updated only if its value changes.
 *
 * @param item - Info item.
 * @param client - Database client.
 */
export const upsert = (item: InfoItem, client: BaseProtocol = DB): Promise<InfoItem> => {
  const { key, value } = item

  const table = new TableInfo()

  const { keyName, keyValue, modifiedDate } = table
  const columns = [keyName.columnName, keyValue.columnName, modifiedDate.columnName].join(', ')
  // an unchanged record is not updated: the existing one is returned (the CTE does not return it)
  const sql = `
    WITH upserted AS (
      INSERT INTO ${table.nameQualified} AS existing
        (${keyName.columnName}, ${keyValue.columnName})
      VALUES
        ($1, $2)
      ON CONFLICT (${keyName.columnName})
      DO UPDATE SET
        ${keyValue.columnName} = EXCLUDED.${keyValue.columnName},
        ${modifiedDate.columnName} = (now() AT TIME ZONE 'UTC')
      WHERE existing.${keyValue.columnName} IS DISTINCT FROM EXCLUDED.${keyValue.columnName}
      RETURNING ${columns}
    )
    SELECT ${columns} FROM upserted
    UNION ALL
    SELECT ${columns} FROM ${table.nameQualified}
    WHERE ${keyName.columnName} = $1 AND NOT EXISTS (SELECT 1 FROM upserted)
  `

  return client.one<InfoItem>(sql, [key, value], transformCallback)
}
