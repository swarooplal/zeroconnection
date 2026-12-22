-- BTS: an optional "Top 10" position (1 = first), same idea as photos.
alter table bts add column if not exists top_rank smallint check (top_rank between 1 and 10);
create unique index if not exists bts_top_rank_uidx on bts (top_rank) where top_rank is not null;
