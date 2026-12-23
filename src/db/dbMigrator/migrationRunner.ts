import fs from 'node:fs'
import path from 'node:path'

import { Logger } from '../../log'
import type { BaseProtocol } from '../db'
import { DB } from '../db'
import { Schemata } from '../schemata'

const logger = new Logger('DBMigrator')

// Table keeping track of the migrations applied to a schema.
// Same table (name and columns) previously managed by db-migrate, so existing databases keep their history.
const MIGRATIONS_TABLE = 'migrations'

// db-migrate stored the migration names with a leading slash: keep the same format
const toRecordName = (migrationName: string): string => `/${migrationName}`

// Migration names, sorted: <timestamp>-<description> (one SQL file per migration)
const readMigrationNames = (folder: string): string[] =>
  fs
    .readdirSync(folder)
    .filter((fileName) => fileName.endsWith('.sql'))
    .map((fileName) => path.basename(fileName, '.sql'))
    .sort((nameA, nameB) => nameA.localeCompare(nameB, 'en'))

const createMigrationsTableIfNotExists = (t: BaseProtocol, schema: string): Promise<null> =>
  t.none(
    `CREATE TABLE IF NOT EXISTS $1:name.$2:name (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      run_on TIMESTAMP NOT NULL
    )`,
    [schema, MIGRATIONS_TABLE]
  )

const fetchAppliedRecordNames = async (t: BaseProtocol, schema: string): Promise<Set<string>> => {
  const rows = await t.map(`SELECT name FROM $1:name.$2:name`, [schema, MIGRATIONS_TABLE], (row) => row.name)
  return new Set(rows)
}

const applyMigration = async (params: {
  t: BaseProtocol
  schema: string
  folder: string
  migrationName: string
}): Promise<void> => {
  const { t, schema, folder, migrationName } = params
  const sql = fs.readFileSync(path.join(folder, `${migrationName}.sql`), 'utf-8')

  await t.tx(async (tx) => {
    if (schema !== Schemata.PUBLIC) {
      // unqualified names in survey migrations refer to the survey schema
      await tx.any(`SELECT set_config('search_path', $1 || ', ' || current_setting('search_path'), true)`, [
        `"${schema}"`,
      ])
    }
    // the SQL is sent as it is (no parameter formatting), so it can contain multiple statements
    await tx.multi(sql)
    await tx.none(`INSERT INTO $1:name.$2:name (name, run_on) VALUES ($3, NOW())`, [
      schema,
      MIGRATIONS_TABLE,
      toRecordName(migrationName),
    ])
  })
}

/**
 * Applies to the specified schema the migrations in the specified folder not applied yet, in name order.
 * Every migration runs in its own transaction, together with its record in the migrations table.
 * An advisory lock on the schema prevents processes started at the same time from running the same migrations.
 */
export const runMigrations = async (params: { schema: string; folder: string }): Promise<void> => {
  const { schema, folder } = params

  const migrationNames = readMigrationNames(folder)

  await DB.task(async (t) => {
    // session level lock (held by the connection of this task) released at the end of the task
    const lockKey = `arena-db-migrations:${schema}`
    await t.any(`SELECT pg_advisory_lock(hashtext($1))`, [lockKey])
    try {
      await createMigrationsTableIfNotExists(t, schema)
      const appliedRecordNames = await fetchAppliedRecordNames(t, schema)
      const pendingMigrationNames = migrationNames.filter(
        (migrationName) => !appliedRecordNames.has(toRecordName(migrationName))
      )
      for (const migrationName of pendingMigrationNames) {
        logger.info(`schema ${schema}: running migration ${migrationName}`)
        // sequential: migrations must be applied in order
        await applyMigration({ t, schema, folder, migrationName }) // NOSONAR
      }
    } finally {
      await t.any(`SELECT pg_advisory_unlock(hashtext($1))`, [lockKey])
    }
  })
}
