-- 2026-12-17 (prompt 44, release 1.1): one entry, two views.
--
-- Every capture is an entry on Today, in the person's own words, and Prayers lists the entries being watched for an answer. An
-- entry saved from Today is placed on Prayers by the server's one question (is it a request?) and moved by the person with one
-- tap, so a saved entry (status 'prayer') may be on no list. Two changes, both in place:
--
--   prayer_row_shape          loses "tracked or answered". A 'prayer' row still has its day and its words and no devotional.
--   reflection_streak_days    counts a day with a saved entry as well as a day with a finished reflection (the week dots and the
--                             streak light for any entry), by created_at as before. An entry still being saved does not count.
--
-- Nothing is backfilled and nothing is deleted. Grants, row level security, the status check, the partial index and the Realtime
-- trigger do not change: the app still cannot insert, and still updates only the five prayer columns.

alter table public.journal_entries drop constraint if exists prayer_row_shape;
alter table public.journal_entries add constraint prayer_row_shape
  check (processing_status <> 'prayer' or (
    prayed_at is not null and transcript is not null and devotional_script is null));

create or replace function public.reflection_streak_days(tz text)
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  with days as (
    select distinct (e.created_at at time zone tz)::date as local_day
    from public.journal_entries e
    where e.user_id = (select public.requesting_user_id())
      and ((e.processing_status = 'ready' and e.devotional_script is not null) or e.processing_status = 'prayer')
  ),
  anchor as (
    select case
      when exists (select 1 from days where local_day = (now() at time zone tz)::date)
        then (now() at time zone tz)::date
      when exists (select 1 from days where local_day = (now() at time zone tz)::date - 1)
        then (now() at time zone tz)::date - 1
    end as start_day
  ),
  ranked as (
    select d.local_day, a.start_day, (row_number() over (order by d.local_day desc))::int as n
    from days d cross join anchor a
    where d.local_day <= a.start_day
  )
  -- The CASE reads the zone even when there are no entries, so an unknown zone always raises (22023).
  select case
    when (now() at time zone tz) is null then null
    else (select count(*)::int from ranked where local_day = start_day - (n - 1))
  end;
$$;

revoke all on function public.reflection_streak_days(text) from public, anon;
grant execute on function public.reflection_streak_days(text) to authenticated;

notify pgrst, 'reload schema';
