-- 2026-12-30 (release 1.6, the lead's change): a plan read with a group counts its days from the group's start.
--
-- Until now a plan read with a group kept the guide's calendar: day 1 on January 1, whatever day the group began (prompt 47,
-- with a journey's year_one), so someone who made a group from a plan on its third day found it on day 364. A plan read alone
-- has counted from its own start since 2026-12-28, and a group gets the same rule here: the group's start is its day 1, for
-- every member. Someone who makes a group from a plan they follow keeps their day, and someone who joins is on the group's day.
--   reading_journeys.day_one    the date that is day 1 of a journey read with a group, or once read with one: the group's
--                               start. Null on a journey always read alone, whose day 1 is its own start. Only the server
--                               writes it: the two functions below, and a trigger for the one group journey the app inserts
--                               itself (the next one after a finish, prompt 47's Decision 21). It stays when the journey
--                               leaves its group, so a person's day never moves by leaving.
--   reading_journeys_day_one()  the trigger's function: a journey inserted with a group takes that group's start.
--   create_reading_group()      from a journey, the group begins on the journey's day 1 (its own start, or the day one it
--                               kept from a group it left), and the journey keeps its day. Everything else in it is word for
--                               word 20261226190000's.
--   join_reading_group()        a journey of the same plan read alone is linked whatever its day ('other_year' is gone: the
--                               calendar years matter no more). It takes the group's day one, and its own start becomes the
--                               day of joining, or the group's start when that is later, so nothing before it counts as
--                               missed. Everything else in it is word for word 20261226190000's.
--   year_one                    is written as before, the calendar year of the group's start: the check that a group journey
--                               has one stays, the app's insert rule reads it, and a build from before this change reads it.
-- The journeys already read with a group get their group's start as day one. A journey that left its group before this
-- migration gets none, and counts from its own start. No post and no tick is renumbered: each stays with the reading it was
-- made on.
--
-- It is safe to run again, and it deletes no data. Run it after 20261226190000_short_plans_not_counted.sql, before reading-group
-- is deployed. Run only this file: an older migration run again after it would bring its own older functions back.

-- 1. The column, and the journeys already read with a group.
alter table public.reading_journeys add column if not exists day_one date;

update public.reading_journeys j
  set day_one = g.starts_on
  from public.reading_groups g
  where j.group_id = g.id and j.day_one is distinct from g.starts_on;

-- 2. A journey inserted with a group takes the group's start, whoever inserts it. The app may not name the column, and the
-- insert's own rule lets a group journey through only for a member, who may read the group.
create or replace function public.reading_journeys_day_one()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.group_id is not null then
    new.day_one := (select g.starts_on from public.reading_groups g where g.id = new.group_id);
  end if;
  return new;
end
$$;

revoke all on function public.reading_journeys_day_one() from public, anon, authenticated;

drop trigger if exists reading_journeys_day_one on public.reading_journeys;
create trigger reading_journeys_day_one
  before insert on public.reading_journeys
  for each row execute function public.reading_journeys_day_one();

-- 3. The server's two functions.
create or replace function public.create_reading_group(
  p_user text, p_group uuid, p_name text, p_display_name text, p_picture_url text, p_code text,
  p_journey uuid, p_plan text, p_starts_on date)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  j record;
  g_plan text;
  g_start date;
begin
  if p_user is null or p_group is null or p_journey is null then
    raise exception 'user, group and journey are required' using errcode = '22023';
  end if;
  if p_plan is null then
    select r.plan_id, r.starts_on, r.day_one, r.group_id into j
      from public.reading_journeys r
      where r.id = p_journey and r.user_id = p_user and r.finished_at is null
      for update;
    if not found then return 'journey_missing'; end if;
    if j.group_id is not null then return 'journey_grouped'; end if;
    g_plan := j.plan_id;
    g_start := coalesce(j.day_one, j.starts_on);
  else
    if exists (select 1 from public.reading_journeys r
               where r.user_id = p_user and r.plan_id = p_plan and r.finished_at is null) then
      return 'plan_running';
    end if;
    if (select count(*) from public.reading_journeys r
          where r.user_id = p_user and r.finished_at is null and r.plan_id not like 'short-%') >= 3 then
      return 'plan_limit';
    end if;
    g_plan := p_plan;
    g_start := p_starts_on;
  end if;
  if exists (select 1 from public.reading_groups g where g.invite_code = p_code) then
    return 'code_taken';
  end if;

  insert into public.reading_groups (id, name, plan_id, starts_on, leader_id, invite_code)
    values (p_group, p_name, g_plan, g_start, p_user, p_code);
  insert into public.reading_group_members (group_id, user_id, display_name, picture_url)
    values (p_group, p_user, p_display_name, p_picture_url);
  if p_plan is null then
    update public.reading_journeys
      set group_id = p_group, year_one = extract(year from g_start)::integer, day_one = g_start
      where id = p_journey;
  else
    insert into public.reading_journeys (id, user_id, plan_id, starts_on, group_id, year_one)
      values (p_journey, p_user, p_plan, p_starts_on, p_group, extract(year from p_starts_on)::integer);
  end if;
  return 'ok';
end
$$;

create or replace function public.join_reading_group(
  p_user text, p_group uuid, p_display_name text, p_picture_url text, p_today date, p_journey uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  g record;
  m record;
  j record;
  g_year integer;
begin
  if p_user is null or p_group is null or p_today is null or p_journey is null then
    raise exception 'user, group, day and journey are required' using errcode = '22023';
  end if;
  select r.plan_id, r.starts_on, r.visibility into g from public.reading_groups r where r.id = p_group for update;
  if not found then return 'invalid'; end if;
  select r.left_at, r.removed_at into m
    from public.reading_group_members r where r.group_id = p_group and r.user_id = p_user;
  if found and m.removed_at is not null then return 'removed'; end if;
  if found and m.left_at is null then return 'member'; end if;
  if (select count(*) from public.reading_group_members r where r.group_id = p_group and r.left_at is null)
     >= (case when g.visibility = 'discoverable' then 200 else 50 end) then
    return 'full';
  end if;

  g_year := extract(year from g.starts_on)::integer;
  select r.id, r.group_id into j
    from public.reading_journeys r
    where r.user_id = p_user and r.plan_id = g.plan_id and r.finished_at is null
    for update;
  if found then
    if j.group_id is not null then return 'other_group'; end if;
    update public.reading_journeys
      set group_id = p_group, year_one = g_year, day_one = g.starts_on, starts_on = greatest(p_today, g.starts_on)
      where id = j.id;
  else
    if (select count(*) from public.reading_journeys r
          where r.user_id = p_user and r.finished_at is null and r.plan_id not like 'short-%') >= 3 then
      return 'plan_limit';
    end if;
    insert into public.reading_journeys (id, user_id, plan_id, starts_on, group_id, year_one)
      values (p_journey, p_user, g.plan_id, greatest(g.starts_on, p_today), p_group, g_year);
  end if;

  insert into public.reading_group_members as r (group_id, user_id, display_name, picture_url)
    values (p_group, p_user, p_display_name, p_picture_url)
    on conflict (group_id, user_id) do update
      set display_name = excluded.display_name,
          picture_url = excluded.picture_url,
          joined_at = now(),
          left_at = null;
  return 'ok';
end
$$;

-- Their grants stay as 20261218120000 set them, and are set again here.
revoke all on function public.create_reading_group(text, uuid, text, text, text, text, uuid, text, date)
  from public, anon, authenticated;
grant execute on function public.create_reading_group(text, uuid, text, text, text, text, uuid, text, date) to service_role;
revoke all on function public.join_reading_group(text, uuid, text, text, date, uuid) from public, anon, authenticated;
grant execute on function public.join_reading_group(text, uuid, text, text, date, uuid) to service_role;

notify pgrst, 'reload schema';
