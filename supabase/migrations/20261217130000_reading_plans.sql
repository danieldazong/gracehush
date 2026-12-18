-- 2026-12-17 (prompt 45, release 1.3): reading plans.
--
-- A person follows up to three of the lead's fifteen Bible reading plans. The plans themselves (which chapters on which day)
-- live as files in the private reading-plans bucket and are served by read-plan: this schema holds no words of scripture and
-- no reading. Three tables, all new:
--   reading_plans     the catalog of the fifteen plans (id, arrangement, span, days). The app holds the same list in
--                     src/constants/readingPlans.ts and never reads this table (it has no grant on it; a journey's foreign key
--                     checks against it all the same, because referential checks run as the table's owner).
--   reading_journeys  one row per plan a person follows: the plan, the calendar day it started on (Decision 2 of the prompt),
--                     when it was made and when it was finished. The id is made on the phone (offline first: a journey started
--                     offline keeps its id when it is sent). At most three unfinished journeys per person (the trigger) and never
--                     the same plan twice while it runs (the partial unique index): both are kept here, not only in the app.
--   reading_progress  one tick per reading read: the journey, the day of the plan and the reading's position in that day.
--                     Stopping a plan deletes its journey, and the ticks go with it.
-- The app reads and writes its own rows under row level security, with grants on the columns it writes and nothing else: it
-- inserts a journey (id, plan_id, starts_on; user_id is the token's), updates finished_at alone, and deletes a journey; it
-- inserts and deletes ticks and never updates one. The server (service_role) reads everything for the export and deletes
-- everything at an account's deletion. Deleting a profile deletes everything of that person here (cascade).
--
-- It is safe to run again, and it deletes no data. Run it after 20261217120000_one_entry_two_views.sql, before read-plan and
-- the new export-data and delete-account are deployed; then upload the fifteen plan files to the bucket, one {plan_id}.json
-- each.

-- 1. The catalog.
create table if not exists public.reading_plans (
  id          text    primary key,
  arrangement text    not null,
  span        text    not null,
  total_days  integer not null,
  constraint reading_plans_arrangement_check check (arrangement in ('traditional', 'chronological', 'balanced')),
  constraint reading_plans_span_check check (span in ('6_months', '1_year', '2_years', '3_years', '4_years')),
  constraint reading_plans_total_days_check check (total_days in (181, 365, 730, 1095, 1460))
);

insert into public.reading_plans (id, arrangement, span, total_days) values
  ('traditional-order-6-month', 'traditional', '6_months', 181),
  ('traditional-order', 'traditional', '1_year', 365),
  ('traditional-order-2-year', 'traditional', '2_years', 730),
  ('traditional-order-3-year', 'traditional', '3_years', 1095),
  ('traditional-order-4-year', 'traditional', '4_years', 1460),
  ('chronological-6-month', 'chronological', '6_months', 181),
  ('chronological-1-year', 'chronological', '1_year', 365),
  ('chronological-2-year', 'chronological', '2_years', 730),
  ('chronological-3-year', 'chronological', '3_years', 1095),
  ('chronological-4-year', 'chronological', '4_years', 1460),
  ('balanced-6-month', 'balanced', '6_months', 181),
  ('balanced-1-year', 'balanced', '1_year', 365),
  ('balanced-2-year', 'balanced', '2_years', 730),
  ('balanced-3-year', 'balanced', '3_years', 1095),
  ('balanced-4-year', 'balanced', '4_years', 1460)
on conflict (id) do update
  set arrangement = excluded.arrangement,
      span = excluded.span,
      total_days = excluded.total_days;

alter table public.reading_plans enable row level security;
revoke all on public.reading_plans from public, anon, authenticated;
grant select, insert, update, delete on public.reading_plans to service_role;

-- 2. Journeys. user_id defaults to the token's subject, so the app inserts only the id, the plan and the start.
create table if not exists public.reading_journeys (
  id          uuid        primary key,
  user_id     text        not null default public.requesting_user_id()
                          references public.users_profile (id) on delete cascade,
  plan_id     text        not null references public.reading_plans (id),
  starts_on   date        not null,
  created_at  timestamptz not null default now(),
  finished_at timestamptz,
  -- What a tick's composite key points at.
  constraint reading_journeys_id_user_key unique (id, user_id)
);

-- Never the same plan twice while it runs. A finished journey of a plan lets the plan be started again.
create unique index if not exists reading_journeys_one_open_per_plan
  on public.reading_journeys (user_id, plan_id)
  where finished_at is null;

-- At most three unfinished journeys per person. The count runs as the inserter (the app sees only its own rows under row
-- level security; the server, which sees every row, counts the new row's person alone), so neither can insert a fourth.
create or replace function public.reading_journeys_open_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.finished_at is null
     and (select count(*) from public.reading_journeys j
            where j.user_id = new.user_id and j.finished_at is null) >= 3 then
    raise exception 'reading_journeys_open_limit' using errcode = '23514';
  end if;
  return new;
end
$$;

revoke all on function public.reading_journeys_open_limit() from public, anon, authenticated;

drop trigger if exists reading_journeys_open_limit on public.reading_journeys;
create trigger reading_journeys_open_limit
  before insert on public.reading_journeys
  for each row execute function public.reading_journeys_open_limit();

-- 3. Ticks. A day of a plan has at most 31 readings, in positions 0 to 30; a plan has at most 1,460 days.
create table if not exists public.reading_progress (
  journey_id uuid        not null,
  user_id    text        not null default public.requesting_user_id(),
  day        integer     not null,
  position   integer     not null,
  read_at    timestamptz not null default now(),
  primary key (journey_id, day, position),
  -- A tick belongs to one journey of the same person, and goes with it.
  constraint reading_progress_journey_user_fkey foreign key (journey_id, user_id)
    references public.reading_journeys (id, user_id) on delete cascade,
  constraint reading_progress_day_check check (day between 1 and 1460),
  constraint reading_progress_position_check check (position between 0 and 31)
);

-- 4. Who may do what. Auto-expose is off, so every grant is explicit.
alter table public.reading_journeys enable row level security;
alter table public.reading_progress enable row level security;

revoke all on public.reading_journeys, public.reading_progress from public, anon, authenticated;
grant select, delete on public.reading_journeys to authenticated;
grant insert (id, plan_id, starts_on) on public.reading_journeys to authenticated;
grant update (finished_at) on public.reading_journeys to authenticated;
grant select, delete on public.reading_progress to authenticated;
grant insert (journey_id, day, position, read_at) on public.reading_progress to authenticated;
grant select, insert, update, delete on public.reading_journeys, public.reading_progress to service_role;

drop policy if exists reading_journeys_select_own on public.reading_journeys;
create policy reading_journeys_select_own on public.reading_journeys
  for select to authenticated
  using (user_id = (select public.requesting_user_id()));

drop policy if exists reading_journeys_insert_own on public.reading_journeys;
create policy reading_journeys_insert_own on public.reading_journeys
  for insert to authenticated
  with check (user_id = (select public.requesting_user_id()));

drop policy if exists reading_journeys_update_own on public.reading_journeys;
create policy reading_journeys_update_own on public.reading_journeys
  for update to authenticated
  using (user_id = (select public.requesting_user_id()))
  with check (user_id = (select public.requesting_user_id()));

drop policy if exists reading_journeys_delete_own on public.reading_journeys;
create policy reading_journeys_delete_own on public.reading_journeys
  for delete to authenticated
  using (user_id = (select public.requesting_user_id()));

drop policy if exists reading_progress_select_own on public.reading_progress;
create policy reading_progress_select_own on public.reading_progress
  for select to authenticated
  using (user_id = (select public.requesting_user_id()));

drop policy if exists reading_progress_insert_own on public.reading_progress;
create policy reading_progress_insert_own on public.reading_progress
  for insert to authenticated
  with check (user_id = (select public.requesting_user_id()));

drop policy if exists reading_progress_delete_own on public.reading_progress;
create policy reading_progress_delete_own on public.reading_progress
  for delete to authenticated
  using (user_id = (select public.requesting_user_id()));

-- 5. The private bucket of the plan files, read by read-plan with the service role. No storage.objects policy names it: the
--    app can neither read a file nor list the bucket. The largest file is about 600 KB; the limit is 1 MB (1,048,576 bytes),
--    and only JSON is accepted.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reading-plans', 'reading-plans', false, 1048576, array['application/json'])
on conflict (id) do update
  set name = excluded.name,
      public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

notify pgrst, 'reload schema';
