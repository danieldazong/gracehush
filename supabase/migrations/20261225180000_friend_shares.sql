-- 2026-12-25 (prompt 57, release 1.7): what friends share, and the bell.
--
-- A person in Friends shares a verse of the Bible, or a plan they have finished, with all their friends. A friend answers with a heart,
-- which only the person who shared sees. The bell gathers what friends did for a person.
--
--   friend_shares                  what someone shared: a place in the Bible (a book, a chapter, a first and a last verse) or a plan.
--                                  Never words: each friend's phone reads the verse in its own translation, and no column could hold any.
--   friend_share_hearts            who put a heart on it.
--   friend_profiles.inbox_seen_at  the time of the newest line of the bell the person has seen. Nothing else is written for the bell:
--                                  its lines are read from what is there already (friend_inbox), so a line goes when its cause goes.
--
-- Everything is the server's (the friends function), as friends are: row level security is on, nothing is granted to the app and there
-- is no policy. Both tables hang on friend_profiles, so leaving Friends, a bar and a deleted account take a person's shares and hearts
-- with them. Between two people everything goes through the friendship of the moment, so a friend removed or a block ends it at once.
--
-- Friends see the last three things a person shared, each for 30 days: a fourth takes the oldest's place, and the same verse or plan
-- again is the same share, back on top. So nobody can fill a friend's view, and no other limit is needed.
--
-- It is safe to run again, and it deletes no data. Run it after 20261225120000_prayer_requests.sql and before friends and export-data are
-- deployed: both read what it adds.

-- 1. What was shared: a place in the Bible, as bible_marks holds one, or a plan of the catalog, never both and never neither.
create table if not exists public.friend_shares (
  id          uuid        primary key default gen_random_uuid(),
  user_id     text        not null references public.friend_profiles (user_id) on delete cascade,
  book        text,
  chapter     integer,
  first_verse integer,
  last_verse  integer,
  plan_id     text        references public.reading_plans (id) on delete cascade,
  created_at  timestamptz not null default now(),
  constraint friend_shares_what_check check (
    (plan_id is null and num_nulls(book, chapter, first_verse, last_verse) = 0
       and book ~ '^[1-3A-Z][A-Z]{2}$' and chapter between 1 and 150
       and first_verse between 1 and 176 and last_verse between first_verse and 176)
    or (plan_id is not null and num_nonnulls(book, chapter, first_verse, last_verse) = 0))
);
create index if not exists friend_shares_user_idx on public.friend_shares (user_id, created_at);

create table if not exists public.friend_share_hearts (
  share_id   uuid        not null references public.friend_shares (id) on delete cascade,
  user_id    text        not null references public.friend_profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (share_id, user_id)
);
create index if not exists friend_share_hearts_user_idx on public.friend_share_hearts (user_id);

-- 2. The bell. Someone already in Friends starts with nothing new.
alter table public.friend_profiles add column if not exists inbox_seen_at timestamptz not null default now();

-- 3. Sharing a place (p_plan null) or a plan (the place null) with every friend. 'nobody': the person has no friend now. 'shared'. What is
--    past its 30 days goes first, so shared again it is a new share; the same place or plan within them takes the present time and keeps
--    its hearts; and only the newest three stay. The person's row is held, so two taps at once are taken one after the other.
create or replace function public.share_with_friends(
  p_user text, p_book text, p_chapter integer, p_first integer, p_last integer, p_plan text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_user is null or num_nonnulls(p_book, p_plan) <> 1 then
    raise exception 'a person, and a verse or a plan, are required' using errcode = '22023';
  end if;
  perform 1 from public.users_profile u where u.id = p_user for no key update;
  if not exists (select 1 from public.friendships f where p_user in (f.user_low, f.user_high)) then return 'nobody'; end if;
  delete from public.friend_shares s where s.user_id = p_user and s.created_at <= now() - interval '30 days';
  update public.friend_shares s set created_at = now()
   where s.user_id = p_user and s.plan_id is not distinct from p_plan and s.book is not distinct from p_book
     and s.chapter is not distinct from p_chapter and s.first_verse is not distinct from p_first
     and s.last_verse is not distinct from p_last;
  if not found then
    insert into public.friend_shares (user_id, book, chapter, first_verse, last_verse, plan_id)
      values (p_user, p_book, p_chapter, p_first, p_last, p_plan);
  end if;
  delete from public.friend_shares s
   where s.user_id = p_user
     and s.id not in (select n.id from public.friend_shares n where n.user_id = p_user order by n.created_at desc, n.id limit 3);
  return 'shared';
end
$$;

-- 4. A heart given (p_on) or taken back. 'invalid': the share is gone, past its 30 days, or not a friend's (one's own is not). 'ok', also
--    for a heart that was there already, or already gone.
create or replace function public.heart_share(p_user text, p_share uuid, p_on boolean)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_by text;
begin
  if p_user is null or p_share is null or p_on is null then
    raise exception 'a person, a share and an answer are required' using errcode = '22023';
  end if;
  -- Held until the heart is there: a share that is just being replaced is gone before, or after.
  select s.user_id into v_by from public.friend_shares s
   where s.id = p_share and s.created_at > now() - interval '30 days' for key share;
  if v_by is null or not exists (select 1 from public.friendships f
                                  where f.user_low = least(v_by collate "C", p_user collate "C")
                                    and f.user_high = greatest(v_by collate "C", p_user collate "C")) then
    return 'invalid';
  end if;
  if p_on then
    insert into public.friend_share_hearts (share_id, user_id) values (p_share, p_user) on conflict do nothing;
  else
    delete from public.friend_share_hearts where share_id = p_share and user_id = p_user;
  end if;
  return 'ok';
end
$$;

-- 5. What friends shared in the last 30 days, the newest first: the newest 20 of the friends', and beside them the person's own.
--    `hearted`: whether this person put a heart on it. `hearts`: which friends did, the latest first, on the person's own alone; a friend
--    is never told who else did, or how many (null).
create or replace function public.friend_feed(p_user text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with mine as (
    select case when f.user_low = p_user then f.user_high else f.user_low end as friend_id
      from public.friendships f where p_user in (f.user_low, f.user_high))
  select coalesce(jsonb_agg(to_jsonb(t) order by t."sharedAt" desc, t."shareId"), '[]'::jsonb)
    from (select s.id as "shareId", s.user_id as "userId", s.book, s.chapter, s.first_verse as "first", s.last_verse as "last",
                 s.plan_id as "planId", s.created_at as "sharedAt",
                 exists (select 1 from public.friend_share_hearts h where h.share_id = s.id and h.user_id = p_user) as "hearted",
                 case when s.user_id = p_user then coalesce((
                   select jsonb_agg(h.user_id order by h.created_at desc, h.user_id)
                     from public.friend_share_hearts h
                    where h.share_id = s.id and h.user_id in (select m.friend_id from mine m)), '[]'::jsonb) end as "hearts"
            from public.friend_shares s
           where s.created_at > now() - interval '30 days'
             and (s.user_id = p_user
                  or s.id in (select n.id from public.friend_shares n
                               where n.user_id in (select m.friend_id from mine m) and n.created_at > now() - interval '30 days'
                               order by n.created_at desc, n.id
                               limit 20))) t
$$;

-- 6. The bell: what friends did for this person in the last 30 days, one line for each friend and kind with its latest time, the newest
--    first and 50 at most. `request`: they asked to be friends, and wait. `friend`: they said yes, told only to the one who had asked
--    (asked_by). `asked`: they asked for prayer; `answered`: a request this person prayed for was answered (both by the one rule of who
--    sees a request). `prayed`: they prayed for a request of this person's. `hearted`: they put a heart on what this person shared.
--    `seenAt` is null, and there is no line, for someone who is not in Friends.
create or replace function public.friend_inbox(p_user text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (select f.user_id, f.inbox_seen_at from public.friend_profiles f where f.user_id = p_user),
  mine as (
    select case when f.user_low = p_user then f.user_high else f.user_low end as friend_id, f.asked_by, f.created_at
      from public.friendships f where p_user in (f.user_low, f.user_high)),
  said as (
    select 'request' as kind, r.from_id as who, r.created_at as at
      from public.friend_requests r join me on me.user_id = r.to_id
     where r.passed_at is null
    union all
    select 'friend', m.friend_id, m.created_at from mine m where m.asked_by = p_user
    union all
    select 'asked', q.user_id, q.created_at
      from public.prayer_request_friends a join public.prayer_requests q on q.id = a.request_id
     where a.friend_id = p_user and q.answered_at is null and public.prayer_request_shown(p_user, q.id)
    union all
    select 'answered', q.user_id, q.answered_at
      from public.prayer_responses y join public.prayer_requests q on q.id = y.request_id
     where y.user_id = p_user and q.answered_at is not null and public.prayer_request_shown(p_user, q.id)
    union all
    select 'prayed', y.user_id, y.prayed_at
      from public.prayer_requests q join public.prayer_responses y on y.request_id = q.id
     where q.user_id = p_user and q.hidden_at is null and y.user_id in (select m.friend_id from mine m)
    union all
    select 'hearted', h.user_id, h.created_at
      from public.friend_shares s join public.friend_share_hearts h on h.share_id = s.id
     where s.user_id = p_user and s.created_at > now() - interval '30 days' and h.user_id in (select m.friend_id from mine m)),
  lines as (
    select s.kind, s.who, max(s.at) as at from said s
     where s.at > now() - interval '30 days'
     group by s.kind, s.who
     order by max(s.at) desc, s.kind, s.who collate "C"
     limit 50)
  select jsonb_build_object(
    'seenAt', (select me.inbox_seen_at from me),
    'items', coalesce((select jsonb_agg(jsonb_build_object('kind', l.kind, 'userId', l.who, 'at', l.at)
                                        order by l.at desc, l.kind, l.who collate "C") from lines l), '[]'::jsonb))
$$;

-- 7. Who may do what: the server alone. Auto-expose is off, so every grant is explicit.
alter table public.friend_shares enable row level security;
alter table public.friend_share_hearts enable row level security;
revoke all on public.friend_shares, public.friend_share_hearts from public, anon, authenticated;
grant select, insert, update, delete on public.friend_shares, public.friend_share_hearts to service_role;

revoke all on function public.share_with_friends(text, text, integer, integer, integer, text) from public, anon, authenticated;
grant execute on function public.share_with_friends(text, text, integer, integer, integer, text) to service_role;
revoke all on function public.heart_share(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.heart_share(text, uuid, boolean) to service_role;
revoke all on function public.friend_feed(text) from public, anon, authenticated;
grant execute on function public.friend_feed(text) to service_role;
revoke all on function public.friend_inbox(text) from public, anon, authenticated;
grant execute on function public.friend_inbox(text) to service_role;

notify pgrst, 'reload schema';
