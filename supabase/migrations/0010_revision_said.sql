-- The exact words behind each revision: the commit message of "GitHub for what you said" (VGIT-01, contracts 0.7.0).
-- { "text": "...", "lang": "hi-IN", "channel": "phone" }. Null for revisions made before this column existed.
-- SqlStore also adds this column on first use, so deployments work before this migration is applied.
alter table revisions add column if not exists said jsonb;
