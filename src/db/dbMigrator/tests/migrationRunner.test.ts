import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { DB } from '../../db'
import { DBMigrator } from '../dbMigrator'

describe('DBMigrator.migrateSchema (SQL migrations runner)', () => {
  // survey like schema name: its migrations are read from the "survey" subfolder of the migrations folder
  const schema = `survey_migration_runner_test_${process.pid}`
  let migrationsFolder: string
  let surveyMigrationsFolder: string

  const writeMigration = (name: string, sql: string): void => {
    fs.writeFileSync(path.join(surveyMigrationsFolder, `${name}.sql`), sql)
  }

  const migrate = () => DBMigrator.migrateSchema({ schema, migrationsFolder })

  const fetchAppliedNames = () =>
    DB.map(`SELECT name FROM $1:name.migrations ORDER BY id`, [schema], (row: { name: string }) => row.name)

  const fetchItemNames = () =>
    DB.map(`SELECT name FROM $1:name.item ORDER BY id`, [schema], (row: { name: string }) => row.name)

  beforeAll(() => {
    migrationsFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-migrations-'))
    surveyMigrationsFolder = path.join(migrationsFolder, 'survey')
    fs.mkdirSync(surveyMigrationsFolder)
  })

  afterAll(async () => {
    await DB.none(`DROP SCHEMA IF EXISTS $1:name CASCADE`, [schema])
    fs.rmSync(migrationsFolder, { recursive: true, force: true })
  })

  test('applies the migrations in name order, in the given schema, and records them', async () => {
    // written in reverse order: the file system order must not matter
    writeMigration(
      '20260102000000-insert-item',
      `INSERT INTO item (name) VALUES ('a');\nINSERT INTO item (name) VALUES ('b');`
    )
    writeMigration(
      '20260101000000-create-table-item',
      `CREATE TABLE item (id SERIAL PRIMARY KEY, name VARCHAR NOT NULL);`
    )

    await migrate()

    expect(await fetchItemNames()).toEqual(['a', 'b'])
    expect(await fetchAppliedNames()).toEqual(['/20260101000000-create-table-item', '/20260102000000-insert-item'])
  })

  test('does not apply again the migrations already applied', async () => {
    await migrate()

    expect(await fetchItemNames()).toEqual(['a', 'b'])
  })

  test('a failing migration is rolled back and not recorded', async () => {
    writeMigration('20260103000000-failing', `INSERT INTO item (name) VALUES ('c');\nSELECT * FROM missing_table;`)

    await expect(migrate()).rejects.toThrow(/missing_table/)

    expect(await fetchItemNames()).toEqual(['a', 'b'])
    expect(await fetchAppliedNames()).toEqual(['/20260101000000-create-table-item', '/20260102000000-insert-item'])

    fs.rmSync(path.join(surveyMigrationsFolder, '20260103000000-failing.sql'))
  })

  test('concurrent runs apply each migration once', async () => {
    writeMigration('20260104000000-insert-item', `INSERT INTO item (name) VALUES ('d');`)

    await Promise.all([migrate(), migrate(), migrate()])

    expect(await fetchItemNames()).toEqual(['a', 'b', 'd'])
    expect(await fetchAppliedNames()).toEqual([
      '/20260101000000-create-table-item',
      '/20260102000000-insert-item',
      '/20260104000000-insert-item',
    ])
  })
})
