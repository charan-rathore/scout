-- Stills move to object storage (Cloudflare R2). The row stays as the generation lease and the pointer;
-- `bytes` is kept only for stills saved before the move, and is emptied when one is copied across.
alter table storyboard_images add column if not exists object_key text;
alter table storyboard_images add column if not exists size_bytes integer;
