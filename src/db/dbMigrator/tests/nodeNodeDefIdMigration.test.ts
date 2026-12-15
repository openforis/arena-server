import { UUIDs } from '@openforis/arena-core'

import { DB } from '../../db'
import { Schemata } from '../../schemata'
import { DBMigrator } from '../dbMigrator'

describe('Survey migration: node.node_def_id', () => {
  let ownerUuid: string
  let surveyId: number
  let schema: string

  const insertNodeDef = () =>
    DB.one<{ id: string; uuid: string }>(
      `INSERT INTO ${schema}.node_def (type) VALUES ('entity') RETURNING id::text AS id, uuid::text AS uuid`
    )

  const insertRecord = async () => {
    const recordUuid = UUIDs.v4()
    await DB.none(`INSERT INTO ${schema}.record (uuid, owner_uuid, step, cycle) VALUES ($1, $2, '1', '0')`, [
      recordUuid,
      ownerUuid,
    ])
    return recordUuid
  }

  const fetchNodeDefId = (nodeUuid: string) =>
    DB.one<{ node_def_id: string }>(`SELECT node_def_id::text AS node_def_id FROM ${schema}.node WHERE uuid = $1`, [
      nodeUuid,
    ])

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
    await DBMigrator.migrateSurveySchema(surveyId)
  })

  afterAll(async () => {
    await DB.none(`DROP SCHEMA IF EXISTS ${schema} CASCADE`)
    await DB.none(`DELETE FROM survey WHERE id = $1`, [surveyId])
    await DB.none(`DELETE FROM "user" WHERE uuid = $1`, [ownerUuid])
  })

  test('a node inserted with the node def uuid only gets the node def id (trigger)', async () => {
    const nodeDef = await insertNodeDef()
    const recordUuid = await insertRecord()
    const nodeUuid = UUIDs.v4()
    await DB.none(`INSERT INTO ${schema}.node (uuid, record_uuid, node_def_uuid) VALUES ($1, $2, $3)`, [
      nodeUuid,
      recordUuid,
      nodeDef.uuid,
    ])

    expect((await fetchNodeDefId(nodeUuid)).node_def_id).toBe(nodeDef.id)
  })

  test('a node inserted with both columns keeps the given node def id', async () => {
    const nodeDef = await insertNodeDef()
    const recordUuid = await insertRecord()
    const nodeUuid = UUIDs.v4()
    await DB.none(
      `INSERT INTO ${schema}.node (uuid, record_uuid, node_def_uuid, node_def_id) VALUES ($1, $2, $3, $4)`,
      [nodeUuid, recordUuid, nodeDef.uuid, nodeDef.id]
    )

    expect((await fetchNodeDefId(nodeUuid)).node_def_id).toBe(nodeDef.id)
  })

  test('deleting a node def deletes its nodes', async () => {
    const nodeDef = await insertNodeDef()
    const recordUuid = await insertRecord()
    const nodeUuid = UUIDs.v4()
    await DB.none(
      `INSERT INTO ${schema}.node (uuid, record_uuid, node_def_uuid, node_def_id) VALUES ($1, $2, $3, $4)`,
      [nodeUuid, recordUuid, nodeDef.uuid, nodeDef.id]
    )
    await DB.none(`DELETE FROM ${schema}.node_def WHERE id = $1`, [nodeDef.id])

    const count = await DB.one<{ count: string }>(`SELECT count(*) FROM ${schema}.node WHERE uuid = $1`, [nodeUuid])
    expect(Number(count.count)).toBe(0)
  })
})
