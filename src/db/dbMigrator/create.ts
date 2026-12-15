import fs from 'node:fs'
import path from 'node:path'

import { Schemata } from '../schemata'
import { getMigrationFolder } from './migrationFolder'

enum ArgName {
  name = 'name',
  cwd = 'cwd',
  schema = 'schema',
}

const usage = `yarn dbmigrate:create --${ArgName.name}=$NAME [--${ArgName.schema}=$SCHEMA][--${ArgName.cwd}=$CWD]`

const getArgv = (name: ArgName, defaultValue?: string): string => {
  const namePattern = `--${name}=`
  const arg = process.argv.find((arg) => arg.startsWith(namePattern))
  if (!arg) {
    if (defaultValue) return defaultValue

    console.error(`Argument ${name} is required`)
    console.error(`Usage: ${usage}`)
    process.exit(1)
  }
  return arg.split(namePattern)[1]
}

// current UTC date time formatted as YYYYMMDDHHmmss
const formatTimestamp = (date: Date): string => date.toISOString().replaceAll(/\D/g, '').slice(0, 14)

const name = getArgv(ArgName.name)
const schema = getArgv(ArgName.schema, Schemata.PUBLIC)
const cwd = getArgv(ArgName.cwd, path.resolve(__dirname, 'migrations'))

const folder = path.join(cwd, getMigrationFolder(schema))
fs.mkdirSync(folder, { recursive: true })
const filePath = path.join(folder, `${formatTimestamp(new Date())}-${name}.sql`)
fs.writeFileSync(filePath, `-- ${name}\n`)
console.log(`created migration ${filePath}`)
