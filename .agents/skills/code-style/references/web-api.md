# Web API (Next.js App Router)

## Layout

```text
app/api/v1/<resource>/route.ts
app/actions/<feature>.ts        "use server" actions
app/_lib/data-fetchers/<feature>.ts
app/_lib/utils/                 route wrapper, guards, param parsing, error-message constants
```

## Route handlers

Every handler is wrapped by one shared route wrapper (auth context, error mapping). The inner function is named after the verb:

```ts
export const PUT = wrapRoute(async function PUT(req: NextRequest) {
    const session = await requireUser()
    await limitRequests(req, ORDERS_ENDPOINT, LIMIT_MUTATE)
    const body = await readBody(req, BODY_SPEC)
    return NextResponse.json(await saveOrder(session.userId, body))
})
```

- Guards are `require*` functions that throw a status-carrying error class.
- Rate limiting goes through one guard taking the endpoint constant and a named limit tier; never call the low-level limiter in a route.
- Non-JSON routes (sitemaps, robots, auth callbacks) are the only ones using a plain `export async function GET`.

## Validation

- Query and body are validated by declarative spec objects passed to the shared parsing helpers. Define `const QUERY_SPEC = {...}` at the top of the file, with `as const` on literal fields.
- Reusable preset specs (id, pagination, range) are shared; compose them with spreads rather than redefining.
- Nested bodies use zod instead of a spec.

## Errors

- Throw the status-carrying error class with `(status, message)`; the wrapper responds `{ message }`.
- Standard messages for 401, 403, 429 and 500 are constants in the error-messages module.
- No try/catch in handlers except to map a specific error to the status-carrying class; rethrow it untouched.

## Data access

- Queries live in `_lib/data-fetchers/<feature>.ts`; handlers call them. Trivial single calls may stay inline.
- Data-fetchers are server-side by default. When a feature has both a browser fetcher and a server fetcher, the server file is `<feature>-server.ts`.
- Server fetchers: `export async function getX(...)`; catch, `logger.error(error, "Error in getX | data-fetchers")`, then return the empty value of the return type (`null`, `[]`, `{}`) for render paths, or rethrow for writes.
- Client fetchers: `fetch(ENDPOINT, {...})`, `if (response.status === 429) throw new Error(data.message || "Rate limit exceeded")`, `if (!response.ok) throw new Error("Failed to ...")`.

## Server actions

- File starts `"use server"`; export `async function xAction(...)`; try/catch with `logger.error({ error, key }, "Error in xAction")`, return `false` or `null` on failure, `revalidatePath("/x")` on success.
