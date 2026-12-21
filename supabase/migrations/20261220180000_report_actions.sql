-- Reading groups: reports answered by the server at once (prompt 50b, 2026-12-20). The owner and the co-founder decided that no
-- report waits for a person: the database acts the moment a report arrives, by fixed rules, and a person is needed only when
-- someone writes to support (supabase/moderation.sql is now that tool). Safe to run again. Run after
-- 20261220120000_discoverable_groups.sql and before reading-group and group-post are deployed.
--
-- What changes
--   reading_group_reports   `resolution`: what the report led to, set with `resolved_at` the moment it is kept ('noted',
--                           'post_removed', 'member_removed', 'leader_struck' or 'group_delisted'). One report per reporter and
--                           target for good (a post; a member in a group; a group), in place of one *open* report: a second is
--                           refused by its unique index, and report_in_group answers 'already'. `overturned_at`: set by
--                           supabase/moderation.sql when an action is undone on appeal; the report stays on record and counts
--                           no more, so the same reports cannot bring the action back.
--   reading_groups          `delisted_at`: set when three people reported the group itself; a delisted group is private again
--                           for good (set_reading_group_listing answers 'delisted'), and Find and the door leave it out.
--   users_profile           `groups_upheld_group`: the group of the first automatic action against the person (their strike).
--                           A second action in a different group bars them (bar_from_reading_groups) when two of its counted
--                           reporters reported nothing in the group of the first; a second in the same group changes nothing.
--                           So the same people can never escalate a disagreement into a bar, nor bar someone by following
--                           them into another group.
--   report_in_group         the one function the server calls for every report: it keeps the report, counts the distinct
--                           reporters whose account is at least 7 days old (the bar for listing a group, Decision 5), acts at the
--                           threshold with the group's row locked, records the resolution, and answers one word.
--   reading_group_door, find_reading_groups   "an open report in the group" becomes "the group is delisted", and Find leaves out a
--                           group the person reported themselves (the door says 'closed' to them).
--
-- The rules (the thresholds count distinct reporters whose account is at least 7 days old; a younger account's report is kept
-- and hides the post for its reporter, and counts for nothing else):
--   a post      2 reporters: hidden from everyone (hidden_at), and a strike for its writer;
--   a member    2 reporters: removed from the group (leave_reading_group, removed), and a strike;
--   the leader  2 reporters: a strike (a leader is never voted out of their own group; a struck leader's groups are no longer
--               found and their door is closed, Decision 5);
--   the group   3 reporters: delisted for good (private, invitation only, the description goes, waiting requests lapse), and a
--               strike for its leader;
--   "worried"   never counted: it is care for a person, not an accusation ('noted', and the app shows the reporter a help line).
-- A strike stamps groups_upheld_at and groups_upheld_group the first time (the person can no longer list a group); a strike in a
-- second, different group bars them from every group when at least two of its counted reporters reported nothing in the group
-- of the first strike (new voices). A report overturned on appeal never counts again.

-- 1. The reports: the resolution, and one report per reporter and target.
alter table public.reading_group_reports add column if not exists resolution text;

-- Every report kept before this migration is answered now, with no action: the owner's daily check read them. A report that
-- was already marked answered keeps its time. This comes before the checks below: such a report has a time and no word yet,
-- and the second check would refuse it.
update public.reading_group_reports
   set resolution = 'noted', resolved_at = coalesce(resolved_at, now())
 where resolution is null;

alter table public.reading_group_reports drop constraint if exists reading_group_reports_resolution_check;
alter table public.reading_group_reports add constraint reading_group_reports_resolution_check
  check (resolution is null
         or resolution in ('noted', 'post_removed', 'member_removed', 'leader_struck', 'group_delisted'));
alter table public.reading_group_reports drop constraint if exists reading_group_reports_resolved_check;
alter table public.reading_group_reports add constraint reading_group_reports_resolved_check
  check ((resolution is null) = (resolved_at is null));

-- An action undone on appeal: its reports stay on record and count no more (only an answered report can be overturned).
alter table public.reading_group_reports add column if not exists overturned_at timestamptz;
alter table public.reading_group_reports drop constraint if exists reading_group_reports_overturned_check;
alter table public.reading_group_reports add constraint reading_group_reports_overturned_check
  check (overturned_at is null or resolved_at is not null);

-- Keep the earliest report per reporter and target; the unique indexes below refuse a second from now on.
delete from public.reading_group_reports r
 using public.reading_group_reports o
 where o.reporter_id = r.reporter_id
   and o.group_id = r.group_id
   and o.post_id is not distinct from r.post_id
   and o.reported_user_id is not distinct from r.reported_user_id
   and (o.created_at, o.id) < (r.created_at, r.id);

drop index if exists public.reading_group_reports_group_open_key;
drop index if exists public.reading_group_reports_open_idx;
-- Prompt 50's index of a group's open reports would stay empty for good (no report stays open): a plain one by group takes
-- its place, for report_in_group's count and for a deleted group's cascade.
drop index if exists public.reading_group_reports_group_idx;
create index if not exists reading_group_reports_by_group_idx on public.reading_group_reports (group_id);
create unique index if not exists reading_group_reports_post_key
  on public.reading_group_reports (reporter_id, post_id)
  where post_id is not null;
create unique index if not exists reading_group_reports_member_key
  on public.reading_group_reports (reporter_id, group_id, reported_user_id)
  where reported_user_id is not null;
create unique index if not exists reading_group_reports_group_key
  on public.reading_group_reports (reporter_id, group_id)
  where post_id is null and reported_user_id is null;
-- The actions, newest first, for supabase/moderation.sql.
create index if not exists reading_group_reports_action_idx
  on public.reading_group_reports (resolved_at desc)
  where resolution <> 'noted';

-- 2. A delisted group, and a person's strike.
alter table public.reading_groups add column if not exists delisted_at timestamptz;
alter table public.users_profile add column if not exists groups_upheld_group uuid;

-- 3. report_in_group: the server's one call for a report. The handler has checked who may report what; the function keeps the
--    report, acts and answers one word: 'invalid' (no such group, or a post that is not the group's: nothing is kept),
--    'already' (this person already reported this target: nothing changes), 'noted' (kept; nothing reached a threshold, or
--    "worried"), 'post_removed', 'member_removed', 'leader_struck' or 'group_delisted'. The group's row is locked, so two reports
--    arriving together are counted one after the other and an action happens once.
create or replace function public.report_in_group(p_user text, p_group uuid, p_post uuid, p_reported text, p_reason text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  g record;
  prof record;
  v_id uuid;
  v_weighted integer;
  v_writer text;
  v_struck text;
  v_outcome text := 'noted';
  v_new integer;
begin
  if p_user is null or p_group is null or p_reason is null then
    raise exception 'user, group and reason are required' using errcode = '22023';
  end if;
  if num_nonnulls(p_post, p_reported) > 1 then
    raise exception 'a report is about a post, a member or the group' using errcode = '22023';
  end if;
  select r.leader_id, r.delisted_at into g from public.reading_groups r where r.id = p_group for update;
  if not found then return 'invalid'; end if;
  if p_post is not null and not exists (
      select 1 from public.reading_group_posts p where p.id = p_post and p.group_id = p_group) then
    return 'invalid';
  end if;

  insert into public.reading_group_reports (reporter_id, group_id, post_id, reported_user_id, reason)
    values (p_user, p_group, p_post, p_reported, p_reason)
    on conflict do nothing
    returning id into v_id;
  if v_id is null then return 'already'; end if;

  if p_reason <> 'worried' then
    -- The distinct reporters of this target whose account is at least 7 days old, this one included when it is, leaving out
    -- the reports of an action undone on appeal.
    select count(distinct r.reporter_id) into v_weighted
      from public.reading_group_reports r
      join public.users_profile u on u.id = r.reporter_id
     where r.group_id = p_group
       and r.post_id is not distinct from p_post
       and r.reported_user_id is not distinct from p_reported
       and r.reason <> 'worried'
       and r.overturned_at is null
       and u.created_at <= now() - interval '7 days';

    if p_post is not null then
      if v_weighted >= 2 then
        update public.reading_group_posts set hidden_at = now()
         where id = p_post and hidden_at is null
         returning user_id into v_writer;
        if v_writer is not null then
          v_outcome := 'post_removed';
          v_struck := v_writer;
        end if;
      end if;
    elsif p_reported is not null then
      if v_weighted >= 2 then
        if p_reported = g.leader_id then
          v_struck := p_reported;
        elsif exists (select 1 from public.reading_group_members m
                       where m.group_id = p_group and m.user_id = p_reported and m.left_at is null) then
          perform public.leave_reading_group(p_reported, p_group, false, true);
          v_outcome := 'member_removed';
          v_struck := p_reported;
        end if;
      end if;
    else
      if v_weighted >= 3 and g.delisted_at is null then
        update public.reading_groups
           set delisted_at = now(), visibility = 'private', join_rule = 'invite', description = null
         where id = p_group;
        update public.reading_group_requests
           set decided_at = now(), decision = 'lapsed'
         where group_id = p_group and decided_at is null;
        v_outcome := 'group_delisted';
        v_struck := g.leader_id;
      end if;
    end if;

    -- The strike: the first stamps the person (they can no longer list a group); a second in a different group bars them
    -- when it has two new voices.
    if v_struck is not null then
      select u.groups_barred_at, u.groups_upheld_at, u.groups_upheld_group into prof
        from public.users_profile u where u.id = v_struck for update;
      if found and prof.groups_barred_at is null then
        if prof.groups_upheld_at is null then
          update public.users_profile set groups_upheld_at = now(), groups_upheld_group = p_group where id = v_struck;
          if v_outcome = 'noted' then v_outcome := 'leader_struck'; end if;
        elsif prof.groups_upheld_group is distinct from p_group then
          -- New voices: this action's counted reporters who reported nothing in the group of the first strike. Two
          -- are needed, so the same people can never bar someone by following them into another group.
          select count(distinct r.reporter_id) into v_new
            from public.reading_group_reports r
            join public.users_profile u on u.id = r.reporter_id
           where r.group_id = p_group
             and r.post_id is not distinct from p_post
             and r.reported_user_id is not distinct from p_reported
             and r.reason <> 'worried'
             and r.overturned_at is null
             and u.created_at <= now() - interval '7 days'
             and not exists (select 1 from public.reading_group_reports e
                              where e.group_id = prof.groups_upheld_group and e.reporter_id = r.reporter_id);
          if v_new >= 2 then
            perform public.bar_from_reading_groups(v_struck);
            if v_outcome = 'noted' then v_outcome := 'leader_struck'; end if;
          end if;
        end if;
      end if;
    end if;
  end if;

  update public.reading_group_reports set resolution = v_outcome, resolved_at = now() where id = v_id;
  return v_outcome;
end
$$;

-- 4. The door and Find (prompt 50) read the delisting in place of an open report, and Find leaves out a group the person
--    reported (the door says 'closed' to them). Everything else is as 20261220120000_discoverable_groups.sql wrote it.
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
  select r.visibility, r.leader_id, r.delisted_at into g from public.reading_groups r where r.id = p_group;
  if not found then return 'closed'; end if;
  select r.left_at, r.removed_at into m
    from public.reading_group_members r where r.group_id = p_group and r.user_id = p_user;
  if found and m.removed_at is not null then return 'removed'; end if;
  if found and m.left_at is null then return 'member'; end if;
  if g.visibility <> 'discoverable' or g.delisted_at is not null then return 'closed'; end if;
  -- Decision 5, on the group's current leader: an account at least 7 days old, not barred, with no strike.
  if not exists (select 1 from public.users_profile u
                 where u.id = g.leader_id
                   and u.created_at <= now() - interval '7 days'
                   and u.groups_barred_at is null
                   and u.groups_upheld_at is null) then
    return 'closed';
  end if;
  if exists (select 1 from public.reading_group_reports r
             where r.group_id = p_group and r.reporter_id = p_user
               and r.post_id is null and r.reported_user_id is null) then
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
         and g.delisted_at is null
         and (p_arrangement is null or p.arrangement = p_arrangement)
         and (pattern is null or g.name ilike pattern escape '\')
         and u.created_at <= now() - interval '7 days'
         and u.groups_barred_at is null
         and u.groups_upheld_at is null
         and not exists (select 1 from public.reading_group_reports r
                          where r.group_id = g.id and r.reporter_id = p_user
                            and r.post_id is null and r.reported_user_id is null)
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

-- 5. set_reading_group_listing (prompt 50): a delisted group can be made private (nothing to do) but never discoverable again:
--    'delisted'. Otherwise as 20261220120000_discoverable_groups.sql wrote it.
create or replace function public.set_reading_group_listing(
  p_leader text, p_group uuid, p_visibility text, p_join_rule text, p_description text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  g record;
begin
  if p_leader is null or p_group is null or p_visibility is null then
    raise exception 'leader, group and visibility are required' using errcode = '22023';
  end if;
  select r.delisted_at into g from public.reading_groups r where r.id = p_group and r.leader_id = p_leader for update;
  if not found then return 'not_leader'; end if;
  if p_visibility = 'private' then
    update public.reading_groups set visibility = 'private', join_rule = 'invite', description = null where id = p_group;
    update public.reading_group_requests
      set decided_at = now(), decision = 'lapsed'
      where group_id = p_group and decided_at is null;
  else
    if g.delisted_at is not null then return 'delisted'; end if;
    update public.reading_groups
      set visibility = p_visibility, join_rule = p_join_rule, description = p_description
      where id = p_group;
  end if;
  return 'ok';
end
$$;

-- 6. Only the server runs them (a replaced function keeps its grants; they are set again here all the same).
revoke all on function public.report_in_group(text, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.report_in_group(text, uuid, uuid, text, text) to service_role;
revoke all on function public.reading_group_door(text, uuid) from public, anon, authenticated;
grant execute on function public.reading_group_door(text, uuid) to service_role;
revoke all on function public.find_reading_groups(text, text, text, integer) from public, anon, authenticated;
grant execute on function public.find_reading_groups(text, text, text, integer) to service_role;
revoke all on function public.set_reading_group_listing(text, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.set_reading_group_listing(text, uuid, text, text, text) to service_role;

notify pgrst, 'reload schema';
