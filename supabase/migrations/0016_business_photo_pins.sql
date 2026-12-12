-- A reference the owner chose themselves. Scout's picker leaves a business's references alone while one is pinned.
alter table business_photos add column if not exists pinned boolean not null default false;
