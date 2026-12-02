-- Rows are user-writable through the REST API (RLS = own rows only), so bound what the engine and cron will read.
create or replace function public.is_valid_tz(tz text) returns boolean
language plpgsql immutable as $$
begin
  perform now() at time zone tz;
  return true;
exception when others then
  return false;
end $$;

alter table public.profiles add constraint profiles_tz_valid check (public.is_valid_tz(tz));
alter table public.daily_logs add constraint daily_logs_date_range check (date between '2000-01-01' and '2100-01-01');
alter table public.daily_logs add constraint daily_logs_tags_limit check (cardinality(tags) <= 50);
