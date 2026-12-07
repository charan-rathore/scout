# Queue workers, shared packages, database

## Worker service layout

```text
src/
  config/<feature>.ts         constants: queue names, job names, keys, TTLs
  declarations/<feature>.ts   types (job data, results)
  queues/<feature>-queue.ts   Queue instance + schedule/enqueue helpers
  jobs/<group>/<kebab>.ts     processors (one exported function taking a Job)
  jobs/helper/<area>/...      units a processor calls
  fetchers/<feature>.ts       external I/O and DB access
  routes/<name>.ts            express routers
  utils/<feature>.ts          pure helpers
  workers/workers.ts          worker wiring per queue
  scripts/*.ts                one-off backfills
```

Adding a job: name constant in config, processor in `jobs/`, registration in the name-to-function map, queue or schedule in `queues/`, worker in `workers/`.

## Rules

- Job names are camelCase string constants: `export const SEND_REPORT = "sendReport"`.
- Processor: `export async function sendReportJob(job: Job<ReportJobData>)`. Log with ``job.log(`${timestamp()} [INFO] ...`)``, tags `[INFO]`, `[WARN]`, `[ERROR]`, `key=value` pairs, counters summarised at the end (`Success:${success}, Failures:${failure}`). End with `job.updateProgress(100)`, often in `finally`.
- Log to the job, not the console. On failure, log then rethrow so the queue retries: `catch (error) { job.log(...); throw error }`.
- Idempotency: deterministic `jobId` (`report-${userId}`); detect duplicates by the DB unique-violation code.
- Queue file: named options constant (`attempts`, `backoff`, `removeOnComplete`, `removeOnFail`), `export const xQueue = new Queue(NAME, { connection, defaultJobOptions })`, enqueue helpers using `addBulk`.
- Express routers: `const router = express.Router()`, `router.use(express.json())`, `export default router`; respond `{ success: true, ... }` or `{ success: false, message }` with 400 or 500.
- LLM structured output: zod schema through the SDK's response-format helper; parse failures are logged and returned as `data: null`, not thrown.
- Named lodash imports from the package root: `import { chunk } from "lodash"`.

## Shared packages

- Pure, isomorphic code consumed by every app. Layout `src/{configs,declarations,utils,classes,data-fetchers}/<feature>.ts`; the same feature name repeats across folders.
- Every subpath is declared in `exports` (and `typesVersions`); adding a folder means adding both.
- `configs/` holds data-only constants; `declarations/` only types; `utils/` pure functions. No React, no `window`, no Node-only imports.
- Cross-folder imports inside a package are relative with `import type`.
- Server-only packages re-export public types: `export type {...} from "<shared>/declarations/..."`.

## Database

- Models PascalCase, tables snake_case via `@@map`, columns camelCase with `@map("snake_case")`, ids `@id @default(cuid())`, soft delete `deleted Boolean @default(false)` always filtered `deleted: false`.
- Select explicitly (`select: {...}`); spread conditional filters `...(query.from && { gte: query.from })`.
- Raw SQL: tagged template `prisma.$queryRaw<Row[]>` with interpolated params, snake_case columns, cast params (`${from}::timestamp`).
- Bulk writes: one set-based `$executeRaw ... UNNEST(...)` per batch with `ON CONFLICT ... DO UPDATE`. Never a `$transaction` over a per-row list.