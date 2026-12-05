-- A weekly move kept as a revision (MOVE-02, contracts 0.12.0): the WeeklyMove JSON. Null on every other revision.
-- SqlStore also adds this column on first use, so deployments work before this migration is applied.
alter table revisions add column if not exists move jsonb;
