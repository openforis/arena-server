# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Arena Server is a Node.js/Express/PostgreSQL backend service library for the OpenForis Arena platform. It's published as an npm package (`@openforis/arena-server`) and provides a complete server infrastructure including database management, API endpoints, authentication, WebSocket support, and background job processing.

## Development Commands

### Build and Compilation

- `npm run build` - Full build (compile TypeScript + copy SQL assets)
- `npm run tsc` - Compile TypeScript only
- `npm run tsc:watch` - Watch mode for TypeScript compilation
- `npm run clean` - Remove dist directory and cache

### Testing

- `npm test` - Full test suite (clean, compile test config, copy assets, run Jest)
- `npm run test:watch` - Run tests in watch mode
- `npm run jest` - Run Jest directly (requires prior build)
- Tests are located in `src/**/tests/` directories
- Jest config runs tests from `dist/` directory (compiled code)

### Code Quality

- `npm run lint` - Run ESLint on TypeScript files
- `npm run lint:fix` - Auto-fix linting issues
- `npm run format` - Format code with Prettier
- `yarn check:cycles` - Fail on circular imports (madge, type-only imports ignored; also run in CI)
- Husky pre-commit hooks run lint-staged (ESLint + Prettier on staged files)

### Database Migrations

- `npm run dbmigrate:create -- --name=migration-name` - Create new migration for `public` schema
- `npm run dbmigrate:create -- --name=migration-name --schema=survey` - Create migration for `survey` schema
- Migrations run automatically on server startup (unless `DISABLE_DB_MIGRATIONS=true`)
- Migration files: one SQL file per migration in `src/db/dbMigrator/migration/{public|survey}/<timestamp>-<name>.sql` (no down migrations)

## Architecture

### Core Components

**ArenaServer** (`src/server/arenaServer/`)

- Entry point for initializing and starting the server
- `ArenaServer.init()` - Registers services, runs migrations, initializes Express app
- `ArenaServer.start()` - Starts HTTP server
- `ArenaServer.stop()` - Gracefully stops server
- Middleware chain: HTTPS → JSON parsing → file upload → compression → headers → session → authentication → API routes → error handling

**Database Layer** (`src/db/`)

- Uses `pg-promise` for PostgreSQL connections
- Configuration via environment variables (supports `DATABASE_URL` or individual `PG*` vars)
- SSL support with `PGSSL` and `PGSSL_ALLOW_UNAUTHORIZED` env vars
- Automatic timestamp conversion to UTC
- Two schemas: `public` (users, auth, surveys) and `survey` (survey-specific data)
- `DBMigrator` handles schema migrations automatically on startup: a small runner (`migrationRunner.ts`, no db-migrate) applies the pending SQL files in name order, one transaction each, recording them in the `migrations` table of each schema, under a Postgres advisory lock
- `SqlSelectBuilder` provides query building utilities

**Repository Pattern** (`src/repository/`)

- Data access layer organized by entity (authGroup, user, survey, record, dataQuery, job, ...)
- Each repository exports focused data access functions
- Uses raw SQL queries stored in `.sql` files for complex operations
- SQL files are copied to `dist/` during build

**API Layer** (`src/api/`)

- Modular API structure: Auth, DataQuery, Info, Message, User2FAAuth, UserGroup
- Each module implements `ExpressInitializer` interface with `init(express)` method
- `ApiEndpoint` and `ApiAuthMiddleware` utilities for route definition
- Async handlers and middleware don't catch errors to pass them to `next`: Express 5 does it with their rejections (only callbacks of other libraries, e.g. passport, still have to)
- Services are obtained with the getters in `src/api/services.ts`, resolved at every call because the app registers its own implementation of some of them
- Middleware in `src/server/middleware/` handles cross-cutting concerns

**Jobs**

- Job execution lives in the arena app; this package only provides `JobRepository` (the `job` table used to track jobs across dynos)

**WebSocket** (`src/webSocket/`)

- Real-time communication using Socket.IO
- `WebSocketServer` manages connections
- `WebSocketEvent` enum defines event types

### Package Structure

This is a library package (not a standalone application):

- Main export: `dist/index.js`
- Type definitions: `dist/index.d.ts`
- Published to npmjs and GitHub Packages as `@openforis/arena-server`
- All exports defined in `src/index.ts`

### Environment Configuration

Required `.env` file (see `.env.template`):

- Database: `DATABASE_URL` or `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`
- Database SSL: `PGSSL`, `PGSSL_ALLOW_UNAUTHORIZED`
- Express: `PORT`, `USER_AUTH_TOKEN_SECRET`, `TEMP_FOLDER`, `USE_HTTPS`
- Migrations: `DISABLE_DB_MIGRATIONS`

### Local Development Database

Start PostgreSQL with PostGIS:

```bash
sudo docker run -d --name arena-db -p 5444:5432 \
  -e POSTGRES_DB=arena -e POSTGRES_PASSWORD=arena -e POSTGRES_USER=arena \
  postgis/postgis:17-3.7
```

Restart database:

```bash
docker container restart arena-db
```

## Key Patterns

**Layers**: `api` → `service` → `repository` → `db`. API modules, middleware, `webSocket` and `clusterBus` call services, never repositories or `db`; repositories never import services. Shared types and errors live in lower layers (`ServerServiceType` in `service/`, `ServerError` in `utils/`), so lower layers never import `server/` or `api/`. Import other folders through their `index.ts` (or a service module's `index.ts`), use `import type` for type-only imports, and keep `yarn check:cycles` clean.

**Service Registration**: Services are registered in `src/server/arenaServer/registerServices.ts` before app initialization

**Express Initializers**: All API modules and middleware follow the `ExpressInitializer` pattern with an `init(express: Express)` method

**Database Schemas**: Multi-schema architecture (`public` and `survey`) with separate migration paths

**UUIDs**: Use `ArenaUuid` (from `@openforis/arena-core`, an alias of `string`) for every field, parameter, return value, map key or collection item holding a UUID (`uuid`, `userUuid`, `surveyUuid`, `Map<ArenaUuid, ...>`, `ArenaUuid[]`, ...)

**TypeScript Strictness**: Full strict mode enabled - all type issues must be resolved

**TypeScript version**: TypeScript 7 (native) is used for `tsc`, installed as the `@typescript/native` alias; the `typescript` package is an alias of `@typescript/typescript6` because ts-node, ts-jest and typescript-eslint still need the TypeScript 6 JavaScript API

**Asset Handling**: SQL files are code assets and must be copied to `dist/` alongside compiled TypeScript

## Package Registry

`@openforis/arena-core` is installed from npmjs, so no authentication or `.npmrc` is needed to install dependencies. Releases are split into two workflows: on every merge to `master`, `release.yml` bumps the version and pushes the commit with a `v*` tag (using `ACCESS_TOKEN`); the tag push triggers `publish.yml`, which runs the tests and then publishes, in independent jobs, to GitHub Packages (using `ACCESS_TOKEN`) and to npmjs via npm Trusted Publishing (GitHub OIDC, `id-token: write` permission), so no npm token secret is needed. The trusted publisher (repository `openforis/arena-server`, workflow `publish.yml`) is configured in the package settings on npmjs.com. Publish jobs skip versions already in their registry, so `publish.yml` can be re-run, or started manually on an existing `v*` tag.

## Commits and Pull Requests

Commits and PRs are made as the repository owner.

- Branch names: give new branches a short, meaningful name describing the change.
- No Claude attribution: never add a `Co-Authored-By: Claude` trailer, a "Generated with Claude Code" line, a `Claude-Session` line or a session link to commits, pull requests, PR/issue comments, reviews or code comments.
- Assign every PR you open to the GitHub user you are working for.
- Watch every PR you open (subscribe to its activity) and fix CI failures and review findings until it is green.
