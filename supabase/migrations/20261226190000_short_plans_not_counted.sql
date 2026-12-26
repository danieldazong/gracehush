-- 2026-12-26 (release 1.6, the plan's page): a short plan no longer counts among the three plans a person follows at a time.
--
-- Prompt 45 let a person follow three plans at once, and prompt 54 counted its short plans among them, so someone with three
-- plans running could not begin five days on grief. From here on the three are the plans through the whole Bible alone (the
-- lead's fifteen). A short plan starts whenever the person wants it; the unique index still lets one journey of it run at a
-- time, so there are never more than the catalog has.
--   reading_plans                  one check more: a short plan's id begins with 'short-', and no other plan's does. The rule
--                                  below may then tell a short plan by its id alone, because it runs as whoever starts the
--                                  plan and the app may not read the catalog.
--   reading_journeys_open_limit()  the trigger's function: it counts the plans through the whole Bible, and lets a short one by.
--   create_reading_group(), join_reading_group()
--                                  the server's two functions, with the same count. Everything else in them is word for word
--                                  20261218120000's and 20261220120000's.
--
-- It is safe to run again, and it changes and deletes no data. Run it after 20261225210000_bible_days.sql, before
-- reading-group is deployed. Run only this file: an older migration run again after it would bring its own older rule back.

-- 1. The catalog: a short plan is known by its id.
alter table public.reading_plans drop constraint if exists reading_plans_short_id_check;
alter table public.reading_plans add constraint reading_plans_short_id_check
  check ((arrangement = 'short') = (id like 'short-%'));

-- 2. At most three unfinished journeys through the whole Bible per person. The count runs as the inserter, as before.
create or replace function public.reading_journeys_open_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.finished_at is null and new.plan_id not like 'short-%'
     and (select count(*) from public.reading_journeys j
            where j.user_id = new.user_id and j.finished_at is null and j.plan_id not like 'short-%') >= 3 then
    raise exception 'reading_journeys_open_limit' using errcode = '23514';
  end if;
  return new;
end
$$;

revoke all on function public.reading_journeys_open_limit() from public, anon, authenticated;

-- 3. The same count where the server makes a group and where it lets a person join one.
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
    select r.plan_id, r.starts_on, r.year_one, r.group_id into j
      from public.reading_journeys r
      where r.id = p_journey and r.user_id = p_user and r.finished_at is null
      for update;
    if not found then return 'journey_missing'; end if;
    if j.group_id is not null then return 'journey_grouped'; end if;
    g_plan := j.plan_id;
    g_start := case when j.year_one is null or j.year_one = extract(year from j.starts_on)::integer
                    then j.starts_on else make_date(j.year_one, 1, 1) end;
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
      set group_id = p_group, year_one = extract(year from g_start)::integer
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
  years integer;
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
  select greatest(1, round(p.total_days / 365.0))::integer into years from public.reading_plans p where p.id = g.plan_id;
  select r.id, r.starts_on, r.year_one, r.group_id into j
    from public.reading_journeys r
    where r.user_id = p_user and r.plan_id = g.plan_id and r.finished_at is null
    for update;
  if found then
    if j.group_id is not null then return 'other_group'; end if;
    if (coalesce(j.year_one, extract(year from j.starts_on)::integer) - g_year) % years <> 0 then
      return 'other_year';
    end if;
    update public.reading_journeys set group_id = p_group, year_one = g_year where id = j.id;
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
