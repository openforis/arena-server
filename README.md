# arena-server

Arena node/express/Postgres service implementation

## Installation

The package is published on [npmjs](https://www.npmjs.com/package/@openforis/arena-server) (and also on GitHub Packages). No authentication or additional registry configuration is needed:

```shell
yarn add @openforis/arena-server
```

or

```shell
npm install @openforis/arena-server
```

> Its dependency `@openforis/arena-core` is also fetched from [npmjs](https://www.npmjs.com/package/@openforis/arena-core).

### Installing from GitHub Packages (optional)

To install from GitHub Packages instead, authenticate with a personal access token (scope `read:packages`) and map the scope to that registry in `.npmrc`:

```shell
@openforis:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=TOKEN
```

## Development

### Database

To install local database:

```shell script
sudo docker run -d --name arena-db -p 5444:5432 -e POSTGRES_DB=arena -e POSTGRES_PASSWORD=arena -e POSTGRES_USER=arena postgis/postgis:17-3.7
```

To restart local database:

```shell script
docker container restart arena-db
```

### .env file

The .env file is needed for development and locally running the stack.

It must be added to the root directory of the project and must match the template `.env.template`.

### Database migrations

Migrations are run automatically on server startup.

Every migration is a single SQL file in `src/db/dbMigrator/migrations/<public|survey>/<timestamp>-<name>.sql`.
On startup the migrations not applied yet to a schema are run in name order, each one in its own transaction, and
recorded in the `migrations` table of that schema. Migrations of the `survey` folder are applied to every survey schema
(`survey_<id>`), with that schema first in the `search_path`.

#### Adding a new database migration

When you need execute DDL or other update update logic (e.g. to add a new table to the database, `dbtable`), create a migration file with:

```shell
yarn dbmigrate:create --name=add-table-dbtable
```

Now you'll see a new file `src/db/dbMigrator/migrations/public/<timestamp>-add-table-dbtable.sql`: edit it to contain your DDL statements.

By default, migrations are applied to the `public` schema; if you need to update the `survey` schema, pass `--schema=survey` as parameter. E.g.

```shell
yarn dbmigrate:create --name=add-table-to-survey-schema-db-table --schema=survey
```

Migrations can't be undone: to revert a change, add a new migration.

### IP geolocation database

The country of the IP address of every sign-in is looked up in the DB-IP "IP to Country Lite" database (MMDB format,
published monthly by the [ip-location-db](https://github.com/sapics/ip-location-db) project). The file is not
versioned: `yarn build` and `yarn test` download it into `geoip/` (again when older than 30 days; `yarn geoip:download
--force` to always download it) and copy it into `dist/geoip/`, so every published version includes the latest one.
Without it, countries are not resolved (an error is logged).

## Third-party data

[IP Geolocation by DB-IP](https://db-ip.com), licensed under
[Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).
