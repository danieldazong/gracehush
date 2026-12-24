-- 2026-12-24 (prompt 50c, release 1.7): a leader may read each post before the group does.
--
-- A choice of the leader's, off to begin with ("Approve posts first"). While it is on, what a member writes in the group waits
-- for the leader's answer, once GraceHush's own checks have passed it (group-post: the safety screening, the links rule, the
-- day's limit, the kindness check). A heavy or refused post never reaches this table, so the leader never learns of one.
--
--   reading_groups                gains approve_posts, the switch. It goes off again whenever the lead passes on, by a hand-over or
--                                 because the leader left: otherwise posts would wait for someone who never chose this.
--   reading_group_waiting_posts   new: the posts and replies that wait. A post is here or in reading_group_posts, never in both, so
--                                 no thread, heart, count or place in Find ever holds one that waits. A declined one stays for its
--                                 writer alone (declined_at), and one nobody answered in 7 days is its writer's alone too: both
--                                 stay until the writer deletes them, leaves the group or deletes their account.
--   answer_waiting_post           the leader's answer, in one transaction: 'approved' (the post joins its day under the same id, with
--                                 the time of the approval), 'declined', or 'gone' when there is nothing to answer.
--
-- Who may read a post that waits: its writer, always; the group's leader, while it is not declined and not older than 7 days,
-- unless the two blocked each other. Every write is the server's (group-post, reading-group).
--
-- It is safe to run again, and it deletes no data. Run it after 20261224120000_bible_marks.sql and before group-post,
-- reading-group, export-data and delete-account are deployed: all four read what it adds.

-- 1. The switch. Members read it through the table's grant, as they read the group's name; only the server writes it.
alter table public.reading_groups add column if not exists approve_posts boolean not null default false;

-- 2. The posts that wait: the same fields and checks as a post, and when the leader declined it.
create table if not exists public.reading_group_waiting_posts (
  id          uuid        primary key default gen_random_uuid(),
  group_id    uuid        not null references public.reading_groups (id) on delete cascade,
  user_id     text        not null references public.users_profile (id) on delete cascade,
  day         integer     not null,
  parent_id   uuid        references public.reading_group_posts (id) on delete cascade,
  body        text        not null,
  created_at  timestamptz not null default now(),
  declined_at timestamptz,
  constraint reading_group_waiting_posts_day_check check (day between 1 and 1460),
  constraint reading_group_waiting_posts_body_check check (char_length(body) between 1 and 1000)
);

create index if not exists reading_group_waiting_posts_group_idx
  on public.reading_group_waiting_posts (group_id, created_at);
create index if not exists reading_group_waiting_posts_user_idx
  on public.reading_group_waiting_posts (user_id, created_at);
create index if not exists reading_group_waiting_posts_parent_idx
  on public.reading_group_waiting_posts (parent_id) where parent_id is not null;

-- A reply waits under the rule every reply keeps: it answers a post of the same group and day that is not itself a reply.
drop trigger if exists reading_group_waiting_posts_reply_check on public.reading_group_waiting_posts;
create trigger reading_group_waiting_posts_reply_check
  before insert on public.reading_group_waiting_posts
  for each row execute function public.reading_group_posts_reply_check();

-- 3. A member who leaves, is removed or is barred takes the posts that wait with them (all three set left_at).
create or replace function public.reading_group_waiting_posts_leave()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.reading_group_waiting_posts where group_id = new.group_id and user_id = new.user_id;
  return null;
end
$$;

revoke all on function public.reading_group_waiting_posts_leave() from public, anon, authenticated;

drop trigger if exists reading_group_waiting_posts_leave on public.reading_group_members;
create trigger reading_group_waiting_posts_leave
  after update of left_at on public.reading_group_members
  for each row when (old.left_at is null and new.left_at is not null)
  execute function public.reading_group_waiting_posts_leave();

-- 4. A new leader decides anew. What already waits stays, for the new leader to answer.
create or replace function public.reading_groups_new_leader()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.approve_posts := false;
  return new;
end
$$;

revoke all on function public.reading_groups_new_leader() from public, anon, authenticated;

drop trigger if exists reading_groups_new_leader on public.reading_groups;
create trigger reading_groups_new_leader
  before update of leader_id on public.reading_groups
  for each row when (old.leader_id is distinct from new.leader_id)
  execute function public.reading_groups_new_leader();

-- 5. The leader's answer. The group's row is locked first, as every function of the groups locks it, so two answers, or an answer
--    and a member who leaves at the same moment, come one after the other and never wait for each other. 'gone': no such post
--    waits, it was declined, its 7 days are over, this person does not lead its group, or the two blocked each other.
create or replace function public.answer_waiting_post(p_leader text, p_post uuid, p_approve boolean)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_group uuid;
  w public.reading_group_waiting_posts%rowtype;
begin
  if p_leader is null or p_post is null or p_approve is null then
    raise exception 'leader, post and answer are required' using errcode = '22023';
  end if;
  select q.group_id into v_group from public.reading_group_waiting_posts q where q.id = p_post;
  if not found then return 'gone'; end if;
  perform 1 from public.reading_groups g where g.id = v_group and g.leader_id = p_leader for update;
  if not found then return 'gone'; end if;
  select q.* into w from public.reading_group_waiting_posts q where q.id = p_post for update;
  if not found or w.declined_at is not null or w.created_at <= now() - interval '7 days'
     or exists (select 1 from public.user_blocks b
                 where (b.blocker_id = p_leader and b.blocked_id = w.user_id)
                    or (b.blocker_id = w.user_id and b.blocked_id = p_leader)) then
    return 'gone';
  end if;
  if not p_approve then
    update public.reading_group_waiting_posts set declined_at = now() where id = p_post;
    return 'declined';
  end if;
  -- The time is the approval's (the column's own default), so the post is the day's newest and nobody misses it.
  insert into public.reading_group_posts (id, group_id, user_id, day, parent_id, body)
    values (w.id, w.group_id, w.user_id, w.day, w.parent_id, w.body);
  delete from public.reading_group_waiting_posts where id = p_post;
  return 'approved';
end
$$;

revoke all on function public.answer_waiting_post(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.answer_waiting_post(text, uuid, boolean) to service_role;

-- 6. Who may do what. Auto-expose is off, so every grant is explicit.
alter table public.reading_group_waiting_posts enable row level security;

revoke all on public.reading_group_waiting_posts from public, anon, authenticated;
grant select on public.reading_group_waiting_posts to authenticated;
grant select, insert, update, delete on public.reading_group_waiting_posts to service_role;

drop policy if exists reading_group_waiting_posts_select on public.reading_group_waiting_posts;
create policy reading_group_waiting_posts_select on public.reading_group_waiting_posts
  for select to authenticated
  using (
    user_id = (select public.requesting_user_id())
    or (declined_at is null
        and created_at > now() - interval '7 days'
        and exists (select 1 from public.reading_groups g
                     where g.id = group_id and g.leader_id = (select public.requesting_user_id()))
        and not private.blocked_either_way(user_id)));

notify pgrst, 'reload schema';
