-- 2026-12-25 (prompt 59, release 1.8): the days with the Bible.
--
-- At the end of the Bible tab's home a person sees on how many days of this year they spent time with the Bible. The dates live
-- here, one row a day:
--   bible_days   new: a person and a date, the phone's own at that moment. Nothing else: not what they read or heard, not for how
--                long, not at what time, not which of the things that count it was. A date alone can say when a person turned to
--                God, so it is treated like their words: nobody else reads it, and no log line holds one.
-- A day is only ever added, so the number never goes down: the app may not change or delete one. They go with the account (cascade).
--
-- The app sends its days as one insert that skips the ones that are there (on conflict (user_id, day) do nothing), usually one
-- date, and the first time all of a person's earlier ones; user_id is the token's. The check takes a date up to one day after the
-- server's own in UTC, because a phone at UTC+14 is that far ahead, and none before December 2026, when there were no reading
-- plans to count. It reads the clock in UTC and not current_date, which follows the time zone a request sets for itself.
--
-- It is safe to run again, and it deletes no data. Run it after 20261225180000_friend_shares.sql and before export-data and
-- delete-account are deployed: both read the table.

create table if not exists public.bible_days (
  user_id text not null default public.requesting_user_id()
               references public.users_profile (id) on delete cascade,
  day     date not null,
  primary key (user_id, day),
  constraint bible_days_day_check
    check (day >= date '2026-12-01' and day <= (now() at time zone 'utc')::date + 1)
);

-- Who may do what. Auto-expose is off, so every grant is explicit.
alter table public.bible_days enable row level security;

revoke all on public.bible_days from public, anon, authenticated;
grant select on public.bible_days to authenticated;
grant insert (day) on public.bible_days to authenticated;
grant select, insert, update, delete on public.bible_days to service_role;

drop policy if exists bible_days_select_own on public.bible_days;
create policy bible_days_select_own on public.bible_days
  for select to authenticated
  using (user_id = (select public.requesting_user_id()));

drop policy if exists bible_days_insert_own on public.bible_days;
create policy bible_days_insert_own on public.bible_days
  for insert to authenticated
  with check (user_id = (select public.requesting_user_id()));

notify pgrst, 'reload schema';
