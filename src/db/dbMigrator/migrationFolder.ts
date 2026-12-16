import { Schemata } from '../schemata'

// subfolder of the migrations folder containing the migrations of a schema
export enum MigrationFolder {
  public = 'public',
  survey = 'survey',
}

export const getMigrationFolder = (schema: string): MigrationFolder =>
  schema === Schemata.PUBLIC ? MigrationFolder.public : MigrationFolder.survey
