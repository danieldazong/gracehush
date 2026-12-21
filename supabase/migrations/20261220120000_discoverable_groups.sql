-- 2026-12-20 (prompt 50, a later release after 1.5): groups anyone can find.
--
-- A leader can make their group discoverable and choose whether people ask to join ("request", the leader welcomes them) or
-- join at once ("anyone"). Anyone signed in can find the discoverable groups by plan or by name, read what a group is about,
-- and ask to join or join. Built now, opened later: every action of this step answers GROUPS_OFF until the server's switch
-- DISCOVERABLE_GROUPS_ENABLED is on (the functions decide; nothing here reads the switch). Two new things and five changes:
--   reading_groups          visibility ('private' or 'discoverable'), join_rule ('invite', 'request' or 'anyone': 'invite'
--                           exactly when private), description (a discoverable group's alone, 1 to 200 characters, screened by
--                           the function) and last_post_at (kept by a trigger on every published post, for Find's order).
--   users_profile           groups_upheld_at: when GraceHush first upheld a report about the person, written only by
--                           supabase/moderation.sql. A person with one never lists a group (Decision 5).
--   reading_group_requests  server only: a person's request to join a group, with the name and picture they asked with, and its
--                           answer (welcomed, declined or lapsed). One waiting request per person and group.
--   reading_group_reports   a report may now be about the group itself (no post and no member), never "worried"; one open
--                           report about a group per reporter.
--   join_reading_group      at most 50 current members in a private group and 200 in a discoverable one, with the group's row
--                           locked.
--   five functions          reading_group_door (may this person come in by the group's id), find_reading_groups (Find),
--                           ask_reading_group, answer_reading_group_request (a welcome runs join_reading_group in the same
--                           transaction) and set_reading_group_listing (a group made private lapses its waiting requests);
--                           each executable by service_role alone, each answering one word or rows.
--
-- The app reads the new columns of its groups through 47's whole-table grant on reading_groups (members only), and nothing of
-- the requests. users_profile keeps its table-wide select grant of step 17 (row level security: the person's own row), so the
-- app could read its own groups_upheld_at as it can read groups_barred_at; it never writes either, and no app code reads them.
--
-- It is safe to run again, and it deletes no data. Run it after 20261219120000_group_sharing.sql, before the new reading-group,
-- group-post, export-data and delete-account are deployed.

-- 1. A group's listing, and its last post.
alter table public.reading_groups add column if not exists visibility text not null default 'private';
alter table public.reading_groups add column if not exists join_rule text not null default 'invite';
alter table public.reading_groups add column if not exists description text;
alter table public.reading_groups add column if not exists last_post_at timestamptz;

alter table public.reading_groups drop constraint if exists reading_groups_visibility_check;
alter table public.reading_groups add constraint reading_groups_visibility_check
  check (visibility in ('private', 'discoverable'));
-- Private means invitation only (Decision 2): a private group is joined by its link or code and nothing else.
alter table public.reading_groups drop constraint if exists reading_groups_join_rule_check;
alter table public.reading_groups add constraint reading_groups_join_rule_check
  check (join_rule in ('invite', 'request', 'anyone') and (visibility = 'private') = (join_rule = 'invite'));
-- A description belongs to a discoverable group (Decision 4): made private, the group's description goes.
alter table public.reading_groups drop constraint if exists reading_groups_description_check;
alter table public.reading_groups add constraint reading_groups_description_check
  check (description is null or (char_length(description) between 1 and 200 and visibility = 'discoverable'));

-- Find reads the discoverable groups, the most recent post first, then the newest group.
create index if not exists reading_groups_discoverable_idx
  on public.reading_groups (last_post_at desc nulls last, created_at desc)
  where visibility = 'discoverable';

-- Every published post (a reply included) moves its group's last_post_at forward. Only group-post inserts posts.
create or replace function public.reading_group_posts_last_post()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.reading_groups
    set last_post_at = greatest(coalesce(last_post_at, new.created_at), new.created_at)
    where id = new.group_id;
  return null;
end
$$;

revoke all on function public.reading_group_posts_last_post() from public, anon, authenticated;

drop trigger if exists reading_group_posts_last_post on public.reading_group_posts;
create trigger reading_group_posts_last_post
  after insert on public.reading_group_posts
  for each row execute function public.reading_group_posts_last_post();

-- 2. An upheld report, recorded on the person (moderation.sql's "answered, upheld"). Never cleared by the app.
alter table public.users_profile add column if not exists groups_upheld_at timestamptz;

-- 3. Requests to join (server only).
create table if not exists public.reading_group_requests (
  id           uuid        primary key default gen_random_uuid(),
  group_id     uuid        not null references public.reading_groups (id) on delete cascade,
  user_id      text        not null references public.users_profile (id) on delete cascade,
  display_name text        not null,
  picture_url  text,
  created_at   timestamptz not null default now(),
  decided_at   timestamptz,
  decision     text,
  constraint reading_group_requests_display_name_check check (char_length(display_name) between 1 and 40),
  constraint reading_group_requests_picture_url_check
    check (picture_url is null or picture_url ~ '^https://img\.clerk\.com/[^[:space:]]+$'),
  constraint reading_group_requests_decision_check
    check (decision is null or decision in ('welcomed', 'declined', 'lapsed')),
  constraint reading_group_requests_decided_check check ((decision is null) = (decided_at is null))
);

-- One waiting request per person and group.
create unique index if not exists reading_group_requests_waiting_key
  on public.reading_group_requests (group_id, user_id)
  where decided_at is null;
-- The leader's list: a group's waiting requests, oldest first.
create index if not exists reading_group_requests_group_idx
  on public.reading_group_requests (group_id, created_at)
  where decided_at is null;
-- The day's limit (a person's requests of the last 24 hours), the 30 days after a decline, and the export.
create index if not exists reading_group_requests_user_idx on public.reading_group_requests (user_id, created_at);

-- 4. Reports: about a post, a member, or the group itself (neither), and "worried" only about a post or a member.
alter table public.reading_group_reports drop constraint if exists reading_group_reports_target_check;
alter table public.reading_group_reports add constraint reading_group_reports_target_check
  check (num_nonnulls(post_id, reported_user_id) <= 1);
alter table public.reading_group_reports drop constraint if exists reading_group_reports_worried_check;
alter table public.reading_group_reports add constraint reading_group_reports_worried_check
  check (reason <> 'worried' or num_nonnulls(post_id, reported_user_id) = 1);

-- One open report about a group per reporter.
create unique index if not exists reading_group_reports_group_open_key
  on public.reading_group_reports (group_id, reporter_id)
  where post_id is null and reported_user_id is null and resolved_at is null;
-- Any open report in a group takes it out of Find (Decision 6).
create index if not exists reading_group_reports_group_idx
  on public.reading_group_reports (group_id)
  where resolved_at is null;

-- 5. join_reading_group (prompt 47) with Decision 10's two caps: 50 current members in a private group, 200 in a discoverable
--    one, counted with the group's row locked, so two people joining at once never pass either. A group made private keeps its
--    members and takes nobody new while it holds 50 or more. Everything else is 47's, word for word.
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
    if (select count(*) from public.reading_journeys r where r.user_id = p_user and r.finished_at is null) >= 3 then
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

-- 6. The server's functions of this step (service_role only).
--
-- reading_group_door: whether p_user may come into the group by its id (Find, the group's page, a request, "Anyone can join").
-- One word: 'member' (they are in it, whatever else holds), 'removed' (the leader or GraceHush removed them), 'closed' (no such
-- group, a private group, a leader who does not meet Decision 5, an open report in the group, or a block either way between its
-- leader and the person), 'declined' (their request was declined in the last 30 days) or 'open'. Membership is asked first, so
-- a member reaching their own group by its id is always let in.
create or replace function public.reading_group_door(p_user text, p_group uuid)
returns text
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  g record;
  m record;
begin
  if p_user is null or p_group is null then
    raise exception 'user and group are required' using errcode = '22023';
  end if;
  select r.visibility, r.leader_id into g from public.reading_groups r where r.id = p_group;
  if not found then return 'closed'; end if;
  select r.left_at, r.removed_at into m
    from public.reading_group_members r where r.group_id = p_group and r.user_id = p_user;
  if found and m.removed_at is not null then return 'removed'; end if;
  if found and m.left_at is null then return 'member'; end if;
  if g.visibility <> 'discoverable' then return 'closed'; end if;
  -- Decision 5, on the group's current leader: an account at least 7 days old, not barred, with no upheld report.
  if not exists (select 1 from public.users_profile u
                 where u.id = g.leader_id
                   and u.created_at <= now() - interval '7 days'
                   and u.groups_barred_at is null
                   and u.groups_upheld_at is null) then
    return 'closed';
  end if;
  if exists (select 1 from public.reading_group_reports r where r.group_id = p_group and r.resolved_at is null) then
    return 'closed';
  end if;
  if exists (select 1 from public.user_blocks b
             where (b.blocker_id = g.leader_id and b.blocked_id = p_user)
                or (b.blocker_id = p_user and b.blocked_id = g.leader_id)) then
    return 'closed';
  end if;
  if exists (select 1 from public.reading_group_requests q
             where q.group_id = p_group and q.user_id = p_user and q.decision = 'declined'
               and q.decided_at > now() - interval '30 days') then
    return 'declined';
  end if;
  return 'open';
end
$$;

-- find_reading_groups (Decision 6): the discoverable groups p_user may find, the most recent post first, then the newest
-- group, from p_offset, 21 rows at most (the function answers 20 and knows there is more). Filtered by the plan's order and by
-- a part of the name (2 to 40 characters, case ignored, % and _ taken literally). Left out: a group whose leader does not
-- meet Decision 5, any open report in the group, a full group (200), a group p_user was removed from, and a group whose leader
-- and p_user blocked each other, either way. A group p_user is in is listed, marked `member`. Never a member's name but the
-- leader's, a post, or the invitation code.
create or replace function public.find_reading_groups(p_user text, p_arrangement text, p_query text, p_offset integer)
returns table (
  group_id uuid,
  name text,
  plan_id text,
  members integer,
  leader_name text,
  description text,
  join_rule text,
  member boolean)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  pattern text;
begin
  if p_user is null then
    raise exception 'user is required' using errcode = '22023';
  end if;
  if p_arrangement is not null and p_arrangement not in ('traditional', 'chronological', 'balanced') then
    raise exception 'unknown order' using errcode = '22023';
  end if;
  if p_query is not null and char_length(p_query) not between 2 and 40 then
    raise exception 'a search is 2 to 40 characters' using errcode = '22023';
  end if;
  if p_offset is not null and p_offset < 0 then
    raise exception 'an offset is 0 or more' using errcode = '22023';
  end if;
  -- The words as they are: a backslash, % and _ match themselves.
  pattern := case when p_query is null then null
                  else '%' || replace(replace(replace(p_query, '\', '\\'), '%', '\%'), '_', '\_') || '%' end;
  return query
    with listed as (
      select g.id, g.name, g.plan_id, g.leader_id, g.description, g.join_rule, g.last_post_at, g.created_at,
             (select count(*) from public.reading_group_members c
               where c.group_id = g.id and c.left_at is null)::integer as current_members
        from public.reading_groups g
        join public.reading_plans p on p.id = g.plan_id
        join public.users_profile u on u.id = g.leader_id
       where g.visibility = 'discoverable'
         and (p_arrangement is null or p.arrangement = p_arrangement)
         and (pattern is null or g.name ilike pattern escape '\')
         and u.created_at <= now() - interval '7 days'
         and u.groups_barred_at is null
         and u.groups_upheld_at is null
         and not exists (select 1 from public.reading_group_reports r
                          where r.group_id = g.id and r.resolved_at is null)
         and not exists (select 1 from public.reading_group_members x
                          where x.group_id = g.id and x.user_id = p_user and x.removed_at is not null)
         and not exists (select 1 from public.user_blocks b
                          where (b.blocker_id = g.leader_id and b.blocked_id = p_user)
                             or (b.blocker_id = p_user and b.blocked_id = g.leader_id))
    )
    select l.id, l.name, l.plan_id, l.current_members, lm.display_name, l.description, l.join_rule,
           exists (select 1 from public.reading_group_members y
                    where y.group_id = l.id and y.user_id = p_user and y.left_at is null)
      from listed l
      join public.reading_group_members lm on lm.group_id = l.id and lm.user_id = l.leader_id and lm.left_at is null
     where l.current_members < 200
     order by l.last_post_at desc nulls last, l.created_at desc, l.id
     offset coalesce(p_offset, 0)
     limit 21;
end
$$;

-- ask_reading_group (Decision 7): a request to join a "Request to join" group, with the name (screened by the function) and
-- the picture the person asks with. The group's row is locked, so the door, the one waiting request and the 200 are decided one
-- request at a time. One word: 'ok' (a request now waits), 'waiting' (one already waited: nothing changed), 'member', 'closed'
-- (the door is not open for them: reading_group_door, or the group is not "Request to join") or 'full'. A waiting request
-- older than 30 days lapses first.
create or replace function public.ask_reading_group(p_user text, p_group uuid, p_display_name text, p_picture_url text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  g record;
  door text;
begin
  if p_user is null or p_group is null or p_display_name is null then
    raise exception 'user, group and name are required' using errcode = '22023';
  end if;
  select r.join_rule into g from public.reading_groups r where r.id = p_group for update;
  if not found then return 'closed'; end if;
  update public.reading_group_requests
    set decided_at = now(), decision = 'lapsed'
    where group_id = p_group and decided_at is null and created_at <= now() - interval '30 days';
  door := public.reading_group_door(p_user, p_group);
  if door = 'member' then return 'member'; end if;
  if door <> 'open' or g.join_rule <> 'request' then return 'closed'; end if;
  if exists (select 1 from public.reading_group_requests q
             where q.group_id = p_group and q.user_id = p_user and q.decided_at is null) then
    return 'waiting';
  end if;
  if (select count(*) from public.reading_group_members r where r.group_id = p_group and r.left_at is null) >= 200 then
    return 'full';
  end if;
  insert into public.reading_group_requests (group_id, user_id, display_name, picture_url)
    values (p_group, p_user, p_display_name, p_picture_url);
  return 'ok';
end
$$;

-- answer_reading_group_request (Decision 8): the leader's answer to a waiting request, in one transaction. A decline is kept
-- (the person may not ask that group again for 30 days, and is never told). A welcome puts the person in through
-- join_reading_group, with the name they asked with, the picture the function read again (p_picture_url) and their own day
-- (p_today, in their time zone). One word: 'welcomed', 'member' (they were in already: the request is marked welcomed),
-- 'declined', 'full' (the request still waits), 'lapsed' (they can no longer join: a request older than 30 days, a bar, a
-- block either way, or join_reading_group's own refusal: removed, three plans, this plan with another group or from another
-- year), 'gone' (no such waiting request in the group) or 'not_leader'.
create or replace function public.answer_reading_group_request(
  p_leader text, p_group uuid, p_request uuid, p_welcome boolean, p_picture_url text, p_today date, p_journey uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  q record;
  said text;
begin
  if p_leader is null or p_group is null or p_request is null or p_welcome is null then
    raise exception 'leader, group, request and answer are required' using errcode = '22023';
  end if;
  perform 1 from public.reading_groups r where r.id = p_group and r.leader_id = p_leader for update;
  if not found then return 'not_leader'; end if;
  select r.user_id, r.display_name, r.created_at into q
    from public.reading_group_requests r
    where r.id = p_request and r.group_id = p_group and r.decided_at is null
    for update;
  if not found then return 'gone'; end if;

  if not p_welcome then
    update public.reading_group_requests set decided_at = now(), decision = 'declined' where id = p_request;
    return 'declined';
  end if;

  if q.created_at <= now() - interval '30 days'
     or exists (select 1 from public.users_profile u where u.id = q.user_id and u.groups_barred_at is not null)
     or exists (select 1 from public.user_blocks b
                where (b.blocker_id = p_leader and b.blocked_id = q.user_id)
                   or (b.blocker_id = q.user_id and b.blocked_id = p_leader)) then
    update public.reading_group_requests set decided_at = now(), decision = 'lapsed' where id = p_request;
    return 'lapsed';
  end if;

  said := public.join_reading_group(q.user_id, p_group, q.display_name, p_picture_url, p_today, p_journey);
  if said = 'full' then return 'full'; end if;
  if said in ('ok', 'member') then
    update public.reading_group_requests set decided_at = now(), decision = 'welcomed' where id = p_request;
    return case when said = 'ok' then 'welcomed' else 'member' end;
  end if;
  update public.reading_group_requests set decided_at = now(), decision = 'lapsed' where id = p_request;
  return 'lapsed';
end
$$;

-- set_reading_group_listing (Decision 2): the leader's choice. Private: invitation only, the description goes, and every
-- waiting request lapses (its members stay). Discoverable: the join rule ('request' or 'anyone') and the description (null for
-- none), as the function screened them. One word: 'ok' or 'not_leader'. Decision 5 is the function's to check.
create or replace function public.set_reading_group_listing(
  p_leader text, p_group uuid, p_visibility text, p_join_rule text, p_description text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_leader is null or p_group is null or p_visibility is null then
    raise exception 'leader, group and visibility are required' using errcode = '22023';
  end if;
  perform 1 from public.reading_groups r where r.id = p_group and r.leader_id = p_leader for update;
  if not found then return 'not_leader'; end if;
  if p_visibility = 'private' then
    update public.reading_groups set visibility = 'private', join_rule = 'invite', description = null where id = p_group;
    update public.reading_group_requests
      set decided_at = now(), decision = 'lapsed'
      where group_id = p_group and decided_at is null;
  else
    update public.reading_groups
      set visibility = p_visibility, join_rule = p_join_rule, description = p_description
      where id = p_group;
  end if;
  return 'ok';
end
$$;

revoke all on function public.reading_group_door(text, uuid) from public, anon, authenticated;
grant execute on function public.reading_group_door(text, uuid) to service_role;
revoke all on function public.find_reading_groups(text, text, text, integer) from public, anon, authenticated;
grant execute on function public.find_reading_groups(text, text, text, integer) to service_role;
revoke all on function public.ask_reading_group(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.ask_reading_group(text, uuid, text, text) to service_role;
revoke all on function public.answer_reading_group_request(text, uuid, uuid, boolean, text, date, uuid)
  from public, anon, authenticated;
grant execute on function public.answer_reading_group_request(text, uuid, uuid, boolean, text, date, uuid) to service_role;
revoke all on function public.set_reading_group_listing(text, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.set_reading_group_listing(text, uuid, text, text, text) to service_role;
-- join_reading_group was replaced above: its grants stay as 47 set them, and are set again here.
revoke all on function public.join_reading_group(text, uuid, text, text, date, uuid) from public, anon, authenticated;
grant execute on function public.join_reading_group(text, uuid, text, text, date, uuid) to service_role;

-- 7. Who may do what. Auto-expose is off, so every grant is explicit; everything is revoked first. The requests are the server's
--    alone: row level security on, no policy, no grant to the app or to visitors.
alter table public.reading_group_requests enable row level security;
revoke all on public.reading_group_requests from public, anon, authenticated;
grant select, insert, update, delete on public.reading_group_requests to service_role;

notify pgrst, 'reload schema';
