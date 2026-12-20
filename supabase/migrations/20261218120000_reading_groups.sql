-- 2026-12-18 (prompt 47, release 1.5): reading together, in private groups.
--
-- A person following a reading plan can read it with others in a private group, joined only by an invitation link or code.
-- Each member keeps their own journey and ticks on the group's plan; the group's start sets year one for every member. Six new
-- tables and four new columns:
--   reading_groups         a group: its name, its plan, its start (whose calendar year is year one), its leader and its
--                          invitation code (8 characters with no 0, O, 1, I or L).
--   reading_group_members  one row per person who ever joined: the name they show in the group, their picture's address on
--                          Clerk's image host, when they joined, left or were removed. A row stays when they leave, so their
--                          posts keep their name ("Former member"); a removed person cannot join that group again.
--   reading_group_posts    what members share, one thread per day of the plan; a reply answers a post, one level deep.
--   reading_group_hearts   one heart per member per post.
--   reading_group_reports  server only: who reported which post or member, and why. The app can never read it.
--   user_blocks            who blocked whom, with the name the blocked person had, for Profile's "Blocked people".
--   users_profile          group_name (the person's name in groups) and groups_barred_at (GraceHush barred them from every
--                          group): both written by the server only.
--   reading_journeys       group_id (the group a journey reads with) and year_one (the calendar year of the group's start).
--
-- The app reads under row level security: a member reads their groups, the members of their groups, and the posts and hearts of
-- their groups that are not hidden, not reported by them, and not written by someone they blocked or who blocked them; it reads
-- its own member rows always (so it can say "You're no longer in this group." when it left or was removed); it inserts and
-- deletes its own hearts on posts it can see; it reads and deletes its own blocks. The checks that read the other way of a block
-- and the reports run in security definer functions of the private schema, which the Data API does not expose: the app can
-- never ask who blocked it or what anyone reported. Every other write goes through the reading-group and group-post functions
-- (service_role), whose transactions are the public functions of part 8, executable by service_role alone.
--
-- A journey with a group: the app may insert one (a group journey's finish starts the next journey, prompt 47 Decision 21) only
-- for a group it is a current member of, on the journey's plan, with year_one the year of the group's start; on any other
-- journey both columns stay null. Only the server changes them later.
--
-- It is safe to run again, and it deletes no data. Run it after 20261217150000_bible_audio.sql, before reading-group,
-- group-post and the new export-data and delete-account are deployed.

-- 1. The profile's two new columns.
alter table public.users_profile add column if not exists group_name text;
alter table public.users_profile add column if not exists groups_barred_at timestamptz;

alter table public.users_profile drop constraint if exists users_profile_group_name_check;
alter table public.users_profile add constraint users_profile_group_name_check
  check (group_name is null or char_length(group_name) between 1 and 40);

-- 2. Groups.
create table if not exists public.reading_groups (
  id          uuid        primary key default gen_random_uuid(),
  name        text        not null,
  plan_id     text        not null references public.reading_plans (id),
  starts_on   date        not null,
  -- delete-account hands the group on (or deletes it) before the leader's profile goes.
  leader_id   text        not null references public.users_profile (id) on delete restrict,
  invite_code text        not null,
  created_at  timestamptz not null default now(),
  constraint reading_groups_name_check check (char_length(name) between 1 and 60),
  constraint reading_groups_invite_code_key unique (invite_code),
  constraint reading_groups_invite_code_check check (invite_code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$')
);

create index if not exists reading_groups_leader_idx on public.reading_groups (leader_id);

-- 3. Members. A person who leaves keeps their row with left_at; removed_at marks one the leader or GraceHush removed.
create table if not exists public.reading_group_members (
  group_id     uuid        not null references public.reading_groups (id) on delete cascade,
  user_id      text        not null references public.users_profile (id) on delete cascade,
  display_name text        not null,
  picture_url  text,
  joined_at    timestamptz not null default now(),
  left_at      timestamptz,
  removed_at   timestamptz,
  primary key (group_id, user_id),
  constraint reading_group_members_display_name_check check (char_length(display_name) between 1 and 40),
  constraint reading_group_members_picture_url_check
    check (picture_url is null or picture_url ~ '^https://img\.clerk\.com/[^[:space:]]+$'),
  constraint reading_group_members_removed_check check (removed_at is null or left_at is not null)
);

create index if not exists reading_group_members_user_idx on public.reading_group_members (user_id);

-- 4. Posts. A reply answers a post of the same group and the same day that is not itself a reply, and goes with it.
create table if not exists public.reading_group_posts (
  id         uuid        primary key default gen_random_uuid(),
  group_id   uuid        not null references public.reading_groups (id) on delete cascade,
  user_id    text        not null references public.users_profile (id) on delete cascade,
  day        integer     not null,
  parent_id  uuid        references public.reading_group_posts (id) on delete cascade,
  body       text        not null,
  created_at timestamptz not null default now(),
  hidden_at  timestamptz,
  constraint reading_group_posts_day_check check (day between 1 and 1460),
  constraint reading_group_posts_body_check check (char_length(body) between 1 and 1000)
);

create index if not exists reading_group_posts_thread_idx on public.reading_group_posts (group_id, day, created_at);
create index if not exists reading_group_posts_user_idx on public.reading_group_posts (user_id, created_at);
create index if not exists reading_group_posts_parent_idx on public.reading_group_posts (parent_id) where parent_id is not null;

create or replace function public.reading_group_posts_reply_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.parent_id is not null and not exists (
    select 1 from public.reading_group_posts p
    where p.id = new.parent_id and p.group_id = new.group_id and p.day = new.day and p.parent_id is null) then
    raise exception 'reading_group_posts_reply' using errcode = '23514';
  end if;
  return new;
end
$$;

revoke all on function public.reading_group_posts_reply_check() from public, anon, authenticated;

drop trigger if exists reading_group_posts_reply_check on public.reading_group_posts;
create trigger reading_group_posts_reply_check
  before insert or update of parent_id, group_id, day on public.reading_group_posts
  for each row execute function public.reading_group_posts_reply_check();

-- 5. Hearts. user_id defaults to the token's subject, so the app inserts only the post.
create table if not exists public.reading_group_hearts (
  post_id    uuid        not null references public.reading_group_posts (id) on delete cascade,
  user_id    text        not null default public.requesting_user_id()
                         references public.users_profile (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index if not exists reading_group_hearts_user_idx on public.reading_group_hearts (user_id);

-- 6. Reports (server only) and blocks.
create table if not exists public.reading_group_reports (
  id               uuid        primary key default gen_random_uuid(),
  reporter_id      text        not null references public.users_profile (id) on delete cascade,
  group_id         uuid        not null references public.reading_groups (id) on delete cascade,
  post_id          uuid        references public.reading_group_posts (id) on delete cascade,
  reported_user_id text        references public.users_profile (id) on delete cascade,
  reason           text        not null,
  created_at       timestamptz not null default now(),
  resolved_at      timestamptz,
  constraint reading_group_reports_reason_check check (reason in ('unkind', 'inappropriate', 'spam', 'worried')),
  constraint reading_group_reports_target_check check (num_nonnulls(post_id, reported_user_id) = 1)
);

create index if not exists reading_group_reports_open_idx on public.reading_group_reports (created_at)
  where resolved_at is null;
create index if not exists reading_group_reports_post_idx on public.reading_group_reports (post_id)
  where post_id is not null;
create index if not exists reading_group_reports_reporter_idx on public.reading_group_reports (reporter_id);
create index if not exists reading_group_reports_reported_idx on public.reading_group_reports (reported_user_id)
  where reported_user_id is not null;

create table if not exists public.user_blocks (
  blocker_id   text        not null references public.users_profile (id) on delete cascade,
  blocked_id   text        not null references public.users_profile (id) on delete cascade,
  blocked_name text        not null,
  created_at   timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_blocks_not_self check (blocker_id <> blocked_id),
  constraint user_blocks_blocked_name_check check (char_length(blocked_name) between 1 and 40)
);

create index if not exists user_blocks_blocked_idx on public.user_blocks (blocked_id);

-- 7. A journey's group and year one. Leaving a group sets group_id to null and keeps year_one, so the journey's day never jumps.
alter table public.reading_journeys add column if not exists group_id uuid
  references public.reading_groups (id) on delete set null;
alter table public.reading_journeys add column if not exists year_one integer;

alter table public.reading_journeys drop constraint if exists reading_journeys_year_one_check;
alter table public.reading_journeys add constraint reading_journeys_year_one_check
  check (year_one is null or year_one between 2000 and 2200);
alter table public.reading_journeys drop constraint if exists reading_journeys_group_year_check;
alter table public.reading_journeys add constraint reading_journeys_group_year_check
  check (group_id is null or year_one is not null);

create index if not exists reading_journeys_group_idx on public.reading_journeys (group_id) where group_id is not null;

-- 8. The server's writes that must happen together (service_role only). Each answers one word; the function maps it.
--
-- create_reading_group: the group, the leader's membership and the journey, in one transaction. With p_plan, a new journey
-- (p_journey) on that plan from p_starts_on; without it, the person's own unfinished journey p_journey, read alone, whose start
-- becomes the group's. A journey that kept the year one of a group it left (a later calendar year than its start's) gives the
-- group January 1 of that year, so its day does not move.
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
    if (select count(*) from public.reading_journeys r where r.user_id = p_user and r.finished_at is null) >= 3 then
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

-- join_reading_group: Decision 4. The group's row is locked, so two people joining at once never make a 51st member. The
-- person's unfinished journey on the group's plan is linked when its year one agrees with the group's (the day is the same:
-- always for the six-month and one-year plans); without one, a journey starts on the later of the group's start and p_today.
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
  select r.plan_id, r.starts_on into g from public.reading_groups r where r.id = p_group for update;
  if not found then return 'invalid'; end if;
  select r.left_at, r.removed_at into m
    from public.reading_group_members r where r.group_id = p_group and r.user_id = p_user;
  if found and m.removed_at is not null then return 'removed'; end if;
  if found and m.left_at is null then return 'member'; end if;
  if (select count(*) from public.reading_group_members r where r.group_id = p_group and r.left_at is null) >= 50 then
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

-- leave_reading_group: a member leaves (p_removed false) or is removed (true). Their journeys leave the group and keep their
-- year one; with p_stop the unfinished one is deleted too ("Stop this plan"). A leader who goes hands the group to the member
-- who joined first after them; a group left with no member is deleted.
create or replace function public.leave_reading_group(p_user text, p_group uuid, p_stop boolean, p_removed boolean)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  next_leader text;
begin
  if p_user is null or p_group is null then
    raise exception 'user and group are required' using errcode = '22023';
  end if;
  perform 1 from public.reading_groups g where g.id = p_group for update;
  if not found then return 'invalid'; end if;
  update public.reading_group_members
    set left_at = now(), removed_at = case when p_removed then now() end
    where group_id = p_group and user_id = p_user and left_at is null;
  if not found then return 'not_member'; end if;

  if coalesce(p_stop, false) then
    delete from public.reading_journeys where user_id = p_user and group_id = p_group and finished_at is null;
  end if;
  update public.reading_journeys set group_id = null where user_id = p_user and group_id = p_group;

  if exists (select 1 from public.reading_groups g where g.id = p_group and g.leader_id = p_user) then
    select r.user_id into next_leader
      from public.reading_group_members r
      where r.group_id = p_group and r.left_at is null
      order by r.joined_at, r.user_id
      limit 1;
    if next_leader is null then
      delete from public.reading_groups where id = p_group;
      return 'deleted';
    end if;
    update public.reading_groups set leader_id = next_leader where id = p_group;
  end if;
  return 'ok';
end
$$;

-- release_reading_groups: delete-account's first step. The person leaves every group, so the groups they lead are handed on
-- (or deleted when no one else is in them) before their profile, and everything they wrote, goes.
create or replace function public.release_reading_groups(p_user text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  g uuid;
begin
  if p_user is null then
    raise exception 'user is required' using errcode = '22023';
  end if;
  for g in select r.group_id from public.reading_group_members r where r.user_id = p_user and r.left_at is null loop
    perform public.leave_reading_group(p_user, g, false, false);
  end loop;
end
$$;

-- bar_from_reading_groups: GraceHush bars a person (supabase/moderation.sql). They are removed from every group and can no
-- longer create, join or post.
create or replace function public.bar_from_reading_groups(p_user text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  g uuid;
begin
  if p_user is null then
    raise exception 'user is required' using errcode = '22023';
  end if;
  update public.users_profile set groups_barred_at = coalesce(groups_barred_at, now()) where id = p_user;
  for g in select r.group_id from public.reading_group_members r where r.user_id = p_user and r.left_at is null loop
    perform public.leave_reading_group(p_user, g, false, true);
  end loop;
end
$$;

revoke all on function public.create_reading_group(text, uuid, text, text, text, text, uuid, text, date)
  from public, anon, authenticated;
grant execute on function public.create_reading_group(text, uuid, text, text, text, text, uuid, text, date) to service_role;
revoke all on function public.join_reading_group(text, uuid, text, text, date, uuid) from public, anon, authenticated;
grant execute on function public.join_reading_group(text, uuid, text, text, date, uuid) to service_role;
revoke all on function public.leave_reading_group(text, uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function public.leave_reading_group(text, uuid, boolean, boolean) to service_role;
revoke all on function public.release_reading_groups(text) from public, anon, authenticated;
grant execute on function public.release_reading_groups(text) to service_role;
revoke all on function public.bar_from_reading_groups(text) from public, anon, authenticated;
grant execute on function public.bar_from_reading_groups(text) to service_role;

-- 9. The checks row level security makes, in a schema the Data API does not expose. They run as their owner, so they read the
--    members, the blocks both ways and the reports that the app itself can never read; each answers only about the person
--    asking.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- The person asking is a current member of the group.
create or replace function private.is_group_member(p_group uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.reading_group_members m
    where m.group_id = p_group and m.user_id = (select public.requesting_user_id()) and m.left_at is null)
$$;

-- The person asking blocked p_other, or p_other blocked them.
create or replace function private.blocked_either_way(p_other text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = (select public.requesting_user_id()) and b.blocked_id = p_other)
       or (b.blocker_id = p_other and b.blocked_id = (select public.requesting_user_id())))
$$;

-- The person asking reported the post.
create or replace function private.reported_by_me(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.reading_group_reports r
    where r.post_id = p_post and r.reporter_id = (select public.requesting_user_id()))
$$;

-- The post is one the person asking can see.
create or replace function private.post_visible(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.reading_group_posts p
    where p.id = p_post
      and p.hidden_at is null
      and private.is_group_member(p.group_id)
      and not private.reported_by_me(p.id)
      and not private.blocked_either_way(p.user_id))
$$;

-- A journey the app inserts with a group: the person asking is a current member of it, it follows the journey's plan, and
-- year_one is the calendar year of its start.
create or replace function private.group_journey_allowed(p_group uuid, p_plan text, p_year integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.reading_groups g
    where g.id = p_group
      and g.plan_id = p_plan
      and extract(year from g.starts_on)::integer = p_year
      and private.is_group_member(g.id))
$$;

revoke all on function private.is_group_member(uuid) from public, anon;
revoke all on function private.blocked_either_way(text) from public, anon;
revoke all on function private.reported_by_me(uuid) from public, anon;
revoke all on function private.post_visible(uuid) from public, anon;
revoke all on function private.group_journey_allowed(uuid, text, integer) from public, anon;
grant execute on function private.is_group_member(uuid) to authenticated;
grant execute on function private.blocked_either_way(text) to authenticated;
grant execute on function private.reported_by_me(uuid) to authenticated;
grant execute on function private.post_visible(uuid) to authenticated;
grant execute on function private.group_journey_allowed(uuid, text, integer) to authenticated;

-- 10. Who may do what. Auto-expose is off, so every grant is explicit; everything is revoked first.
alter table public.reading_groups enable row level security;
alter table public.reading_group_members enable row level security;
alter table public.reading_group_posts enable row level security;
alter table public.reading_group_hearts enable row level security;
alter table public.reading_group_reports enable row level security;
alter table public.user_blocks enable row level security;

revoke all on public.reading_groups, public.reading_group_members, public.reading_group_posts, public.reading_group_hearts,
  public.reading_group_reports, public.user_blocks from public, anon, authenticated;
grant select on public.reading_groups to authenticated;
grant select (group_id, user_id, display_name, picture_url, joined_at, left_at) on public.reading_group_members
  to authenticated;
grant select (id, group_id, user_id, day, parent_id, body, created_at) on public.reading_group_posts to authenticated;
grant select, delete on public.reading_group_hearts to authenticated;
grant insert (post_id) on public.reading_group_hearts to authenticated;
grant select, delete on public.user_blocks to authenticated;
grant select, insert, update, delete on public.reading_groups, public.reading_group_members, public.reading_group_posts,
  public.reading_group_hearts, public.reading_group_reports, public.user_blocks to service_role;

-- The journey's two new columns: the app may insert them (part 7's rule), never update them.
grant insert (id, plan_id, starts_on, group_id, year_one) on public.reading_journeys to authenticated;

drop policy if exists reading_journeys_insert_own on public.reading_journeys;
create policy reading_journeys_insert_own on public.reading_journeys
  for insert to authenticated
  with check (
    user_id = (select public.requesting_user_id())
    and ((group_id is null and year_one is null) or private.group_journey_allowed(group_id, plan_id, year_one)));

drop policy if exists reading_groups_select_member on public.reading_groups;
create policy reading_groups_select_member on public.reading_groups
  for select to authenticated
  using (private.is_group_member(id));

drop policy if exists reading_group_members_select on public.reading_group_members;
create policy reading_group_members_select on public.reading_group_members
  for select to authenticated
  using (
    user_id = (select public.requesting_user_id())
    or (private.is_group_member(group_id) and not private.blocked_either_way(user_id)));

drop policy if exists reading_group_posts_select on public.reading_group_posts;
create policy reading_group_posts_select on public.reading_group_posts
  for select to authenticated
  using (
    hidden_at is null
    and private.is_group_member(group_id)
    and not private.reported_by_me(id)
    and not private.blocked_either_way(user_id));

drop policy if exists reading_group_hearts_select on public.reading_group_hearts;
create policy reading_group_hearts_select on public.reading_group_hearts
  for select to authenticated
  using (private.post_visible(post_id) and not private.blocked_either_way(user_id));

drop policy if exists reading_group_hearts_insert_own on public.reading_group_hearts;
create policy reading_group_hearts_insert_own on public.reading_group_hearts
  for insert to authenticated
  with check (user_id = (select public.requesting_user_id()) and private.post_visible(post_id));

drop policy if exists reading_group_hearts_delete_own on public.reading_group_hearts;
create policy reading_group_hearts_delete_own on public.reading_group_hearts
  for delete to authenticated
  using (user_id = (select public.requesting_user_id()));

drop policy if exists user_blocks_select_own on public.user_blocks;
create policy user_blocks_select_own on public.user_blocks
  for select to authenticated
  using (blocker_id = (select public.requesting_user_id()));

drop policy if exists user_blocks_delete_own on public.user_blocks;
create policy user_blocks_delete_own on public.user_blocks
  for delete to authenticated
  using (blocker_id = (select public.requesting_user_id()));

notify pgrst, 'reload schema';
