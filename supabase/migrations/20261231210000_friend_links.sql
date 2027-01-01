-- 2026-12-31 (the lead): an invitation to friends is accepted once.
--
-- "Share my link" used to send the person's own code, which never ends and which anybody may hold, so the person who shared it had to
-- say yes again. Now each share makes a link of its own. Sending it is the sender's yes: the first person who accepts it is their
-- friend at once, and the link is used up. A link nobody accepted ends after 30 days.
--
--   friend_links   one row a link: whose it is, its code (the shape of every code), when it was made, and who accepted it. The row
--                  stays until its 30 days are over, so the person who accepted can open the link again and read that the two are
--                  friends; for anyone else a used link is a code nobody has.
--
-- The person's own code (friend_profiles.code), typed in the app, still asks and is still answered, as is "People you may know".
--
-- What ends a link early: "Make a new code" (the friends function deletes the unused ones), leaving Friends and a bar (the row in
-- friend_profiles goes, and its links with it), and reports that close the person's way to new friends (the trigger below).
--
-- It is the server's alone, as every table of friends is. It is safe to run again, and it deletes no data. Run it after
-- 20261230120000_group_days.sql and before friends is deployed, which reads what it adds.

-- 1. The links.
create table if not exists public.friend_links (
  code       text        primary key,
  user_id    text        not null references public.friend_profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  used_by    text        references public.friend_profiles (user_id) on delete cascade,
  constraint friend_links_code_check check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$'),
  constraint friend_links_not_self_check check (used_by <> user_id)
);
create index if not exists friend_links_user_idx on public.friend_links (user_id, created_at);
create index if not exists friend_links_used_idx on public.friend_links (used_by);
create index if not exists friend_links_created_idx on public.friend_links (created_at);

-- 2. A new link, with the code the function drew. 'no_profile': the person is not in Friends. 'closed': reports closed their way to new
--    friends. 'full': they have 150 friends. 'limit': 20 links in 24 hours. 'code_taken': another code is drawn. 'made'. Every link
--    past its 30 days, whoever made it, goes here.
create or replace function public.make_friend_link(p_user text, p_code text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_closed timestamptz;
begin
  if p_user is null or p_code is null then
    raise exception 'a person and a code are required' using errcode = '22023';
  end if;
  select u.friends_closed_at into v_closed from public.users_profile u where u.id = p_user for no key update;
  if not exists (select 1 from public.friend_profiles f where f.user_id = p_user) then
    return 'no_profile';
  end if;
  if v_closed is not null then return 'closed'; end if;
  if public.friend_count(p_user) >= 150 then
    return 'full';
  end if;
  delete from public.friend_links l where l.created_at <= now() - interval '30 days';
  if (select count(*) from public.friend_links l
       where l.user_id = p_user and l.created_at > now() - interval '24 hours') >= 20 then
    return 'limit';
  end if;
  if exists (select 1 from public.friend_profiles f where f.code = p_code) then return 'code_taken'; end if;
  insert into public.friend_links (code, user_id) values (p_code, p_user) on conflict (code) do nothing;
  if not found then return 'code_taken'; end if;
  return 'made';
end
$$;

-- 3. Asking, as 20261224210000_friends.sql writes it, with one way more: the code of a link. An unused link makes the two friends at once
--    ('made'), and its sender is the one who asked, so the notification and the bell tell them. A link that was used, or is past its 30
--    days, is a code nobody has ('invalid'), unless the two are friends already ('friends').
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
    select l.user_id into v_to from public.friend_links l where l.code = p_code and l.created_at > now() - interval '30 days';
    if v_to is null then
      select f.user_id into v_to from public.friend_profiles f where f.code = p_code;
    end if;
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
  -- A link nobody has accepted yet, or the other asked first (also when this person had said "Not now"): both have said yes. Two people
  -- who accept one link at once wait for each other at its sender's row (lock_friend_pair), so the second finds it used.
  if exists (select 1 from public.friend_links l
              where l.code = p_code and l.user_id = v_to and l.used_by is null and l.created_at > now() - interval '30 days')
     or exists (select 1 from public.friend_requests r
                 where r.from_id = v_to and r.to_id = p_user and r.created_at > now() - interval '30 days') then
    if public.friend_count(p_user) >= 150 or public.friend_count(v_to) >= 150 then return 'full'; end if;
    update public.friend_links set used_by = p_user where code = p_code and user_id = v_to and used_by is null;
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

-- 4. Reports that close a person's way to new friends end the links they had sent, whichever function closed it.
create or replace function public.friend_links_close()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.friend_links where user_id = new.id and used_by is null;
  return null;
end
$$;

drop trigger if exists friend_links_close on public.users_profile;
create trigger friend_links_close
  after update of friends_closed_at on public.users_profile
  for each row when (old.friends_closed_at is null and new.friends_closed_at is not null)
  execute function public.friend_links_close();

-- 5. Who may do what: the server alone.
alter table public.friend_links enable row level security;
revoke all on public.friend_links from public, anon, authenticated;
grant select, insert, update, delete on public.friend_links to service_role;

revoke all on function public.make_friend_link(text, text) from public, anon, authenticated;
grant execute on function public.make_friend_link(text, text) to service_role;
revoke all on function public.ask_friend(text, text, text) from public, anon, authenticated;
grant execute on function public.ask_friend(text, text, text) to service_role;
revoke all on function public.friend_links_close() from public, anon, authenticated;

notify pgrst, 'reload schema';
