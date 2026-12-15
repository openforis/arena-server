import fs from 'node:fs'
import path from 'node:path'
import { Versions } from '@openforis/arena-core'

import { Logger } from '../../log'
import { SurveyRepository } from '../../repository'
import { DB } from '../db'
import { Schemata } from '../schemata'
import { getMigrationFolder } from './migrationFolder'
import { runMigrations } from './migrationRunner'

const logger = new Logger('DBMigrator')

export type SurveySchemaMigrationNotifierParams = {
  surveyId: number
  index: number
  total: number
}

// invoked after each survey schema migration completes
export type SurveySchemaMigrationNotifier = (params: SurveySchemaMigrationNotifierParams) => void | Promise<void>

// App versions that require a survey schema migration.
const APP_VERSIONS_REQUIRING_SURVEY_SCHEMA_MIGRATION = new Set(['2.8.0'])

const surveySchemaMigrationRequired = (appVersion: string | null): boolean =>
  appVersion === null ||
  [...APP_VERSIONS_REQUIRING_SURVEY_SCHEMA_MIGRATION].some((version) => Versions.isGreaterThan(version, appVersion))

// folder containing the migrations of each schema type, in the public and survey subfolders
const MIGRATIONS_FOLDER_DEFAULT = path.join(__dirname, 'migrations')

const migrateSchema = async (params: { schema?: string; migrationsFolder?: string } = {}): Promise<void> => {
  const { schema = Schemata.PUBLIC, migrationsFolder = MIGRATIONS_FOLDER_DEFAULT } = params

  const folder = path.join(migrationsFolder, getMigrationFolder(schema))
  if (!fs.existsSync(folder)) return

  if (schema !== Schemata.PUBLIC) {
    await DB.none(`CREATE SCHEMA IF NOT EXISTS $1:name`, [schema])
  }

  await runMigrations({ schema, folder })
}

const migrateSurveySchema = async (surveyId: number): Promise<void> => {
  logger.info(`migrations for survey ${surveyId} - start`)
  await migrateSchema({ schema: Schemata.getSchemaSurvey(surveyId) })
  logger.info(`migrations for survey ${surveyId} - end`)
}

const migrateSurveySchemas = async (params: { notifier?: SurveySchemaMigrationNotifier } = {}): Promise<void> => {
  const { notifier } = params

  const surveys = await SurveyRepository.getAllIdsAndAppVersions()
  const surveyIdsToMigrate = surveys
    .filter(({ appVersion }) => surveySchemaMigrationRequired(appVersion))
    .map(({ id }) => id)

  logger.info(`starting survey migrations for ${surveyIdsToMigrate.length} out of ${surveys.length} surveys`)

  const total = surveyIdsToMigrate.length
  for (const [index, surveyId] of surveyIdsToMigrate.entries()) {
    // sequential: migrate one survey schema at a time and notify the progress in order
    await migrateSurveySchema(surveyId) // NOSONAR
    await notifier?.({ surveyId, index, total }) // NOSONAR
  }

  logger.info('survey migrations completed')
}

const migrateAll = async (params: { notifier?: SurveySchemaMigrationNotifier } = {}): Promise<void> => {
  try {
    logger.info('running database migrations')

    await migrateSchema()

    await migrateSurveySchemas(params)

    logger.info('database migrations completed')
  } catch (error: any) {
    logger.error(`error running database migrations: ${error.toString()}`)
    throw error
  }
}

export const DBMigrator = {
  migrateSchema,
  migrateSurveySchema,
  migrateSurveySchemas,
  migrateAll,
}
