import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { UUIDs } from '@openforis/arena-core'

import { DB } from '../../db'
import { Schemata } from '../../schemata'
import { DBMigrator } from '../dbMigrator'

const migrationsFolder = path.join(__dirname, '..', 'migration')
const rebuildMigrationName = '20261220100000-rebuild-table-node-drop-node-def-uuid.sql'

// copy of the survey migrations before the node table rebuild (node_def_id added next to node_def_uuid)
const createMigrationsFolderBeforeRebuild = (): string => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'arena-migrations-'))
  const surveyFolder = path.join(folder, 'survey')
  fs.mkdirSync(surveyFolder)
  const sourceFolder = path.join(migrationsFolder, 'survey')
  for (const fileName of fs.readdirSync(sourceFolder)) {
    if (fileName.endsWith('.sql') && fileName.localeCompare(rebuildMigrationName, 'en') < 0) {
      fs.copyFileSync(path.join(sourceFolder, fileName), path.join(surveyFolder, fileName))
    }
  }
  return folder
}

describe('Survey migrations: node.node_def_id replaces node.node_def_uuid', () => {
  let ownerUuid: string
  let surveyId: number
  let schema: string
  let migrationsFolderBeforeRebuild: string
  let nodeDef: { id: string; uuid: string }
  let recordUuid: string
  const rootUuid = UUIDs.v4()
  const childUuid = UUIDs.v4()

  const insertNodeDef = () =>
    DB.one<{ id: string; uuid: string }>(
      `INSERT INTO ${schema}.node_def (type) VALUES ('entity') RETURNING id::text AS id, uuid::text AS uuid`
    )

  const insertRecord = async () => {
    const uuid = UUIDs.v4()
    await DB.none(`INSERT INTO ${schema}.record (uuid, owner_uuid, step, cycle) VALUES ($1, $2, '1', '0')`, [
      uuid,
      ownerUuid,
    ])
    return uuid
  }

  const fetchNodes = () =>
    DB.manyOrNone<{ id: string; uuid: string; parent_uuid: string | null; node_def_id: string; meta: object }>(
      `SELECT id::text AS id, uuid::text AS uuid, parent_uuid::text AS parent_uuid, node_def_id::text AS node_def_id, meta
      FROM ${schema}.node ORDER BY id`
    )

  beforeAll(async () => {
    await DBMigrator.migrateSchema()

    const email = `node-def-id-migration-test-${UUIDs.v4()}@openforis-arena.org`
    const user = await DB.one<{ uuid: string }>(
      `INSERT INTO "user" (name, email, status) VALUES ($1, $2, 'ACCEPTED') RETURNING uuid`,
      ['Node def id migration test user', email]
    )
    ownerUuid = user.uuid
    const survey = await DB.one<{ id: number }>(`INSERT INTO survey (owner_uuid) VALUES ($1) RETURNING id`, [ownerUuid])
    surveyId = survey.id
    schema = Schemata.getSchemaSurvey(surveyId)

    // schema as left by the previous version: nodes with both node_def_uuid and node_def_id
    migrationsFolderBeforeRebuild = createMigrationsFolderBeforeRebuild()
    await DBMigrator.migrateSchema({ schema, migrationsFolder: migrationsFolderBeforeRebuild })
    nodeDef = await insertNodeDef()
    recordUuid = await insertRecord()
    // inserted with node_def_uuid only: node_def_id is filled by the trigger
    await DB.none(`INSERT INTO ${schema}.node (uuid, record_uuid, node_def_uuid, meta) VALUES ($1, $2, $3, $4)`, [
      rootUuid,
      recordUuid,
      nodeDef.uuid,
      { dV: true },
    ])
    await DB.none(
      `INSERT INTO ${schema}.node (uuid, record_uuid, parent_uuid, node_def_uuid, node_def_id) VALUES ($1, $2, $3, $4, $5)`,
      [childUuid, recordUuid, rootUuid, nodeDef.uuid, nodeDef.id]
    )

    await DBMigrator.migrateSurveySchema(surveyId)
  })

  afterAll(async () => {
    fs.rmSync(migrationsFolderBeforeRebuild, { recursive: true, force: true })
    await DB.none(`DROP SCHEMA IF EXISTS ${schema} CASCADE`)
    await DB.none(`DELETE FROM survey WHERE id = $1`, [surveyId])
    await DB.none(`DELETE FROM "user" WHERE uuid = $1`, [ownerUuid])
  })

  test('the node table has node_def_id after id and no node_def_uuid', async () => {
    const columns = await DB.map(
      `SELECT column_name FROM information_schema.columns
      WHERE table_schema = $1 AND table_name = 'node' ORDER BY ordinal_position`,
      [schema],
      (row: { column_name: string }) => row.column_name
    )
    expect(columns.slice(0, 2)).toEqual(['id', 'node_def_id'])
    expect(columns).not.toContain('node_def_uuid')
  })

  test('the existing nodes are kept with their ids, parents, node def ids and meta', async () => {
    const nodes = await fetchNodes()
    expect(nodes.map(({ uuid }) => uuid)).toEqual([rootUuid, childUuid])
    expect(nodes.map(({ parent_uuid }) => parent_uuid)).toEqual([null, rootUuid])
    expect(nodes.every(({ node_def_id }) => node_def_id === nodeDef.id)).toBe(true)
    expect(nodes[0].meta).toEqual({ dV: true })
    expect(Number(nodes[1].id)).toBeGreaterThan(Number(nodes[0].id))
  })

  test('the node def id trigger and function are dropped', async () => {
    const count = await DB.one<{ count: string }>(
      `SELECT
        (SELECT count(*) FROM pg_trigger WHERE tgrelid = $1::regclass AND NOT tgisinternal)
        + (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = $2 AND p.proname = 'node_set_node_def_id') AS count`,
      [`${schema}.node`, schema]
    )
    expect(Number(count.count)).toBe(0)
  })

  test('new nodes get ids after the existing ones', async () => {
    const nodeUuid = UUIDs.v4()
    const { id } = await DB.one<{ id: string }>(
      `INSERT INTO ${schema}.node (uuid, record_uuid, node_def_id) VALUES ($1, $2, $3) RETURNING id::text AS id`,
      [nodeUuid, recordUuid, nodeDef.id]
    )
    const maxIdBefore = Math.max(...(await fetchNodes()).filter((n) => n.uuid !== nodeUuid).map((n) => Number(n.id)))
    expect(Number(id)).toBeGreaterThan(maxIdBefore)
    await DB.none(`DELETE FROM ${schema}.node WHERE uuid = $1`, [nodeUuid])
  })

  test('deleting a parent node deletes its children', async () => {
    const otherRecordUuid = await insertRecord()
    const parentUuid = UUIDs.v4()
    const nodeUuid = UUIDs.v4()
    await DB.none(`INSERT INTO ${schema}.node (uuid, record_uuid, node_def_id) VALUES ($1, $2, $3)`, [
      parentUuid,
      otherRecordUuid,
      nodeDef.id,
    ])
    await DB.none(`INSERT INTO ${schema}.node (uuid, record_uuid, parent_uuid, node_def_id) VALUES ($1, $2, $3, $4)`, [
      nodeUuid,
      otherRecordUuid,
      parentUuid,
      nodeDef.id,
    ])
    await DB.none(`DELETE FROM ${schema}.node WHERE uuid = $1`, [parentUuid])

    const count = await DB.one<{ count: string }>(`SELECT count(*) FROM ${schema}.node WHERE uuid = $1`, [nodeUuid])
    expect(Number(count.count)).toBe(0)
  })

  test('deleting a node def deletes its nodes', async () => {
    const otherNodeDef = await insertNodeDef()
    const nodeUuid = UUIDs.v4()
    await DB.none(`INSERT INTO ${schema}.node (uuid, record_uuid, node_def_id) VALUES ($1, $2, $3)`, [
      nodeUuid,
      recordUuid,
      otherNodeDef.id,
    ])
    await DB.none(`DELETE FROM ${schema}.node_def WHERE id = $1`, [otherNodeDef.id])

    const count = await DB.one<{ count: string }>(`SELECT count(*) FROM ${schema}.node WHERE uuid = $1`, [nodeUuid])
    expect(Number(count.count)).toBe(0)
  })
})
