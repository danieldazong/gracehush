-- 2026-12-23 (prompt 54, release 1.6): short reading plans, and the plans a person saves for later.
--
-- Beside the lead's fifteen journeys through the whole Bible, the catalog gains 34 short plans of 4 to 40 days: on what people
-- carry, on their life, on faith, on single books and on the seasons. Their days live as files in the private reading-plans
-- bucket like the fifteen's, one {plan_id}.json each, and this schema holds no words of scripture and no reading. What a short
-- plan is about is private to the person who follows it, so its id says nothing (short-01 to short-34) and nothing here names
-- its topic; an id is never used again for another plan.
--   reading_plans    a short plan is a row like the others, with the arrangement 'short', the span 'days' and 3 to 40 days. The
--                    three checks of prompt 45 are made again to allow it; the fifteen keep their own rules.
--   reading_groups   a group reads one of the fifteen (its day is a date, and a short plan has none): a trigger refuses a
--                    short plan, whoever asks. An unknown plan is still the foreign key's to refuse.
--   plan_bookmarks   new: one row for each plan a person saved for later. The app reads and writes its own rows under row level
--                    security: it inserts the plan alone (user_id is the token's, created_at the server's), it deletes, and it
--                    never updates. Deleting a profile deletes them (cascade); the export lists them.
-- A short plan starts, is ticked, finishes and stops through reading_journeys and reading_progress, unchanged: it counts among
-- the three unfinished journeys, and never runs twice at once.
--
-- It is safe to run again, and it deletes no data. Run it after 20261221120000_bible_translations.sql, before read-plan,
-- read-bible-audio, export-data, delete-account and reading-group are deployed; then upload the 34 plan files to the bucket.
-- Run only this file: an older migration run again after it would bring its own older rules back.

-- 1. The catalog: the three checks of prompt 45, made again to know a short plan.
alter table public.reading_plans drop constraint if exists reading_plans_arrangement_check;
alter table public.reading_plans add constraint reading_plans_arrangement_check
  check (arrangement in ('traditional', 'chronological', 'balanced', 'short'));

alter table public.reading_plans drop constraint if exists reading_plans_span_check;
alter table public.reading_plans add constraint reading_plans_span_check
  check (span in ('6_months', '1_year', '2_years', '3_years', '4_years', 'days'));

alter table public.reading_plans drop constraint if exists reading_plans_total_days_check;
alter table public.reading_plans add constraint reading_plans_total_days_check
  check (case when arrangement = 'short' then span = 'days' and total_days between 3 and 40
              else span <> 'days' and total_days in (181, 365, 730, 1095, 1460) end);

insert into public.reading_plans (id, arrangement, span, total_days) values
  ('short-01', 'short', 'days', 7),
  ('short-02', 'short', 'days', 7),
  ('short-03', 'short', 'days', 5),
  ('short-04', 'short', 'days', 7),
  ('short-05', 'short', 'days', 7),
  ('short-06', 'short', 'days', 5),
  ('short-07', 'short', 'days', 7),
  ('short-08', 'short', 'days', 7),
  ('short-09', 'short', 'days', 5),
  ('short-10', 'short', 'days', 7),
  ('short-11', 'short', 'days', 7),
  ('short-12', 'short', 'days', 7),
  ('short-13', 'short', 'days', 5),
  ('short-14', 'short', 'days', 5),
  ('short-15', 'short', 'days', 5),
  ('short-16', 'short', 'days', 5),
  ('short-17', 'short', 'days', 10),
  ('short-18', 'short', 'days', 7),
  ('short-19', 'short', 'days', 7),
  ('short-20', 'short', 'days', 5),
  ('short-21', 'short', 'days', 7),
  ('short-22', 'short', 'days', 21),
  ('short-23', 'short', 'days', 4),
  ('short-24', 'short', 'days', 5),
  ('short-25', 'short', 'days', 4),
  ('short-26', 'short', 'days', 6),
  ('short-27', 'short', 'days', 7),
  ('short-28', 'short', 'days', 14),
  ('short-29', 'short', 'days', 24),
  ('short-30', 'short', 'days', 12),
  ('short-31', 'short', 'days', 7),
  ('short-32', 'short', 'days', 40),
  ('short-33', 'short', 'days', 8),
  ('short-34', 'short', 'days', 7)
on conflict (id) do update
  set arrangement = excluded.arrangement,
      span = excluded.span,
      total_days = excluded.total_days;

-- 2. A group reads one of the fifteen. The trigger asks only whether the plan is a short one.
create or replace function public.reading_groups_plan_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.reading_plans p where p.id = new.plan_id and p.arrangement = 'short') then
    raise exception 'reading_groups_plan' using errcode = '23514';
  end if;
  return new;
end
$$;

revoke all on function public.reading_groups_plan_check() from public, anon, authenticated;

drop trigger if exists reading_groups_plan_check on public.reading_groups;
create trigger reading_groups_plan_check
  before insert or update of plan_id on public.reading_groups
  for each row execute function public.reading_groups_plan_check();

-- 3. The plans saved for later. A plan saved twice (on two phones) is the primary key's own duplicate, which the app takes for
-- saved.
create table if not exists public.plan_bookmarks (
  user_id    text        not null default public.requesting_user_id()
                         references public.users_profile (id) on delete cascade,
  plan_id    text        not null references public.reading_plans (id),
  created_at timestamptz not null default now(),
  primary key (user_id, plan_id)
);

-- 4. Who may do what. Auto-expose is off, so every grant is explicit.
alter table public.plan_bookmarks enable row level security;

revoke all on public.plan_bookmarks from public, anon, authenticated;
grant select, delete on public.plan_bookmarks to authenticated;
grant insert (plan_id) on public.plan_bookmarks to authenticated;
grant select, insert, update, delete on public.plan_bookmarks to service_role;

drop policy if exists plan_bookmarks_select_own on public.plan_bookmarks;
create policy plan_bookmarks_select_own on public.plan_bookmarks
  for select to authenticated
  using (user_id = (select public.requesting_user_id()));

drop policy if exists plan_bookmarks_insert_own on public.plan_bookmarks;
create policy plan_bookmarks_insert_own on public.plan_bookmarks
  for insert to authenticated
  with check (user_id = (select public.requesting_user_id()));

drop policy if exists plan_bookmarks_delete_own on public.plan_bookmarks;
create policy plan_bookmarks_delete_own on public.plan_bookmarks
  for delete to authenticated
  using (user_id = (select public.requesting_user_id()));

notify pgrst, 'reload schema';
