-- Photos: an optional "Top 10" position (1 = first) and a tiny low-resolution preview used as the locked teaser.
alter table photos add column if not exists top_rank smallint check (top_rank between 1 and 10);
alter table photos add column if not exists preview_key text;
create unique index if not exists photos_top_rank_uidx on photos (top_rank) where top_rank is not null;
