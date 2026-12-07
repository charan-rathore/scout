---
name: code-style
description: Use when writing or editing code in TypeScript, React, Next.js, React Native, Node worker or Python projects. Encodes the owner's formatting, naming, typing, module-boundary, error-handling, logging and comment conventions so new code reads as if the owner wrote it.
---

# Code style

Cross-cutting rules apply everywhere. Before writing, read the reference for the area you touch.

| Area | Read |
| --- | --- |
| Web API routes, server actions, server data fetching | [references/web-api.md](references/web-api.md) |
| React / Next.js UI, CSS Modules, client data | [references/react-web.md](references/react-web.md) |
| React Native / Expo | [references/react-native.md](references/react-native.md) |
| Queue workers, schedulers, shared packages, DB | [references/workers.md](references/workers.md) |
| Python services | [references/python.md](references/python.md) |

## Formatting

- The project's Prettier config wins. If there is none: 4-space indent, no semicolons, double quotes, `printWidth: 100`, `trailingComma: "es5"`.
- Concise code: early returns and `continue` guards, braceless single-statement `if` (`if (!items.length) return`), `!!x` for boolean coercion.
- Do not reformat untouched lines.

## Naming

- Folders and non-component files: kebab-case (`order-queue.ts`, `user-settings.ts`).
- Component folder kebab-case, file PascalCase of the same name: `order-card/OrderCard.tsx`.
- Hooks: `useThing.ts` exporting `useThing`. Providers: `ThingProvider.tsx` exporting `ThingProvider` and `useThing`.
- Constants: `SCREAMING_SNAKE_CASE`, prefixed by domain (`ORDER_RETRY_LIMIT`).
- Functions and variables: camelCase. Prefixes: `get*` read or compute, `fetch*` HTTP, `use*` hook, `is/has/should*` boolean, `require*` throwing guard, `prepare*` decode unknown JSON, `enqueue*`, `update*`.
- Types: PascalCase, no `I` prefix, no `Type` suffix. Extracted prop types are `<Component>Props`. Job payloads end `JobData`.
- Unused parameters: prefix `_` (`_req`). In function-type signatures name the parameter with an `Ignore` suffix: `(eIgnore: ChangeEvent) => void`.

## Types

- `type` over `interface`.
- No `enum`. Use `as const` arrays or objects and derive unions:
  ```ts
  export const ORDER_STATUSES = ["pending", "paid", "shipped"] as const
  export type OrderStatus = (typeof ORDER_STATUSES)[number]
  ```
- `satisfies` to pin a payload without widening: `data: { raw, source } satisfies OrderJobData`.
- `import type` for type-only imports.
- No `any`; write `unknown` and narrow.
- Generic parameter for serialization differences: `OrderDetails<Timestamp>` (`Date` on the server, `string` on the client).
- Shared types live in a shared package's `declarations/<feature>.ts`; app-local types in `_lib/declarations/<feature>.ts`; single-owner types may stay in their file.
- Avoid `eslint-disable`, `@ts-ignore` and `@ts-expect-error`; fix the cause.

## Functions and exports

- Components: `export default function Name(...)`, one per file.
- Everything else: named exports; prefer `export function name` declarations over arrow constants. Default exports only for components, routers, and framework-mandated files (route, page, layout).
- Explicit return types on exported non-component functions. Hooks may infer only when they return a query result or a plain `{ value, setter }` object.
- Module-level functions are declarations. Inside components, handlers are arrow consts named `handle<Event>` (`const handleSubmit = () => {...}`). Callback props are `on<Event>`; setter props keep the setter's name (`setIsOpen`).
- Helpers go below their exported users.
- Batch bulk work in chunks of a named constant size (`LOOKUP_CHUNK_SIZE = 100`), never an unbounded `Promise.all`.

## Imports and module boundaries

- Use explicit subpaths of workspace packages; never import a package root that is deliberately not exported.
- Node-only modules (crypto, DB client) are never imported from client or mobile code; client apps call the server API.
- API endpoint paths are named constants in an endpoints config, never inline strings. Shared endpoints live in the shared package, app-only ones in the app.
- `@/` alias for app-root imports in apps; relative imports in services and packages.
- Do not reorder existing imports; place new ones beside their peers.
- Layered folders (`declarations` imports nothing; `configs`/`utils` never import React; data fetchers never import React) are one-directional. Details per area in the references.

## Errors and logging

- Server code uses one structured logger, object-or-error first, message second:
  ```ts
  logger.error(error, "Error in getOrder | data-fetchers")
  logger.error({ error, orderId }, "Error in cancelOrder")
  ```
- No `console.*` outside entrypoints and scripts.
- Throw typed errors; never build ad-hoc error responses where a shared wrapper converts them.
- Catch only to map a specific error, to log-and-rethrow, or at a boundary that returns a fallback; rethrow errors you do not own.
- Fetchers throw `new Error("Failed to ...")`; UI surfaces the message via a toast.

## Config

- Tunables are named constants in a `config/` or `_lib/configs/` module.
- Read `process.env.X` directly; non-null assert required vars (`!`), `??` for defaults.
- Singletons that must survive dev hot-reload are cached on `globalThis`.

## Comments

- No code comments by default; rename and restructure instead.
- Allowed only for a non-obvious why or an incident-driven constraint, as a plain `//` line above the code.
- Never narrate what code does; no TODOs, banners, or JSDoc on trivial functions.

## Tests

- Mirror the source path under `__tests__/`; `describe("<functionName>")`, `it("<behaviour in plain English>")`.
- File order: `jest.mock(...)` and `const mockX = jest.fn()`, then imports, then `beforeEach(() => { jest.clearAllMocks() })`.
- Small factory helpers at the top; blank line before expectations; force TZ to UTC in date tests.
- Pure-function files in a jsdom project start with `/** @jest-environment node */`.
- Mobile: `node:test` `.cjs` files plus one architecture test; test only native risks (session change, stale response, navigation, retry, storage).
