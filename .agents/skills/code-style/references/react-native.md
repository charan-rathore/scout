# React Native (Expo Router)

## Layout

```text
src/
  app/<route>/index.tsx | [param].tsx | _layout.tsx   routes only, no UI
  _screens/<feature>/<Name>Screen.tsx                 page composition
    _components/<kebab>/<Pascal>.tsx + <Pascal>.styles.ts   feature-private
  _components/<kebab>/<Pascal>.tsx + <Pascal>.styles.ts     reused UI
  _lib/configs/ context-providers/ data-fetchers/ declarations/ hooks/ utils/
```

- Route files stay thin: re-export the screen, or read params, validate, render a screen or a not-found screen.

## Layer imports (strict, one direction)

screens -> components -> hooks -> data-fetchers -> configs. `utils`/`configs` import each other and `declarations`; `declarations` imports nothing.

- data-fetchers, utils and configs import no React, React Native, router or navigation packages.
- No module-level `let` or `var`; use `const`.
- No hex colour literals outside the theme and icon files; use palette values from the theme hook.
- Enforce boundaries in one architecture test, not scattered lint rules.

## Components

- `export default function Name({...}: {...}): JSX.Element` with `import type { JSX } from "react"`.
- Use the project's text and input wrappers instead of raw `Text` and `TextInput`.
- Styles: static `StyleSheet.create` in a sibling `Name.styles.ts` (`export const styles = ...`), spacing via `rem(n)` from the theme.
- Width-dependent styles come from a responsive-styles factory that receives theme metrics; there `rem` is a number:
  ```ts
  export const getStyles = createResponsiveStyles(({ rem }) => ({ box: { padding: 2 * rem } }))
  ```
  and in the component `const styles = getStyles(useWindowDimensions().width)`.
- Runtime colours are applied in the component from the palette, not in styles: `style={[styles.box, { backgroundColor: palette.surface }]}`.
- Conditional render with a ternary and `null`, not `&&`.
- Accessibility props (`accessibilityRole`, `accessibilityLabel`, `hitSlop`) on every pressable.
- Inline `type` modifiers for mixed imports: `import { Pressable, type ViewStyle } from "react-native"`.

## Data

- Fetchers are React-free: `export async function fetchX(auth: Auth, ...)`, URLs from endpoint constants, transport through shared verb helpers (one per HTTP method).
- Decode unknown JSON in `export function prepareX(value: unknown): X` using small typed field readers; never cast server JSON.
- The transport throws typed error classes (unauthorized, forbidden, not found, generic request). Hooks surface messages through the toast hook.
- One central query-key object: private keys start with a session id (never a token), public keys `["<kebab>", ...] as const`, mutation keys `"<kebab>-mutation"`.
- Use the project's screen-aware query hook instead of raw `useQuery`; `queryFn: auth ? () => fetchX(auth) : skipToken`. Check that the session is still current before writing results. Never fetch during render.
- Providers: `createContext<T | null>(null)`, memoised value, hook throws `new Error("useX requires a XProvider ancestor")`.
