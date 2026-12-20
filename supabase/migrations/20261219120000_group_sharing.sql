-- 2026-12-19 (prompt 48, release 1.5, with 47): group notifications and sharing your reading.
--
-- A member chooses, per group, what the group sees of their reading and whether the group may notify them; members who welcome
-- it can be encouraged with one of three fixed lines; and a reply to your post, or encouragement sent to you, reaches your phone
-- as a push notification through Expo's push service. Two new tables and six new columns:
--   reading_group_members  share_finished_days, share_progress and welcome_encouragement (the three sharing switches),
--                          notifications_on (this group's notifications), and the two facts the phone sends: finished_on (the
--                          phone's own date when that day's reading of the plan was complete) and days_read (how many days of
--                          the plan are read, the number on the plan's page). A fact is kept only while its switch is on.
--   group_encouragements   who encouraged whom in which group, with which of the three lines, and when.
--   push_tokens            server only: an Expo push token per phone, the account it belongs to, and the last ticket of a send.
--
-- The three sharing switches start on for a person who creates or joins a group from now on; the member rows already there
-- (development only: 47 and 48 reach production in the same build) start with them off. Notifications start on for everyone.
-- The app reads, under row level security, a member's welcome_encouragement and two facts as it reads their name; a member's
-- switches are read through the reading-group function (its `sharing` action), so whether someone turned a group's
-- notifications off is never readable by others. The app reads the encouragements it sent or received in a group it is a
-- current member of, with no block either way. Every write is the functions' (service_role): the switches and the facts through
-- reading-group, an encouragement through send_group_encouragement, a token through register-push.
--
-- It is safe to run again, and it deletes no data. Run it after 20261218120000_reading_groups.sql, before register-push and the
-- new reading-group, group-post and export-data are deployed.

-- 1. A member's choices and the two facts. The three sharing switches are added with the default false, so the rows already
--    there start off; then their default becomes true for new rows.
alter table public.reading_group_members add column if not exists share_finished_days boolean not null default false;
alter table public.reading_group_members add column if not exists share_progress boolean not null default false;
alter table public.reading_group_members add column if not exists welcome_encouragement boolean not null default false;
alter table public.reading_group_members alter column share_finished_days set default true;
alter table public.reading_group_members alter column share_progress set default true;
alter table public.reading_group_members alter column welcome_encouragement set default true;
alter table public.reading_group_members add column if not exists notifications_on boolean not null default true;
alter table public.reading_group_members add column if not exists finished_on date;
alter table public.reading_group_members add column if not exists days_read integer;

-- A fact is refused while its switch is off; the longest plan has 1,460 days.
alter table public.reading_group_members drop constraint if exists reading_group_members_finished_on_check;
alter table public.reading_group_members add constraint reading_group_members_finished_on_check
  check (share_finished_days or finished_on is null);
alter table public.reading_group_members drop constraint if exists reading_group_members_days_read_check;
alter table public.reading_group_members add constraint reading_group_members_days_read_check
  check ((share_progress or days_read is null) and (days_read is null or days_read between 0 and 1460));

-- A member who leaves or is removed keeps no fact. Every way out sets left_at (leave_reading_group serves leaving, removal,
-- release and the bar), and this trigger clears both facts in that same write.
create or replace function public.reading_group_members_former_facts()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.left_at is not null then
    new.finished_on := null;
    new.days_read := null;
  end if;
  return new;
end
$$;

revoke all on function public.reading_group_members_former_facts() from public, anon, authenticated;

drop trigger if exists reading_group_members_former_facts on public.reading_group_members;
create trigger reading_group_members_former_facts
  before insert or update on public.reading_group_members
  for each row execute function public.reading_group_members_former_facts();

-- 2. Encouragement: one of three fixed lines, from one current member to another.
create table if not exists public.group_encouragements (
  id           uuid        primary key default gen_random_uuid(),
  group_id     uuid        not null references public.reading_groups (id) on delete cascade,
  sender_id    text        not null references public.users_profile (id) on delete cascade,
  recipient_id text        not null references public.users_profile (id) on delete cascade,
  line         text        not null,
  sent_at      timestamptz not null default now(),
  constraint group_encouragements_line_check check (line in ('keep_going', 'praying', 'together')),
  constraint group_encouragements_not_self check (sender_id <> recipient_id)
);

-- The 24-hour check (one sender to one receiver in a group) and the receiver's read.
create index if not exists group_encouragements_pair_idx
  on public.group_encouragements (group_id, sender_id, recipient_id, sent_at);
create index if not exists group_encouragements_recipient_idx on public.group_encouragements (recipient_id, sent_at);

-- send_group_encouragement: the only way an encouragement is written. It locks the sender's membership row, so two sends at
-- once are counted one after the other, and answers one word: sent, already (one in the last 24 hours, a rolling window),
-- not_welcome (the receiver does not welcome it), not_member (the sender is not a current member), no_recipient (the receiver
-- is not a current member, or is the sender) or blocked (either one blocked the other).
create or replace function public.send_group_encouragement(p_sender text, p_group uuid, p_recipient text, p_line text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_sender is null or p_group is null or p_recipient is null then
    raise exception 'sender, group and recipient are required' using errcode = '22023';
  end if;
  if p_line is null or p_line not in ('keep_going', 'praying', 'together') then
    raise exception 'unknown line' using errcode = '22023';
  end if;
  perform 1 from public.reading_group_members m
    where m.group_id = p_group and m.user_id = p_sender and m.left_at is null
    for update;
  if not found then return 'not_member'; end if;
  if p_recipient = p_sender then return 'no_recipient'; end if;
  if not exists (select 1 from public.reading_group_members m
                 where m.group_id = p_group and m.user_id = p_recipient and m.left_at is null) then
    return 'no_recipient';
  end if;
  if exists (select 1 from public.user_blocks b
             where (b.blocker_id = p_sender and b.blocked_id = p_recipient)
                or (b.blocker_id = p_recipient and b.blocked_id = p_sender)) then
    return 'blocked';
  end if;
  if not exists (select 1 from public.reading_group_members m
                 where m.group_id = p_group and m.user_id = p_recipient and m.welcome_encouragement) then
    return 'not_welcome';
  end if;
  if exists (select 1 from public.group_encouragements e
             where e.group_id = p_group and e.sender_id = p_sender and e.recipient_id = p_recipient
               and e.sent_at > now() - interval '24 hours') then
    return 'already';
  end if;
  insert into public.group_encouragements (group_id, sender_id, recipient_id, line)
    values (p_group, p_sender, p_recipient, p_line);
  return 'sent';
end
$$;

revoke all on function public.send_group_encouragement(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.send_group_encouragement(text, uuid, text, text) to service_role;

-- 3. Push tokens, the server's alone: one row per phone (the token is the key, so a token another account registered moves to
--    the account registering it), at most five per account (register-push keeps the newest), and the last ticket of a send, so
--    the next send reads its receipt first.
create table if not exists public.push_tokens (
  token          text        primary key,
  user_id        text        not null references public.users_profile (id) on delete cascade,
  platform       text        not null default 'ios',
  updated_at     timestamptz not null default now(),
  last_ticket_id text,
  last_ticket_at timestamptz,
  constraint push_tokens_token_check
    check (char_length(token) <= 200 and token ~ '^Expo(nent)?PushToken\[[^[:space:]]+\]$'),
  constraint push_tokens_platform_check check (platform = 'ios'),
  constraint push_tokens_ticket_check check ((last_ticket_id is null) = (last_ticket_at is null))
);

create index if not exists push_tokens_user_idx on public.push_tokens (user_id, updated_at);

-- 4. Who may do what. Auto-expose is off, so every grant is explicit; everything is revoked first.
alter table public.group_encouragements enable row level security;
alter table public.push_tokens enable row level security;

revoke all on public.group_encouragements, public.push_tokens from public, anon, authenticated;
grant select (id, group_id, sender_id, recipient_id, line, sent_at) on public.group_encouragements to authenticated;
grant select, insert, update, delete on public.group_encouragements, public.push_tokens to service_role;

-- A member's welcome and two facts are read as their name is (the members policy of 47 decides which rows); the switches are not.
grant select (welcome_encouragement, finished_on, days_read) on public.reading_group_members to authenticated;

drop policy if exists group_encouragements_select_own on public.group_encouragements;
create policy group_encouragements_select_own on public.group_encouragements
  for select to authenticated
  using (
    private.is_group_member(group_id)
    and ((sender_id = (select public.requesting_user_id()) and not private.blocked_either_way(recipient_id))
      or (recipient_id = (select public.requesting_user_id()) and not private.blocked_either_way(sender_id))));

notify pgrst, 'reload schema';
