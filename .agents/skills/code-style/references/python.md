# Python

## Layout (import direction enforced by an architecture test)

```text
src/app/       entrypoints        may import: handler, common
src/handler/   work functions     may import: cloud, engine, common
src/cloud/     queue, blob, DB    may import: cloud, common
src/engine/    pure logic         may import: common
src/common/    constants only     imports nothing internal
test/<layer>/test_<module>.py
```

- Imports use top-level package names (`from cloud import blob`), no relative imports.
- Groups: stdlib, third-party, internal; blank line between; alphabetical inside.

## Style

- Double quotes, f-strings.
- Every function is at most 12 lines from `def` to its last line, docstring excluded. Split into `_private_helpers`; public API has no underscore.
- Type hints on public functions (`str | None`, `tuple[str, str]`), `-> None` explicit.
- `@dataclass(frozen=True)` for value objects.
- Constants `SCREAMING_SNAKE`; env var names held in constants (`DB_URL_ENV`) and read with `os.getenv(DB_URL_ENV)`.
- Logging with stdlib `logging`, f-strings; no `print`.
- Docstrings only where the contract or failure behaviour is not obvious: one line stating which.
- Wrapper errors re-raise `Exception(f"Unable to <verb> <thing>: {e}")`, or log and swallow when the docstring says so. Consumer loops catch `Exception`, log, dead-letter.
- Payload dict keys are snake_case strings.

## Tests

- pytest plain functions `test_<unit>_<behaviour>`, `MagicMock` and `patch.object(module, "name")`, `caplog`, helper factories prefixed `_`.
- Patch through the module object imported into the unit, not string paths.
