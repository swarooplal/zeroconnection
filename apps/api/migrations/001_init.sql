-- ZeroConnection initial schema.
-- Money is stored in paise (integer). Timestamps are timestamptz.

create table users (
  id uuid primary key default gen_random_uuid(),
  mobile text unique,
  email text unique,
  google_sub text unique,
  name text not null default '',
  language text not null default 'English',
  avatar_url text,
  status text not null default 'active' check (status in ('active', 'blocked', 'deleted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (mobile is not null or email is not null or status = 'deleted')
);
create index users_created_idx on users (created_at);

create table otp_requests (
  id uuid primary key default gen_random_uuid(),
  mobile text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index otp_mobile_idx on otp_requests (mobile, created_at desc);

-- One row per login. A user may have at most ONE un-revoked session (one device at a time).
create table sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  device_id text not null,
  device_name text,
  refresh_hash text not null,
  prev_refresh_hash text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoked_reason text check (revoked_reason in ('replaced', 'logout', 'blocked', 'reuse', 'admin', 'deleted'))
);
create unique index sessions_one_active_per_user on sessions (user_id) where revoked_at is null;

create table admins (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  name text not null default 'Admin',
  role text not null check (role in ('owner', 'editor', 'support')),
  disabled boolean not null default false,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

create table plans (
  id text primary key check (id in ('A', 'B', 'C')),
  name text not null,
  price_paise integer not null check (price_paise >= 0),
  validity_days integer not null check (validity_days > 0),
  includes_videos boolean not null default true,
  includes_photos boolean not null default false,
  includes_bts boolean not null default false,
  active boolean not null default true
);

create table settings (
  key text primary key,
  value jsonb not null
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  razorpay_order_id text not null unique,
  razorpay_payment_id text unique,
  amount_paise integer not null check (amount_paise >= 0),
  currency text not null default 'INR',
  purpose text not null check (purpose in ('plan', 'item')),
  plan_id text references plans(id),
  item_type text check (item_type in ('video', 'photo', 'bts')),
  item_id uuid,
  method text,
  status text not null default 'created' check (status in ('created', 'paid', 'failed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  check ((purpose = 'plan' and plan_id is not null) or (purpose = 'item' and item_type is not null and item_id is not null))
);
create index payments_user_idx on payments (user_id, created_at desc);
create index payments_paid_idx on payments (paid_at) where status = 'paid';

create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  plan_id text not null references plans(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'active' check (status in ('active', 'cancelled')),
  payment_id uuid references payments(id),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index subscriptions_user_idx on subscriptions (user_id, ends_at desc);

create table webhook_events (
  id text primary key,
  received_at timestamptz not null default now()
);

create table videos (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  language text not null,
  category text not null default '',
  duration_sec integer not null default 0,
  video_key text,
  thumbnail_key text,
  is_paid boolean not null default false,
  price_paise integer check (price_paise is null or price_paise > 0),
  flag_main boolean not null default false,
  flag_trending boolean not null default false,
  flag_latest boolean not null default false,
  flag_hot boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published')),
  views integer not null default 0,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  check (not is_paid or price_paise is not null)
);
create index videos_pub_idx on videos (status, published_at desc);

create table photos (
  id uuid primary key default gen_random_uuid(),
  caption text not null,
  description text not null default '',
  posted_as text not null default '',
  image_key text,
  is_paid boolean not null default false,
  price_paise integer check (price_paise is null or price_paise > 0),
  flag_trending boolean not null default false,
  flag_hot boolean not null default false,
  flag_latest boolean not null default false,
  comments_enabled boolean not null default true,
  status text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  published_at timestamptz,
  check (not is_paid or price_paise is not null)
);
create index photos_pub_idx on photos (status, published_at desc);

create table bts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  duration_sec integer not null default 0,
  video_key text,
  thumbnail_key text,
  is_paid boolean not null default false,
  price_paise integer check (price_paise is null or price_paise > 0),
  flag_trending boolean not null default false,
  flag_latest boolean not null default false,
  flag_hot boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published')),
  views integer not null default 0,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  check (not is_paid or price_paise is not null)
);
create index bts_pub_idx on bts (status, published_at desc);

create table likes (
  user_id uuid not null references users(id) on delete cascade,
  item_type text not null check (item_type in ('video', 'photo', 'bts')),
  item_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, item_type, item_id)
);
create index likes_item_idx on likes (item_type, item_id);

create table my_list (
  user_id uuid not null references users(id) on delete cascade,
  item_type text not null check (item_type in ('video', 'photo', 'bts')),
  item_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, item_type, item_id)
);

create table purchases (
  user_id uuid not null references users(id) on delete cascade,
  item_type text not null check (item_type in ('video', 'photo', 'bts')),
  item_id uuid not null,
  payment_id uuid references payments(id),
  created_at timestamptz not null default now(),
  primary key (user_id, item_type, item_id)
);

create table comments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  photo_id uuid not null references photos(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index comments_photo_idx on comments (photo_id, created_at desc);

create table watch_progress (
  user_id uuid not null references users(id) on delete cascade,
  item_type text not null check (item_type in ('video', 'bts')),
  item_id uuid not null,
  position_sec integer not null check (position_sec >= 0),
  duration_sec integer not null check (duration_sec >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, item_type, item_id)
);

create table audit_log (
  id bigserial primary key,
  admin_id uuid references admins(id),
  action text not null,
  entity text not null,
  entity_id text,
  detail jsonb,
  created_at timestamptz not null default now()
);

insert into plans (id, name, price_paise, validity_days, includes_videos, includes_photos, includes_bts) values
  ('A', 'Plan A', 9900, 30, true, false, false),
  ('B', 'Plan B', 19900, 30, true, true, false),
  ('C', 'Plan C', 29900, 30, true, true, true);

insert into settings (key, value) values ('allow_single_purchase', 'true'::jsonb);
