-- 2026-12-24 (prompt 55, release 1.7): friends.
--
-- Two people are friends when one asks and the other says yes. A person is in Friends when they have a name for friends
-- (friend_profiles); they are asked by their code, or by someone who is in a reading group with them.
--
--   users_profile        gains friends_closed_at: reports closed the person's way to new friends. It is here and not on the row
--                        below, so leaving Friends and coming back does not clear it. The app reads its own, never writes it.
--   friend_profiles      who is in Friends: the name friends see, the picture, the code and the notifications switch.
--   friendships          one row for each pair, the two ids in byte order, with who asked first and since when.
--   friend_requests      who asked whom. "Not now" sets passed_at: the person asked no longer sees it and the asker is not told.
--                        A request ends quietly after 30 days. The person asked may not be in Friends yet.
--   friend_reports       one report for good by each person about another, and what it led to.
--
-- Everything is the server's (the friends function): row level security is on, nothing is granted to the app and there is no
-- policy. Every change between two people first locks both users_profile rows, always in the same order (lock_friend_pair), so two
-- people who ask each other at once, two accepts near the last friend, or a block during an accept run one after the other.
--
-- A block and a bar count here whichever path made them (two triggers): blocking someone in a reading group ends the friendship and
-- every request between the two, and a bar from the groups takes the person out of Friends. Lifting either brings no friend back.
--
-- Reports are answered by the database at once, as in the groups (prompt 50b). Each one ends the reporter's friendship and blocks
-- the person for them. Two reporters whose accounts are at least 7 days old close the person's way to new friends; two more, who had
-- reported nothing about them before that, bar them from Friends and from every group. A person already struck in a group is barred
-- by the first two, when both reported nothing in that group. The same two people can never bar anyone.
--
-- It is safe to run again, and it deletes no data. Run it after 20261224180000_group_post_approval.sql and before friends,
-- register-push, export-data and delete-account are deployed: all four read what it adds.

-- 1. Closed to new friends.
alter table public.users_profile add column if not exists friends_closed_at timestamptz;

-- 2. Who is in Friends. The name, the picture's host and the code keep the reading groups' rules.
create table if not exists public.friend_profiles (
  user_id          text        primary key references public.users_profile (id) on delete cascade,
  display_name     text        not null,
  picture_url      text,
  code             text        not null,
  notifications_on boolean     not null default true,
  created_at       timestamptz not null default now(),
  constraint friend_profiles_name_check check (char_length(display_name) between 1 and 40),
  constraint friend_profiles_picture_check
    check (picture_url is null or picture_url ~ '^https://img\.clerk\.com/[^[:space:]]+$'),
  constraint friend_profiles_code_key unique (code),
  constraint friend_profiles_code_check check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$')
);

-- 3. Who is friends with whom: a pair is one row, whoever asked, because the lower id comes first (in byte order, the same on every
--    database). asked_by is kept for the notification of prompt 57, which tells that one alone.
create table if not exists public.friendships (
  user_low   text        not null references public.friend_profiles (user_id) on delete cascade,
  user_high  text        not null references public.friend_profiles (user_id) on delete cascade,
  asked_by   text        not null,
  created_at timestamptz not null default now(),
  primary key (user_low, user_high),
  constraint friendships_order_check check (user_low collate "C" < user_high collate "C"),
  constraint friendships_asked_check check (asked_by in (user_low, user_high))
);
create index if not exists friendships_high_idx on public.friendships (user_high);

-- 4. Who asked whom.
create table if not exists public.friend_requests (
  from_id    text        not null references public.friend_profiles (user_id) on delete cascade,
  to_id      text        not null references public.users_profile (id) on delete cascade,
  created_at timestamptz not null default now(),
  passed_at  timestamptz,
  primary key (from_id, to_id),
  constraint friend_requests_not_self_check check (from_id <> to_id)
);
create index if not exists friend_requests_to_idx on public.friend_requests (to_id, created_at);

-- 5. Reports about a person among friends.
create table if not exists public.friend_reports (
  id               uuid        primary key default gen_random_uuid(),
  reporter_id      text        not null references public.users_profile (id) on delete cascade,
  reported_user_id text        not null references public.users_profile (id) on delete cascade,
  reason           text        not null,
  created_at       timestamptz not null default now(),
  resolution       text,
  overturned_at    timestamptz,
  constraint friend_reports_reason_check check (reason in ('unkind', 'inappropriate', 'spam')),
  constraint friend_reports_not_self_check check (reporter_id <> reported_user_id),
  constraint friend_reports_resolution_check check (resolution is null or resolution in ('noted', 'closed', 'barred'))
);
create unique index if not exists friend_reports_person_key on public.friend_reports (reporter_id, reported_user_id);
create index if not exists friend_reports_reported_idx on public.friend_reports (reported_user_id, created_at);

-- 6. The two people's profile rows, always in the same order: every change between two people waits its turn here. Answers how many
--    of the two exist.
create or replace function public.lock_friend_pair(p_a text, p_b text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n integer;
begin
  perform 1 from public.users_profile u where u.id in (p_a, p_b) order by u.id collate "C" for no key update;
  get diagnostics n = row_count;
  return n;
end
$$;

create or replace function public.friend_count(p_user text)
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::integer from public.friendships f where f.user_low = p_user or f.user_high = p_user
$$;

-- 7. Asking, by a code or, for a member of a group both are in now, by their id. 'invalid': no such code or person, a block either
--    way, a barred person, or no shared group (one word, so a block is never told). 'self', 'no_profile': the person has no name for
--    friends yet. 'friends': already. 'made': the other had asked first, so both have said yes. 'closed': reports closed the
--    person's way to new friends. 'waiting': already asked, also when the other said "Not now". 'full': one of the two has 150
--    friends. 'limit': 20 requests wait. 'asked'.
create or replace function public.ask_friend(p_user text, p_code text, p_to text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_to text;
begin
  if p_user is null or num_nonnulls(p_code, p_to) <> 1 then
    raise exception 'a person, and a code or a member, are required' using errcode = '22023';
  end if;
  if p_code is not null then
    select f.user_id into v_to from public.friend_profiles f where f.code = p_code;
  else
    v_to := p_to;
  end if;
  if v_to is null then return 'invalid'; end if;
  if v_to = p_user then return 'self'; end if;
  if public.lock_friend_pair(p_user, v_to) <> 2 then return 'invalid'; end if;
  if not exists (select 1 from public.friend_profiles f where f.user_id = p_user) then return 'no_profile'; end if;
  if exists (select 1 from public.user_blocks b
              where (b.blocker_id = p_user and b.blocked_id = v_to) or (b.blocker_id = v_to and b.blocked_id = p_user))
     or exists (select 1 from public.users_profile u where u.id = v_to and u.groups_barred_at is not null) then
    return 'invalid';
  end if;
  if exists (select 1 from public.friendships f
              where f.user_low = least(p_user collate "C", v_to collate "C")
                and f.user_high = greatest(p_user collate "C", v_to collate "C")) then
    return 'friends';
  end if;
  -- The other asked first (also when this person had said "Not now"): both have said yes.
  if exists (select 1 from public.friend_requests r
              where r.from_id = v_to and r.to_id = p_user and r.created_at > now() - interval '30 days') then
    if public.friend_count(p_user) >= 150 or public.friend_count(v_to) >= 150 then return 'full'; end if;
    delete from public.friend_requests r
     where (r.from_id = v_to and r.to_id = p_user) or (r.from_id = p_user and r.to_id = v_to);
    insert into public.friendships (user_low, user_high, asked_by)
      values (least(p_user collate "C", v_to collate "C"), greatest(p_user collate "C", v_to collate "C"), v_to);
    return 'made';
  end if;
  -- The way in: a code that is still theirs, or a group both are in now.
  if p_code is not null then
    if not exists (select 1 from public.friend_profiles f where f.user_id = v_to and f.code = p_code) then
      return 'invalid';
    end if;
  elsif not exists (select 1 from public.reading_group_members a
                      join public.reading_group_members b on b.group_id = a.group_id
                     where a.user_id = p_user and a.left_at is null and b.user_id = v_to and b.left_at is null) then
    return 'invalid';
  end if;
  if exists (select 1 from public.users_profile u where u.id = p_user and u.friends_closed_at is not null) then
    return 'closed';
  end if;
  delete from public.friend_requests r where r.from_id = p_user and r.created_at <= now() - interval '30 days';
  if exists (select 1 from public.friend_requests r where r.from_id = p_user and r.to_id = v_to) then return 'waiting'; end if;
  if public.friend_count(p_user) >= 150 then return 'full'; end if;
  if (select count(*) from public.friend_requests r where r.from_id = p_user) >= 20 then return 'limit'; end if;
  insert into public.friend_requests (from_id, to_id) values (p_user, v_to);
  return 'asked';
end
$$;

-- 8. The answer to a request. 'gone': none waits (it ended, was passed, or a block took it). 'friends': already. 'passed': "Not now".
create or replace function public.answer_friend_request(p_user text, p_from text, p_accept boolean)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_user is null or p_from is null or p_accept is null then
    raise exception 'two people and an answer are required' using errcode = '22023';
  end if;
  if public.lock_friend_pair(p_user, p_from) <> 2 then return 'gone'; end if;
  if exists (select 1 from public.friendships f
              where f.user_low = least(p_user collate "C", p_from collate "C")
                and f.user_high = greatest(p_user collate "C", p_from collate "C")) then
    return 'friends';
  end if;
  if not exists (select 1 from public.friend_requests r
                  where r.from_id = p_from and r.to_id = p_user and r.passed_at is null
                    and r.created_at > now() - interval '30 days') then
    return 'gone';
  end if;
  if not p_accept then
    update public.friend_requests set passed_at = now() where from_id = p_from and to_id = p_user;
    return 'passed';
  end if;
  if not exists (select 1 from public.friend_profiles f where f.user_id = p_user) then return 'no_profile'; end if;
  if public.friend_count(p_user) >= 150 or public.friend_count(p_from) >= 150 then return 'full'; end if;
  delete from public.friend_requests r
   where (r.from_id = p_from and r.to_id = p_user) or (r.from_id = p_user and r.to_id = p_from);
  insert into public.friendships (user_low, user_high, asked_by)
    values (least(p_user collate "C", p_from collate "C"), greatest(p_user collate "C", p_from collate "C"), p_from);
  return 'made';
end
$$;

-- 9. What counted reports about a person lead to (`p_voices`: who made them). The first action closes their way to new friends. A
--    second bars them when two of the voices had reported nothing about them before the first. A person already struck in a reading
--    group is barred by the first action, when two of the voices reported nothing in that group. Prompt 56 uses it too.
create or replace function public.strike_friend(p_person text, p_voices text[])
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  prof record;
  v_new integer;
begin
  select u.groups_barred_at, u.groups_upheld_at, u.groups_upheld_group, u.friends_closed_at into prof
    from public.users_profile u where u.id = p_person for no key update;
  if not found or prof.groups_barred_at is not null then return 'noted'; end if;
  if prof.friends_closed_at is null then
    update public.users_profile set friends_closed_at = now() where id = p_person;
    delete from public.friend_requests where from_id = p_person;
    if prof.groups_upheld_at is null then return 'closed'; end if;
    select count(*) into v_new from unnest(p_voices) v
     where not exists (select 1 from public.reading_group_reports e
                        where e.group_id = prof.groups_upheld_group and e.reporter_id = v);
    if v_new < 2 then return 'closed'; end if;
  else
    select count(*) into v_new from unnest(p_voices) v
     where not exists (select 1 from public.friend_reports e
                        where e.reported_user_id = p_person and e.reporter_id = v
                          and e.created_at <= prof.friends_closed_at);
    if v_new < 2 then return 'noted'; end if;
  end if;
  perform public.bar_from_reading_groups(p_person);
  return 'barred';
end
$$;

-- 10. A report about a friend, or about a person who asked the reporter ('invalid' about anyone else, and nothing is kept). It
--     always ends what is between the two and blocks the person for the reporter; 'already' keeps no second report.
create or replace function public.report_friend(p_user text, p_reported text, p_reason text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text;
  v_voices text[];
  v_said text := 'noted';
begin
  if p_user is null or p_reported is null or p_reason is null or p_user = p_reported then
    raise exception 'two people and a reason are required' using errcode = '22023';
  end if;
  if public.lock_friend_pair(p_user, p_reported) <> 2 then return 'invalid'; end if;
  if not exists (select 1 from public.friendships f
                  where f.user_low = least(p_user collate "C", p_reported collate "C")
                    and f.user_high = greatest(p_user collate "C", p_reported collate "C"))
     and not exists (select 1 from public.friend_requests r
                      where r.from_id = p_reported and r.to_id = p_user) then
    return 'invalid';
  end if;
  select f.display_name into v_name from public.friend_profiles f where f.user_id = p_reported;
  insert into public.friend_reports (reporter_id, reported_user_id, reason) values (p_user, p_reported, p_reason)
    on conflict do nothing returning id into v_id;
  -- The block ends the friendship and the requests between the two (friend_block_ends below).
  insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values (p_user, p_reported, v_name)
    on conflict (blocker_id, blocked_id) do nothing;
  if v_id is null then return 'already'; end if;
  -- The people whose report counts: an account at least 7 days old, and a report not undone on appeal.
  select array_agg(distinct r.reporter_id) into v_voices
    from public.friend_reports r join public.users_profile u on u.id = r.reporter_id
   where r.reported_user_id = p_reported and r.overturned_at is null and u.created_at <= now() - interval '7 days';
  if coalesce(array_length(v_voices, 1), 0) >= 2 then v_said := public.strike_friend(p_reported, v_voices); end if;
  update public.friend_reports set resolution = v_said where id = v_id;
  return v_said;
end
$$;

-- 11. A block, made in a reading group or in Friends, ends the friendship and every request between the two.
create or replace function public.friend_block_ends()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform public.lock_friend_pair(new.blocker_id, new.blocked_id);
  delete from public.friendships f
   where f.user_low = least(new.blocker_id collate "C", new.blocked_id collate "C")
     and f.user_high = greatest(new.blocker_id collate "C", new.blocked_id collate "C");
  delete from public.friend_requests r
   where (r.from_id = new.blocker_id and r.to_id = new.blocked_id) or (r.from_id = new.blocked_id and r.to_id = new.blocker_id);
  return null;
end
$$;

drop trigger if exists friend_block_ends on public.user_blocks;
create trigger friend_block_ends
  after insert on public.user_blocks
  for each row execute function public.friend_block_ends();

-- 12. A bar from the reading groups takes the person out of Friends, whichever path set it.
create or replace function public.friend_bar_ends()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.friend_requests where to_id = new.id;
  delete from public.friend_profiles where user_id = new.id;
  return null;
end
$$;

drop trigger if exists friend_bar_ends on public.users_profile;
create trigger friend_bar_ends
  after update of groups_barred_at on public.users_profile
  for each row when (old.groups_barred_at is null and new.groups_barred_at is not null)
  execute function public.friend_bar_ends();

-- 13. Everything the Friends view shows, in one read: `me` (null when the person is not in Friends), `friends` by name, `requests` (the
--     oldest 50 that wait, only for someone in Friends), `waiting` (how many wait) and `asked` (the people this person asked, "Not
--     now" or not).
create or replace function public.friends_home(p_user text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'me', (select jsonb_build_object('displayName', f.display_name, 'pictureUrl', f.picture_url, 'code', f.code,
                                     'notificationsOn', f.notifications_on)
             from public.friend_profiles f where f.user_id = p_user),
    'friends', coalesce((
      select jsonb_agg(jsonb_build_object('userId', o.user_id, 'displayName', o.display_name, 'pictureUrl', o.picture_url,
                                          'since', s.created_at) order by lower(o.display_name), o.user_id)
        from public.friendships s
        join public.friend_profiles o on o.user_id = case when s.user_low = p_user then s.user_high else s.user_low end
       where p_user in (s.user_low, s.user_high)), '[]'::jsonb),
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('userId', w.user_id, 'displayName', w.display_name, 'pictureUrl', w.picture_url,
                                          'askedAt', w.created_at) order by w.created_at, w.user_id)
        from (select o.user_id, o.display_name, o.picture_url, r.created_at
                from public.friend_requests r
                join public.friend_profiles o on o.user_id = r.from_id
               where r.to_id = p_user and r.passed_at is null and r.created_at > now() - interval '30 days'
                 and exists (select 1 from public.friend_profiles f where f.user_id = p_user)
               order by r.created_at, o.user_id
               limit 50) w), '[]'::jsonb),
    'waiting', (select count(*) from public.friend_requests r
                 where r.to_id = p_user and r.passed_at is null and r.created_at > now() - interval '30 days'),
    'asked', coalesce((select jsonb_agg(r.to_id order by r.created_at, r.to_id) from public.friend_requests r
                        where r.from_id = p_user and r.created_at > now() - interval '30 days'), '[]'::jsonb))
$$;

-- 14. Who may do what: the server alone. Auto-expose is off, so every grant is explicit.
alter table public.friend_profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.friend_requests enable row level security;
alter table public.friend_reports enable row level security;
revoke all on public.friend_profiles, public.friendships, public.friend_requests, public.friend_reports
  from public, anon, authenticated;
grant select, insert, update, delete
  on public.friend_profiles, public.friendships, public.friend_requests, public.friend_reports to service_role;

revoke all on function public.lock_friend_pair(text, text) from public, anon, authenticated;
grant execute on function public.lock_friend_pair(text, text) to service_role;
revoke all on function public.friend_count(text) from public, anon, authenticated;
grant execute on function public.friend_count(text) to service_role;
revoke all on function public.ask_friend(text, text, text) from public, anon, authenticated;
grant execute on function public.ask_friend(text, text, text) to service_role;
revoke all on function public.answer_friend_request(text, text, boolean) from public, anon, authenticated;
grant execute on function public.answer_friend_request(text, text, boolean) to service_role;
revoke all on function public.strike_friend(text, text[]) from public, anon, authenticated;
grant execute on function public.strike_friend(text, text[]) to service_role;
revoke all on function public.report_friend(text, text, text) from public, anon, authenticated;
grant execute on function public.report_friend(text, text, text) to service_role;
revoke all on function public.friends_home(text) from public, anon, authenticated;
grant execute on function public.friends_home(text) to service_role;
revoke all on function public.friend_block_ends() from public, anon, authenticated;
revoke all on function public.friend_bar_ends() from public, anon, authenticated;

notify pgrst, 'reload schema';
