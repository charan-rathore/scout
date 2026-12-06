-- The street report a weekly move was built from (STREET-03, contracts 0.15.0): { query, report } JSON. Null on every other revision.
-- A reel or a later move for the same shop reuses it instead of paying for the research again.
-- SqlStore also adds this column on first use, so deployments work before this migration is applied.
alter table revisions add column if not exists street jsonb;
