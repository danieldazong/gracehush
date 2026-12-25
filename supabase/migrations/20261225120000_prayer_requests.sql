-- 2026-12-25 (prompt 56, release 1.7): pray for each other.
--
-- A person in Friends asks friends to pray for something, in their own words. A friend it was shared with taps "I prayed", once a day,
-- and the person who asked sees who prayed and may mark the request answered, with a line if they like.
--
--   prayer_requests          what someone asks prayer for: the words, when, the answer and its line, and hidden_at when reports took it
--                            away. The id is made on the phone, so a request sent twice is one.
--   prayer_request_friends   whom it was shared with, written when it is shared, for "All my friends" too: a friend made later is not
--                            in it.
--   prayer_responses         who prayed, once for each of their own calendar days.
--   friend_reports           gains request_id: what the report is about. It has no foreign key, so a report outlives its request and
--                            taking down what was reported does not clear the record. "worried" is a reason about a request alone.
--
-- Everything is the server's (the friends function), as friends are: row level security is on, nothing is granted to the app and there
-- is no policy. The words were screened before they reach share_prayer_request, and the answer's line before it is written.
--
-- One rule says who sees a request (prayer_request_shown), and everything asks it, a notification too: the friend it was shared with,
-- while the two are friends, for 30 days; and for 30 days after the answer, the friends who prayed. Everything hangs on
-- friend_profiles, so leaving Friends, a bar and a deleted account take a person's requests and prayers with them.
--
-- Reports: "worried" is care for a person. It hides nothing and counts for nothing, for or against anyone (strike_friend is written
-- again for that). The other three hide the request from the reporter at once, and two reporters whose accounts are a week old take it
-- away from everyone, which is one action against the person who wrote it (strike_friend). report_friend is written again: from now on
-- it counts the reports about the person alone.
--
-- It is safe to run again, and it deletes no data. Run it after 20261224210000_friends.sql and before friends and export-data are
-- deployed: both read what it adds.

-- 1. The requests, whom each was shared with, and who prayed.
create table if not exists public.prayer_requests (
  id          uuid        primary key,
  user_id     text        not null references public.friend_profiles (user_id) on delete cascade,
  words       text        not null,
  created_at  timestamptz not null default now(),
  answered_at timestamptz,
  answer_line text,
  hidden_at   timestamptz,
  constraint prayer_requests_words_check check (char_length(words) between 10 and 500),
  constraint prayer_requests_answer_check
    check (answer_line is null or (answered_at is not null and char_length(answer_line) between 1 and 200))
);
create index if not exists prayer_requests_user_idx on public.prayer_requests (user_id, created_at);

create table if not exists public.prayer_request_friends (
  request_id uuid not null references public.prayer_requests (id) on delete cascade,
  friend_id  text not null references public.friend_profiles (user_id) on delete cascade,
  primary key (request_id, friend_id)
);
create index if not exists prayer_request_friends_friend_idx on public.prayer_request_friends (friend_id);

create table if not exists public.prayer_responses (
  request_id uuid        not null references public.prayer_requests (id) on delete cascade,
  user_id    text        not null references public.friend_profiles (user_id) on delete cascade,
  day        date        not null,
  prayed_at  timestamptz not null default now(),
  primary key (request_id, user_id, day)
);
create index if not exists prayer_responses_user_idx on public.prayer_responses (user_id, prayed_at);

-- 2. A report may be about a request. One by each person about another, as before, and one by each person about a request.
alter table public.friend_reports add column if not exists request_id uuid;
alter table public.friend_reports drop constraint if exists friend_reports_reason_check;
alter table public.friend_reports add constraint friend_reports_reason_check
  check (reason in ('unkind', 'inappropriate', 'spam') or (reason = 'worried' and request_id is not null));
alter table public.friend_reports drop constraint if exists friend_reports_resolution_check;
alter table public.friend_reports add constraint friend_reports_resolution_check
  check (resolution is null or resolution in ('noted', 'closed', 'barred', 'removed'));
drop index if exists public.friend_reports_person_key;
create unique index if not exists friend_reports_person_key
  on public.friend_reports (reporter_id, reported_user_id) where request_id is null;
create unique index if not exists friend_reports_request_key
  on public.friend_reports (request_id, reporter_id) where request_id is not null;

-- 3. strike_friend (prompt 55), with one line more: a worry is not a report, so a person who was worried about someone before is
--    still a new voice when they report them later.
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
                          and e.reason <> 'worried'
                          and e.created_at <= prof.friends_closed_at);
    if v_new < 2 then return 'noted'; end if;
  end if;
  perform public.bar_from_reading_groups(p_person);
  return 'barred';
end
$$;

-- 4. report_friend (prompt 55), which now counts only the reports about the person: one about a request, a worry above all, is not
--    a voice against them here.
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
  -- The block ends the friendship and the requests between the two (friend_block_ends).
  insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values (p_user, p_reported, v_name)
    on conflict (blocker_id, blocked_id) do nothing;
  if v_id is null then return 'already'; end if;
  -- The people whose report counts: an account at least 7 days old, and a report not undone on appeal.
  select array_agg(distinct r.reporter_id) into v_voices
    from public.friend_reports r join public.users_profile u on u.id = r.reporter_id
   where r.reported_user_id = p_reported and r.request_id is null and r.overturned_at is null
     and u.created_at <= now() - interval '7 days';
  if coalesce(array_length(v_voices, 1), 0) >= 2 then v_said := public.strike_friend(p_reported, v_voices); end if;
  update public.friend_reports set resolution = v_said where id = v_id;
  return v_said;
end
$$;

-- 5. Whether a friend sees a request: it was shared with them, the two are friends now, reports did not take it away, they did not
--    report it (a worry hides nothing), and it is in its 30 days, or it was answered in the last 30 and they prayed for it.
create or replace function public.prayer_request_shown(p_friend text, p_request uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1 from public.prayer_requests r
      join public.prayer_request_friends a on a.request_id = r.id and a.friend_id = p_friend
      join public.friendships f on f.user_low = least(r.user_id collate "C", p_friend collate "C")
                               and f.user_high = greatest(r.user_id collate "C", p_friend collate "C")
     where r.id = p_request and r.hidden_at is null
       and not exists (select 1 from public.friend_reports x
                        where x.request_id = r.id and x.reporter_id = p_friend and x.reason <> 'worried')
       and (r.created_at > now() - interval '30 days'
            or (r.answered_at > now() - interval '30 days'
                and exists (select 1 from public.prayer_responses y where y.request_id = r.id and y.user_id = p_friend))))
$$;

-- 6. Whom a notification of a request goes to: the friends who see it now; of its answer (p_prayed), those of them who prayed for it.
create or replace function public.prayer_request_audience(p_request uuid, p_prayed boolean)
returns text[]
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(array_agg(a.friend_id), '{}')
    from public.prayer_request_friends a
   where a.request_id = p_request and public.prayer_request_shown(a.friend_id, p_request)
     and (not p_prayed or exists (select 1 from public.prayer_responses y
                                   where y.request_id = p_request and y.user_id = a.friend_id))
$$;

-- 7. Sharing, with the chosen friends or (p_friends null) with every friend of this moment. 'already': this id is shared, so nothing is
--    shared twice when an answer was lost on the way. 'limit': five in 24 hours. 'nobody': none of them is a friend now. 'shared'.
create or replace function public.share_prayer_request(p_user text, p_request uuid, p_words text, p_friends text[])
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_friends text[];
begin
  if p_user is null or p_request is null or p_words is null then
    raise exception 'a person, an id and words are required' using errcode = '22023';
  end if;
  perform 1 from public.users_profile u where u.id = p_user for no key update;
  if exists (select 1 from public.prayer_requests r where r.id = p_request and r.user_id = p_user) then return 'already'; end if;
  if (select count(*) from public.prayer_requests r
       where r.user_id = p_user and r.created_at > now() - interval '24 hours') >= 5 then
    return 'limit';
  end if;
  select array_agg(o.id) into v_friends
    from (select case when f.user_low = p_user then f.user_high else f.user_low end as id
            from public.friendships f where p_user in (f.user_low, f.user_high)) o
   where p_friends is null or o.id = any (p_friends);
  if v_friends is null then return 'nobody'; end if;
  insert into public.prayer_requests (id, user_id, words) values (p_request, p_user, p_words);
  insert into public.prayer_request_friends (request_id, friend_id) select p_request, unnest(v_friends);
  return 'shared';
end
$$;

-- 8. "I prayed", once for each of the friend's own days. 'invalid': it is not shown to them. 'answered'. 'already': they prayed that day.
--    'told': the person who asked is to hear of it now, because it is this friend's first prayer for the request and nobody prayed for
--    it in the last hour. 'kept': any other.
create or replace function public.pray_for_request(p_user text, p_request uuid, p_day date)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tell boolean;
begin
  if p_user is null or p_request is null or p_day is null then
    raise exception 'a person, a request and a day are required' using errcode = '22023';
  end if;
  -- Two friends who pray at the same moment are taken one after the other, so the person hears of it once.
  perform 1 from public.prayer_requests r where r.id = p_request for no key update;
  if not public.prayer_request_shown(p_user, p_request) then return 'invalid'; end if;
  if exists (select 1 from public.prayer_requests r where r.id = p_request and r.answered_at is not null) then
    return 'answered';
  end if;
  select not exists (select 1 from public.prayer_responses y
                      where y.request_id = p_request
                        and (y.user_id = p_user or y.prayed_at > now() - interval '1 hour')) into v_tell;
  insert into public.prayer_responses (request_id, user_id, day) values (p_request, p_user, p_day) on conflict do nothing;
  if not found then return 'already'; end if;
  return case when v_tell then 'told' else 'kept' end;
end
$$;

-- 9. A report about a request, by a friend who sees it ('invalid' otherwise, and nothing is kept). 'already' keeps no second one, but a
--    worry may later become a report. Two that count take the request away from everyone, the person who wrote it included ('removed'),
--    and are one action against them, which may bar them ('barred').
create or replace function public.report_prayer_request(p_user text, p_request uuid, p_reason text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_writer text;
  v_id uuid;
  v_voices text[];
  v_said text := 'noted';
begin
  if p_user is null or p_request is null or p_reason is null then
    raise exception 'a person, a request and a reason are required' using errcode = '22023';
  end if;
  select r.user_id into v_writer from public.prayer_requests r where r.id = p_request;
  -- The two people first, then the request.
  if v_writer is null or public.lock_friend_pair(p_user, v_writer) <> 2 then return 'invalid'; end if;
  perform 1 from public.prayer_requests r where r.id = p_request for no key update;
  if not public.prayer_request_shown(p_user, p_request) then return 'invalid'; end if;
  insert into public.friend_reports as x (reporter_id, reported_user_id, request_id, reason)
    values (p_user, v_writer, p_request, p_reason)
    on conflict (request_id, reporter_id) where request_id is not null do update
      set reason = excluded.reason, created_at = now()
      where x.reason = 'worried' and excluded.reason <> 'worried'
    returning x.id into v_id;
  if v_id is null then return 'already'; end if;
  if p_reason <> 'worried' then
    select array_agg(distinct x.reporter_id) into v_voices
      from public.friend_reports x join public.users_profile u on u.id = x.reporter_id
     where x.request_id = p_request and x.reason <> 'worried' and x.overturned_at is null
       and u.created_at <= now() - interval '7 days';
    if coalesce(array_length(v_voices, 1), 0) >= 2 then
      update public.prayer_requests set hidden_at = now() where id = p_request;
      v_said := public.strike_friend(v_writer, v_voices);
      if v_said <> 'barred' then v_said := 'removed'; end if;
    end if;
  end if;
  update public.friend_reports set resolution = v_said where id = v_id;
  return v_said;
end
$$;

-- 10. What the Friends view shows of prayers, in one read, each list newest first (by the later of shared and answered) and 50 at most.
--    `asked`: what friends ask of this person, with the last day they prayed, and never who else was asked or who prayed. `mine`: their own
--    requests, whether friends still see each, with how many friends it is shared now, and which friends prayed, the latest first.
create or replace function public.friend_prayers(p_user text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'asked', coalesce((
      select jsonb_agg(to_jsonb(t) order by greatest(t."sharedAt", t."answeredAt") desc, t."requestId")
        from (select r.id as "requestId", r.user_id as "userId", r.words, r.created_at as "sharedAt",
                     (select max(y.day) from public.prayer_responses y
                       where y.request_id = r.id and y.user_id = p_user) as "prayedOn",
                     r.answered_at as "answeredAt", r.answer_line as "answerLine"
                from public.prayer_request_friends a
                join public.prayer_requests r on r.id = a.request_id
               where a.friend_id = p_user
                 -- Nothing older is ever shown: said here as well, so a long history is not asked about row by row.
                 and greatest(r.created_at, r.answered_at) > now() - interval '30 days'
                 and public.prayer_request_shown(p_user, r.id)
               order by greatest(r.created_at, r.answered_at) desc, r.id
               limit 50) t), '[]'::jsonb),
    'mine', coalesce((
      select jsonb_agg(to_jsonb(t) order by greatest(t."sharedAt", t."answeredAt") desc, t."requestId")
        from (select r.id as "requestId", r.words, r.created_at as "sharedAt",
                     coalesce(r.created_at > now() - interval '30 days'
                              or (r.answered_at > now() - interval '30 days' and p.ids is not null), false) as "shown",
                     s.n as "sharedWith", coalesce(p.ids, '[]'::jsonb) as "prayed",
                     r.answered_at as "answeredAt", r.answer_line as "answerLine"
                from public.prayer_requests r
               cross join lateral (
                 select count(*)::integer as n
                   from public.prayer_request_friends a
                   join public.friendships f on f.user_low = least(p_user collate "C", a.friend_id collate "C")
                                            and f.user_high = greatest(p_user collate "C", a.friend_id collate "C")
                  where a.request_id = r.id) s
               cross join lateral (
                 select jsonb_agg(w.user_id order by w.at desc, w.user_id) as ids
                   from (select y.user_id, max(y.prayed_at) as at
                           from public.prayer_responses y
                           join public.friendships f on f.user_low = least(p_user collate "C", y.user_id collate "C")
                                                    and f.user_high = greatest(p_user collate "C", y.user_id collate "C")
                          where y.request_id = r.id
                          group by y.user_id) w) p
               where r.user_id = p_user and r.hidden_at is null
               order by greatest(r.created_at, r.answered_at) desc, r.id
               limit 50) t), '[]'::jsonb))
$$;

-- 11. Who may do what: the server alone. Auto-expose is off, so every grant is explicit.
alter table public.prayer_requests enable row level security;
alter table public.prayer_request_friends enable row level security;
alter table public.prayer_responses enable row level security;
revoke all on public.prayer_requests, public.prayer_request_friends, public.prayer_responses from public, anon, authenticated;
grant select, insert, update, delete
  on public.prayer_requests, public.prayer_request_friends, public.prayer_responses to service_role;

revoke all on function public.prayer_request_shown(text, uuid) from public, anon, authenticated;
grant execute on function public.prayer_request_shown(text, uuid) to service_role;
revoke all on function public.prayer_request_audience(uuid, boolean) from public, anon, authenticated;
grant execute on function public.prayer_request_audience(uuid, boolean) to service_role;
revoke all on function public.share_prayer_request(text, uuid, text, text[]) from public, anon, authenticated;
grant execute on function public.share_prayer_request(text, uuid, text, text[]) to service_role;
revoke all on function public.pray_for_request(text, uuid, date) from public, anon, authenticated;
grant execute on function public.pray_for_request(text, uuid, date) to service_role;
revoke all on function public.report_prayer_request(text, uuid, text) from public, anon, authenticated;
grant execute on function public.report_prayer_request(text, uuid, text) to service_role;
revoke all on function public.friend_prayers(text) from public, anon, authenticated;
grant execute on function public.friend_prayers(text) to service_role;

notify pgrst, 'reload schema';
