-- Flux schema. Every table is private to its owner via RLS; the cron job uses the secret key.

create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  mode text not null default 'understand' check (mode in ('understand', 'avoid')),
  use_bbt boolean not null default false,
  tz text not null default 'America/Guayaquil',
  updated_at timestamptz not null default now()
);

create table public.daily_logs (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null,
  flow text check (flow in ('none', 'spotting', 'light', 'medium', 'heavy')),
  bbt numeric(4, 2) check (bbt between 34 and 39),
  bbt_time time,
  bbt_disturbed boolean not null default false,
  mucus text check (mucus in ('dry', 'sticky', 'creamy', 'watery', 'eggwhite')),
  lh text check (lh in ('neg', 'pos')),
  tags text[] not null default '{}',
  notes text check (length(notes) <= 2000),
  updated_at timestamptz not null default now(),
  primary key (user_id, date)
);

create table public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.daily_logs enable row level security;
alter table public.push_subscriptions enable row level security;

create policy "own profile" on public.profiles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own logs" on public.daily_logs for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own push" on public.push_subscriptions for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create index on public.push_subscriptions (user_id);
