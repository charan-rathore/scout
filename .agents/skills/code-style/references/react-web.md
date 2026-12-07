# React / Next.js web UI

## Layout

```text
app/<route>/page.tsx            sibling page.module.css, loading.tsx, layout.tsx
app/<route>/_components/<kebab>/<Pascal>.tsx + <Pascal>.module.css
app/_components/<kebab>/<Pascal>.tsx          shared UI
app/_lib/configs/ context-providers/ custom-hooks/ data-fetchers/ declarations/ utils/
```

- Private folders start with `_`. Feature-private components nest under the owner's `_components/`.
- Never put non-route code in a route folder without an underscore.
- Import app code with the `@/app/...` alias.
- Layer rules: `utils`/`configs`/`declarations` never import React; `declarations` imports nothing from `_lib`.

## Components

- Destructure props in the signature with an inline object type: `({ a, b = false }: { a: A; b?: boolean })`. Extract `type <Name>Props` only when the type is reused or very long.
- `"use client"` first line only when hooks or browser APIs are used. Pages are server components by default.
- Conditional classes via `classnames` or a template literal.
- Page metadata: `export const metadata: Metadata = {...}` built from a central descriptions config.

## CSS

- CSS Modules: `import styles from "./Name.module.css"`, camelCase class names. Page-level file is `page.module.css`.
- Design tokens are CSS variables for colour, text size, font weight, border width, radius and shadow. Spacing is raw `rem`. Never raw hex.
- Dark mode: tokens switch under a root `.dark` class. Override with `:global(body.dark) .x {}` only when a token cannot express it.
- Breakpoints: desktop-first `max-width` media queries on the project's breakpoints.

## Client data

- `useSWR(url)` with endpoint constants; a global fetcher is set in one config provider, so pass only the URL.
- Mutations call `_lib/data-fetchers/*` functions that throw `Error(message)`; SWR revalidates afterwards.
- Conditional fetch: pass `null` as the key. For read-only data set `revalidateOnFocus: false, revalidateOnReconnect: false`.
- Interpolated query values use `encodeURIComponent`.

## Assets

- Images through one image component wrapper with a dark variant prop; icons through one icon component wrapping the icon library.
