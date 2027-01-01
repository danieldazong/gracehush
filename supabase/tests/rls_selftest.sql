-- Gracehush v1 schema self-test (step 18). Run it AFTER supabase/migrations/20261022120100_gracehush_v1_schema.sql, in the
-- same SQL editor (or offline with supabase/tests/run-in-pglite.mjs).
--
-- It pretends to be three signed-in users, a signed-out visitor and the server (service_role). For every rule it tries
-- what must work and what must be refused, and it undoes each attempt, so nothing is left behind except its own test
-- fixtures, which it deletes at the end. Every row of the result must say passed = true.
-- It is safe to run again, also when the tables hold real accounts: it touches only ids that start with "selftest_".
--
-- Step 33: checks 60 to 62 write Realtime messages (and roll them back). Supabase makes the day's message table when a client
-- connects to Realtime, so on a day no client has connected yet they cannot run: they say passed = null (skipped), with the
-- reason in their name. Run the file again once the app has connected that day, and nothing is skipped. The test rows the file
-- makes and deletes fire the broadcast triggers too: their messages go to self-test topics that no account can join, and the
-- file deletes them at the end where the editor's role may (a hosted project keeps them until it drops the day's table).
--
-- 2026-11-08 (heavy moments, supabase/migrations/20261108120000_heavy_moments.sql): a crisis entry is a whole reflection since
-- process-entry gen-v2.4, so checks 21, 22, 31, 44, 64 and 65 now prove that the database lets it be one, and check 67 that the
-- server can save one whole and that the old rules are gone. Run it after that migration.
--
-- 2026-11-08 (step 37, supabase/migrations/20261108130000_affirmation_verses.sql): checks 68 and 69 prove an affirmation's verse
-- columns. Run it after that migration.
--
-- 2026-11-09 (more affirmations, supabase/migrations/20261109120000_more_affirmations.sql): check 29 also proves that an
-- affirmation without a slot is accepted, and checks 70 to 73 prove the position column, the slot move and who may call it. Run it
-- after that migration.
--
-- 2026-11-11 (step 38, supabase/migrations/20261111120000_scholar_conversations.sql): checks 74 to 85 prove Scholar's four tables,
-- their policies and grants, their cascades and the server's two counters. Run it after that migration.
--
-- 2026-11-11 (supabase/migrations/20261111130000_help_lines.sql): checks 86 to 88 prove a heavy moment's help line and the column
-- that closes Scholar for an account under 18. Run it after that migration.
--
-- 2026-11-13 (step 39, supabase/migrations/20261113120000_scholar_voice.sql): checks 89 to 92 prove the server-only record of
-- live talks: its rules, that no app role can touch it, that it goes with the account and that it outlives its conversation. Run
-- it after that migration.
--
-- 2026-11-20 (supabase/migrations/20261120120000_scholar_free_conversation.sql): checks 97 to 100 prove the record of the free
-- conversation with Scholar: the server's two functions and who may call them, one conversation per account, the app reading only
-- its own row, and that the record goes with the account and outlives its conversation. Run it after that migration.
--
-- 2026-12-16 (prompt 42, supabase/migrations/20261216120000_prayers_of_their_own.sql): checks 101 to 104 prove a prayer of the
-- person's own: the status 'prayer' and the shape of its row, that the app can answer a saved prayer and never untrack it, that
-- only the server writes its day, status, words and name, and the index of the daily ceiling. Run it after that migration.
--
-- 2026-12-17 (prompt 45, supabase/migrations/20261217130000_reading_plans.sql): checks 106 to 115 prove the reading plans: the
-- catalog only the server reads, a person's journeys and ticks under row level security (their own alone, another's invisible
-- and a tick on another's journey refused), an unknown plan refused, the same plan twice refused while it runs and accepted once
-- finished, a fourth unfinished journey refused for the app and the server, the app writing only the columns it is granted,
-- a visitor touching nothing, the private bucket of plan files with no storage policy, the cascade from the account, and every
-- policy naming the person. Run it after that migration.
--
-- 2026-12-17 (prompt 46, supabase/migrations/20261217150000_bible_audio.sql): check 116 proves the spoken readings' bucket:
-- private, WAV and MP3 up to 25 MB, with no storage policy naming it (only the server writes and reads it, and the app is handed
-- a short-lived link). Run it after that migration.
--
-- 2026-12-18 (prompt 47, supabase/migrations/20261218120000_reading_groups.sql): checks 117 to 138 prove the reading groups: a
-- person outside a group sees nothing of it; a member sees their group, its members (former ones too, for their names) and its
-- posts and hearts; a block hides each one's posts, hearts and member row from the other and only the blocker reads it; a
-- reported post is hidden from its reporter alone and a hidden post from everyone; hearts on posts a member can see; the app
-- writing no group, member, post, report or block and reading no report; only the server writing a person's name in groups,
-- their bar and a journey's group; the app's group journey (Decision 21) only with the right group, plan and year one; visitors
-- touching nothing; only the server running the group functions; replies one level deep; the server's functions (create,
-- join, leave, release, bar) with every answer they give; the cascade from the account; the policies' shape; the private
-- checks; and the columns' own rules. Every group fixture is made in a rolled-back setup (a group's leader cannot be deleted
-- before the group is handed on). Run it after that migration.
--
-- 2026-12-19 (prompt 48, supabase/migrations/20261219120000_group_sharing.sql): checks 139 to 148 prove sharing and
-- encouragement: a fact refused while its switch is off; a member's welcome and two facts read by their group, and their
-- switches by the server alone; a member who leaves or is removed keeping no fact; an encouragement read only by its sender
-- and its receiver while both are in the group with no block either way; only the server writing an encouragement or touching
-- a push token; every answer of send_group_encouragement; the cascade from the account; the policies' and the functions'
-- shape; the columns' own rules; and a new member's switches on. That the members already there start with sharing off is
-- proven by run-in-pglite.mjs (a member made before the migration). Run it after that migration.
--
-- 2026-12-20 (prompt 50, supabase/migrations/20261220120000_discoverable_groups.sql): checks 149 to 165 prove the groups
-- anyone can find: the requests to join the server's alone; an upheld report recorded by the server alone; a group's listing
-- (private means invitation only, a description only on a discoverable group) read by its members alone; the 50 and the 200;
-- a welcome, a welcome the person cannot take, a decline, and the door's words in their order (membership first); the last
-- post kept by a trigger; a report about a group itself (never worried, one open per reporter); a listing made private; every
-- answer of the ask; Find's rules, exclusions, order, search and pages; the functions' privileges and shape; and the
-- requests' own rules and cascades. Since this step a report naming neither a post nor a member is about the group, so check
-- 138's malformed report of that shape is a worried one. Run it after that migration.
--
-- 2026-12-20 (prompt 50b, supabase/migrations/20261220180000_report_actions.sql): the database answers every report at once.
-- Checks 166 to 173 prove report_in_group: a post hidden at the second reporter whose account is a week old (a younger account
-- and a worried report never count), a member removed and a leader struck at the second, a group delisted at the third (private
-- for good, its waiting requests lapsed), the strikes (the first stamps the group, a second in another group bars when two of
-- its reporters reported nothing in the first, never on the same people's reports, and a second in the same group changes
-- nothing), the reports' resolution and its time set together, one report per reporter and target for
-- good, the cascades, and that only the server runs it; check 173 that a report overturned on appeal (supabase/moderation.sql)
-- stays on record and counts no more. Checks 121, 156, 158, 160 and 162 changed with it: the door and Find leave out a delisted
-- group and a group the person reported themselves, and no open report closes anything any more. Run it after that migration.
--
-- 2026-12-21 (prompt 43b, supabase/migrations/20261221120000_bible_translations.sql): checks 174 to 178 prove the Bible in four
-- translations: the person writes their own translation and no other row's, a code outside the four is refused on all three
-- columns, all three start in the BSB, only the server writes the translation a passage and a verse were made in, and the text's
-- bucket is private, JSON up to 1 MiB, with no storage policy and nothing an app role may read or write. Run it after that
-- migration.
--
-- 2026-12-23 (prompt 54, supabase/migrations/20261223180000_short_plans.sql): checks 179 to 183 prove the short plans and the
-- plans saved for later: a short plan is 3 to 40 days with the span of days and a calendar plan keeps its five day counts; a
-- short plan starts and is ticked like any other, and no group is ever made on one or moved to one,
-- while an unknown plan stays the foreign key's to refuse; a person saves a plan once, sees and takes off their own alone; the
-- app writes the plan of a saved plan and nothing else; and saved plans go with the account. Check 106 counts 49 plans since.
-- Run it after that migration.
--
-- 2026-12-24 (prompt 52, supabase/migrations/20261224120000_bible_marks.sql): checks 184 to 188 prove highlights and saved
-- verses: a mark is made and changed by the one upsert the app sends, its color alone, its save alone or both, and the last
-- state is the one kept; a mark with neither, a color outside the four and a place no Bible has are refused; another account
-- sees, changes and deletes nothing of it, and marks the same verse for itself; the app never writes whose a mark is, and
-- neither a visitor nor a session with no claims touches one; the server reads and deletes marks, they go with the account,
-- and no app role may do more than the migration grants. Run it after that migration.
--
-- 2026-12-24 (prompt 50c, supabase/migrations/20261224180000_group_post_approval.sql): checks 189 to 196 prove that a leader may
-- read posts before the group: the switch is off to begin with, the server's alone to turn, and off again with a new leader; a
-- post that waits is read by its writer and the leader alone and is in no thread; declined, 7 days old or between two people who
-- blocked each other it is its writer's alone; only the server writes or answers one, under a post's own checks; a yes makes it
-- the day's newest post under its own id, and nothing is answered twice; nobody but the group's leader of the moment answers; a
-- member who leaves, is removed or is barred takes theirs with them, and a deleted post the replies that wait for it; and they go
-- with the account and with the group. Run it after that migration.
--
-- 2026-12-24 (prompt 55, supabase/migrations/20261224210000_friends.sql): checks 197 to 214 prove friends: the four tables and
-- their functions are the server's alone, and a person reads whether they are closed to new friends and never writes it; a code
-- asks once, a yes makes one friendship in both lists, two who ask each other are friends at once, and "Not now" is never told; a
-- request ends after 30 days; only a member of a group both are in now is asked without a code, and one who is not in Friends yet
-- learns only that someone waits; a block or a bar, whichever path made it, ends everything between the two and is never told;
-- 20 requests and 150 friends; a report ends the reporter's friendship and blocks, two week-old accounts close the way to new
-- friends, two others bar, the same two never do, and an overturned report counts no more; and everything goes with the account.
-- Run it after that migration.
--
-- 2026-12-25 (prompt 56, supabase/migrations/20261225120000_prayer_requests.sql): checks 215 to 229 prove that friends pray for each
-- other: the three tables and their functions are the server's alone; a request goes to every friend of that moment or to the chosen
-- ones, once, five in a day; it is seen while the two are friends, for 30 days, and its answer for 30 more by those who prayed; "I
-- prayed" is kept once for each of a friend's days and told once an hour; a friend never learns who else was asked or who prayed; a
-- worry hides nothing and counts for nothing, for or against anyone; two reports take a request away from everyone and are one action,
-- the same two never bar and two others do; a report about a request is no voice about the person, and outlives the request; and
-- everything goes with Friends and with the account. Run it after that migration.
--
-- 2026-12-25 (prompt 57, supabase/migrations/20261225180000_friend_shares.sql): checks 230 to 241 prove what friends share, and the bell:
-- the two tables and their functions are the server's alone; a verse or a plan goes to every friend and nobody else, as a place and never
-- as words; the same one again is the same share, back on top; three at a time, each for 30 days; a heart is the friend's own to give and
-- take back, and only the person who shared sees whose it is; a friend sees the newest 20 of their friends' and always their own; all of it
-- ends with the friendship; the bell has one line for each friend and kind, read from what is there, and goes when its cause goes; and
-- everything goes with Friends and with the account. Run it after that migration.
--
-- 2026-12-25 (prompt 59, supabase/migrations/20261225210000_bible_days.sql): checks 242 to 246 prove the days with the Bible: the one
-- request the app sends adds the dates that are not there and skips the ones that are, a first run's list too; a date up to one day
-- after UTC's is taken, none further ahead and none before December 2026, whatever time zone a request sets for itself; another
-- account sees none of a person's days and adds the same date for itself; the app never changes or takes away a day and never writes
-- whose it is, and neither a visitor nor a session with no claims touches one; and the table holds a person and a date alone, which
-- the server reads and deletes and which go with the account. Run it after that migration.
--
-- 2026-12-26 (supabase/migrations/20261226190000_short_plans_not_counted.sql): checks 247 and 248 prove that a short plan never counts
-- among the three plans at a time: it starts beside three whole-Bible plans and beside any number of short ones, takes nobody's place
-- in a group, and leaves the three as they were for the plans through the whole Bible. Check 179 also holds that a short plan is known
-- by its id. Run it after that migration.
--
-- 2026-12-30 (supabase/migrations/20261230120000_group_days.sql): a plan read with a group counts from the group's start. Check 249
-- proves a journey's day one: taken from the group by whoever inserts a journey with one, never there on a journey read alone,
-- and written by the server alone. Checks 125, 131, 132 and 133 changed with it: a group made from a journey begins on that
-- journey's day one, a journey read alone is linked whatever its day and takes the group's day one with the day of joining as
-- its own start, and a journey that leaves keeps its day one. That the journeys already read with a group get their group's
-- start is proven by run-in-pglite.mjs (journeys made before the migration). Run it after that migration.

drop table if exists pg_temp.rls_results;
create temp table rls_results (position integer, check_name text, passed boolean);

-- Runs one statement as a role, with the Clerk claims of a user, and always rolls it back (also the optional setup that
-- runs first, as the table owner). Answers 'ok:<rows touched>' or the SQLSTATE of the error: 42501 is "permission
-- denied" or "row-level security", 23514 a check or trigger refusal, 23505 a duplicate, 23503 a foreign key.
create or replace function pg_temp.try_as(who text, claims text, setup text, stmt text)
returns text
language plpgsql
as $$
declare
  n integer;
begin
  begin
    if setup is not null then
      execute setup;
    end if;
    execute format('set local role %I', who);
    perform set_config('request.jwt.claims', claims, true);
    execute stmt;
    get diagnostics n = row_count;
    raise exception 'rollback:%', n using errcode = 'P0001';
  exception when others then
    if sqlstate = 'P0001' and sqlerrm like 'rollback:%' then
      return 'ok:' || substr(sqlerrm, 10);
    end if;
    return sqlstate;
  end;
end
$$;

-- ---- Step 33: Realtime messages and the run of reflection days -------------------------------------------------------------

-- Whether a Realtime message can be written today: 'ok', or why not. It writes nothing.
create or replace function pg_temp.message_probe()
returns text
language plpgsql
as $$
begin
  begin
    insert into realtime.messages (id, topic, extension, event, payload, private)
      values (gen_random_uuid(), 'selftest:probe', 'broadcast', 'selftest', '{}'::jsonb, true);
    raise exception 'rollback' using errcode = 'P0001';
  exception when others then
    if sqlstate = 'P0001' and sqlerrm = 'rollback' then
      return 'ok';
    elsif sqlstate = '23514' then
      return 'no message table today, run it again once the app has connected';
    elsif sqlstate = '42501' then
      return 'this role may not write realtime.messages';
    end if;
    return 'no probe message could be written, ' || sqlstate;
  end;
end
$$;

-- Runs one statement as a role, with the Clerk claims of a user, and answers the Realtime messages it wrote to the self-test
-- topics, as JSON (topic, event, private flag, extension, the payload's keys and the payload), or the SQLSTATE of the error. It
-- always rolls back, so no message is ever sent.
create or replace function pg_temp.broadcasts_of(who text, claims text, stmt text)
returns text
language plpgsql
as $$
declare
  seen uuid[];
  made jsonb;
begin
  begin
    select coalesce(array_agg(m.id), '{}') into seen from realtime.messages m where m.topic like 'user:selftest\_%';
    execute format('set local role %I', who);
    perform set_config('request.jwt.claims', claims, true);
    execute stmt;
    reset role;
    select coalesce(jsonb_agg(jsonb_build_object(
             'topic', m.topic, 'event', m.event, 'private', m.private, 'extension', m.extension,
             'keys', (select jsonb_agg(k order by k) from jsonb_object_keys(m.payload) as k),
             'payload', m.payload)), '[]'::jsonb)
      into made
      from realtime.messages m
     where m.topic like 'user:selftest\_%' and not (m.id = any (seen));
    raise exception 'rollback:%', made using errcode = 'P0001';
  exception when others then
    if sqlstate = 'P0001' and sqlerrm like 'rollback:%' then
      return substr(sqlerrm, 10);
    end if;
    return sqlstate;
  end;
end
$$;

-- True when `outcome` (from broadcasts_of) is exactly one private broadcast message on that topic, with that event, exactly
-- those payload keys, and a payload that holds `expected`.
create or replace function pg_temp.one_message(outcome text, topic_name text, event_name text, keys jsonb, expected jsonb)
returns boolean
language plpgsql
as $$
declare
  made jsonb;
begin
  if outcome is null or left(outcome, 1) <> '[' then
    return false;
  end if;
  made := outcome::jsonb;
  return coalesce(
    jsonb_array_length(made) = 1
    and made -> 0 ->> 'topic' = topic_name
    and made -> 0 ->> 'event' = event_name
    and made -> 0 ->> 'extension' = 'broadcast'
    and (made -> 0 ->> 'private')::boolean
    and made -> 0 -> 'keys' = keys
    and made -> 0 -> 'payload' @> expected, false);
end
$$;

-- Realtime decides whether a user may join a private channel the way this does: it writes a broadcast and a presence message on
-- the channel's topic, then reads them back as the user, with realtime.topic set to that topic. Answers the extensions the role
-- could read ('broadcast', 'presence', both or none), or the SQLSTATE of the error. It always rolls back.
create or replace function pg_temp.reads_as(who text, claims text, topic_name text)
returns text
language plpgsql
as $$
declare
  b uuid := gen_random_uuid();
  p uuid := gen_random_uuid();
  seen text;
begin
  begin
    insert into realtime.messages (id, topic, extension, event, payload, private)
      values (b, topic_name, 'broadcast', 'selftest', '{}'::jsonb, true),
             (p, topic_name, 'presence', 'selftest', '{}'::jsonb, true);
    execute format('set local role %I', who);
    perform set_config('request.jwt.claims', claims, true);
    perform set_config('realtime.topic', topic_name, true);
    select coalesce(string_agg(m.extension, ',' order by m.extension), '') into seen
      from realtime.messages m where m.id in (b, p);
    raise exception 'rollback:%', seen using errcode = 'P0001';
  exception when others then
    if sqlstate = 'P0001' and sqlerrm like 'rollback:%' then
      return substr(sqlerrm, 10);
    end if;
    return sqlstate;
  end;
end
$$;

-- Runs the setup statements as the table owner, then one query as a role with a user's claims, and answers 'ok:<its value>'
-- or the SQLSTATE of the error. It always rolls back.
create or replace function pg_temp.value_as(who text, claims text, setup text[], query text)
returns text
language plpgsql
as $$
declare
  stmt text;
  v text;
begin
  begin
    foreach stmt in array coalesce(setup, '{}'::text[]) loop
      execute stmt;
    end loop;
    execute format('set local role %I', who);
    perform set_config('request.jwt.claims', claims, true);
    execute query into v;
    raise exception 'rollback:%', coalesce(v, 'null') using errcode = 'P0001';
  exception when others then
    if sqlstate = 'P0001' and sqlerrm like 'rollback:%' then
      return 'ok:' || substr(sqlerrm, 10);
    end if;
    return sqlstate;
  end;
end
$$;

-- Noon on a day, `days_ago` days before today in the zone.
create or replace function pg_temp.noon(tz text, days_ago integer)
returns timestamptz
language sql
stable
as $$
  select (((now() at time zone tz)::date - days_ago) + time '12:00') at time zone tz
$$;

-- Prompt 47: runs the setup statements as the table owner, then one call of a server function as service_role, then a query
-- as the owner (which sees every row), and answers '<the call's answer>|<the query's value>' ('null' for either when there is
-- none), or the SQLSTATE of the error. It always rolls back.
create or replace function pg_temp.call_then(setup text[], call text, query text)
returns text
language plpgsql
as $$
declare
  stmt text;
  answer text;
  v text;
begin
  begin
    foreach stmt in array coalesce(setup, '{}'::text[]) loop
      execute stmt;
    end loop;
    set local role service_role;
    perform set_config('request.jwt.claims', '{}', true);
    execute call into answer;
    reset role;
    execute query into v;
    raise exception 'rollback:%', coalesce(nullif(answer, ''), 'null') || '|' || coalesce(v, 'null') using errcode = 'P0001';
  exception when others then
    if sqlstate = 'P0001' and sqlerrm like 'rollback:%' then
      return substr(sqlerrm, 10);
    end if;
    return sqlstate;
  end;
end
$$;

do $$
declare
  claims_a constant text := '{"sub":"selftest_a","role":"authenticated"}';
  claims_n constant text := '{"sub":"selftest_new","role":"authenticated"}';
  no_claims constant text := '{}';
  stmt text;
  outcome text;
  all_ok boolean;
  n1 integer;
  n2 integer;
  moved boolean;
  cascade_ok boolean := false;
  record_ok boolean := false;
  -- Step 39.
  voice_cascade boolean := false;
  voice_outlives boolean := false;
  -- Step 33.
  claims_s constant text := '{"sub":"selftest_s","role":"authenticated"}';
  streak_zone constant text := 'Pacific/Kiritimati';
  streak constant text := $q$select public.reflection_streak_days('Pacific/Kiritimati')$q$;
  new_s constant text := $q$insert into public.users_profile (id) values ('selftest_s')$q$;
  entries_s constant text :=
    'insert into public.journal_entries (user_id, input_type, processing_status, is_crisis, devotional_script, created_at) values ';
  probe text;
  m1 text;
  m2 text;
  m3 text;
  static_ok boolean;
  live boolean;
  note text;
  -- Prompt 47: reading groups. Group one (traditional-order, from today) is led by a, with b and c (c joined before b); group
  -- two (the same plan) is d's alone. a and b each wrote a post in group one and hearted the other's; d wrote one in group two
  -- and hearted it. Nothing here is ever left behind: every setup is rolled back with its check.
  claims_b constant text := '{"sub":"selftest_b","role":"authenticated"}';
  claims_c constant text := '{"sub":"selftest_c","role":"authenticated"}';
  claims_d constant text := '{"sub":"selftest_d","role":"authenticated"}';
  groups_setup constant text := $q$
    insert into public.users_profile (id) values ('selftest_c'), ('selftest_d');
    insert into public.reading_groups (id, name, plan_id, starts_on, leader_id, invite_code) values
      ('9a000000-0000-4000-8000-000000000001', 'Group one', 'traditional-order', current_date, 'selftest_a', 'TESTAAA2'),
      ('9a000000-0000-4000-8000-000000000002', 'Group two', 'traditional-order', current_date, 'selftest_d', 'TESTBBB3');
    insert into public.reading_group_members (group_id, user_id, display_name, joined_at) values
      ('9a000000-0000-4000-8000-000000000001', 'selftest_a', 'A', now() - interval '3 days'),
      ('9a000000-0000-4000-8000-000000000001', 'selftest_b', 'B', now() - interval '1 day'),
      ('9a000000-0000-4000-8000-000000000001', 'selftest_c', 'C', now() - interval '2 days'),
      ('9a000000-0000-4000-8000-000000000002', 'selftest_d', 'D', now() - interval '1 day');
    insert into public.reading_group_posts (id, group_id, user_id, day, body) values
      ('9b000000-0000-4000-8000-000000000001', '9a000000-0000-4000-8000-000000000001', 'selftest_a', 1, 'a post by a'),
      ('9b000000-0000-4000-8000-000000000002', '9a000000-0000-4000-8000-000000000001', 'selftest_b', 1, 'a post by b'),
      ('9b000000-0000-4000-8000-000000000003', '9a000000-0000-4000-8000-000000000002', 'selftest_d', 1, 'a post by d');
    insert into public.reading_group_hearts (post_id, user_id) values
      ('9b000000-0000-4000-8000-000000000001', 'selftest_b'),
      ('9b000000-0000-4000-8000-000000000002', 'selftest_a'),
      ('9b000000-0000-4000-8000-000000000003', 'selftest_d')$q$;
  -- A two-year group that began on January 1 of last year, and a group that begins on January 1 of next year, both a's alone.
  more_groups constant text := $q$
    insert into public.reading_groups (id, name, plan_id, starts_on, leader_id, invite_code) values
      ('9a000000-0000-4000-8000-000000000003', 'Two years', 'traditional-order-2-year',
       make_date(extract(year from current_date)::integer - 1, 1, 1), 'selftest_a', 'TESTDDD5'),
      ('9a000000-0000-4000-8000-000000000004', 'Next year', 'chronological-1-year',
       make_date(extract(year from current_date)::integer + 1, 1, 1), 'selftest_a', 'TESTEEE6');
    insert into public.reading_group_members (group_id, user_id, display_name) values
      ('9a000000-0000-4000-8000-000000000003', 'selftest_a', 'A'),
      ('9a000000-0000-4000-8000-000000000004', 'selftest_a', 'A')$q$;
  c_left constant text := $q$update public.reading_group_members set left_at = now()
    where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_c'$q$;
  journey_b_g1 constant text := $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on, group_id, year_one)
    values ('e2000000-0000-4000-8000-000000000002', 'selftest_b', 'traditional-order', current_date,
            '9a000000-0000-4000-8000-000000000001', extract(year from current_date)::integer)$q$;
  -- Prompt 54: a saved one plan for later, and b another.
  two_bookmarks constant text := $q$insert into public.plan_bookmarks (user_id, plan_id)
    values ('selftest_a', 'short-01'), ('selftest_b', 'short-02')$q$;
  -- Prompt 52: mark_verse is the app's one write of a mark, an upsert of the verse's whole state (with format: the book, the
  -- chapter, the verse, the color and the time it was saved, null for none). The API sets every column it was sent, the key's
  -- too. in_app (with format: a user's claims) makes what follows it in a setup run as that person in the app. two_marks: a
  -- highlighted a verse, and b highlighted and saved the same one. marks_seen lists the self-test's marks its reader can see:
  -- whose, the place, the color and the time it was saved (- for none).
  mark_verse constant text := $q$insert into public.bible_marks (book, chapter, verse, color, saved_at)
    values (%L, %s, %s, %L, %L)
    on conflict (user_id, book, chapter, verse) do update set book = excluded.book, chapter = excluded.chapter,
      verse = excluded.verse, color = excluded.color, saved_at = excluded.saved_at$q$;
  in_app constant text := $q$set local role authenticated; select set_config('request.jwt.claims', %L, true)$q$;
  two_marks constant text := $q$insert into public.bible_marks (user_id, book, chapter, verse, color, saved_at)
    values ('selftest_a', 'JHN', 3, 16, 'rose', null), ('selftest_b', 'JHN', 3, 16, 'gold', '2026-12-24T10:00Z')$q$;
  -- Prompt 50c: posts that wait for a leader. two_wait (after groups_setup): group one's leader approves posts first; b's post and
  -- c's reply to a's post wait there. waiting_seen lists the words of the self-test's waiting posts its reader can see; answer_b
  -- (with format: the person who answers, true or false) answers b's; after_b reads what became of it: how many posts have its id,
  -- and whether it waits (gone, false, or true once declined).
  two_wait constant text := $q$
    update public.reading_groups set approve_posts = true where id = '9a000000-0000-4000-8000-000000000001';
    insert into public.reading_group_waiting_posts (id, group_id, user_id, day, parent_id, body) values
      ('9f000000-0000-4000-8000-000000000001', '9a000000-0000-4000-8000-000000000001', 'selftest_b', 1, null, 'b waits'),
      ('9f000000-0000-4000-8000-000000000002', '9a000000-0000-4000-8000-000000000001', 'selftest_c', 1,
       '9b000000-0000-4000-8000-000000000001', 'c replies')$q$;
  waiting_seen constant text := $q$select coalesce(string_agg(body, ', ' order by body), 'none')
    from public.reading_group_waiting_posts where user_id like 'selftest\_%'$q$;
  answer_b constant text := $q$select public.answer_waiting_post(%L, '9f000000-0000-4000-8000-000000000001', %L)$q$;
  after_b constant text := $q$select (select count(*) from public.reading_group_posts where id = '9f000000-0000-4000-8000-000000000001')
    || ',' || coalesce((select (declined_at is not null)::text from public.reading_group_waiting_posts
                         where id = '9f000000-0000-4000-8000-000000000001'), 'gone')$q$;
  wait_as_b constant text := $q$insert into public.reading_group_waiting_posts (group_id, user_id, day, parent_id, body)
    values ('9a000000-0000-4000-8000-000000000001', 'selftest_b', %s, %L, %L)$q$;
  -- Prompt 55: friends. friends_setup (after groups_setup where a check needs the groups) makes c, d, e, f and Z, turns every
  -- self-test account 30 days old, and gives a, b, c, d, e and Z a name for friends and a code; f has neither. friends_of_a: b, c,
  -- d and e are a's friends. The calls (with format): ask_code (who, a code), ask_member (who, whom), answer_friend (who, whom,
  -- true or false), report_person (who, whom, a reason). friends_state lists every friendship ("a-b:a", who asked last) and every
  -- request ("a>b", with "passed" after "Not now"); home_of (with format: who) what that person's Friends view holds: their name,
  -- their friends, who asked them, how many wait, and whom they asked; about_a: closed, barred, in Friends, and the reports about a.
  friends_setup constant text := $q$
    insert into public.users_profile (id) values ('selftest_c'), ('selftest_d'), ('selftest_e'), ('selftest_f'), ('selftest_Z')
      on conflict do nothing;
    update public.users_profile set created_at = now() - interval '30 days' where id like 'selftest\_%';
    insert into public.friend_profiles (user_id, display_name, code) values
      ('selftest_a', 'Ann', 'FRNDAAA2'), ('selftest_b', 'Ben', 'FRNDBBB3'), ('selftest_c', 'Cal', 'FRNDCCC4'),
      ('selftest_d', 'Dan', 'FRNDDDD5'), ('selftest_e', 'Eve', 'FRNDEEE6'), ('selftest_Z', 'Zed', 'FRNDZZZ7')$q$;
  friends_of_a constant text := $q$insert into public.friendships (user_low, user_high, asked_by) values
    ('selftest_a', 'selftest_b', 'selftest_b'), ('selftest_a', 'selftest_c', 'selftest_c'),
    ('selftest_a', 'selftest_d', 'selftest_d'), ('selftest_a', 'selftest_e', 'selftest_e')$q$;
  ask_code constant text := $q$select public.ask_friend(%L, %L, null)$q$;
  ask_member constant text := $q$select public.ask_friend(%L, null, %L)$q$;
  answer_friend constant text := $q$select public.answer_friend_request(%L, %L, %L)$q$;
  report_person constant text := $q$select public.report_friend(%L, %L, %L)$q$;
  a_asks_b constant text := format(ask_code, 'selftest_a', 'FRNDBBB3');
  friends_state constant text := $q$select
      coalesce((select string_agg(substr(user_low, 10) || '-' || substr(user_high, 10) || ':' || substr(asked_by, 10), ' '
                                  order by user_low collate "C", user_high collate "C")
                  from public.friendships where user_low like 'selftest\_%'), 'none')
      || ' / '
      || coalesce((select string_agg(substr(from_id, 10) || '>' || substr(to_id, 10)
                                       || case when passed_at is null then '' else ' passed' end, ' '
                                     order by from_id collate "C", to_id collate "C")
                     from public.friend_requests where from_id like 'selftest\_%'), 'none')$q$;
  home_of constant text := $q$select concat_ws(' | ', coalesce(h -> 'me' ->> 'displayName', 'not in'),
      coalesce((select string_agg(x.f ->> 'displayName', ' ' order by x.n)
                  from jsonb_array_elements(h -> 'friends') with ordinality x(f, n)), 'none'),
      coalesce((select string_agg(x.f ->> 'displayName', ' ' order by x.n)
                  from jsonb_array_elements(h -> 'requests') with ordinality x(f, n)), 'none'),
      h ->> 'waiting',
      coalesce((select string_agg(substr(x.f, 10), ' ' order by x.n)
                  from jsonb_array_elements_text(h -> 'asked') with ordinality x(f, n)), 'none'))
    from (select public.friends_home(%L) as h) s$q$;
  about_a constant text := $q$select concat_ws(',', friends_closed_at is not null, groups_barred_at is not null,
      (select count(*) from public.friend_profiles where user_id = 'selftest_a'),
      coalesce((select string_agg(resolution, ' ' order by reporter_id) from public.friend_reports
                 where reported_user_id = 'selftest_a'), 'none'))
    from public.users_profile where id = 'selftest_a'$q$;
  -- More of the same: old_request ends a's request to b; b_not_in takes b's name for friends away; block_b_a is the block the other
  -- way round; a_asked_many and a_has_many (with format: how many) are requests a sent and friends a has; a_struck_by_b_c is a's
  -- strike in group one; reports_and_blocks counts the reports about a and the blocks of a, with the name each block keeps.
  old_request constant text := $q$update public.friend_requests set created_at = now() - interval '30 days'
    where from_id = 'selftest_a' and to_id = 'selftest_b'$q$;
  b_not_in constant text := $q$delete from public.friend_profiles where user_id = 'selftest_b'$q$;
  block_b_a constant text := $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name)
    values ('selftest_b', 'selftest_a', 'A')$q$;
  a_asked_many constant text := $q$
    insert into public.users_profile (id) select 'selftest_m' || n from generate_series(1, %1$s) n;
    insert into public.friend_requests (from_id, to_id) select 'selftest_a', 'selftest_m' || n from generate_series(1, %1$s) n$q$;
  a_has_many constant text := $q$
    insert into public.users_profile (id) select 'selftest_m' || n from generate_series(1, %1$s) n;
    insert into public.friend_profiles (user_id, display_name, code)
      select 'selftest_m' || n, 'M' || n, 'MANY' || translate(lpad(n::text, 4, '0'), '01', 'XY') from generate_series(1, %1$s) n;
    insert into public.friendships (user_low, user_high, asked_by)
      select 'selftest_a', 'selftest_m' || n, 'selftest_a' from generate_series(1, %1$s) n$q$;
  a_struck_by_b_c constant text := $q$
    insert into public.reading_group_reports (reporter_id, group_id, reported_user_id, reason, resolution, resolved_at) values
      ('selftest_b', '9a000000-0000-4000-8000-000000000001', 'selftest_a', 'unkind', 'noted', now()),
      ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'selftest_a', 'unkind', 'leader_struck', now());
    update public.users_profile set groups_upheld_at = now(), groups_upheld_group = '9a000000-0000-4000-8000-000000000001'
      where id = 'selftest_a'$q$;
  reports_and_blocks constant text := $q$select (select count(*) from public.friend_reports where reported_user_id = 'selftest_a')
    || ',' || (select count(*) || coalesce(':' || string_agg(blocked_name, ' '), '') from public.user_blocks
                where blocked_id = 'selftest_a')$q$;
  a_closed constant text[] := array[friends_setup, friends_of_a, format(report_person, 'selftest_b', 'selftest_a', 'unkind'),
    format(report_person, 'selftest_c', 'selftest_a', 'unkind')];
  -- Everything in one check has one now(): what came before is put two days back, and what closed a one day back.
  -- 2026-12-31: links. make_link (with format: who, a code); a_link is a's, FRNDXXX2, and b_accepts accepts it. links_of_a lists a's.
  make_link constant text := $q$select public.make_friend_link(%L, %L)$q$;
  a_link constant text := format(make_link, 'selftest_a', 'FRNDXXX2');
  b_accepts constant text := format(ask_code, 'selftest_b', 'FRNDXXX2');
  links_old constant text := $q$update public.friend_links set created_at = now() - interval '30 days'$q$;
  a_closes constant text := $q$update public.users_profile set friends_closed_at = now() where id = 'selftest_a'$q$;
  a_sent_many constant text := $q$insert into public.friend_links (code, user_id)
    select 'MANY' || translate(lpad(n::text, 4, '0'), '01', 'XY'), 'selftest_a' from generate_series(1, %s) n$q$;
  links_of_a constant text := $q$select coalesce(string_agg(code || case when used_by is null then '' else ' used' end, ' '
    order by code), 'none') from public.friend_links where user_id = 'selftest_a'$q$;
  days_later constant text := $q$
    update public.friend_reports set created_at = now() - interval '2 days' where reported_user_id = 'selftest_a';
    update public.users_profile set friends_closed_at = now() - interval '1 day' where id = 'selftest_a'$q$;
  -- Prompt 56: prayer requests, among a and a's friends b, c, d and e (Z is nobody's friend). Request n has the id that ends in n. The
  -- calls (with format): share_prayer (who, n, the chosen friends as an array or null), pray (who, n, a day), report_prayer (who, n, a
  -- reason). asked_of (with format: who) lists what friends ask of that person: "1:a", the last day they prayed, the answer; mine_of what
  -- they asked themselves: whether friends still see it, with how many it is shared, who prayed (the latest first), the answer.
  -- about_1 lists the reports about request 1; prayers_left counts the requests, whom they were shared with, and the prayers.
  share_prayer constant text := $q$select public.share_prayer_request(%L, '9d000000-0000-4000-8000-00000000000%s',
    'Please pray for my interview.', %L)$q$;
  pray constant text := $q$select public.pray_for_request(%L, '9d000000-0000-4000-8000-00000000000%s', %L)$q$;
  report_prayer constant text := $q$select public.report_prayer_request(%L, '9d000000-0000-4000-8000-00000000000%s', %L)$q$;
  asked_of constant text := $q$select coalesce(string_agg(right(x.f ->> 'requestId', 1) || ':' || substr(x.f ->> 'userId', 10)
      || coalesce(' prayed ' || (x.f ->> 'prayedOn'), '')
      || case when x.f ->> 'answeredAt' is null then '' else ' answered ' || coalesce(x.f ->> 'answerLine', '-') end, ', ' order by x.n), 'none')
    from jsonb_array_elements(public.friend_prayers(%L) -> 'asked') with ordinality x(f, n)$q$;
  mine_of constant text := $q$select coalesce(string_agg(concat_ws(' ', right(x.f ->> 'requestId', 1) || ':' || (x.f ->> 'shown'),
      x.f ->> 'sharedWith',
      coalesce((select string_agg(substr(y.f, 10), '' order by y.n)
                  from jsonb_array_elements_text(x.f -> 'prayed') with ordinality y(f, n)), '-'),
      case when x.f ->> 'answeredAt' is null then null else 'answered ' || coalesce(x.f ->> 'answerLine', '-') end), ', ' order by x.n), 'none')
    from jsonb_array_elements(public.friend_prayers(%L) -> 'mine') with ordinality x(f, n)$q$;
  about_1 constant text := $q$select coalesce(string_agg(substr(reporter_id, 10) || ':' || reason || ':' || resolution, ' '
      order by reporter_id), 'none') from public.friend_reports where request_id = '9d000000-0000-4000-8000-000000000001'$q$;
  prayers_left constant text := $q$select concat_ws(',',
      (select count(*) from public.prayer_requests where user_id like 'selftest\_%'),
      (select count(*) from public.prayer_request_friends where friend_id like 'selftest\_%'),
      (select count(*) from public.prayer_responses where user_id like 'selftest\_%'))$q$;
  a_shares constant text := format(share_prayer, 'selftest_a', 1, null);
  told_of_1 constant text := $q$select string_agg(substr(x, 10), '' order by x)
    from unnest(public.prayer_request_audience('9d000000-0000-4000-8000-000000000001', %L)) x$q$;
  a_asked constant text[] := array[friends_setup, friends_of_a, a_shares];
  -- Request 1 was shared so long ago; it is answered now; what was prayed so far was prayed two hours ago.
  shared_ago constant text := $q$update public.prayer_requests set created_at = now() - interval '%s' where user_id = 'selftest_a'$q$;
  answered_now constant text := $q$update public.prayer_requests set answered_at = now(), answer_line = 'I got the job.'
    where id = '9d000000-0000-4000-8000-000000000001'$q$;
  prayed_before constant text := $q$update public.prayer_responses set prayed_at = prayed_at - interval '2 hours'$q$;
  -- Prompt 57: what friends share, among a and a's friends b, c, d and e (Z is nobody's friend, f is not in Friends). The calls (with
  -- format): share_verse (who, the first and the last verse, in John 3), share_plan (who, a plan), heart_on (who, which share of a's by its
  -- first verse or plan, true or false). feed_of (with format: who) lists what that person sees, the newest first: "a 16", "a 16-17" or
  -- "a traditional-order", " +" when they put a heart on it, and on their own who did: "(cb)", "()" for nobody. inbox_of (with format: who)
  -- lists the bell: "b:hearted". shares_left counts the shares and the hearts; shares_ago puts every share so far back in time.
  share_verse constant text := $q$select public.share_with_friends(%L, 'JHN', 3, %s, %s, null)$q$;
  share_plan constant text := $q$select public.share_with_friends(%L, null, null, null, null, %L)$q$;
  heart_on constant text := $q$select public.heart_share(%L, (select id from public.friend_shares
    where user_id = 'selftest_a' and coalesce(plan_id, first_verse::text) = %L), %L)$q$;
  feed_of constant text := $q$select coalesce(string_agg(substr(x.s ->> 'userId', 10) || ' ' || coalesce(x.s ->> 'planId',
        (x.s ->> 'first') || case when x.s ->> 'last' = x.s ->> 'first' then '' else '-' || (x.s ->> 'last') end)
      || case when (x.s ->> 'hearted')::boolean then ' +' else '' end
      || case when jsonb_typeof(x.s -> 'hearts') = 'array' then ' (' || coalesce((select string_agg(substr(h.f, 10), '' order by h.n)
            from jsonb_array_elements_text(x.s -> 'hearts') with ordinality h(f, n)), '') || ')' else '' end, ', ' order by x.n), 'none')
    from jsonb_array_elements(public.friend_feed(%L)) with ordinality x(s, n)$q$;
  inbox_of constant text := $q$select coalesce(string_agg(substr(x.i ->> 'userId', 10) || ':' || (x.i ->> 'kind'), ', ' order by x.n), 'none')
    from jsonb_array_elements(public.friend_inbox(%L) -> 'items') with ordinality x(i, n)$q$;
  shares_left constant text := $q$select (select count(*) from public.friend_shares where user_id like 'selftest\_%') || ','
    || (select count(*) from public.friend_share_hearts where user_id like 'selftest\_%')$q$;
  shares_ago constant text := $q$update public.friend_shares set created_at = created_at - interval '%s' where user_id like 'selftest\_%%'$q$;
  a_shared constant text[] := array[friends_setup, friends_of_a, format(share_verse, 'selftest_a', 16, 16)];
  -- b's one, then a's three with b's heart on the first, an hour apart.
  a_shared_three constant text[] := array[friends_setup, friends_of_a, format(share_verse, 'selftest_b', 1, 1), format(shares_ago, '1 hour'),
    format(share_verse, 'selftest_a', 16, 16), format(heart_on, 'selftest_b', '16', true), format(shares_ago, '1 hour'),
    format(share_verse, 'selftest_a', 17, 17), format(shares_ago, '1 hour'), format(share_verse, 'selftest_a', 18, 18), format(shares_ago, '1 hour')];
  -- The friendships of a began long ago, so none of them is news in the bell.
  long_friends constant text := $q$update public.friendships set created_at = now() - interval '40 days' where user_low = 'selftest_a'$q$;
  unfriend_b constant text := $q$delete from public.friendships where user_high = 'selftest_b'$q$;
  -- Prompt 59: add_days is the app's one write of its days with the Bible, as the API makes it from a list of dates (with format: the
  -- list, as JSON); list_days makes such a list of dates, each so many days from UTC's today. two_days: a has yesterday and today, and
  -- b today. days_seen lists the self-test's days its reader can see: whose, and how many days from today.
  utc_today constant date := (now() at time zone 'utc')::date;
  add_days constant text := $q$insert into public.bible_days (day) select b.day from json_to_recordset(%L::json) as b (day date)
    on conflict (user_id, day) do nothing$q$;
  list_days constant text := $q$select coalesce(json_agg(json_build_object('day', ((now() at time zone 'utc')::date + n)::text)), '[]')
    from unnest(%L::integer[]) n$q$;
  two_days constant text := $q$insert into public.bible_days (user_id, day) values
    ('selftest_a', (now() at time zone 'utc')::date - 1), ('selftest_a', (now() at time zone 'utc')::date),
    ('selftest_b', (now() at time zone 'utc')::date)$q$;
  -- 2026-12-26: a person's plans that run at once: three through the whole Bible, or four short ones (the person's letter goes in).
  three_whole constant text := $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
    ('e3000000-0000-4000-8000-000000000001', 'selftest_%1$s', 'chronological-1-year', current_date),
    ('e3000000-0000-4000-8000-000000000002', 'selftest_%1$s', 'balanced-1-year', current_date),
    ('e3000000-0000-4000-8000-000000000003', 'selftest_%1$s', 'balanced-6-month', current_date)$q$;
  four_short constant text := $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
    ('e3000000-0000-4000-8000-000000000004', 'selftest_%1$s', 'short-01', current_date),
    ('e3000000-0000-4000-8000-000000000005', 'selftest_%1$s', 'short-02', current_date),
    ('e3000000-0000-4000-8000-000000000006', 'selftest_%1$s', 'short-03', current_date),
    ('e3000000-0000-4000-8000-000000000007', 'selftest_%1$s', 'short-04', current_date)$q$;
  days_seen constant text := $q$select coalesce(string_agg(right(user_id, 1) || ':' || (day - (now() at time zone 'utc')::date), ' '
    order by user_id, day), 'none') from public.bible_days where user_id like 'selftest\_%'$q$;
  marks_seen constant text := $q$select coalesce(string_agg(concat_ws(' ', user_id, book, chapter || ':' || verse,
      coalesce(color, '-'), coalesce(to_char(saved_at at time zone 'UTC', 'HH24:MI'), '-')), ', ' order by user_id), 'none')
    from public.bible_marks where user_id like 'selftest\_%'$q$;
  block_a_b constant text := $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name)
    values ('selftest_a', 'selftest_b', 'B')$q$;
  report_p2_by_c constant text := $q$insert into public.reading_group_reports (reporter_id, group_id, post_id, reason)
    values ('selftest_c', '9a000000-0000-4000-8000-000000000001', '9b000000-0000-4000-8000-000000000002', 'unkind')$q$;
  hide_p2 constant text := $q$update public.reading_group_posts set hidden_at = now()
    where id = '9b000000-0000-4000-8000-000000000002'$q$;
  four_counts constant text := $q$select (select count(*) from public.reading_groups)
    || ',' || (select count(*) from public.reading_group_members)
    || ',' || (select count(*) from public.reading_group_posts)
    || ',' || (select count(*) from public.reading_group_hearts)$q$;
  g1_members constant text := $q$select count(*)::text from public.reading_group_members
    where group_id = '9a000000-0000-4000-8000-000000000001' and left_at is null$q$;
  group_count constant text := $q$select count(*)::text from public.reading_groups where leader_id like 'selftest\_%'$q$;
  -- Prompt 48: c shares a finished day and three days read in group one; b encouraged a there; a and b each have a phone.
  facts_c constant text := $q$update public.reading_group_members set finished_on = current_date, days_read = 3
    where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_c'$q$;
  encourage_b_a constant text := $q$insert into public.group_encouragements (id, group_id, sender_id, recipient_id, line)
    values ('9c000000-0000-4000-8000-000000000001', '9a000000-0000-4000-8000-000000000001', 'selftest_b', 'selftest_a',
            'praying')$q$;
  tokens_a_b constant text := $q$insert into public.push_tokens (token, user_id) values
    ('ExponentPushToken[selftest-a]', 'selftest_a'), ('ExponentPushToken[selftest-b]', 'selftest_b')$q$;
  c_facts constant text := $q$select coalesce(finished_on::text, 'null') || ',' || coalesce(days_read::text, 'null')
    from public.reading_group_members
    where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_c'$q$;
  encouragements constant text := $q$select count(*)::text from public.group_encouragements where sender_id like 'selftest\_%'$q$;
  send_b_a constant text := $q$select public.send_group_encouragement('selftest_b', '9a000000-0000-4000-8000-000000000001',
    'selftest_a', 'praying')$q$;
  -- Prompt 50: groups anyone can find. disc_setup (after groups_setup) adds e, a stranger to both groups, makes every self-test
  -- account 8 days old (Decision 5 asks 7 of a leader), lists group one ("Request to join", with a description) and group two
  -- ("Anyone can join"). request_e is e's waiting request to join group one; welcome_e is a's welcome of it, on e's day
  -- (tomorrow). fill_g1 (with format: twice the same count) adds that many current members to group one.
  claims_e constant text := '{"sub":"selftest_e","role":"authenticated"}';
  disc_setup constant text := $q$
    insert into public.users_profile (id) values ('selftest_e');
    update public.users_profile set created_at = now() - interval '8 days' where id like 'selftest\_%';
    update public.reading_groups set visibility = 'discoverable', join_rule = 'request', description = 'About group one'
      where id = '9a000000-0000-4000-8000-000000000001';
    update public.reading_groups set visibility = 'discoverable', join_rule = 'anyone'
      where id = '9a000000-0000-4000-8000-000000000002'$q$;
  request_e constant text := $q$insert into public.reading_group_requests (id, group_id, user_id, display_name)
    values ('9d000000-0000-4000-8000-000000000001', '9a000000-0000-4000-8000-000000000001', 'selftest_e', 'Eve')$q$;
  welcome_e constant text := $q$select public.answer_reading_group_request('selftest_a', '9a000000-0000-4000-8000-000000000001',
    '9d000000-0000-4000-8000-000000000001', true, 'https://img.clerk.com/selftest-e', current_date + 1,
    'e2000000-0000-4000-8000-000000000009')$q$;
  e_request constant text := $q$select coalesce((select coalesce(decision, 'waiting') from public.reading_group_requests
    where id = '9d000000-0000-4000-8000-000000000001'), 'gone')$q$;
  ask_e constant text := $q$select public.ask_reading_group('selftest_e', '9a000000-0000-4000-8000-000000000001', 'Eve',
    null)$q$;
  e_waiting constant text := $q$select count(*)::text from public.reading_group_requests
    where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_e' and decided_at is null$q$;
  door_e constant text := $q$select public.reading_group_door('selftest_e', '9a000000-0000-4000-8000-000000000001')$q$;
  -- Every Find read keeps only the groups a self-test user leads: a shared development database holds real ones too.
  find_e constant text := $q$select coalesce(string_agg(f.name || ':' || f.member, ',' order by f.name), 'none')
    from public.find_reading_groups('selftest_e', null, null, 0) f
    where f.group_id in (select g.id from public.reading_groups g where g.leader_id like 'selftest\_%')$q$;
  -- Prompt 50b: reports answered at once by report_in_group. With format: the reporter and the reason (report_p2, b's post in
  -- group one), the reporter, the member and the reason (report_member, in group one), the reporter, the group and the reason
  -- (report_group). p2_state reads whether b's post is hidden and b's strike; strike_of (format: the person) a strike and bar.
  report_p2 constant text := $q$select public.report_in_group(%L, '9a000000-0000-4000-8000-000000000001',
    '9b000000-0000-4000-8000-000000000002', null, %L)$q$;
  report_member constant text := $q$select public.report_in_group(%L, '9a000000-0000-4000-8000-000000000001', null, %L, %L)$q$;
  report_group constant text := $q$select public.report_in_group(%L, %L, null, null, %L)$q$;
  p2_state constant text := $q$select (p.hidden_at is not null)::text || ',' || (u.groups_upheld_at is not null)::text || ','
      || coalesce(u.groups_upheld_group::text, 'none') || ',' || (u.groups_barred_at is not null)::text
    from public.reading_group_posts p join public.users_profile u on u.id = p.user_id
    where p.id = '9b000000-0000-4000-8000-000000000002'$q$;
  strike_of constant text := $q$select (groups_upheld_at is not null)::text || ',' || coalesce(groups_upheld_group::text, 'none')
    || ',' || (groups_barred_at is not null)::text from public.users_profile where id = %L$q$;
  -- A fresh account (made now), and b as a member of group two with a post there.
  fresh_f constant text := $q$insert into public.users_profile (id) values ('selftest_f')$q$;
  b_in_g2 constant text := $q$insert into public.reading_group_members (group_id, user_id, display_name)
      values ('9a000000-0000-4000-8000-000000000002', 'selftest_b', 'B');
    insert into public.reading_group_posts (id, group_id, user_id, day, body)
      values ('9b000000-0000-4000-8000-000000000004', '9a000000-0000-4000-8000-000000000002', 'selftest_b', 1, 'b in two')$q$;
  -- Prompt 50b's appeals (supabase/moderation.sql 2, 3 and 5, with the ids filled): b's post shown again, b let back into
  -- group one, group one found again, each with the reports behind it overturned; and b rejoining, as the join does.
  overturn_p2 constant text := $q$with shown as (
      update public.reading_group_posts set hidden_at = null where id = '9b000000-0000-4000-8000-000000000002' returning id)
    update public.reading_group_reports set overturned_at = now()
     where post_id in (select id from shown) and overturned_at is null$q$;
  overturn_b constant text := $q$with back as (
      update public.reading_group_members set removed_at = null
       where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_b' and removed_at is not null
      returning group_id, user_id)
    update public.reading_group_reports r set overturned_at = now()
      from back
     where r.group_id = back.group_id and r.reported_user_id = back.user_id and r.overturned_at is null$q$;
  rejoin_b constant text := $q$update public.reading_group_members set left_at = null
    where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_b'$q$;
  overturn_g1 constant text := $q$with found_again as (
      update public.reading_groups set delisted_at = null where id = '9a000000-0000-4000-8000-000000000001' returning id)
    update public.reading_group_reports set overturned_at = now()
     where group_id in (select id from found_again) and post_id is null and reported_user_id is null and overturned_at is null$q$;
  -- Find's order as e reads it, with format: the plan's order and the search (%L, null for none).
  found_names constant text := $q$select coalesce(string_agg(f.name, ',' order by f.n), 'none')
    from public.find_reading_groups('selftest_e', %L, %L, 0)
         with ordinality as f (group_id, name, plan_id, members, leader_name, description, join_rule, member, n)
    where f.group_id in (select g.id from public.reading_groups g where g.leader_id like 'selftest\_%%')$q$;
  fill_g1 constant text := $q$
    insert into public.users_profile (id) select 'selftest_m' || n from generate_series(1, %s) as n;
    insert into public.reading_group_members (group_id, user_id, display_name)
      select '9a000000-0000-4000-8000-000000000001', 'selftest_m' || n, 'M' from generate_series(1, %s) as n$q$;
  -- Four more groups d leads, anyone can join: two with no post (made one and two days ago, on a chronological plan) and two
  -- with a post an hour and a minute ago (made three and four days ago, on a balanced plan).
  more_found constant text := $q$
    insert into public.reading_groups
      (id, name, plan_id, starts_on, leader_id, invite_code, visibility, join_rule, created_at, last_post_at) values
      ('9a000000-0000-4000-8000-000000000021', 'Quiet new', 'chronological-1-year', current_date, 'selftest_d', 'TESTGGG8',
       'discoverable', 'anyone', now() - interval '1 day', null),
      ('9a000000-0000-4000-8000-000000000022', 'Quiet old', 'chronological-1-year', current_date, 'selftest_d', 'TESTHHH9',
       'discoverable', 'anyone', now() - interval '2 days', null),
      ('9a000000-0000-4000-8000-000000000023', 'Busy', 'balanced-1-year', current_date, 'selftest_d', 'TESTJJJ2',
       'discoverable', 'anyone', now() - interval '3 days', now() - interval '1 hour'),
      ('9a000000-0000-4000-8000-000000000024', 'Busier', 'balanced-1-year', current_date, 'selftest_d', 'TESTKKK3',
       'discoverable', 'anyone', now() - interval '4 days', now() - interval '1 minute');
    insert into public.reading_group_members (group_id, user_id, display_name) values
      ('9a000000-0000-4000-8000-000000000021', 'selftest_d', 'D'), ('9a000000-0000-4000-8000-000000000022', 'selftest_d', 'D'),
      ('9a000000-0000-4000-8000-000000000023', 'selftest_d', 'D'), ('9a000000-0000-4000-8000-000000000024', 'selftest_d', 'D')$q$;
  -- Four groups d leads whose names hold % or _, or look like those that do.
  odd_names constant text := $q$
    insert into public.reading_groups (id, name, plan_id, starts_on, leader_id, invite_code, visibility, join_rule) values
      ('9a000000-0000-4000-8000-000000000031', 'A_B group', 'traditional-order', current_date, 'selftest_d', 'TESTMMM4',
       'discoverable', 'anyone'),
      ('9a000000-0000-4000-8000-000000000032', 'AxB group', 'traditional-order', current_date, 'selftest_d', 'TESTNNN5',
       'discoverable', 'anyone'),
      ('9a000000-0000-4000-8000-000000000033', '100% sure', 'traditional-order', current_date, 'selftest_d', 'TESTPPP6',
       'discoverable', 'anyone'),
      ('9a000000-0000-4000-8000-000000000034', '100 sure', 'traditional-order', current_date, 'selftest_d', 'TESTQQQ7',
       'discoverable', 'anyone');
    insert into public.reading_group_members (group_id, user_id, display_name) values
      ('9a000000-0000-4000-8000-000000000031', 'selftest_d', 'D'), ('9a000000-0000-4000-8000-000000000032', 'selftest_d', 'D'),
      ('9a000000-0000-4000-8000-000000000033', 'selftest_d', 'D'), ('9a000000-0000-4000-8000-000000000034', 'selftest_d', 'D')$q$;
  -- Twenty-five more groups d leads with no post, for Find's pages, found by the search 'selftest many' alone (a page's
  -- count cannot be filtered after the fact, and a shared development database holds real groups too).
  many_found constant text := $q$
    insert into public.reading_groups (id, name, plan_id, starts_on, leader_id, invite_code, visibility, join_rule)
      select ('9e000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'Selftest many ' || n, 'traditional-order', current_date,
             'selftest_d', 'TESTN' || substr('ABCDEFGHJKMNPQRSTUVWXYZ', n % 23 + 1, 1)
                                  || substr('ABCDEFGHJKMNPQRSTUVWXYZ', n / 23 + 1, 1) || '8',
             'discoverable', 'anyone'
        from generate_series(1, 25) as n;
    insert into public.reading_group_members (group_id, user_id, display_name)
      select ('9e000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'selftest_d', 'D'
        from generate_series(1, 25) as n$q$;
begin
  -- Fixtures, made as the table owner (which bypasses the app's grants and row level security): two users, one entry
  -- and one affirmation each.
  -- A group led by a self-test user goes first (its leader cannot be deleted before it; the checks leave none).
  delete from public.reading_groups where leader_id like 'selftest\_%';
  delete from public.users_profile where id like 'selftest\_%';
  insert into public.users_profile (id) values ('selftest_a'), ('selftest_b');
  insert into public.journal_entries
    (id, user_id, client_entry_id, input_type, transcript, processing_status, prayer_summary, updated_at)
  values
    ('a0000000-0000-4000-8000-000000000001', 'selftest_a', 'ca000000-0000-4000-8000-000000000001', 'text',
     'words from a', 'ready', 'a summary', '2020-01-01'),
    ('b0000000-0000-4000-8000-000000000001', 'selftest_b', 'cb000000-0000-4000-8000-000000000001', 'text',
     'words from b', 'ready', 'b summary', '2020-01-01');
  insert into public.daily_affirmations (id, user_id, entry_id, time_slot, headline, affirmation_text)
  values
    ('a0000000-0000-4000-8000-0000000000f1', 'selftest_a', 'a0000000-0000-4000-8000-000000000001', 'morning', 'h', 't'),
    ('b0000000-0000-4000-8000-0000000000f1', 'selftest_b', 'b0000000-0000-4000-8000-000000000001', 'morning', 'h', 't');

  -- ===== users_profile =====
  insert into rls_results values (1, 'a user sees only their own profile',
    pg_temp.try_as('authenticated', claims_a, null, 'select * from public.users_profile') = 'ok:1');

  insert into rls_results values (2, 'a user can change their reminder times, time zone and settings',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set reminder_morning = '06:45', reminder_afternoon = '12:30',
         reminder_evening = '21:15', timezone = 'Africa/Lagos', affirmations_enabled = false,
         ambient_sound = 'soft-rain', ambient_volume = 0.7 where id = 'selftest_a'$q$) = 'ok:1');

  insert into rls_results values (3, 'a user cannot change subscription_tier',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set subscription_tier = 'pro' where id = 'selftest_a'$q$) = '42501');

  insert into rls_results values (4, 'a user cannot change created_at',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set created_at = now() where id = 'selftest_a'$q$) = '42501');

  insert into rls_results values (5, 'a user cannot change another user''s profile',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set reminder_morning = '05:00' where id = 'selftest_b'$q$) = 'ok:0');

  insert into rls_results values (6, 'an unknown ambient sound is refused',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set ambient_sound = 'rain' where id = 'selftest_a'$q$) = '23514');

  insert into rls_results values (7, 'a volume outside 0 to 1 is refused',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set ambient_volume = 1.5 where id = 'selftest_a'$q$) = '23514');

  insert into rls_results values (8, 'an empty time zone is refused',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set timezone = '' where id = 'selftest_a'$q$) = '23514');

  insert into rls_results values (9, 'a user can create their own profile with a time zone and settings',
    pg_temp.try_as('authenticated', claims_n, null,
      $q$insert into public.users_profile (id, reminder_morning, timezone, affirmations_enabled, ambient_sound, ambient_volume)
         values ('selftest_new', '07:00', 'Africa/Lagos', true, 'off', 0.5)$q$) = 'ok:1');

  insert into rls_results values (10, 'a user cannot create a profile with a plan',
    pg_temp.try_as('authenticated', claims_n, null,
      $q$insert into public.users_profile (id, subscription_tier) values ('selftest_new', 'pro')$q$) = '42501');

  insert into rls_results values (11, 'a user cannot delete a profile',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$delete from public.users_profile where id = 'selftest_a'$q$) = '42501');

  -- ===== journal_entries =====
  insert into rls_results values (12, 'a user sees only their own entries',
    pg_temp.try_as('authenticated', claims_a, null, 'select * from public.journal_entries') = 'ok:1');

  insert into rls_results values (13, 'a user cannot insert an entry, not even their own',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.journal_entries (user_id, input_type) values ('selftest_a', 'text')$q$) = '42501');

  insert into rls_results values (14, 'a user can change the prayer columns of their own entry',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.journal_entries set is_active_prayer = true, is_answered = true, answered_at = now(),
         answered_notes = 'thank you', prayer_category = 'INNER PEACE'
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = 'ok:1');

  all_ok := true;
  foreach stmt in array array[
    $q$prayer_summary = 'changed'$q$, $q$prayer_title = 'changed'$q$, $q$transcript = 'changed'$q$,
    $q$is_crisis = true$q$, $q$processing_status = 'failed'$q$, $q$devotional_script = 'changed'$q$,
    $q$scripture_text = 'changed'$q$, $q$scripture_verified = true$q$, $q$user_id = 'selftest_b'$q$]
  loop
    outcome := pg_temp.try_as('authenticated', claims_a, null,
      'update public.journal_entries set ' || stmt || $q$ where id = 'a0000000-0000-4000-8000-000000000001'$q$);
    all_ok := all_ok and outcome = '42501';
  end loop;
  insert into rls_results values (15, 'a user cannot change anything the server wrote', all_ok);

  insert into rls_results values (16, 'a user cannot change another user''s entry',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.journal_entries set is_active_prayer = true
         where id = 'b0000000-0000-4000-8000-000000000001'$q$) = 'ok:0');

  insert into rls_results values (17, 'a user cannot delete an entry',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$delete from public.journal_entries where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '42501');

  update public.journal_entries set prayer_title = 'moved' where id = 'a0000000-0000-4000-8000-000000000001';
  select updated_at > '2020-01-01' into moved
    from public.journal_entries where id = 'a0000000-0000-4000-8000-000000000001';
  insert into rls_results values (18, 'updated_at moves when an entry changes', coalesce(moved, false));

  insert into rls_results values (19, 'the same client_entry_id cannot be used twice by one user',
    pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries (user_id, client_entry_id, input_type)
         values ('selftest_a', 'ca000000-0000-4000-8000-000000000001', 'text')$q$) = '23505');

  insert into rls_results values (20, 'a retried claim with ON CONFLICT DO NOTHING creates nothing',
    pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries (user_id, client_entry_id, input_type)
         values ('selftest_a', 'ca000000-0000-4000-8000-000000000001', 'text')
         on conflict (user_id, client_entry_id) do nothing$q$) = 'ok:0');

  insert into rls_results values (21, 'a heavy moment holds a whole reflection: a devotional, a prayer, a passage and audio',
    pg_temp.try_as('service_role', no_claims,
      $q$update public.journal_entries set devotional_title = 'a title', devotional_script = 'a script',
         closing_prayer = 'a prayer', devotional_audio_path = 'selftest_a/devotionals/one.wav',
         scripture_reference = 'Isaiah 41:10', scripture_text = 'Do not fear, for I am with you;', scripture_verified = true
         where id = 'a0000000-0000-4000-8000-000000000001'$q$,
      $q$update public.journal_entries set is_crisis = true
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = 'ok:1');

  all_ok := true;
  foreach stmt in array array[
    $q$insert into public.journal_entries (user_id, input_type) values ('selftest_a', 'voice')$q$,
    $q$insert into public.journal_entries (user_id, input_type, processing_status) values ('selftest_a', 'text', 'done')$q$,
    $q$insert into public.journal_entries (user_id, input_type, prayer_category) values ('selftest_a', 'text', 'MONEY')$q$,
    $q$insert into public.journal_entries (user_id, input_type, prayer_summary)
       values ('selftest_a', 'text', repeat('x', 201))$q$,
    $q$insert into public.journal_entries (user_id, input_type, devotional_duration_ms) values ('selftest_a', 'text', -1)$q$]
  loop
    outcome := pg_temp.try_as('service_role', no_claims, null, stmt);
    all_ok := all_ok and outcome = '23514';
  end loop;
  insert into rls_results values (22, 'a bad input type, status, category, summary or duration is refused', all_ok);

  -- ===== daily_affirmations =====
  insert into rls_results values (23, 'a user sees only their own affirmations',
    pg_temp.try_as('authenticated', claims_a, null, 'select * from public.daily_affirmations') = 'ok:1');

  insert into rls_results values (24, 'a user can favorite their own affirmation',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.daily_affirmations set is_favorite = true
         where id = 'a0000000-0000-4000-8000-0000000000f1'$q$) = 'ok:1');

  all_ok := true;
  foreach stmt in array array[
    $q$headline = 'changed'$q$, $q$affirmation_text = 'changed'$q$, $q$is_delivered = true$q$,
    $q$scheduled_for = now()$q$, $q$time_slot = 'evening'$q$]
  loop
    outcome := pg_temp.try_as('authenticated', claims_a, null,
      'update public.daily_affirmations set ' || stmt || $q$ where id = 'a0000000-0000-4000-8000-0000000000f1'$q$);
    all_ok := all_ok and outcome = '42501';
  end loop;
  insert into rls_results values (25, 'a user cannot change an affirmation''s text, slot, delivery or schedule', all_ok);

  insert into rls_results values (26, 'a user cannot change another user''s affirmation',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.daily_affirmations set is_favorite = true
         where id = 'b0000000-0000-4000-8000-0000000000f1'$q$) = 'ok:0');

  insert into rls_results values (27, 'a user cannot insert or delete affirmations',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.daily_affirmations (user_id, entry_id, time_slot, headline, affirmation_text)
         values ('selftest_a', 'a0000000-0000-4000-8000-000000000001', 'evening', 'h', 't')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$delete from public.daily_affirmations where id = 'a0000000-0000-4000-8000-0000000000f1'$q$) = '42501');

  insert into rls_results values (28, 'an affirmation must belong to the same user as its entry',
    pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.daily_affirmations (user_id, entry_id, time_slot, headline, affirmation_text)
         values ('selftest_b', 'a0000000-0000-4000-8000-000000000001', 'evening', 'h', 't')$q$) = '23503');

  -- 2026-11-09: one affirmation per slot, and any number (up to ten, check 70) without a slot.
  insert into rls_results values (29, 'an entry has one affirmation per slot, and more affirmations without a slot',
    pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.daily_affirmations (user_id, entry_id, time_slot, headline, affirmation_text)
         values ('selftest_a', 'a0000000-0000-4000-8000-000000000001', 'morning', 'h', 't')$q$) = '23505'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.daily_affirmations (user_id, entry_id, time_slot, headline, affirmation_text)
         values ('selftest_a', 'a0000000-0000-4000-8000-000000000001', null, 'h', 't')$q$) = 'ok:1');

  insert into rls_results values (30, 'an unknown time slot is refused',
    pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.daily_affirmations (user_id, entry_id, time_slot, headline, affirmation_text)
         values ('selftest_a', 'a0000000-0000-4000-8000-000000000001', 'night', 'h', 't')$q$) = '23514');

  insert into rls_results values (31, 'a heavy moment gets its affirmations like any reflection',
    pg_temp.try_as('service_role', no_claims,
      $q$insert into public.journal_entries (id, user_id, input_type, is_crisis)
         values ('a0000000-0000-4000-8000-0000000000c1', 'selftest_a', 'text', true)$q$,
      $q$insert into public.daily_affirmations (user_id, entry_id, time_slot, headline, affirmation_text)
         values ('selftest_a', 'a0000000-0000-4000-8000-0000000000c1', 'evening', 'h', 't')$q$) = 'ok:1');

  -- ===== deleting a profile =====
  begin
    insert into public.users_profile (id) values ('selftest_c');
    insert into public.journal_entries (id, user_id, input_type)
      values ('c0000000-0000-4000-8000-000000000001', 'selftest_c', 'text');
    insert into public.daily_affirmations (user_id, entry_id, time_slot, headline, affirmation_text)
      values ('selftest_c', 'c0000000-0000-4000-8000-000000000001', 'morning', 'h', 't');
    delete from public.users_profile where id = 'selftest_c';
    select count(*) into n1 from public.journal_entries where user_id = 'selftest_c';
    select count(*) into n2 from public.daily_affirmations where user_id = 'selftest_c';
    cascade_ok := n1 = 0 and n2 = 0;
    raise exception 'rollback' using errcode = 'P0001';
  exception when sqlstate 'P0001' then
    null;
  end;
  insert into rls_results values (32, 'deleting a profile removes its entries and affirmations', cascade_ok);

  -- ===== a signed-out visitor =====
  all_ok := true;
  foreach stmt in array array[
    'select * from public.users_profile', 'select * from public.journal_entries',
    'select * from public.daily_affirmations']
  loop
    outcome := pg_temp.try_as('anon', no_claims, null, stmt);
    all_ok := all_ok and outcome = '42501';
  end loop;
  insert into rls_results values (33, 'a signed-out visitor cannot read any table', all_ok);

  -- ===== the server (service_role): explicit grants, because the project does not expose new tables by default =====
  all_ok := true;
  foreach stmt in array array[
    'select * from public.users_profile', 'select * from public.journal_entries',
    'select * from public.daily_affirmations',
    $q$insert into public.users_profile (id) values ('selftest_s')$q$,
    $q$insert into public.journal_entries (user_id, input_type) values ('selftest_a', 'text')$q$,
    $q$insert into public.daily_affirmations (user_id, entry_id, time_slot, headline, affirmation_text)
       values ('selftest_a', 'a0000000-0000-4000-8000-000000000001', 'afternoon', 'h', 't')$q$,
    $q$update public.users_profile set subscription_tier = 'pro' where id = 'selftest_a'$q$,
    $q$update public.journal_entries set transcript = 'server words' where id = 'a0000000-0000-4000-8000-000000000001'$q$,
    $q$update public.daily_affirmations set headline = 'server headline'
       where id = 'a0000000-0000-4000-8000-0000000000f1'$q$,
    $q$delete from public.daily_affirmations where id = 'a0000000-0000-4000-8000-0000000000f1'$q$,
    $q$delete from public.journal_entries where id = 'a0000000-0000-4000-8000-000000000001'$q$,
    $q$delete from public.users_profile where id = 'selftest_b'$q$]
  loop
    outcome := pg_temp.try_as('service_role', no_claims, null, stmt);
    all_ok := all_ok and outcome like 'ok:%';
  end loop;
  insert into rls_results values (34, 'the server (service_role) can read, create, change and delete on all three tables', all_ok);

  insert into rls_results values (35, 'only the server can change the plan',
    pg_temp.try_as('service_role', no_claims, null,
      $q$update public.users_profile set subscription_tier = 'pro' where id = 'selftest_a'$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set subscription_tier = 'pro' where id = 'selftest_a'$q$) = '42501');

  -- ===== storage =====
  insert into rls_results values (36, 'the journal_media bucket is private, limited to 25 MB and to audio types',
    exists (select 1 from storage.buckets
            where id = 'journal_media' and not public and file_size_limit = 26214400
              and allowed_mime_types @> array['audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/mpeg']));

  insert into rls_results values (37, 'a user can upload into their own raw folder',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into storage.objects (bucket_id, name) values ('journal_media', 'selftest_a/raw/one.m4a')$q$) = 'ok:1');

  insert into rls_results values (38, 'a user cannot upload into someone else''s folder',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into storage.objects (bucket_id, name) values ('journal_media', 'selftest_b/raw/one.m4a')$q$) = '42501');

  insert into rls_results values (39, 'a user cannot upload outside raw/ or deeper than raw/',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into storage.objects (bucket_id, name) values ('journal_media', 'selftest_a/devotionals/one.mp3')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into storage.objects (bucket_id, name) values ('journal_media', 'selftest_a/raw/deeper/one.m4a')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into storage.objects (bucket_id, name) values ('journal_media', 'selftest_a/one.m4a')$q$) = '42501');

  insert into rls_results values (40, 'a user reads their own files and never someone else''s',
    pg_temp.try_as('authenticated', claims_a,
      $q$insert into storage.objects (bucket_id, name) values
         ('journal_media', 'selftest_a/raw/one.m4a'), ('journal_media', 'selftest_b/raw/one.m4a')$q$,
      $q$select * from storage.objects where bucket_id = 'journal_media'
         and name like 'selftest\_%'$q$) = 'ok:1');

  -- A hosted project refuses every SQL delete on a storage table with its own guard (any error code is a refusal);
  -- offline there is no guard, and the missing policy hides the row. Because that guard can hide a wrong policy, the
  -- last part reads the policies themselves: the app roles have a select and an insert policy on storage.objects and
  -- nothing else.
  insert into rls_results values (41, 'a user cannot overwrite or delete a file',
    pg_temp.try_as('authenticated', claims_a,
      $q$insert into storage.objects (bucket_id, name) values ('journal_media', 'selftest_a/raw/one.m4a')$q$,
      $q$update storage.objects set name = 'selftest_a/raw/two.m4a'
         where bucket_id = 'journal_media' and name = 'selftest_a/raw/one.m4a'$q$) in ('ok:0', '42501')
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into storage.objects (bucket_id, name) values ('journal_media', 'selftest_a/raw/one.m4a')$q$,
      $q$delete from storage.objects where bucket_id = 'journal_media'
         and name = 'selftest_a/raw/one.m4a'$q$) in ('ok:0', '42501', 'P0001')
    and not exists (
      select 1 from pg_policies
      where schemaname = 'storage' and tablename = 'objects'
        and cmd in ('UPDATE', 'DELETE', 'ALL')
        and roles && array['authenticated', 'anon', 'public']::name[]));

  insert into rls_results values (42, 'a signed-out visitor sees no files',
    pg_temp.try_as('anon', no_claims,
      $q$insert into storage.objects (bucket_id, name) values ('journal_media', 'selftest_a/raw/one.m4a')$q$,
      $q$select * from storage.objects where bucket_id = 'journal_media'$q$) in ('ok:0', '42501'));

  -- ===== the prayer and scripture rules =====
  insert into rls_results values (43, 'a prayer is answered on a date and only then, and a note stops at 1,000 characters',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.journal_entries set is_answered = true
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '23514'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.journal_entries set answered_at = now()
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '23514'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.journal_entries set is_answered = true, answered_at = now(), answered_notes = repeat('x', 1001)
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '23514'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.journal_entries set is_answered = true, answered_at = now(), answered_notes = repeat('x', 1000)
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = 'ok:1');

  -- Since 2026-11-08 a heavy moment is a reflection like any other: its person may mark it as a prayer request and mark it
  -- answered (the server never makes one a prayer by itself), and the app still cannot say whether an entry is heavy (check 15).
  insert into rls_results values (44, 'a heavy moment may become a prayer when its person marks it, and the app cannot mark an entry heavy',
    pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.journal_entries (id, user_id, input_type, processing_status, is_crisis, devotional_script)
         values ('a0000000-0000-4000-8000-0000000000c2', 'selftest_a', 'text', 'ready', true, 'a script')$q$,
      $q$update public.journal_entries set is_active_prayer = true
         where id = 'a0000000-0000-4000-8000-0000000000c2'$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.journal_entries (id, user_id, input_type, processing_status, is_crisis, devotional_script)
         values ('a0000000-0000-4000-8000-0000000000c2', 'selftest_a', 'text', 'ready', true, 'a script')$q$,
      $q$update public.journal_entries set is_active_prayer = true, is_answered = true, answered_at = now(),
         answered_notes = 'thank you' where id = 'a0000000-0000-4000-8000-0000000000c2'$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.journal_entries set is_crisis = true
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '42501');

  insert into rls_results values (45, 'verified scripture needs its reference and its text',
    pg_temp.try_as('service_role', no_claims, null,
      $q$update public.journal_entries set scripture_verified = true
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.journal_entries set scripture_verified = true, scripture_reference = 'Psalm 46:10'
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.journal_entries set scripture_verified = true, scripture_reference = 'Psalm 46:10',
         scripture_text = 'Be still, and know that I am God.'
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = 'ok:1');

  insert into rls_results values (46, 'the journal_media bucket also accepts WAV, the spoken devotional''s format',
    exists (select 1 from storage.buckets
            where id = 'journal_media' and 'audio/wav' = any (allowed_mime_types)));

  -- ===== the record of deleted devotionals (step 29b) =====
  insert into rls_results values (47, 'the app cannot read or write the record of deleted devotionals',
    pg_temp.try_as('authenticated', claims_a, null, 'select * from public.deleted_devotionals') = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.deleted_devotionals (entry_id, user_id, made_at)
         values ('a0000000-0000-4000-8000-0000000000d1', 'selftest_a', now())$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.deleted_devotionals set made_at = now()$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null, 'delete from public.deleted_devotionals') = '42501'
    and pg_temp.try_as('anon', no_claims, null, 'select * from public.deleted_devotionals') = '42501'
    and pg_temp.try_as('anon', no_claims, null,
      $q$insert into public.deleted_devotionals (entry_id, user_id, made_at)
         values ('a0000000-0000-4000-8000-0000000000d1', 'selftest_a', now())$q$) = '42501');

  insert into rls_results values (48, 'the server records a deleted devotional once, for a user that exists',
    pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.deleted_devotionals (entry_id, user_id, made_at)
         values ('a0000000-0000-4000-8000-0000000000d1', 'selftest_a', now())$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims,
      $q$insert into public.deleted_devotionals (entry_id, user_id, made_at)
         values ('a0000000-0000-4000-8000-0000000000d1', 'selftest_a', now())$q$,
      $q$insert into public.deleted_devotionals (entry_id, user_id, made_at)
         values ('a0000000-0000-4000-8000-0000000000d1', 'selftest_a', now())$q$) = '23505'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.deleted_devotionals (entry_id, user_id, made_at)
         values ('a0000000-0000-4000-8000-0000000000d2', 'selftest_nobody', now())$q$) = '23503');

  -- A record outlives its reflection and goes with its account (the same pattern as check 32).
  begin
    insert into public.users_profile (id) values ('selftest_d');
    insert into public.journal_entries (id, user_id, input_type)
      values ('d0000000-0000-4000-8000-000000000001', 'selftest_d', 'text');
    insert into public.deleted_devotionals (entry_id, user_id, made_at)
      values ('d0000000-0000-4000-8000-000000000001', 'selftest_d', now());
    delete from public.journal_entries where id = 'd0000000-0000-4000-8000-000000000001';
    select count(*) into n1 from public.deleted_devotionals where entry_id = 'd0000000-0000-4000-8000-000000000001';
    delete from public.users_profile where id = 'selftest_d';
    select count(*) into n2 from public.deleted_devotionals where user_id = 'selftest_d';
    record_ok := n1 = 1 and n2 = 0;
    raise exception 'rollback' using errcode = 'P0001';
  exception when sqlstate 'P0001' then
    null;
  end;
  insert into rls_results values (49, 'a record outlives its reflection and goes with its account', record_ok);

  insert into rls_results values (50, 'the record is closed by row level security as well as by grants',
    exists (select 1 from pg_class where oid = 'public.deleted_devotionals'::regclass and relrowsecurity)
    and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'deleted_devotionals'));

  -- ===== the subscription columns (step 30) =====
  -- Only the server writes when a plan ends and when it last read RevenueCat. A user inserting their own row (claims_n) is
  -- refused only because of the column, the same pattern as check 7.
  insert into rls_results values (51, 'a user cannot change when their subscription ends',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set subscription_expires_at = now() + interval '1 year'
         where id = 'selftest_a'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_n, null,
      $q$insert into public.users_profile (id, subscription_expires_at) values ('selftest_new', now())$q$) = '42501');

  insert into rls_results values (52, 'a user cannot change when their subscription was last checked',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set subscription_synced_at = now() where id = 'selftest_a'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_n, null,
      $q$insert into public.users_profile (id, subscription_synced_at) values ('selftest_new', now())$q$) = '42501');

  insert into rls_results values (53, 'the server writes the plan with its end and the time it checked; the app reads its own',
    pg_temp.try_as('service_role', no_claims, null,
      $q$update public.users_profile set subscription_tier = 'pro', subscription_expires_at = now() + interval '1 hour',
         subscription_synced_at = now() where id = 'selftest_a'$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$select subscription_expires_at, subscription_synced_at from public.users_profile$q$) = 'ok:1');

  -- ===== the exports bucket (step 31) =====
  -- export-data writes {userId}/{exportId}.zip as the server; people only ever get a signed link. No policy names the bucket, so
  -- the app can neither put a file there, read one nor list the folder, its own included.
  insert into rls_results values (54, 'the exports bucket is private, limited to 50 MB and to ZIP files',
    exists (select 1 from storage.buckets
            where id = 'exports' and not public and file_size_limit = 52428800
              and allowed_mime_types = array['application/zip']));

  insert into rls_results values (55, 'a signed-in user can neither upload into, read nor list the exports bucket',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into storage.objects (bucket_id, name) values ('exports', 'selftest_a/one.zip')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into storage.objects (bucket_id, name) values ('exports', 'selftest_a/one.zip')$q$,
      $q$select * from storage.objects where bucket_id = 'exports'$q$) in ('ok:0', '42501')
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into storage.objects (bucket_id, name) values ('exports', 'selftest_a/one.zip')$q$,
      $q$select * from storage.objects where bucket_id = 'exports' and name like 'selftest\_a/%'$q$) in ('ok:0', '42501'));

  insert into rls_results values (56, 'a signed-out visitor sees nothing in the exports bucket and cannot put a file there',
    pg_temp.try_as('anon', no_claims,
      $q$insert into storage.objects (bucket_id, name) values ('exports', 'selftest_a/one.zip')$q$,
      $q$select * from storage.objects where bucket_id = 'exports'$q$) in ('ok:0', '42501')
    and pg_temp.try_as('anon', no_claims, null,
      $q$insert into storage.objects (bucket_id, name) values ('exports', 'selftest_a/one.zip')$q$) = '42501');

  -- ===== Realtime messages (step 33) =====
  -- A change to an entry or an affirmation sends a short message to its owner's private topic, user:{userId}. Only the owner may
  -- receive it, and nobody may send on these topics from the app.
  insert into rls_results values (57, 'the broadcast triggers fire after each row: entries on insert, update and delete, affirmations on insert and update',
    exists (select 1 from pg_trigger t
             where t.tgrelid = 'public.journal_entries'::regclass and t.tgname = 'journal_entries_broadcast'
               and not t.tgisinternal and t.tgenabled <> 'D'
               and t.tgfoid = to_regprocedure('public.broadcast_entry_change()')
               and t.tgtype::int & 1 = 1 and t.tgtype::int & 2 = 0 and t.tgtype::int & 64 = 0
               and t.tgtype::int & 4 = 4 and t.tgtype::int & 16 = 16 and t.tgtype::int & 8 = 8)
    and exists (select 1 from pg_trigger t
             where t.tgrelid = 'public.daily_affirmations'::regclass and t.tgname = 'daily_affirmations_broadcast'
               and not t.tgisinternal and t.tgenabled <> 'D'
               and t.tgfoid = to_regprocedure('public.broadcast_affirmations_change()')
               and t.tgtype::int & 1 = 1 and t.tgtype::int & 2 = 0 and t.tgtype::int & 64 = 0
               and t.tgtype::int & 4 = 4 and t.tgtype::int & 16 = 16 and t.tgtype::int & 8 = 0));

  insert into rls_results values (58, 'the broadcast functions run as their owner with an empty search path, and the app cannot call them',
    (select count(*) = 2
            and bool_and(p.prosecdef and coalesce(p.proconfig, '{}') @> array['search_path=""']
                         and not has_function_privilege('public', p.oid, 'execute')
                         and not has_function_privilege('anon', p.oid, 'execute')
                         and not has_function_privilege('authenticated', p.oid, 'execute'))
       from pg_proc p
      where p.oid in (to_regprocedure('public.broadcast_entry_change()'),
                      to_regprocedure('public.broadcast_affirmations_change()'))));

  -- Offline the stand-in realtime.send fails on purpose while test.realtime_send_fails is on (a hosted one ignores the setting).
  insert into rls_results values (59, 'a change is saved even when its Realtime message cannot be sent',
    pg_temp.try_as('authenticated', claims_a,
      $q$select set_config('test.realtime_send_fails', 'on', true)$q$,
      $q$update public.journal_entries set is_active_prayer = true
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a,
      $q$select set_config('test.realtime_send_fails', 'on', true)$q$,
      $q$update public.daily_affirmations set is_favorite = true
         where id = 'a0000000-0000-4000-8000-0000000000f1'$q$) = 'ok:1');

  probe := pg_temp.message_probe();
  note := case when probe = 'ok' then '' else ' (skipped: ' || probe || ')' end;

  -- An insert, an update by the owner and a delete each send one message, with the entry's id, the operation, its status and its
  -- time, and nothing else. The delete removes the entry's affirmation too, which sends nothing.
  if probe = 'ok' then
    m1 := pg_temp.broadcasts_of('service_role', no_claims,
      $q$insert into public.journal_entries (id, user_id, input_type, processing_status)
         values ('a0000000-0000-4000-8000-0000000000e1', 'selftest_a', 'text', 'processing')$q$);
    m2 := pg_temp.broadcasts_of('authenticated', claims_a,
      $q$update public.journal_entries set is_active_prayer = true
         where id = 'a0000000-0000-4000-8000-000000000001'$q$);
    m3 := pg_temp.broadcasts_of('service_role', no_claims,
      $q$delete from public.journal_entries where id = 'a0000000-0000-4000-8000-000000000001'$q$);
    all_ok := pg_temp.one_message(m1, 'user:selftest_a', 'entry_changed', '["id", "op", "status", "updated_at"]',
                '{"id": "a0000000-0000-4000-8000-0000000000e1", "op": "INSERT", "status": "processing"}')
      and pg_temp.one_message(m2, 'user:selftest_a', 'entry_changed', '["id", "op", "status", "updated_at"]',
                '{"id": "a0000000-0000-4000-8000-000000000001", "op": "UPDATE", "status": "ready"}')
      and pg_temp.one_message(m3, 'user:selftest_a', 'entry_changed', '["id", "op", "status", "updated_at"]',
                '{"id": "a0000000-0000-4000-8000-000000000001", "op": "DELETE", "status": "ready"}');
  end if;
  insert into rls_results values (60, 'a changed entry sends its owner one private message with ids, the operation, a status and a time only' || note,
    case when probe = 'ok' then all_ok end);

  -- A new affirmation and a changed one each send one message with the affirmation's id and its entry's id, and nothing else.
  if probe = 'ok' then
    m1 := pg_temp.broadcasts_of('authenticated', claims_a,
      $q$update public.daily_affirmations set is_favorite = true
         where id = 'a0000000-0000-4000-8000-0000000000f1'$q$);
    m2 := pg_temp.broadcasts_of('service_role', no_claims,
      $q$insert into public.daily_affirmations (id, user_id, entry_id, time_slot, headline, affirmation_text)
         values ('a0000000-0000-4000-8000-0000000000f2', 'selftest_a', 'a0000000-0000-4000-8000-000000000001',
                 'evening', 'h', 't')$q$);
    all_ok := pg_temp.one_message(m1, 'user:selftest_a', 'affirmations_changed', '["entry_id", "id"]',
                '{"id": "a0000000-0000-4000-8000-0000000000f1", "entry_id": "a0000000-0000-4000-8000-000000000001"}')
      and pg_temp.one_message(m2, 'user:selftest_a', 'affirmations_changed', '["entry_id", "id"]',
                '{"id": "a0000000-0000-4000-8000-0000000000f2", "entry_id": "a0000000-0000-4000-8000-000000000001"}');
  end if;
  insert into rls_results values (61, 'a new or changed affirmation sends its owner one private message with ids only' || note,
    case when probe = 'ok' then all_ok end);

  -- One select policy for signed-in users on realtime.messages, and it lets a user join only their own topic, for broadcast
  -- messages only. The live part reads as Realtime does when a private channel is joined.
  select count(*) into n1 from pg_policies
   where schemaname = 'realtime' and tablename = 'messages' and cmd = 'SELECT' and 'authenticated' = any (roles);
  static_ok := n1 = 1 and exists (
    select 1 from pg_policies
     where schemaname = 'realtime' and tablename = 'messages' and policyname = 'user_broadcast_select_own'
       and cmd = 'SELECT' and roles = array['authenticated']::name[]
       and qual like '%realtime.topic()%' and qual like '%requesting_user_id()%' and qual like '%extension%');
  if not static_ok then
    live := false;
    note := '';
  elsif probe <> 'ok' then
    live := null;
    note := ' (live part skipped: ' || probe || ')';
  elsif not has_table_privilege('authenticated', 'realtime.messages', 'select') then
    live := null;
    note := ' (live part skipped: signed-in users may not read realtime.messages)';
  else
    live := pg_temp.reads_as('authenticated', claims_a, 'user:selftest_a') = 'broadcast'
      and pg_temp.reads_as('authenticated', claims_a, 'user:selftest_b') = ''
      and pg_temp.reads_as('anon', no_claims, 'user:selftest_a') in ('', '42501');
    note := '';
  end if;
  insert into rls_results values (62, 'only the owner may join their own topic, and only for broadcast messages' || note, live);

  insert into rls_results values (63, 'no policy lets the app or a visitor send, change or delete a Realtime message',
    not exists (select 1 from pg_policies
                 where schemaname = 'realtime' and tablename = 'messages'
                   and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
                   and roles && array['authenticated', 'anon', 'public']::name[])
    and (probe <> 'ok' or pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into realtime.messages (id, topic, extension, event, payload, private)
         values (gen_random_uuid(), 'user:selftest_a', 'broadcast', 'selftest', '{}'::jsonb, true)$q$) = '42501'));

  -- ===== the run of reflection days (step 33) =====
  -- A user of their own (selftest_s) with entries at noon on given days in a fixed zone, made as the table owner; then the
  -- function as that user. Kiritimati is UTC+14, so a count made in UTC would often land on another day.
  insert into rls_results values (64, 'the run of reflection days counts the caller''s own days with a finished reflection, a heavy moment''s included, up to today or yesterday',
    -- today, yesterday and three days ago: 2 (another user's entry two days ago changes nothing)
    pg_temp.value_as('authenticated', claims_s, array[new_s, entries_s || format(
      $q$('selftest_s', 'text', 'ready', false, 'd', pg_temp.noon(%1$L, 0)), ('selftest_s', 'text', 'ready', false, 'd', pg_temp.noon(%1$L, 1)),
         ('selftest_s', 'text', 'ready', false, 'd', pg_temp.noon(%1$L, 3)), ('selftest_b', 'text', 'ready', false, 'd', pg_temp.noon(%1$L, 2))$q$,
      streak_zone)], streak) = 'ok:2'
    -- a heavy moment with its reflection counts (yesterday); one saved before 2026-11-08, the words only, does not, and a day
    -- with only that breaks the run (two days ago)
    and pg_temp.value_as('authenticated', claims_s, array[new_s, entries_s || format(
      $q$('selftest_s', 'text', 'ready', false, 'd', pg_temp.noon(%1$L, 0)), ('selftest_s', 'text', 'ready', true, 'd', pg_temp.noon(%1$L, 1)),
         ('selftest_s', 'text', 'ready', true, null, pg_temp.noon(%1$L, 2)), ('selftest_s', 'text', 'ready', false, 'd', pg_temp.noon(%1$L, 3))$q$,
      streak_zone)], streak) = 'ok:2'
    -- a day with only a failed, or only a processing, entry breaks the run
    and pg_temp.value_as('authenticated', claims_s, array[new_s, entries_s || format(
      $q$('selftest_s', 'text', 'ready', false, 'd', pg_temp.noon(%1$L, 0)), ('selftest_s', 'text', 'failed', false, null, pg_temp.noon(%1$L, 1)),
         ('selftest_s', 'text', 'ready', false, 'd', pg_temp.noon(%1$L, 2))$q$,
      streak_zone)], streak) = 'ok:1'
    and pg_temp.value_as('authenticated', claims_s, array[new_s, entries_s || format(
      $q$('selftest_s', 'text', 'ready', false, 'd', pg_temp.noon(%1$L, 0)), ('selftest_s', 'text', 'processing', false, null, pg_temp.noon(%1$L, 1)),
         ('selftest_s', 'text', 'ready', false, 'd', pg_temp.noon(%1$L, 2))$q$,
      streak_zone)], streak) = 'ok:1'
    -- the run may end yesterday; with nothing today or yesterday it is 0
    and pg_temp.value_as('authenticated', claims_s, array[new_s, entries_s || format(
      $q$('selftest_s', 'text', 'ready', false, 'd', pg_temp.noon(%1$L, 1)), ('selftest_s', 'text', 'ready', false, 'd', pg_temp.noon(%1$L, 2))$q$,
      streak_zone)], streak) = 'ok:2'
    and pg_temp.value_as('authenticated', claims_s, array[new_s, entries_s || format(
      $q$('selftest_s', 'text', 'ready', false, 'd', pg_temp.noon(%1$L, 2)), ('selftest_s', 'text', 'ready', false, 'd', pg_temp.noon(%1$L, 3))$q$,
      streak_zone)], streak) = 'ok:0'
    -- an unknown zone is refused (22023), also with no entries
    and pg_temp.value_as('authenticated', claims_s, array[new_s],
      $q$select public.reflection_streak_days('Not/AZone')$q$) = '22023'
    -- only a signed-in user may call it (a visitor's call would be refused by the table too, so the grant itself is read)
    and has_function_privilege('authenticated', 'public.reflection_streak_days(text)', 'execute')
    and not has_function_privilege('anon', 'public.reflection_streak_days(text)', 'execute')
    and not has_function_privilege('public', 'public.reflection_streak_days(text)', 'execute')
    and pg_temp.value_as('anon', no_claims, null, $q$select public.reflection_streak_days('UTC')$q$) = '42501');

  -- ===== the validation line (step 36) =====
  insert into rls_results values (65, 'the validation line is optional text of at most 240 characters, a heavy moment''s included',
    exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'journal_entries' and column_name = 'validation_line'
               and data_type = 'text' and is_nullable = 'YES')
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.journal_entries set validation_line = repeat('x', 240)
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.journal_entries set validation_line = repeat('x', 241)
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries (user_id, input_type, is_crisis, validation_line)
         values ('selftest_a', 'text', true, 'What you are carrying right now is real, and you matter to God.')$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries (user_id, input_type, is_crisis, validation_line)
         values ('selftest_a', 'text', true, repeat('x', 241))$q$) = '23514');

  -- The app reads every column of its own entries (a table-wide select), and writes only the five prayer columns it is granted.
  insert into rls_results values (66, 'the app reads the validation line on its own entry and can never write it',
    pg_temp.try_as('authenticated', claims_a,
      $q$update public.journal_entries set validation_line = 'Your week asked a lot of you, and you kept going.'
         where id = 'a0000000-0000-4000-8000-000000000001'$q$,
      $q$select validation_line from public.journal_entries where validation_line is not null$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.journal_entries set validation_line = 'a line of my own'
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '42501'
    and not exists (select 1 from information_schema.column_privileges
                     where table_schema = 'public' and table_name = 'journal_entries' and column_name = 'validation_line'
                       and grantee in ('authenticated', 'anon') and privilege_type in ('INSERT', 'UPDATE')));

  -- ===== heavy moments (2026-11-08) =====
  -- The server saves a heavy moment as it saves any reflection (process-entry gen-v2.4): the entry with its whole reflection, then
  -- its three affirmations. The entry is made as the table owner, which the table's rules refuse as they would the server (the
  -- server's grants are check 34's); the affirmations are made as the server.
  insert into rls_results values (67, 'the server saves a heavy moment whole, and the rules that kept a crisis entry empty are gone',
    pg_temp.try_as('service_role', no_claims,
      $q$insert into public.journal_entries (id, user_id, client_entry_id, input_type, processing_status, is_crisis, transcript,
           dominant_emotion, devotional_title, devotional_script, closing_prayer, validation_line, scripture_reference,
           scripture_text, scripture_verified, devotional_audio_path, devotional_duration_ms)
         values ('a0000000-0000-4000-8000-0000000000c3', 'selftest_a', 'ca000000-0000-4000-8000-0000000000c3', 'text', 'ready',
           true, 'words', 'weary', 'You Are Not Alone', 'a script', 'a prayer', 'What you are carrying is real.',
           'Isaiah 41:10', 'Do not fear, for I am with you;', true, 'selftest_a/devotionals/c3.wav', 90000)$q$,
      $q$insert into public.daily_affirmations (user_id, entry_id, time_slot, headline, affirmation_text) values
           ('selftest_a', 'a0000000-0000-4000-8000-0000000000c3', 'morning', 'h', 't'),
           ('selftest_a', 'a0000000-0000-4000-8000-0000000000c3', 'afternoon', 'h', 't'),
           ('selftest_a', 'a0000000-0000-4000-8000-0000000000c3', 'evening', 'h', 't')$q$) = 'ok:3'
    and not exists (select 1 from pg_constraint
                     where conrelid = 'public.journal_entries'::regclass
                       and conname in ('journal_entries_crisis_check', 'crisis_not_prayer', 'validation_line_crisis'))
    and not exists (select 1 from pg_trigger
                     where tgrelid = 'public.daily_affirmations'::regclass and tgname = 'daily_affirmations_no_crisis')
    and to_regprocedure('public.reject_affirmation_for_crisis_entry()') is null);

  -- ===== affirmation verses (step 37) =====
  -- The server saves a verse as its reference and its words, both or neither, and both short.
  insert into rls_results values (68, 'an affirmation''s verse is its reference and its words, both or neither, and short',
    exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'daily_affirmations' and column_name = 'verse_reference'
               and data_type = 'text' and is_nullable = 'YES')
    and exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'daily_affirmations' and column_name = 'verse_text'
                   and data_type = 'text' and is_nullable = 'YES')
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.daily_affirmations set verse_reference = 'Psalm 46:1',
           verse_text = 'God is our refuge and strength, an ever-present help in times of trouble.'
         where id = 'a0000000-0000-4000-8000-0000000000f1'$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.daily_affirmations set verse_reference = 'Psalm 46:1'
         where id = 'a0000000-0000-4000-8000-0000000000f1'$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.daily_affirmations set verse_text = 'God is our refuge.'
         where id = 'a0000000-0000-4000-8000-0000000000f1'$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.daily_affirmations set verse_reference = 'Psalm 46:1', verse_text = repeat('x', 201)
         where id = 'a0000000-0000-4000-8000-0000000000f1'$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.daily_affirmations set verse_reference = repeat('x', 61), verse_text = 'God is our refuge.'
         where id = 'a0000000-0000-4000-8000-0000000000f1'$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.daily_affirmations set verse_reference = '', verse_text = ''
         where id = 'a0000000-0000-4000-8000-0000000000f1'$q$) = '23514');

  -- The app reads the verse of its own affirmation (a table-wide select) and still writes is_favorite alone.
  insert into rls_results values (69, 'the app reads the verse of its own affirmation, never another''s, and can never write it',
    pg_temp.try_as('authenticated', claims_a,
      $q$update public.daily_affirmations set verse_reference = 'Psalm 23:1', verse_text = 'The LORD is my shepherd.'
         where id in ('a0000000-0000-4000-8000-0000000000f1', 'b0000000-0000-4000-8000-0000000000f1')$q$,
      $q$select verse_reference, verse_text from public.daily_affirmations where verse_reference is not null$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.daily_affirmations set verse_reference = 'Psalm 23:1', verse_text = 'The LORD is my shepherd.'
         where id = 'a0000000-0000-4000-8000-0000000000f1'$q$) = '42501'
    and not exists (select 1 from information_schema.column_privileges
                     where table_schema = 'public' and table_name = 'daily_affirmations'
                       and column_name in ('verse_reference', 'verse_text')
                       and grantee in ('authenticated', 'anon') and privilege_type in ('INSERT', 'UPDATE')));

  -- ===== more affirmations (2026-11-09) =====
  -- The order of the cards: 1 to 10, unique in its entry, filled in by the trigger when the server gives none (the fixture above
  -- took 1 that way, and a multi-row insert takes the next numbers in order).
  insert into rls_results values (70, 'an affirmation has a position from 1 to 10, unique in its entry, filled in when none is given',
    exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'daily_affirmations' and column_name = 'position'
               and is_nullable = 'NO')
    and (select position from public.daily_affirmations where id = 'a0000000-0000-4000-8000-0000000000f1') = 1
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.daily_affirmations (user_id, entry_id, time_slot, headline, affirmation_text, position)
         values ('selftest_a', 'a0000000-0000-4000-8000-000000000001', null, 'h', 't', 0)$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.daily_affirmations (user_id, entry_id, time_slot, headline, affirmation_text, position)
         values ('selftest_a', 'a0000000-0000-4000-8000-000000000001', null, 'h', 't', 11)$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.daily_affirmations (user_id, entry_id, time_slot, headline, affirmation_text, position)
         values ('selftest_a', 'a0000000-0000-4000-8000-000000000001', null, 'h', 't', 1)$q$) = '23505'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$do $d$
         declare p integer;
         begin
           insert into public.daily_affirmations (user_id, entry_id, time_slot, headline, affirmation_text)
             values ('selftest_a', 'a0000000-0000-4000-8000-000000000001', null, 'h', 't'),
                    ('selftest_a', 'a0000000-0000-4000-8000-000000000001', null, 'h', 't');
           select max(position) into p from public.daily_affirmations
            where entry_id = 'a0000000-0000-4000-8000-000000000001';
           if p <> 3 then
             raise exception 'positions were not filled in order: %', p using errcode = 'P0002';
           end if;
         end $d$ $q$) = 'ok:0');

  -- The server moves a lock-screen slot to another affirmation of the same entry in one step: the holder loses it, the other
  -- takes it, a slot that does not exist is refused, and an affirmation of another entry moves nothing (the holder keeps its slot).
  insert into rls_results values (71, 'the server moves a slot to another affirmation of the same entry in one step',
    pg_temp.try_as('service_role', no_claims, null,
      $q$do $d$
         declare new_id uuid;
         begin
           insert into public.daily_affirmations (user_id, entry_id, time_slot, headline, affirmation_text)
             values ('selftest_a', 'a0000000-0000-4000-8000-000000000001', null, 'h2', 't2') returning id into new_id;
           perform public.feature_affirmation('a0000000-0000-4000-8000-000000000001', new_id, 'morning');
           if (select time_slot from public.daily_affirmations where id = 'a0000000-0000-4000-8000-0000000000f1') is not null
              or (select time_slot from public.daily_affirmations where id = new_id) is distinct from 'morning' then
             raise exception 'the slot did not move' using errcode = 'P0002';
           end if;
         end $d$ $q$) = 'ok:0'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.feature_affirmation('a0000000-0000-4000-8000-000000000001',
                                           'a0000000-0000-4000-8000-0000000000f1', 'night')$q$) = '22023'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.feature_affirmation('a0000000-0000-4000-8000-000000000001',
                                           'b0000000-0000-4000-8000-0000000000f1', 'morning')$q$) = 'P0002');

  -- The app and visitors can neither move a slot nor add, reorder or unslot an affirmation: only the server does.
  insert into rls_results values (72, 'the app and visitors can neither move a slot nor add an affirmation',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$select public.feature_affirmation('a0000000-0000-4000-8000-000000000001',
                                           'a0000000-0000-4000-8000-0000000000f1', 'evening')$q$) = '42501'
    and pg_temp.try_as('anon', no_claims, null,
      $q$select public.feature_affirmation('a0000000-0000-4000-8000-000000000001',
                                           'a0000000-0000-4000-8000-0000000000f1', 'evening')$q$) = '42501'
    and not has_function_privilege('authenticated', 'public.feature_affirmation(uuid, uuid, text)', 'execute')
    and not has_function_privilege('anon', 'public.feature_affirmation(uuid, uuid, text)', 'execute')
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.daily_affirmations (user_id, entry_id, time_slot, headline, affirmation_text)
         values ('selftest_a', 'a0000000-0000-4000-8000-000000000001', null, 'h', 't')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.daily_affirmations set position = 5
         where id = 'a0000000-0000-4000-8000-0000000000f1'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.daily_affirmations set time_slot = null
         where id = 'a0000000-0000-4000-8000-0000000000f1'$q$) = '42501');

  -- What the migration made, as it made it: the slot index is partial (two affirmations without a slot are not a clash), the
  -- position trigger and both functions exist, and the slot column is optional.
  insert into rls_results values (73, 'one affirmation per slot is kept by a partial index, and a position is filled by a trigger',
    exists (select 1 from pg_index i join pg_class c on c.oid = i.indexrelid
             where c.relname = 'daily_affirmations_entry_slot_key' and i.indisunique and i.indpred is not null)
    and exists (select 1 from pg_trigger t
                 where t.tgrelid = 'public.daily_affirmations'::regclass and t.tgname = 'daily_affirmations_position')
    and to_regprocedure('public.set_affirmation_position()') is not null
    and to_regprocedure('public.feature_affirmation(uuid, uuid, text)') is not null
    and (select is_nullable from information_schema.columns
          where table_schema = 'public' and table_name = 'daily_affirmations' and column_name = 'time_slot') = 'YES');


  -- ===== Scholar conversations (step 38) =====
  -- Fixtures, made as the table owner: selftest_a has a conversation about its reflection (a question and its answer), and
  -- selftest_b one of its own. They go with their profiles at the end (cascade).
  insert into public.scholar_conversations (id, user_id, entry_id, title)
  values
    ('a0000000-0000-4000-8000-0000000005c1', 'selftest_a', 'a0000000-0000-4000-8000-000000000001', 'A Quiet Question'),
    ('b0000000-0000-4000-8000-0000000005c1', 'selftest_b', null, null);
  insert into public.scholar_messages (id, conversation_id, user_id, role, reply_to, input_type, status, content)
  values
    ('a0000000-0000-4000-8000-0000000005d1', 'a0000000-0000-4000-8000-0000000005c1', 'selftest_a', 'user', null, 'text',
     'ready', '{"blocks": [{"type": "text", "text": "a question"}]}'),
    ('a0000000-0000-4000-8000-0000000005d2', 'a0000000-0000-4000-8000-0000000005c1', 'selftest_a', 'scholar',
     'a0000000-0000-4000-8000-0000000005d1', null, 'ready', '{"blocks": [{"type": "text", "text": "an answer"}]}'),
    ('b0000000-0000-4000-8000-0000000005d1', 'b0000000-0000-4000-8000-0000000005c1', 'selftest_b', 'user', null, 'text',
     'ready', '{"blocks": [{"type": "text", "text": "b question"}]}'),
    ('b0000000-0000-4000-8000-0000000005d2', 'b0000000-0000-4000-8000-0000000005c1', 'selftest_b', 'scholar',
     'b0000000-0000-4000-8000-0000000005d1', null, 'ready', '{"blocks": [{"type": "text", "text": "b answer"}]}');

  -- The four tables, each with row level security on, and none a visitor can read or write.
  insert into rls_results values (74, 'the four Scholar tables exist with row level security on, and a visitor touches none',
    (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
        and c.relname in ('scholar_conversations', 'scholar_messages', 'scholar_usage', 'scholar_safety_daily')) = 4
    and pg_temp.try_as('anon', no_claims, null, 'select * from public.scholar_conversations') = '42501'
    and pg_temp.try_as('anon', no_claims, null, 'select * from public.scholar_messages') = '42501'
    and pg_temp.try_as('anon', no_claims, null, 'select * from public.scholar_usage') = '42501'
    and pg_temp.try_as('anon', no_claims, null, 'select * from public.scholar_safety_daily') = '42501'
    and pg_temp.try_as('anon', no_claims, null,
      $q$insert into public.scholar_conversations (id, user_id) values (gen_random_uuid(), 'selftest_a')$q$) = '42501'
    and pg_temp.try_as('anon', no_claims, null,
      $q$delete from public.scholar_conversations where id = 'a0000000-0000-4000-8000-0000000005c1'$q$) = '42501');

  -- A person reads their own conversations and messages, and never another person's.
  insert into rls_results values (75, 'a person reads their own Scholar conversations and messages and nobody else''s',
    pg_temp.try_as('authenticated', claims_a, null, 'select * from public.scholar_conversations') = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, null, 'select * from public.scholar_messages') = 'ok:2'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$select * from public.scholar_conversations where id = 'b0000000-0000-4000-8000-0000000005c1'$q$) = 'ok:0'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$select * from public.scholar_messages where conversation_id = 'b0000000-0000-4000-8000-0000000005c1'$q$) = 'ok:0');

  -- The title, the heavy mark and every message are the server's: the app inserts and updates nothing.
  insert into rls_results values (76, 'the app cannot insert or update a Scholar conversation or message',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.scholar_conversations (id, user_id) values (gen_random_uuid(), 'selftest_a')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.scholar_messages (id, conversation_id, user_id, role, content)
         values (gen_random_uuid(), 'a0000000-0000-4000-8000-0000000005c1', 'selftest_a', 'user', null)$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.scholar_conversations set title = 'Mine' where id = 'a0000000-0000-4000-8000-0000000005c1'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.scholar_conversations set is_heavy = false
         where id = 'a0000000-0000-4000-8000-0000000005c1'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.scholar_messages set content = null where id = 'a0000000-0000-4000-8000-0000000005d2'$q$) = '42501'
    and not exists (select 1 from information_schema.column_privileges
                     where table_schema = 'public' and table_name in ('scholar_conversations', 'scholar_messages')
                       and grantee in ('authenticated', 'anon') and privilege_type in ('INSERT', 'UPDATE')));

  -- The app deletes its own conversation, and the messages go with it; another person's stays, and a message cannot be deleted
  -- on its own. A delete with no filter shows what the delete policy alone allows (with a filter, the select policy hides another
  -- person's row anyway).
  insert into rls_results values (77, 'the app deletes its own Scholar conversation with its messages, and never another''s',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$delete from public.scholar_conversations where id = 'b0000000-0000-4000-8000-0000000005c1'$q$) = 'ok:0'
    and pg_temp.try_as('authenticated', claims_a, null, 'delete from public.scholar_conversations') = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$delete from public.scholar_messages where id = 'a0000000-0000-4000-8000-0000000005d2'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$do $d$
         begin
           delete from public.scholar_conversations where id = 'a0000000-0000-4000-8000-0000000005c1';
           if not found then
             raise exception 'the conversation was not deleted' using errcode = 'P0002';
           end if;
           if exists (select 1 from public.scholar_messages
                       where conversation_id = 'a0000000-0000-4000-8000-0000000005c1') then
             raise exception 'the messages stayed' using errcode = 'P0002';
           end if;
         end $d$ $q$) = 'ok:0');

  -- One conversation per reflection per person; any number with no reflection.
  insert into rls_results values (78, 'one Scholar conversation per reflection per person (a second is refused)',
    pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_conversations (id, user_id, entry_id)
         values (gen_random_uuid(), 'selftest_a', 'a0000000-0000-4000-8000-000000000001')$q$) = '23505'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_conversations (id, user_id, entry_id)
         values (gen_random_uuid(), 'selftest_a', null), (gen_random_uuid(), 'selftest_a', null)$q$) = 'ok:2'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_conversations (id, user_id, entry_id)
         values (gen_random_uuid(), 'selftest_b', 'a0000000-0000-4000-8000-000000000001')$q$) = '23503');

  -- An answer points at a question, a question points at nothing, and a question has one answer.
  insert into rls_results values (79, 'a Scholar answer points at a question, a question at nothing, and one answer each',
    pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_messages (id, conversation_id, user_id, role, reply_to)
         values (gen_random_uuid(), 'a0000000-0000-4000-8000-0000000005c1', 'selftest_a', 'scholar', null)$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_messages (id, conversation_id, user_id, role, reply_to)
         values (gen_random_uuid(), 'a0000000-0000-4000-8000-0000000005c1', 'selftest_a', 'user',
                 'a0000000-0000-4000-8000-0000000005d1')$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_messages (id, conversation_id, user_id, role, reply_to)
         values (gen_random_uuid(), 'a0000000-0000-4000-8000-0000000005c1', 'selftest_a', 'scholar',
                 'a0000000-0000-4000-8000-0000000005d1')$q$) = '23505'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_messages (id, conversation_id, user_id, role, reply_to)
         values (gen_random_uuid(), 'a0000000-0000-4000-8000-0000000005c1', 'selftest_a', 'scholar', gen_random_uuid())$q$)
      = '23503'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_messages (id, conversation_id, user_id, role)
         values (gen_random_uuid(), 'b0000000-0000-4000-8000-0000000005c1', 'selftest_a', 'user')$q$) = '23503');

  -- A message's role, status and input type come from their lists, and its content is at most 16 KB.
  insert into rls_results values (80, 'a Scholar message''s role, status and input type are from their lists, content at most 16 KB',
    pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_messages (id, conversation_id, user_id, role)
         values (gen_random_uuid(), 'a0000000-0000-4000-8000-0000000005c1', 'selftest_a', 'admin')$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_messages (id, conversation_id, user_id, role, status)
         values (gen_random_uuid(), 'a0000000-0000-4000-8000-0000000005c1', 'selftest_a', 'user', 'done')$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_messages (id, conversation_id, user_id, role, input_type)
         values (gen_random_uuid(), 'a0000000-0000-4000-8000-0000000005c1', 'selftest_a', 'user', 'voice')$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_messages (id, conversation_id, user_id, role, content)
         values (gen_random_uuid(), 'a0000000-0000-4000-8000-0000000005c1', 'selftest_a', 'user',
                 jsonb_build_object('blocks', jsonb_build_array(
                   jsonb_build_object('type', 'text', 'text', repeat('x', 20000)))))$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_messages (id, conversation_id, user_id, role, input_type, status, content)
         values (gen_random_uuid(), 'a0000000-0000-4000-8000-0000000005c1', 'selftest_a', 'user', 'audio', 'pending', null)$q$)
      = 'ok:1');

  -- Deleting a reflection deletes its conversation and messages (delete-entry deletes the reflection as the server).
  insert into rls_results values (81, 'deleting a reflection removes its Scholar conversation and messages',
    pg_temp.try_as('service_role', no_claims, null,
      $q$do $d$
         begin
           delete from public.journal_entries where id = 'a0000000-0000-4000-8000-000000000001';
           if exists (select 1 from public.scholar_conversations where id = 'a0000000-0000-4000-8000-0000000005c1')
              or exists (select 1 from public.scholar_messages
                          where conversation_id = 'a0000000-0000-4000-8000-0000000005c1') then
             raise exception 'the conversation stayed' using errcode = 'P0002';
           end if;
         end $d$ $q$) = 'ok:0');

  -- Deleting the profile removes its conversations, messages and usage (account deletion deletes the profile).
  insert into rls_results values (82, 'deleting the profile removes its Scholar conversations, messages and usage',
    pg_temp.try_as('service_role', no_claims, null,
      $q$do $d$
         begin
           insert into public.users_profile (id) values ('selftest_e');
           insert into public.scholar_conversations (id, user_id)
             values ('e0000000-0000-4000-8000-0000000005c1', 'selftest_e');
           insert into public.scholar_messages (id, conversation_id, user_id, role)
             values ('e0000000-0000-4000-8000-0000000005d1', 'e0000000-0000-4000-8000-0000000005c1', 'selftest_e', 'user');
           insert into public.scholar_usage (user_id, day, messages) values ('selftest_e', current_date, 1);
           delete from public.users_profile where id = 'selftest_e';
           if exists (select 1 from public.scholar_conversations where user_id = 'selftest_e')
              or exists (select 1 from public.scholar_messages where user_id = 'selftest_e')
              or exists (select 1 from public.scholar_usage where user_id = 'selftest_e') then
             raise exception 'rows stayed' using errcode = 'P0002';
           end if;
         end $d$ $q$) = 'ok:0');

  -- The usage table is the server's alone, and its counter adds to a day's row (making it the first time).
  insert into rls_results values (83, 'the Scholar usage table is invisible to the app, and bump_scholar_usage adds to a day',
    pg_temp.try_as('authenticated', claims_a, null, 'select * from public.scholar_usage') = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.scholar_usage (user_id, day, messages) values ('selftest_a', current_date, 0)$q$) = '42501'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$do $d$
         begin
           perform public.bump_scholar_usage('selftest_a', date '2000-01-01', 1, 0);
           perform public.bump_scholar_usage('selftest_a', date '2000-01-01', 2, 1);
           if (select messages from public.scholar_usage where user_id = 'selftest_a' and day = date '2000-01-01') <> 3
              or (select listens from public.scholar_usage where user_id = 'selftest_a' and day = date '2000-01-01') <> 1 then
             raise exception 'the counts did not add up' using errcode = 'P0002';
           end if;
         end $d$ $q$) = 'ok:0'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.bump_scholar_usage('selftest_a', date '2000-01-01', -1, 0)$q$) = '22023');

  -- The safety table is the server's alone, holds no person, and its counter takes only its nine names.
  insert into rls_results values (84, 'the Scholar safety table is invisible to the app, and its counter takes nine names only',
    pg_temp.try_as('authenticated', claims_a, null, 'select * from public.scholar_safety_daily') = '42501'
    and not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'scholar_safety_daily'
                       and column_name in ('user_id', 'conversation_id', 'message_id'))
    and pg_temp.try_as('service_role', no_claims, null,
      $q$do $d$
         begin
           perform public.bump_scholar_safety(date '2000-01-01', 'screened');
           perform public.bump_scholar_safety(date '2000-01-01', 'screened');
           perform public.bump_scholar_safety(date '2000-01-01', 'free_answered');
           if (select screened from public.scholar_safety_daily where day = date '2000-01-01') <> 2
              or (select free_answered from public.scholar_safety_daily where day = date '2000-01-01') <> 1
              or (select flagged_phrase from public.scholar_safety_daily where day = date '2000-01-01') <> 0 then
             raise exception 'the counts are wrong' using errcode = 'P0002';
           end if;
         end $d$ $q$) = 'ok:0'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.bump_scholar_safety(date '2000-01-01', 'day')$q$) = '22023'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.bump_scholar_safety(date '2000-01-01', 'screened = 99, free_answered')$q$) = '22023');

  -- Only the server may run the two counters.
  insert into rls_results values (85, 'the two Scholar counters can be run by the server only',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$select public.bump_scholar_usage('selftest_a', current_date, 1, 0)$q$) = '42501'
    and pg_temp.try_as('anon', no_claims, null,
      $q$select public.bump_scholar_safety(current_date, 'screened')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$select public.bump_scholar_safety(current_date, 'screened')$q$) = '42501'
    and not has_function_privilege('authenticated', 'public.bump_scholar_usage(text, date, integer, integer)', 'execute')
    and not has_function_privilege('anon', 'public.bump_scholar_usage(text, date, integer, integer)', 'execute')
    and not has_function_privilege('authenticated', 'public.bump_scholar_safety(date, text)', 'execute')
    and not has_function_privilege('anon', 'public.bump_scholar_safety(date, text)', 'execute')
    and has_function_privilege('service_role', 'public.bump_scholar_usage(text, date, integer, integer)', 'execute')
    and has_function_privilege('service_role', 'public.bump_scholar_safety(date, text)', 'execute'));

  -- ===== Help lines (supabase/migrations/20261111130000_help_lines.sql) =====
  -- The server saves a heavy moment's help line, one of four words, and no other entry may hold one.
  insert into rls_results values (86, 'a heavy moment holds one of four help lines, and no other entry holds one',
    pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries (user_id, input_type, is_crisis, help_line)
         values ('selftest_a', 'text', true, 'abuse')$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries (user_id, input_type, is_crisis, help_line)
         values ('selftest_a', 'text', true, 'emergency')$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries (user_id, input_type, is_crisis, help_line)
         values ('selftest_a', 'text', true, null)$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries (user_id, input_type, is_crisis, help_line)
         values ('selftest_a', 'text', true, 'shelter')$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries (user_id, input_type, is_crisis, help_line)
         values ('selftest_a', 'text', false, 'crisis')$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.journal_entries set help_line = 'crisis'
         where id = 'a0000000-0000-4000-8000-000000000001' and not is_crisis$q$) = '23514');

  -- The app reads its own entries' help line and its own closing time, and writes neither; the server writes the closing time.
  insert into rls_results values (87, 'the app reads a help line and Scholar''s closing time, and only the server writes them',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$select help_line from public.journal_entries where id = 'a0000000-0000-4000-8000-000000000001'$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$select scholar_closed_at from public.users_profile where id = 'selftest_a'$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.journal_entries set help_line = null
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set scholar_closed_at = now() where id = 'selftest_a'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set scholar_closed_at = null where id = 'selftest_a'$q$) = '42501'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.users_profile set scholar_closed_at = now() where id = 'selftest_a'$q$) = 'ok:1'
    and pg_temp.try_as('anon', no_claims, null,
      $q$select scholar_closed_at from public.users_profile$q$) = '42501');

  -- What the migration made, as it made it: two optional columns and the two rules.
  insert into rls_results values (88, 'the help line and Scholar''s closing time are optional columns with their two rules',
    (select data_type || ':' || is_nullable from information_schema.columns
      where table_schema = 'public' and table_name = 'journal_entries' and column_name = 'help_line') = 'text:YES'
    and (select data_type || ':' || is_nullable from information_schema.columns
          where table_schema = 'public' and table_name = 'users_profile' and column_name = 'scholar_closed_at')
        = 'timestamp with time zone:YES'
    and (select count(*) from pg_constraint
          where conrelid = 'public.journal_entries'::regclass and conname in ('help_line_kind', 'help_line_crisis')) = 2);

  -- ===== Voice sessions (supabase/migrations/20261113120000_scholar_voice.sql) =====
  -- The server's own record of each live talk: whose it is, its cap, how long it ran and how many turns it had.
  insert into rls_results values (89, 'the server records a talk, within the table''s rules',
    pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_voice_sessions (id, user_id, conversation_id, voice, cap_seconds)
         values (gen_random_uuid(), 'selftest_a', gen_random_uuid(), 'warm', 600)$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_voice_sessions (id, user_id, conversation_id, voice, cap_seconds, seconds, turns, is_heavy)
         values (gen_random_uuid(), 'selftest_a', gen_random_uuid(), 'storyteller', null, 1900, 80, true)$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_voice_sessions (id, user_id, conversation_id, voice, seconds)
         values (gen_random_uuid(), 'selftest_a', gen_random_uuid(), 'warm', 1901)$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_voice_sessions (id, user_id, conversation_id, voice, seconds)
         values (gen_random_uuid(), 'selftest_a', gen_random_uuid(), 'warm', -1)$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_voice_sessions (id, user_id, conversation_id, voice, turns)
         values (gen_random_uuid(), 'selftest_a', gen_random_uuid(), 'warm', -1)$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_voice_sessions (id, user_id, conversation_id, voice, cap_seconds)
         values (gen_random_uuid(), 'selftest_a', gen_random_uuid(), 'warm', 29)$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_voice_sessions (id, user_id, conversation_id, voice, cap_seconds)
         values (gen_random_uuid(), 'selftest_a', gen_random_uuid(), 'warm', 601)$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_voice_sessions (id, user_id, conversation_id, voice)
         values (gen_random_uuid(), 'selftest_a', gen_random_uuid(), '')$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_voice_sessions (id, user_id, conversation_id, voice)
         values (gen_random_uuid(), 'selftest_a', gen_random_uuid(), repeat('v', 25))$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_voice_sessions (id, user_id, conversation_id, voice)
         values (gen_random_uuid(), 'selftest_nobody', gen_random_uuid(), 'warm')$q$) = '23503'
    and pg_temp.try_as('service_role', no_claims,
      $q$insert into public.scholar_voice_sessions (id, user_id, conversation_id, voice)
         values ('f0000000-0000-4000-8000-0000000000b1', 'selftest_a', gen_random_uuid(), 'warm')$q$,
      $q$insert into public.scholar_voice_sessions (id, user_id, conversation_id, voice)
         values ('f0000000-0000-4000-8000-0000000000b1', 'selftest_a', gen_random_uuid(), 'warm')$q$) = '23505');

  insert into rls_results values (90, 'the app and a visitor can neither read nor write a talk''s record',
    pg_temp.try_as('authenticated', claims_a, null, 'select * from public.scholar_voice_sessions') = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.scholar_voice_sessions (id, user_id, conversation_id, voice)
         values (gen_random_uuid(), 'selftest_a', gen_random_uuid(), 'warm')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.scholar_voice_sessions set seconds = 0$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null, 'delete from public.scholar_voice_sessions') = '42501'
    and pg_temp.try_as('anon', no_claims, null, 'select * from public.scholar_voice_sessions') = '42501'
    and pg_temp.try_as('anon', no_claims, null,
      $q$insert into public.scholar_voice_sessions (id, user_id, conversation_id, voice)
         values (gen_random_uuid(), 'selftest_a', gen_random_uuid(), 'warm')$q$) = '42501'
    and exists (select 1 from pg_class where oid = 'public.scholar_voice_sessions'::regclass and relrowsecurity)
    and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'scholar_voice_sessions'));

  -- A talk's record follows its account, and it outlives its conversation: deleting a conversation gives no talk time back.
  begin
    insert into public.users_profile (id) values ('selftest_v');
    insert into public.scholar_conversations (id, user_id) values ('f0000000-0000-4000-8000-000000000001', 'selftest_v');
    insert into public.scholar_voice_sessions (id, user_id, conversation_id, voice, seconds)
      values ('f0000000-0000-4000-8000-0000000000a1', 'selftest_v', 'f0000000-0000-4000-8000-000000000001', 'warm', 120);
    delete from public.scholar_conversations where id = 'f0000000-0000-4000-8000-000000000001';
    select count(*) into n1 from public.scholar_voice_sessions where id = 'f0000000-0000-4000-8000-0000000000a1';
    voice_outlives := n1 = 1;
    delete from public.users_profile where id = 'selftest_v';
    select count(*) into n2 from public.scholar_voice_sessions where user_id = 'selftest_v';
    voice_cascade := n2 = 0;
    raise exception 'rollback' using errcode = 'P0001';
  exception when others then
    -- The block always ends here: by its own rollback, or by a rule that refused a step (what it had not proven stays false).
    null;
  end;
  insert into rls_results values (91, 'a talk''s record goes with its account', voice_cascade);
  insert into rls_results values (92, 'a talk''s record outlives its conversation: no foreign key ties them',
    voice_outlives
    and not exists (select 1 from pg_constraint
                     where conrelid = 'public.scholar_voice_sessions'::regclass and contype = 'f'
                       and confrelid = 'public.scholar_conversations'::regclass));

  -- ===== Scholar's credits (supabase/migrations/20261118120000_scholar_credits.sql) =====
  -- A Pro account's messages and answers read aloud spend credits from a window that renews a day after its first spend. Only the
  -- server spends; the app reads its own row.
  insert into rls_results values (93, 'the server spends credits, within the function''s and the table''s rules',
    pg_temp.try_as('service_role', no_claims, null,
      $q$select public.spend_scholar_credits('selftest_a', 4, 400, 86400)$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.spend_scholar_credits('selftest_a', 0, 400, 86400)$q$) = '22023'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.spend_scholar_credits('selftest_a', 4, 0, 86400)$q$) = '22023'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.spend_scholar_credits('selftest_a', 4, 400, 59)$q$) = '22023'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.spend_scholar_credits('selftest_a', null, 400, 86400)$q$) = '22023'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.spend_scholar_credits('selftest_nobody', 4, 400, 86400)$q$) = '23503'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_credits (user_id, used, allowance, renews_at) values ('selftest_a', -1, 400, now())$q$)
        = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_credits (user_id, used, allowance, renews_at) values ('selftest_a', 0, 0, now())$q$)
        = '23514'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$select public.spend_scholar_credits('selftest_a', 4, 400, 86400)$q$) = '42501'
    and pg_temp.try_as('anon', no_claims, null,
      $q$select public.spend_scholar_credits('selftest_a', 4, 400, 86400)$q$) = '42501'
    -- The refusal above would come from the table even if the function were granted (it runs as the caller), so the grant itself
    -- is checked too: only the server may run it.
    and not has_function_privilege('authenticated', 'public.spend_scholar_credits(text, integer, integer, integer)', 'execute')
    and not has_function_privilege('anon', 'public.spend_scholar_credits(text, integer, integer, integer)', 'execute')
    and has_function_privilege('service_role', 'public.spend_scholar_credits(text, integer, integer, integer)', 'execute'));

  -- The window: a first spend starts it a day ahead, a second adds to it, an ended one starts again, a running one keeps its end.
  insert into rls_results values (94, 'credits renew a day after the first spend, and a running window keeps its end',
    pg_temp.value_as('service_role', no_claims,
      array[$q$select public.spend_scholar_credits('selftest_a', 4, 400, 86400)$q$,
            $q$select public.spend_scholar_credits('selftest_a', 4, 400, 86400)$q$],
      $q$select used || ':' || allowance || ':' || (renews_at > now() + interval '23 hours')::text
           from public.scholar_credits where user_id = 'selftest_a'$q$) = 'ok:8:400:true'
    and pg_temp.value_as('service_role', no_claims,
      array[$q$insert into public.scholar_credits (user_id, used, allowance, renews_at)
               values ('selftest_a', 300, 400, now() - interval '1 minute')$q$,
            $q$select public.spend_scholar_credits('selftest_a', 4, 500, 86400)$q$],
      $q$select used || ':' || allowance || ':' || (renews_at > now() + interval '23 hours')::text
           from public.scholar_credits where user_id = 'selftest_a'$q$) = 'ok:4:500:true'
    and pg_temp.value_as('service_role', no_claims,
      array[$q$insert into public.scholar_credits (user_id, used, allowance, renews_at)
               values ('selftest_a', 10, 400, now() + interval '2 hours')$q$,
            $q$select public.spend_scholar_credits('selftest_a', 3, 400, 86400)$q$],
      $q$select used || ':' || (renews_at < now() + interval '3 hours')::text
           from public.scholar_credits where user_id = 'selftest_a'$q$) = 'ok:13:true');

  -- The app sees its own row and no other, and can write nothing; a visitor sees nothing.
  insert into rls_results values (95, 'the app reads only its own credits and cannot write them; a visitor reads nothing',
    pg_temp.value_as('authenticated', claims_a,
      array[$q$insert into public.scholar_credits (user_id, used, allowance, renews_at)
               values ('selftest_a', 12, 400, now() + interval '5 hours'), ('selftest_b', 30, 400, now() + interval '5 hours')$q$],
      $q$select string_agg(user_id || ':' || used, ',') from public.scholar_credits$q$) = 'ok:selftest_a:12'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.scholar_credits (user_id, used, allowance, renews_at) values ('selftest_a', 0, 400, now())$q$)
        = '42501'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.scholar_credits (user_id, used, allowance, renews_at) values ('selftest_a', 9, 400, now())$q$,
      $q$update public.scholar_credits set used = 0$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.scholar_credits (user_id, used, allowance, renews_at) values ('selftest_a', 9, 400, now())$q$,
      $q$delete from public.scholar_credits$q$) = '42501'
    and pg_temp.try_as('anon', no_claims, null, 'select * from public.scholar_credits') = '42501'
    and exists (select 1 from pg_class where oid = 'public.scholar_credits'::regclass and relrowsecurity)
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'scholar_credits') = 1);

  -- A person's credits go with their account.
  insert into rls_results values (96, 'a person''s credits go with their account',
    pg_temp.value_as('service_role', no_claims,
      array[$q$insert into public.users_profile (id) values ('selftest_cr')$q$,
            $q$select public.spend_scholar_credits('selftest_cr', 4, 400, 86400)$q$],
      $q$select count(*)::text from public.scholar_credits where user_id = 'selftest_cr'$q$) = 'ok:1'
    and pg_temp.value_as('service_role', no_claims,
      array[$q$insert into public.users_profile (id) values ('selftest_cr')$q$,
            $q$select public.spend_scholar_credits('selftest_cr', 4, 400, 86400)$q$,
            $q$delete from public.users_profile where id = 'selftest_cr'$q$],
      $q$select count(*)::text from public.scholar_credits where user_id = 'selftest_cr'$q$) = 'ok:0');

  -- ===== The free conversation (supabase/migrations/20261120120000_scholar_free_conversation.sql) =====
  -- An account that is not Pro has one free conversation with Scholar, ever. Only the server writes its record; the app reads its
  -- own row. The record outlives its conversation, so deleting the conversation gives nothing back.
  insert into rls_results values (97, 'the server records the free conversation, within the functions'' and the table''s rules',
    pg_temp.try_as('service_role', no_claims, null,
      $q$select public.use_scholar_free_message('selftest_a', 'cf000000-0000-4000-8000-000000000001')$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.claim_scholar_free_conversation('selftest_a', 'cf000000-0000-4000-8000-000000000001')$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.use_scholar_free_message(null, 'cf000000-0000-4000-8000-000000000001')$q$) = '22023'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.use_scholar_free_message('selftest_a', null)$q$) = '22023'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.claim_scholar_free_conversation('selftest_a', null)$q$) = '22023'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.use_scholar_free_message('selftest_nobody', 'cf000000-0000-4000-8000-000000000001')$q$) = '23503'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.claim_scholar_free_conversation('selftest_nobody', 'cf000000-0000-4000-8000-000000000001')$q$)
        = '23503'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.scholar_free_use (user_id, conversation_id, messages)
           values ('selftest_a', 'cf000000-0000-4000-8000-000000000001', -1)$q$) = '23514'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$select public.use_scholar_free_message('selftest_a', 'cf000000-0000-4000-8000-000000000001')$q$) = '42501'
    and pg_temp.try_as('anon', no_claims, null,
      $q$select public.claim_scholar_free_conversation('selftest_a', 'cf000000-0000-4000-8000-000000000001')$q$) = '42501'
    -- The functions run as the caller, so the table would refuse an app role anyway: the grants themselves are checked too.
    and not has_function_privilege('authenticated', 'public.use_scholar_free_message(text, uuid)', 'execute')
    and not has_function_privilege('anon', 'public.use_scholar_free_message(text, uuid)', 'execute')
    and has_function_privilege('service_role', 'public.use_scholar_free_message(text, uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.claim_scholar_free_conversation(text, uuid)', 'execute')
    and not has_function_privilege('anon', 'public.claim_scholar_free_conversation(text, uuid)', 'execute')
    and has_function_privilege('service_role', 'public.claim_scholar_free_conversation(text, uuid)', 'execute'));

  -- The first message claims its conversation, a later one there is added, one in another conversation changes nothing; a talk
  -- claims the conversation it starts in only when nothing has, counts no message, and answers the conversation that holds it.
  insert into rls_results values (98, 'one free conversation: the first claims it, others change nothing, a talk claims only when free',
    pg_temp.value_as('service_role', no_claims,
      array[$q$select public.use_scholar_free_message('selftest_a', 'cf000000-0000-4000-8000-000000000001')$q$,
            $q$select public.use_scholar_free_message('selftest_a', 'cf000000-0000-4000-8000-000000000001')$q$,
            $q$select public.use_scholar_free_message('selftest_a', 'cf000000-0000-4000-8000-000000000002')$q$],
      $q$select conversation_id || ':' || messages from public.scholar_free_use where user_id = 'selftest_a'$q$)
        = 'ok:cf000000-0000-4000-8000-000000000001:2'
    and pg_temp.value_as('service_role', no_claims,
      array[$q$select public.claim_scholar_free_conversation('selftest_a', 'cf000000-0000-4000-8000-000000000002')$q$],
      $q$select conversation_id || ':' || messages from public.scholar_free_use where user_id = 'selftest_a'$q$)
        = 'ok:cf000000-0000-4000-8000-000000000002:0'
    and pg_temp.value_as('service_role', no_claims,
      array[$q$select public.use_scholar_free_message('selftest_a', 'cf000000-0000-4000-8000-000000000001')$q$],
      $q$select public.claim_scholar_free_conversation('selftest_a', 'cf000000-0000-4000-8000-000000000002')::text$q$)
        = 'ok:cf000000-0000-4000-8000-000000000001'
    and pg_temp.value_as('service_role', no_claims,
      array[$q$select public.claim_scholar_free_conversation('selftest_a', 'cf000000-0000-4000-8000-000000000002')$q$,
            $q$select public.use_scholar_free_message('selftest_a', 'cf000000-0000-4000-8000-000000000002')$q$,
            $q$select public.use_scholar_free_message('selftest_a', 'cf000000-0000-4000-8000-000000000001')$q$],
      $q$select conversation_id || ':' || messages from public.scholar_free_use where user_id = 'selftest_a'$q$)
        = 'ok:cf000000-0000-4000-8000-000000000002:1');

  -- The app sees its own row and no other, and can write nothing; a visitor sees nothing.
  insert into rls_results values (99, 'the app reads only its own free conversation and cannot write it; a visitor reads nothing',
    pg_temp.value_as('authenticated', claims_a,
      array[$q$insert into public.scholar_free_use (user_id, conversation_id, messages)
               values ('selftest_a', 'cf000000-0000-4000-8000-000000000001', 3),
                      ('selftest_b', 'cf000000-0000-4000-8000-000000000002', 5)$q$],
      $q$select string_agg(user_id || ':' || messages, ',') from public.scholar_free_use$q$) = 'ok:selftest_a:3'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.scholar_free_use (user_id, conversation_id)
           values ('selftest_a', 'cf000000-0000-4000-8000-000000000001')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.scholar_free_use (user_id, conversation_id, messages)
           values ('selftest_a', 'cf000000-0000-4000-8000-000000000001', 8)$q$,
      $q$update public.scholar_free_use set messages = 0$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.scholar_free_use (user_id, conversation_id, messages)
           values ('selftest_a', 'cf000000-0000-4000-8000-000000000001', 8)$q$,
      $q$delete from public.scholar_free_use$q$) = '42501'
    and pg_temp.try_as('anon', no_claims, null, 'select * from public.scholar_free_use') = '42501'
    and exists (select 1 from pg_class where oid = 'public.scholar_free_use'::regclass and relrowsecurity)
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'scholar_free_use') = 1);

  -- The record goes with its account, and outlives its conversation: no foreign key ties them, so deleting gives nothing back.
  insert into rls_results values (100, 'the free conversation''s record goes with its account and outlives its conversation',
    pg_temp.value_as('service_role', no_claims,
      array[$q$insert into public.users_profile (id) values ('selftest_fr')$q$,
            $q$select public.use_scholar_free_message('selftest_fr', 'cf000000-0000-4000-8000-000000000003')$q$],
      $q$select count(*)::text from public.scholar_free_use where user_id = 'selftest_fr'$q$) = 'ok:1'
    and pg_temp.value_as('service_role', no_claims,
      array[$q$insert into public.users_profile (id) values ('selftest_fr')$q$,
            $q$select public.use_scholar_free_message('selftest_fr', 'cf000000-0000-4000-8000-000000000003')$q$,
            $q$delete from public.users_profile where id = 'selftest_fr'$q$],
      $q$select count(*)::text from public.scholar_free_use where user_id = 'selftest_fr'$q$) = 'ok:0'
    and pg_temp.value_as('service_role', no_claims,
      array[$q$insert into public.scholar_conversations (id, user_id)
               values ('cf000000-0000-4000-8000-000000000004', 'selftest_a')$q$,
            $q$select public.use_scholar_free_message('selftest_a', 'cf000000-0000-4000-8000-000000000004')$q$,
            $q$delete from public.scholar_conversations where id = 'cf000000-0000-4000-8000-000000000004'$q$],
      $q$select conversation_id || ':' || messages from public.scholar_free_use where user_id = 'selftest_a'$q$)
        = 'ok:cf000000-0000-4000-8000-000000000004:1'
    and not exists (select 1 from pg_constraint
                     where conrelid = 'public.scholar_free_use'::regclass and contype = 'f'
                       and confrelid = 'public.scholar_conversations'::regclass));

  -- ===== A prayer of the person's own (supabase/migrations/20261216120000_prayers_of_their_own.sql) =====
  -- The server saves a prayer as a row in 'prayer': its day, its words, no devotional. Since prompt 44 (one entry, two views) it
  -- may be on no list: an entry saved from Today that asks for nothing, or one the person removed from Prayers. Any other shape
  -- is refused, and the status check still refuses a word it does not know.
  insert into rls_results values (101, 'a saved entry is accepted, tracked or not, and a prayer row without its shape is refused',
    pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries
           (user_id, input_type, processing_status, prayed_at, transcript, is_active_prayer, prayer_title)
         values ('selftest_a', 'text', 'prayer', now(), 'Lord, guide me in this new job.', true, 'My new job')$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries
           (user_id, input_type, processing_status, prayed_at, transcript, is_answered, answered_at)
         values ('selftest_a', 'audio', 'prayer', now(), 'Thank you for the answer.', true, now())$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries
           (user_id, input_type, processing_status, prayed_at, transcript, is_active_prayer, devotional_script)
         values ('selftest_a', 'text', 'prayer', now(), 'Lord, guide me.', true, 'A devotional.')$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries (user_id, input_type, processing_status, transcript, is_active_prayer)
         values ('selftest_a', 'text', 'prayer', 'Lord, guide me.', true)$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries (user_id, input_type, processing_status, prayed_at, is_active_prayer)
         values ('selftest_a', 'audio', 'prayer', now(), true)$q$) = '23514'
    -- An entry on no list (prompt 44): a saved entry that is not a prayer request.
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries (user_id, input_type, processing_status, prayed_at, transcript)
         values ('selftest_a', 'text', 'prayer', now(), 'Today was long and I am tired.')$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries (user_id, input_type, processing_status)
         values ('selftest_a', 'text', 'archived')$q$) = '23514'
    -- A prayer that has its reflection is a ready row that keeps its day.
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.journal_entries
           (user_id, input_type, processing_status, prayed_at, transcript, is_active_prayer, devotional_script)
         values ('selftest_a', 'text', 'ready', now() - interval '3 days', 'Lord, guide me.', true, 'A devotional.')$q$)
      = 'ok:1');

  -- The app can mark a saved prayer answered, move it back, and (prompt 44) remove it from Prayers: it stays on Today.
  insert into rls_results values (102, 'the app answers a saved prayer, moves it back, and removes it from Prayers',
    pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.journal_entries
           (id, user_id, input_type, processing_status, prayed_at, transcript, is_active_prayer)
         values ('a1000000-0000-4000-8000-000000000042', 'selftest_a', 'text', 'prayer', now(), 'Lord, guide me.', true)$q$,
      $q$update public.journal_entries set is_active_prayer = false
         where id = 'a1000000-0000-4000-8000-000000000042'$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.journal_entries
           (id, user_id, input_type, processing_status, prayed_at, transcript, is_active_prayer)
         values ('a1000000-0000-4000-8000-000000000042', 'selftest_a', 'text', 'prayer', now(), 'Lord, guide me.', true)$q$,
      $q$update public.journal_entries set is_answered = true, answered_at = now(), answered_notes = 'Thank you.'
         where id = 'a1000000-0000-4000-8000-000000000042'$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.journal_entries
           (id, user_id, input_type, processing_status, prayed_at, transcript, is_active_prayer, is_answered, answered_at)
         values ('a1000000-0000-4000-8000-000000000042', 'selftest_a', 'text', 'prayer', now(), 'Lord, guide me.', true,
                 true, now())$q$,
      $q$update public.journal_entries set is_active_prayer = true, is_answered = false, answered_at = null,
           answered_notes = null
         where id = 'a1000000-0000-4000-8000-000000000042'$q$) = 'ok:1');

  -- Only the server writes a prayer: the app cannot write its day, its status, its words or its name, and still cannot insert.
  insert into rls_results values (103, 'the app reads a prayer''s day and cannot write it, the status, the words or the name',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$select prayed_at from public.journal_entries where id = 'a0000000-0000-4000-8000-000000000001'$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.journal_entries set prayed_at = now()
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.journal_entries set processing_status = 'prayer'
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.journal_entries set transcript = 'Other words.'
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.journal_entries set prayer_title = 'Another name'
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.journal_entries (user_id, input_type, processing_status, prayed_at, transcript, is_active_prayer)
         values ('selftest_a', 'text', 'prayer', now(), 'Lord, guide me.', true)$q$) = '42501');

  -- The daily ceiling of new prayers reads a person's prayers of one day through its own partial index.
  insert into rls_results values (104, 'a person''s prayers by day have their own index, on the rows that were prayers',
    exists (select 1 from pg_indexes
             where schemaname = 'public' and tablename = 'journal_entries'
               and indexname = 'journal_entries_user_prayed_idx'
               and indexdef like '%(user_id, prayed_at)%' and indexdef like '%WHERE (prayed_at IS NOT NULL)%'));

  -- ===== One entry, two views (supabase/migrations/20261217120000_one_entry_two_views.sql) =====
  -- The week dots and the streak light for any entry: a day with a saved entry (status 'prayer') counts like a day with a
  -- finished reflection, by created_at. An entry still being saved (processing, with its day) does not.
  insert into rls_results values (105, 'the run of days counts a saved entry''s day, and not an entry still being saved',
    pg_temp.value_as('authenticated', claims_s, array[new_s, entries_s || format(
      $q$('selftest_s', 'text', 'ready', false, 'd', pg_temp.noon(%1$L, 1))$q$, streak_zone), format(
      $q$insert into public.journal_entries (user_id, input_type, processing_status, prayed_at, transcript, created_at)
         values ('selftest_s', 'text', 'prayer', pg_temp.noon(%1$L, 0), 'Today was long.', pg_temp.noon(%1$L, 0))$q$,
      streak_zone)], streak) = 'ok:2'
    and pg_temp.value_as('authenticated', claims_s, array[new_s, format(
      $q$insert into public.journal_entries (user_id, input_type, processing_status, prayed_at, transcript, created_at)
         values ('selftest_s', 'text', 'prayer', pg_temp.noon(%1$L, 0), 'Today was long.', pg_temp.noon(%1$L, 0))$q$,
      streak_zone)], streak) = 'ok:1'
    and pg_temp.value_as('authenticated', claims_s, array[new_s, format(
      $q$insert into public.journal_entries (user_id, input_type, processing_status, prayed_at, created_at)
         values ('selftest_s', 'text', 'processing', pg_temp.noon(%1$L, 0), pg_temp.noon(%1$L, 0))$q$,
      streak_zone)], streak) = 'ok:0');

  -- ===== Reading plans (supabase/migrations/20261217130000_reading_plans.sql) =====
  -- The catalog is the server's: the app holds the same list in its code and has no grant here. Since prompt 54 it holds the lead's
  -- fifteen and the 34 short plans.
  insert into rls_results values (106, 'the catalog holds the fifteen plans and the 34 short ones, under row level security, and only the server reads it',
    (select count(*) from public.reading_plans) = 49
    and (select count(*) from public.reading_plans where arrangement = 'short') = 34
    and (select relrowsecurity from pg_class where oid = 'public.reading_plans'::regclass)
    and pg_temp.try_as('service_role', no_claims, null, 'select * from public.reading_plans') = 'ok:49'
    and pg_temp.try_as('authenticated', claims_a, null, 'select * from public.reading_plans') = '42501'
    and pg_temp.try_as('anon', no_claims, null, 'select * from public.reading_plans') = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.reading_plans (id, arrangement, span, total_days)
         values ('selftest-plan', 'traditional', '1_year', 365)$q$) = '42501');

  -- A person starts a journey with the id the phone made, reads, finishes and stops their own, and sees nothing of another's.
  insert into rls_results values (107, 'a person starts, reads, finishes and stops their own journeys, and another''s are invisible',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.reading_journeys (id, plan_id, starts_on)
         values ('e1000000-0000-4000-8000-000000000001', 'traditional-order', current_date)$q$) = 'ok:1'
    and pg_temp.value_as('authenticated', claims_a, array[
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date),
           ('e1000000-0000-4000-8000-000000000002', 'selftest_b', 'traditional-order', current_date)$q$],
      'select count(*)::text from public.reading_journeys') = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date),
           ('e1000000-0000-4000-8000-000000000002', 'selftest_b', 'traditional-order', current_date)$q$,
      $q$update public.reading_journeys set finished_at = now()
         where id = 'e1000000-0000-4000-8000-000000000001'$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000002', 'selftest_b', 'traditional-order', current_date)$q$,
      $q$update public.reading_journeys set finished_at = now()
         where id = 'e1000000-0000-4000-8000-000000000002'$q$) = 'ok:0'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date)$q$,
      $q$delete from public.reading_journeys where id = 'e1000000-0000-4000-8000-000000000001'$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000002', 'selftest_b', 'traditional-order', current_date)$q$,
      $q$delete from public.reading_journeys where id = 'e1000000-0000-4000-8000-000000000002'$q$) = 'ok:0');

  -- A tick is the person's own: one on another's journey has no row to point at (the composite key carries the person), and
  -- a journey's ticks go with it.
  insert into rls_results values (108, 'a person ticks and unticks their own readings, a tick on another''s journey is refused, and ticks go with the journey',
    pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date)$q$,
      $q$insert into public.reading_progress (journey_id, day, position, read_at)
         values ('e1000000-0000-4000-8000-000000000001', 1, 0, now())$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000002', 'selftest_b', 'traditional-order', current_date)$q$,
      $q$insert into public.reading_progress (journey_id, day, position, read_at)
         values ('e1000000-0000-4000-8000-000000000002', 1, 0, now())$q$) = '23503'
    and pg_temp.value_as('authenticated', claims_a, array[
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date),
           ('e1000000-0000-4000-8000-000000000002', 'selftest_b', 'traditional-order', current_date)$q$,
      $q$insert into public.reading_progress (journey_id, user_id, day, position) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 1, 0),
           ('e1000000-0000-4000-8000-000000000002', 'selftest_b', 1, 0)$q$],
      'select count(*)::text from public.reading_progress') = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date);
         insert into public.reading_progress (journey_id, user_id, day, position) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 1, 0)$q$,
      $q$delete from public.reading_progress
         where journey_id = 'e1000000-0000-4000-8000-000000000001' and day = 1 and position = 0$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date)$q$,
      $q$insert into public.reading_progress (journey_id, day, position)
         values ('e1000000-0000-4000-8000-000000000001', 1461, 0)$q$) = '23514'
    and pg_temp.value_as('service_role', no_claims, array[
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date)$q$,
      $q$insert into public.reading_progress (journey_id, user_id, day, position) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 1, 0),
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 1, 1)$q$,
      $q$delete from public.reading_journeys where id = 'e1000000-0000-4000-8000-000000000001'$q$],
      $q$select count(*)::text from public.reading_progress
         where journey_id = 'e1000000-0000-4000-8000-000000000001'$q$) = 'ok:0');

  -- A journey names a plan of the catalog (the check runs as the owner: the app needs no grant on the catalog), the same plan is
  -- never followed twice at once, and a finished journey lets the plan be started again.
  insert into rls_results values (109, 'an unknown plan is refused, the same plan twice is refused while it runs, and may start again once finished',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.reading_journeys (id, plan_id, starts_on)
         values ('e1000000-0000-4000-8000-000000000003', 'no-such-plan', current_date)$q$) = '23503'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date)$q$,
      $q$insert into public.reading_journeys (id, plan_id, starts_on)
         values ('e1000000-0000-4000-8000-000000000003', 'traditional-order', current_date)$q$) = '23505'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on, finished_at) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date, now())$q$,
      $q$insert into public.reading_journeys (id, plan_id, starts_on)
         values ('e1000000-0000-4000-8000-000000000003', 'traditional-order', current_date)$q$) = 'ok:1'
    -- Another person's journey of the same plan is no clash.
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000002', 'selftest_b', 'traditional-order', current_date)$q$,
      $q$insert into public.reading_journeys (id, plan_id, starts_on)
         values ('e1000000-0000-4000-8000-000000000003', 'traditional-order', current_date)$q$) = 'ok:1'
    and exists (select 1 from pg_indexes
                 where schemaname = 'public' and tablename = 'reading_journeys'
                   and indexname = 'reading_journeys_one_open_per_plan'
                   and indexdef like '%(user_id, plan_id)%' and indexdef like '%WHERE (finished_at IS NULL)%'));

  -- Three unfinished journeys at most, counted for the new row's person alone, and a finished one does not count.
  insert into rls_results values (110, 'a fourth unfinished journey is refused for the app and for the server; a finished one and another''s do not count',
    pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date),
           ('e1000000-0000-4000-8000-000000000004', 'selftest_a', 'chronological-1-year', current_date),
           ('e1000000-0000-4000-8000-000000000005', 'selftest_a', 'balanced-1-year', current_date)$q$,
      $q$insert into public.reading_journeys (id, plan_id, starts_on)
         values ('e1000000-0000-4000-8000-000000000006', 'balanced-6-month', current_date)$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date),
           ('e1000000-0000-4000-8000-000000000004', 'selftest_a', 'chronological-1-year', current_date),
           ('e1000000-0000-4000-8000-000000000005', 'selftest_a', 'balanced-1-year', current_date)$q$,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on)
         values ('e1000000-0000-4000-8000-000000000006', 'selftest_a', 'balanced-6-month', current_date)$q$) = '23514'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on, finished_at) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date, now()),
           ('e1000000-0000-4000-8000-000000000004', 'selftest_a', 'chronological-1-year', current_date, null),
           ('e1000000-0000-4000-8000-000000000005', 'selftest_a', 'balanced-1-year', current_date, null)$q$,
      $q$insert into public.reading_journeys (id, plan_id, starts_on)
         values ('e1000000-0000-4000-8000-000000000006', 'balanced-6-month', current_date)$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000002', 'selftest_b', 'traditional-order', current_date),
           ('e1000000-0000-4000-8000-000000000007', 'selftest_b', 'chronological-1-year', current_date),
           ('e1000000-0000-4000-8000-000000000008', 'selftest_b', 'balanced-1-year', current_date)$q$,
      $q$insert into public.reading_journeys (id, plan_id, starts_on)
         values ('e1000000-0000-4000-8000-000000000006', 'balanced-6-month', current_date)$q$) = 'ok:1');

  -- The app writes only the columns it is granted: a journey's id, plan and start at the insert, finished_at after it, and a
  -- tick's four columns at the insert; never user_id or created_at, and never an update of a tick.
  insert into rls_results values (111, 'the app cannot write user_id, created_at, a journey''s plan or start after the insert, or update a tick',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on)
         values ('e1000000-0000-4000-8000-000000000003', 'selftest_a', 'traditional-order', current_date)$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.reading_journeys (id, plan_id, starts_on, created_at)
         values ('e1000000-0000-4000-8000-000000000003', 'traditional-order', current_date, now())$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date)$q$,
      $q$update public.reading_journeys set plan_id = 'balanced-1-year'
         where id = 'e1000000-0000-4000-8000-000000000001'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date)$q$,
      $q$update public.reading_journeys set starts_on = current_date - 1
         where id = 'e1000000-0000-4000-8000-000000000001'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date)$q$,
      $q$update public.reading_journeys set user_id = 'selftest_b'
         where id = 'e1000000-0000-4000-8000-000000000001'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date)$q$,
      $q$insert into public.reading_progress (journey_id, user_id, day, position)
         values ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 1, 0)$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'traditional-order', current_date);
         insert into public.reading_progress (journey_id, user_id, day, position) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 1, 0)$q$,
      $q$update public.reading_progress set read_at = now()
         where journey_id = 'e1000000-0000-4000-8000-000000000001'$q$) = '42501');

  insert into rls_results values (112, 'a visitor can touch neither journeys nor ticks',
    pg_temp.try_as('anon', no_claims, null, 'select * from public.reading_journeys') = '42501'
    and pg_temp.try_as('anon', no_claims, null, 'select * from public.reading_progress') = '42501'
    and pg_temp.try_as('anon', no_claims, null,
      $q$insert into public.reading_journeys (id, plan_id, starts_on)
         values ('e1000000-0000-4000-8000-000000000003', 'traditional-order', current_date)$q$) = '42501'
    and pg_temp.try_as('anon', no_claims, null, 'delete from public.reading_journeys') = '42501'
    and pg_temp.try_as('anon', no_claims, null, 'delete from public.reading_progress') = '42501');

  -- The plan files: a private bucket of JSON files up to 1 MB, with no storage policy naming it (only the server reads it).
  insert into rls_results values (113, 'the plan files live in a private bucket of JSON up to 1 MB that no app role may read',
    exists (select 1 from storage.buckets
            where id = 'reading-plans' and not public and file_size_limit = 1048576
              and allowed_mime_types = array['application/json'])
    and not exists (select 1 from pg_policies
                    where schemaname = 'storage' and tablename = 'objects'
                      and (coalesce(qual, '') like '%reading-plans%' or coalesce(with_check, '') like '%reading-plans%')));

  -- Everything of a person here goes with their account.
  insert into rls_results values (114, 'a person''s journeys and ticks go with their account',
    pg_temp.value_as('service_role', no_claims, array[
      $q$insert into public.users_profile (id) values ('selftest_rp')$q$,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000009', 'selftest_rp', 'traditional-order', current_date)$q$,
      $q$insert into public.reading_progress (journey_id, user_id, day, position) values
           ('e1000000-0000-4000-8000-000000000009', 'selftest_rp', 1, 0)$q$,
      $q$delete from public.users_profile where id = 'selftest_rp'$q$],
      $q$select ((select count(*) from public.reading_journeys where user_id = 'selftest_rp')
              + (select count(*) from public.reading_progress where journey_id = 'e1000000-0000-4000-8000-000000000009'))::text$q$)
      = 'ok:0');

  -- Every policy on the two tables names the person: a row is read, written or deleted only by its own user_id.
  insert into rls_results values (115, 'every policy on journeys and ticks names the person, in its using and its with check',
    (select count(*) from pg_policies where schemaname = 'public' and tablename = 'reading_journeys') = 4
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'reading_progress') = 3
    and not exists (select 1 from pg_policies
                    where schemaname = 'public' and tablename in ('reading_journeys', 'reading_progress')
                      and ((cmd in ('SELECT', 'DELETE', 'UPDATE', 'ALL') and coalesce(qual, '') not like '%requesting_user_id%')
                        or (cmd in ('INSERT', 'UPDATE', 'ALL') and coalesce(with_check, '') not like '%requesting_user_id%'))));

  -- The spoken readings (prompt 46): a private bucket of WAV and MP3 files up to 25 MB, with no storage policy naming it.
  insert into rls_results values (116, 'the spoken readings live in a private bucket of WAV and MP3 up to 25 MB that no app role may read',
    exists (select 1 from storage.buckets
            where id = 'bible-audio' and not public and file_size_limit = 26214400
              and allowed_mime_types = array['audio/wav', 'audio/mpeg'])
    and not exists (select 1 from pg_policies
                    where schemaname = 'storage' and tablename = 'objects'
                      and (coalesce(qual, '') like '%bible-audio%' or coalesce(with_check, '') like '%bible-audio%')));

  -- ===== Reading groups (prompt 47) =====

  -- Outside a group: nothing of it, whatever the person knows of it. A member who left keeps only their own row.
  insert into rls_results values (117, 'a person outside a group sees nothing of it: not the group, its members, its posts or their hearts',
    pg_temp.value_as('authenticated', claims_d, array[groups_setup],
      $q$select (select count(*) from public.reading_groups where id = '9a000000-0000-4000-8000-000000000001')
             || ',' || (select count(*) from public.reading_group_members
                         where group_id = '9a000000-0000-4000-8000-000000000001')
             || ',' || (select count(*) from public.reading_group_posts
                         where group_id = '9a000000-0000-4000-8000-000000000001')
             || ',' || (select count(*) from public.reading_group_hearts
                         where post_id in ('9b000000-0000-4000-8000-000000000001', '9b000000-0000-4000-8000-000000000002'))$q$)
      = 'ok:0,0,0,0'
    and pg_temp.value_as('authenticated', claims_n, array[groups_setup], four_counts) = 'ok:0,0,0,0'
    and pg_temp.value_as('authenticated', claims_c, array[groups_setup, c_left], four_counts) = 'ok:0,1,0,0');

  insert into rls_results values (118, 'a member sees their group, its members (one who left too, for their name) and its posts and hearts, and nothing of another group',
    pg_temp.value_as('authenticated', claims_b, array[groups_setup],
      four_counts || $q$ || ',' || (select string_agg(name, ' ') from public.reading_groups)$q$) = 'ok:1,3,2,2,Group one'
    and pg_temp.value_as('authenticated', claims_d, array[groups_setup], four_counts) = 'ok:1,1,1,1'
    and pg_temp.value_as('authenticated', claims_b, array[groups_setup, c_left],
      'select count(*)::text from public.reading_group_members') = 'ok:3');

  -- a blocked b: neither sees the other's post, hearts or member row, and only a can read the block. c, in no block, sees both.
  insert into rls_results values (119, 'a block hides each one''s posts, hearts and member row from the other, both ways, and only the blocker reads it',
    pg_temp.value_as('authenticated', claims_a, array[groups_setup, block_a_b],
      $q$select (select string_agg(user_id, ' ' order by user_id) from public.reading_group_posts)
             || ',' || (select count(*) from public.reading_group_hearts)
             || ',' || (select string_agg(user_id, ' ' order by user_id) from public.reading_group_members)
             || ',' || (select count(*) from public.user_blocks)$q$) = 'ok:selftest_a,0,selftest_a selftest_c,1'
    and pg_temp.value_as('authenticated', claims_b, array[groups_setup, block_a_b],
      $q$select (select string_agg(user_id, ' ' order by user_id) from public.reading_group_posts)
             || ',' || (select count(*) from public.reading_group_hearts)
             || ',' || (select string_agg(user_id, ' ' order by user_id) from public.reading_group_members)
             || ',' || (select count(*) from public.user_blocks)$q$) = 'ok:selftest_b,0,selftest_b selftest_c,0'
    and pg_temp.value_as('authenticated', claims_c, array[groups_setup, block_a_b],
      $q$select (select count(*) from public.reading_group_posts) || ',' || (select count(*) from public.reading_group_hearts)$q$)
      = 'ok:2,2');

  -- c reported b's post: c no longer sees it or its heart; a and b still do. Reporting a member hides nothing.
  insert into rls_results values (120, 'a reported post, and its hearts, are hidden from the member who reported it and from no one else',
    pg_temp.value_as('authenticated', claims_c, array[groups_setup, report_p2_by_c],
      $q$select (select string_agg(user_id, ' ' order by user_id) from public.reading_group_posts)
             || ',' || (select count(*) from public.reading_group_hearts)$q$) = 'ok:selftest_a,1'
    and pg_temp.value_as('authenticated', claims_a, array[groups_setup, report_p2_by_c],
      'select count(*)::text from public.reading_group_posts') = 'ok:2'
    and pg_temp.value_as('authenticated', claims_b, array[groups_setup, report_p2_by_c],
      'select count(*)::text from public.reading_group_posts') = 'ok:2'
    and pg_temp.value_as('authenticated', claims_c, array[groups_setup,
      $q$insert into public.reading_group_reports (reporter_id, group_id, reported_user_id, reason)
         values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'selftest_b', 'spam')$q$],
      'select count(*)::text from public.reading_group_posts') = 'ok:2');

  insert into rls_results values (121, 'a post hidden (at the second week-old reporter, or by hand) is hidden from everyone, its writer too, with its hearts',
    pg_temp.value_as('authenticated', claims_a, array[groups_setup, hide_p2],
      'select count(*)::text from public.reading_group_posts') = 'ok:1'
    and pg_temp.value_as('authenticated', claims_b, array[groups_setup, hide_p2],
      'select count(*)::text from public.reading_group_posts') = 'ok:1'
    and pg_temp.value_as('authenticated', claims_c, array[groups_setup, hide_p2],
      $q$select (select count(*) from public.reading_group_posts) || ',' || (select count(*) from public.reading_group_hearts)$q$)
      = 'ok:1,1');

  insert into rls_results values (122, 'a member hearts a post they can see, never one of another group or one hidden from them, once, and takes back only their own',
    pg_temp.try_as('authenticated', claims_c, groups_setup,
      $q$insert into public.reading_group_hearts (post_id) values ('9b000000-0000-4000-8000-000000000001')$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, groups_setup,
      $q$insert into public.reading_group_hearts (post_id) values ('9b000000-0000-4000-8000-000000000003')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_c, groups_setup || ';' || report_p2_by_c,
      $q$insert into public.reading_group_hearts (post_id) values ('9b000000-0000-4000-8000-000000000002')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_c, groups_setup,
      $q$insert into public.reading_group_hearts (post_id, user_id)
         values ('9b000000-0000-4000-8000-000000000001', 'selftest_a')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_b, groups_setup,
      $q$insert into public.reading_group_hearts (post_id) values ('9b000000-0000-4000-8000-000000000001')$q$) = '23505'
    and pg_temp.try_as('authenticated', claims_a, groups_setup, 'delete from public.reading_group_hearts') = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, groups_setup,
      $q$delete from public.reading_group_hearts where user_id = 'selftest_b'$q$) = 'ok:0'
    and pg_temp.try_as('authenticated', claims_a, groups_setup,
      'update public.reading_group_hearts set created_at = now()') = '42501');

  -- Every write but a heart goes through the server's functions; reports are the server's alone; the app reads neither who was
  -- removed nor what was hidden.
  all_ok := true;
  foreach stmt in array array[
    $q$insert into public.reading_group_posts (group_id, day, body)
       values ('9a000000-0000-4000-8000-000000000001', 1, 'words')$q$,
    $q$insert into public.reading_group_members (group_id, user_id, display_name)
       values ('9a000000-0000-4000-8000-000000000002', 'selftest_a', 'A')$q$,
    $q$insert into public.reading_groups (name, plan_id, starts_on, leader_id, invite_code)
       values ('A group', 'traditional-order', current_date, 'selftest_a', 'TESTCCC4')$q$,
    $q$insert into public.reading_group_reports (reporter_id, group_id, post_id, reason)
       values ('selftest_a', '9a000000-0000-4000-8000-000000000001', '9b000000-0000-4000-8000-000000000002', 'spam')$q$,
    'select count(*) from public.reading_group_reports',
    $q$update public.reading_group_posts set body = 'changed'$q$,
    'delete from public.reading_group_posts',
    $q$update public.reading_group_members set display_name = 'Changed'$q$,
    'delete from public.reading_group_members',
    $q$update public.reading_groups set name = 'Changed', leader_id = 'selftest_b'$q$,
    'delete from public.reading_groups',
    'select removed_at from public.reading_group_members',
    'select hidden_at from public.reading_group_posts']
  loop
    outcome := pg_temp.try_as('authenticated', claims_a, groups_setup, stmt);
    all_ok := all_ok and outcome = '42501';
  end loop;
  insert into rls_results values (123, 'the app writes no group, member, post or report, reads no report, and cannot see who was removed or what was hidden',
    all_ok);

  insert into rls_results values (124, 'only the server writes a person''s name in groups and their bar from groups; the app reads its own',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set group_name = 'Someone' where id = 'selftest_a'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set groups_barred_at = null where id = 'selftest_a'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_n, null,
      $q$insert into public.users_profile (id, group_name) values ('selftest_new', 'Someone')$q$) = '42501'
    and pg_temp.value_as('authenticated', claims_a, array[
      $q$update public.users_profile set group_name = 'Ann B', groups_barred_at = now() where id = 'selftest_a'$q$],
      $q$select group_name || ',' || (groups_barred_at is not null) from public.users_profile$q$) = 'ok:Ann B,true'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.users_profile set group_name = 'Ann B', groups_barred_at = now() where id = 'selftest_a'$q$) = 'ok:1');

  insert into rls_results values (125, 'the app cannot move a journey into or out of a group or change its year one or its day one, and still finishes it',
    pg_temp.try_as('authenticated', claims_b, groups_setup || ';' || journey_b_g1,
      $q$update public.reading_journeys set group_id = null where id = 'e2000000-0000-4000-8000-000000000002'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_b, groups_setup || ';' || journey_b_g1,
      $q$update public.reading_journeys set year_one = 2001 where id = 'e2000000-0000-4000-8000-000000000002'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_b, groups_setup || ';' || journey_b_g1,
      $q$update public.reading_journeys set day_one = current_date - 1
         where id = 'e2000000-0000-4000-8000-000000000002'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_b, groups_setup || ';' || journey_b_g1,
      $q$update public.reading_journeys set finished_at = now() where id = 'e2000000-0000-4000-8000-000000000002'$q$) = 'ok:1');

  -- Decision 21: the next journey of a group journey is the app's insert, so the database checks the group, the plan and the
  -- year one. b is in group one; c left it.
  insert into rls_results values (126, 'the app starts a journey with a group only for a group it is in, on the group''s plan, with the group''s year one',
    pg_temp.try_as('authenticated', claims_b, groups_setup,
      $q$insert into public.reading_journeys (id, plan_id, starts_on, group_id, year_one)
         values ('e2000000-0000-4000-8000-000000000003', 'traditional-order', current_date,
                 '9a000000-0000-4000-8000-000000000001', extract(year from current_date)::integer)$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_b, groups_setup,
      $q$insert into public.reading_journeys (id, plan_id, starts_on, group_id, year_one)
         values ('e2000000-0000-4000-8000-000000000003', 'traditional-order', current_date,
                 '9a000000-0000-4000-8000-000000000002', extract(year from current_date)::integer)$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_b, groups_setup,
      $q$insert into public.reading_journeys (id, plan_id, starts_on, group_id, year_one)
         values ('e2000000-0000-4000-8000-000000000003', 'chronological-1-year', current_date,
                 '9a000000-0000-4000-8000-000000000001', extract(year from current_date)::integer)$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_b, groups_setup,
      $q$insert into public.reading_journeys (id, plan_id, starts_on, group_id, year_one)
         values ('e2000000-0000-4000-8000-000000000003', 'traditional-order', current_date,
                 '9a000000-0000-4000-8000-000000000001', extract(year from current_date)::integer + 1)$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_b, groups_setup,
      $q$insert into public.reading_journeys (id, plan_id, starts_on, year_one)
         values ('e2000000-0000-4000-8000-000000000003', 'traditional-order', current_date,
                 extract(year from current_date)::integer)$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_b, groups_setup,
      $q$insert into public.reading_journeys (id, plan_id, starts_on, group_id)
         values ('e2000000-0000-4000-8000-000000000003', 'traditional-order', current_date,
                 '9a000000-0000-4000-8000-000000000001')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_c, groups_setup || ';' || c_left,
      $q$insert into public.reading_journeys (id, plan_id, starts_on, group_id, year_one)
         values ('e2000000-0000-4000-8000-000000000003', 'traditional-order', current_date,
                 '9a000000-0000-4000-8000-000000000001', extract(year from current_date)::integer)$q$) = '42501');

  -- a blocked b and c blocked a: a reads and takes back only a's own block. The server alone records one, never of oneself.
  insert into rls_results values (127, 'a person reads and takes back only their own blocks, and only the server records one',
    pg_temp.value_as('authenticated', claims_a, array[groups_setup, block_a_b,
      $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_c', 'selftest_a', 'A')$q$],
      $q$select string_agg(blocker_id || '>' || blocked_id || ':' || blocked_name, ' ') from public.user_blocks$q$)
      = 'ok:selftest_a>selftest_b:B'
    and pg_temp.try_as('authenticated', claims_a, groups_setup || ';' || block_a_b || $q$;
      insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_c', 'selftest_a', 'A')$q$,
      'delete from public.user_blocks') = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, groups_setup || ';' || block_a_b || $q$;
      insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_c', 'selftest_a', 'A')$q$,
      $q$delete from public.user_blocks where blocker_id = 'selftest_c'$q$) = 'ok:0'
    and pg_temp.try_as('authenticated', claims_a, groups_setup,
      $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_a', 'selftest_c', 'C')$q$)
      = '42501'
    and pg_temp.try_as('authenticated', claims_a, groups_setup || ';' || block_a_b,
      $q$update public.user_blocks set blocked_name = 'X'$q$) = '42501'
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_a', 'selftest_c', 'C')$q$)
      = 'ok:1');

  all_ok := true;
  foreach stmt in array array[
    'select count(*) from public.reading_groups', 'select count(*) from public.reading_group_members',
    'select count(*) from public.reading_group_posts', 'select count(*) from public.reading_group_hearts',
    'select count(*) from public.reading_group_reports', 'select count(*) from public.user_blocks',
    $q$insert into public.reading_group_hearts (post_id) values ('9b000000-0000-4000-8000-000000000001')$q$,
    'delete from public.reading_group_hearts', 'delete from public.user_blocks',
    $q$select private.is_group_member('9a000000-0000-4000-8000-000000000001')$q$,
    $q$select private.blocked_either_way('selftest_a')$q$,
    $q$select private.reported_by_me('9b000000-0000-4000-8000-000000000001')$q$,
    $q$select private.post_visible('9b000000-0000-4000-8000-000000000001')$q$,
    $q$select private.group_journey_allowed('9a000000-0000-4000-8000-000000000001', 'traditional-order', 2026)$q$]
  loop
    outcome := pg_temp.try_as('anon', no_claims, groups_setup, stmt);
    all_ok := all_ok and outcome = '42501';
  end loop;
  insert into rls_results values (128, 'a visitor touches nothing of groups, members, posts, hearts, reports or blocks, and cannot use the private checks',
    all_ok);

  -- The functions run as their caller, so a call by the app would fail on the tables even with the right to run them: that
  -- right is read as well (a grant of it to the app or to visitors is the break this check exists for).
  all_ok := true;
  foreach stmt in array array[
    $q$select public.create_reading_group('selftest_a', '9a000000-0000-4000-8000-000000000009', 'A group', 'A', null,
         'TESTCCC4', 'e2000000-0000-4000-8000-000000000009', 'chronological-1-year', current_date)$q$,
    $q$select public.join_reading_group('selftest_a', '9a000000-0000-4000-8000-000000000002', 'A', null, current_date,
         'e2000000-0000-4000-8000-000000000009')$q$,
    $q$select public.leave_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000001', false, true)$q$,
    $q$select public.release_reading_groups('selftest_a')$q$,
    $q$select public.bar_from_reading_groups('selftest_b')$q$]
  loop
    all_ok := all_ok
      and pg_temp.try_as('authenticated', claims_a, groups_setup, stmt) = '42501'
      and pg_temp.try_as('anon', no_claims, groups_setup, stmt) = '42501'
      and pg_temp.try_as('service_role', no_claims, groups_setup, stmt) = 'ok:1';
  end loop;
  foreach stmt in array array[
    'public.create_reading_group(text, uuid, text, text, text, text, uuid, text, date)',
    'public.join_reading_group(text, uuid, text, text, date, uuid)',
    'public.leave_reading_group(text, uuid, boolean, boolean)',
    'public.release_reading_groups(text)',
    'public.bar_from_reading_groups(text)']
  loop
    all_ok := all_ok
      and not has_function_privilege('authenticated', stmt, 'execute')
      and not has_function_privilege('anon', stmt, 'execute')
      and has_function_privilege('service_role', stmt, 'execute');
  end loop;
  insert into rls_results values (129, 'only the server runs the group functions (create, join, leave, release, bar): neither the app nor a visitor may run them',
    all_ok);

  insert into rls_results values (130, 'a reply answers a post of the same group and day that is not itself a reply, and goes with it',
    pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$insert into public.reading_group_posts (id, group_id, user_id, day, parent_id, body)
         values ('9b000000-0000-4000-8000-000000000011', '9a000000-0000-4000-8000-000000000001', 'selftest_c', 1,
                 '9b000000-0000-4000-8000-000000000001', 'a reply')$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, groups_setup || $q$;
      insert into public.reading_group_posts (id, group_id, user_id, day, parent_id, body)
         values ('9b000000-0000-4000-8000-000000000011', '9a000000-0000-4000-8000-000000000001', 'selftest_c', 1,
                 '9b000000-0000-4000-8000-000000000001', 'a reply')$q$,
      $q$insert into public.reading_group_posts (id, group_id, user_id, day, parent_id, body)
         values ('9b000000-0000-4000-8000-000000000012', '9a000000-0000-4000-8000-000000000001', 'selftest_b', 1,
                 '9b000000-0000-4000-8000-000000000011', 'a reply to a reply')$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$insert into public.reading_group_posts (id, group_id, user_id, day, parent_id, body)
         values ('9b000000-0000-4000-8000-000000000012', '9a000000-0000-4000-8000-000000000001', 'selftest_b', 1,
                 '9b000000-0000-4000-8000-000000000003', 'a reply in another group')$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$insert into public.reading_group_posts (id, group_id, user_id, day, parent_id, body)
         values ('9b000000-0000-4000-8000-000000000012', '9a000000-0000-4000-8000-000000000001', 'selftest_b', 2,
                 '9b000000-0000-4000-8000-000000000001', 'a reply on another day')$q$) = '23514'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup,
      $q$insert into public.reading_group_posts (id, group_id, user_id, day, parent_id, body)
         values ('9b000000-0000-4000-8000-000000000011', '9a000000-0000-4000-8000-000000000001', 'selftest_c', 1,
                 '9b000000-0000-4000-8000-000000000001', 'a reply')$q$,
      $q$delete from public.reading_group_posts where id = '9b000000-0000-4000-8000-000000000001'$q$],
      $q$select count(*)::text from public.reading_group_posts where id = '9b000000-0000-4000-8000-000000000011'$q$) = 'ok:0');

  -- create_reading_group: a new plan, or a plan the person follows; each refusal writes nothing (the two groups of the setup stay
  -- the only ones).
  insert into rls_results values (131, 'create_reading_group makes the group, the leader''s membership and the journey together, or answers why not',
    pg_temp.call_then(array[groups_setup],
      $q$select public.create_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000009', 'New group', 'Bee', null,
           'TESTCCC4', 'e2000000-0000-4000-8000-000000000009', 'chronological-1-year', current_date + 3)$q$,
      $q$select ((select count(*) = 1 from public.reading_groups where id = '9a000000-0000-4000-8000-000000000009'
                    and leader_id = 'selftest_b' and plan_id = 'chronological-1-year' and starts_on = current_date + 3
                    and invite_code = 'TESTCCC4' and name = 'New group')
             and (select count(*) = 1 from public.reading_group_members
                   where group_id = '9a000000-0000-4000-8000-000000000009' and user_id = 'selftest_b'
                     and display_name = 'Bee' and left_at is null)
             and (select count(*) = 1 from public.reading_journeys where id = 'e2000000-0000-4000-8000-000000000009'
                   and user_id = 'selftest_b' and plan_id = 'chronological-1-year' and starts_on = current_date + 3
                   and group_id = '9a000000-0000-4000-8000-000000000009'
                   and year_one = extract(year from current_date + 3)::integer
                   and day_one = current_date + 3))::text$q$) = 'ok|true'
    -- b's own two-year journey, started last March: the group starts then, and the journey keeps its day.
    and pg_temp.call_then(array[groups_setup,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values ('e2000000-0000-4000-8000-000000000009',
           'selftest_b', 'balanced-2-year', make_date(extract(year from current_date)::integer - 1, 3, 1))$q$],
      $q$select public.create_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000009', 'New group', 'Bee', null,
           'TESTCCC4', 'e2000000-0000-4000-8000-000000000009', null, null)$q$,
      $q$select ((select starts_on = make_date(extract(year from current_date)::integer - 1, 3, 1) and plan_id = 'balanced-2-year'
                   from public.reading_groups where id = '9a000000-0000-4000-8000-000000000009')
             and (select group_id = '9a000000-0000-4000-8000-000000000009'
                         and year_one = extract(year from current_date)::integer - 1
                         and day_one = make_date(extract(year from current_date)::integer - 1, 3, 1)
                         and starts_on = make_date(extract(year from current_date)::integer - 1, 3, 1)
                   from public.reading_journeys where id = 'e2000000-0000-4000-8000-000000000009'))::text$q$) = 'ok|true'
    -- A journey that kept the day one of a group it left (forty days before its own start): the group begins on that day, so
    -- the journey's day does not move.
    and pg_temp.call_then(array[groups_setup,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on, year_one, day_one) values
           ('e2000000-0000-4000-8000-000000000009', 'selftest_b', 'balanced-2-year', current_date - 10,
            extract(year from current_date - 50)::integer, current_date - 50)$q$],
      $q$select public.create_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000009', 'New group', 'Bee', null,
           'TESTCCC4', 'e2000000-0000-4000-8000-000000000009', null, null)$q$,
      $q$select ((select starts_on = current_date - 50
                   from public.reading_groups where id = '9a000000-0000-4000-8000-000000000009')
             and (select day_one = current_date - 50 and starts_on = current_date - 10
                         and year_one = extract(year from current_date - 50)::integer
                   from public.reading_journeys where id = 'e2000000-0000-4000-8000-000000000009'))::text$q$) = 'ok|true'
    and pg_temp.call_then(array[groups_setup,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on)
         values ('e2000000-0000-4000-8000-000000000008', 'selftest_b', 'chronological-1-year', current_date)$q$],
      $q$select public.create_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000009', 'New group', 'Bee', null,
           'TESTCCC4', 'e2000000-0000-4000-8000-000000000009', 'chronological-1-year', current_date)$q$,
      group_count) = 'plan_running|2'
    and pg_temp.call_then(array[groups_setup,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e2000000-0000-4000-8000-000000000006', 'selftest_b', 'balanced-1-year', current_date),
           ('e2000000-0000-4000-8000-000000000007', 'selftest_b', 'balanced-6-month', current_date),
           ('e2000000-0000-4000-8000-000000000008', 'selftest_b', 'traditional-order', current_date)$q$],
      $q$select public.create_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000009', 'New group', 'Bee', null,
           'TESTCCC4', 'e2000000-0000-4000-8000-000000000009', 'chronological-1-year', current_date)$q$,
      group_count) = 'plan_limit|2'
    and pg_temp.call_then(array[groups_setup, journey_b_g1],
      $q$select public.create_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000009', 'New group', 'Bee', null,
           'TESTCCC4', 'e2000000-0000-4000-8000-000000000002', null, null)$q$,
      group_count) = 'journey_grouped|2'
    and pg_temp.call_then(array[groups_setup,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on)
         values ('e2000000-0000-4000-8000-000000000008', 'selftest_a', 'chronological-1-year', current_date)$q$],
      $q$select public.create_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000009', 'New group', 'Bee', null,
           'TESTCCC4', 'e2000000-0000-4000-8000-000000000008', null, null)$q$,
      group_count) = 'journey_missing|2'
    and pg_temp.call_then(array[groups_setup,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on, finished_at)
         values ('e2000000-0000-4000-8000-000000000008', 'selftest_b', 'chronological-1-year', current_date, now())$q$],
      $q$select public.create_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000009', 'New group', 'Bee', null,
           'TESTCCC4', 'e2000000-0000-4000-8000-000000000008', null, null)$q$,
      group_count) = 'journey_missing|2'
    and pg_temp.call_then(array[groups_setup],
      $q$select public.create_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000009', 'New group', 'Bee', null,
           'TESTAAA2', 'e2000000-0000-4000-8000-000000000009', 'chronological-1-year', current_date)$q$,
      $q$select (select count(*) from public.reading_groups where leader_id like 'selftest\_%')
             || ',' || (select count(*) from public.reading_journeys where user_id = 'selftest_b')$q$) = 'code_taken|2,0');

  -- join_reading_group (Decision 4). d is in group two only and follows nothing unless the setup says so.
  insert into rls_results values (132, 'join_reading_group links or starts the journey on the group''s days, and turns away the 51st, the removed and a plan read with another group',
    -- A two-year group that began last year, joined today: the journey starts today, on the group's days.
    pg_temp.call_then(array[groups_setup, more_groups],
      $q$select public.join_reading_group('selftest_d', '9a000000-0000-4000-8000-000000000003', 'Dee', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      $q$select ((select starts_on = current_date and plan_id = 'traditional-order-2-year'
                         and group_id = '9a000000-0000-4000-8000-000000000003'
                         and year_one = extract(year from current_date)::integer - 1
                         and day_one = make_date(extract(year from current_date)::integer - 1, 1, 1)
                   from public.reading_journeys where id = 'e2000000-0000-4000-8000-000000000009')
             and (select left_at is null and display_name = 'Dee' from public.reading_group_members
                   where group_id = '9a000000-0000-4000-8000-000000000003' and user_id = 'selftest_d'))::text$q$) = 'ok|true'
    -- A group that begins next year, joined today: the journey starts on the group's start.
    and pg_temp.call_then(array[groups_setup, more_groups],
      $q$select public.join_reading_group('selftest_d', '9a000000-0000-4000-8000-000000000004', 'Dee', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      $q$select (starts_on = make_date(extract(year from current_date)::integer + 1, 1, 1)
                 and year_one = extract(year from current_date)::integer + 1 and day_one = starts_on)::text
         from public.reading_journeys where id = 'e2000000-0000-4000-8000-000000000009'$q$) = 'ok|true'
    -- d's own journey of the plan, read alone since ten days ago, is linked whatever its day: it takes the group's day one, its
    -- own start becomes the day of joining, and no second journey is made.
    and pg_temp.call_then(array[groups_setup, more_groups,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on)
         values ('e2000000-0000-4000-8000-000000000008', 'selftest_d', 'traditional-order-2-year', current_date - 10)$q$],
      $q$select public.join_reading_group('selftest_d', '9a000000-0000-4000-8000-000000000003', 'Dee', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      $q$select ((select group_id = '9a000000-0000-4000-8000-000000000003'
                         and year_one = extract(year from current_date)::integer - 1
                         and day_one = make_date(extract(year from current_date)::integer - 1, 1, 1)
                         and starts_on = current_date
                   from public.reading_journeys where id = 'e2000000-0000-4000-8000-000000000008')
             and (select count(*) = 1 from public.reading_journeys where user_id = 'selftest_d')
             and (select count(*) = 2 from public.reading_group_members
                   where group_id = '9a000000-0000-4000-8000-000000000003' and left_at is null))::text$q$) = 'ok|true'
    -- One that kept the day one of a group it left takes the new group's.
    and pg_temp.call_then(array[groups_setup,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on, year_one, day_one)
         values ('e2000000-0000-4000-8000-000000000008', 'selftest_d', 'traditional-order', current_date - 400,
                 extract(year from current_date - 500)::integer, current_date - 500)$q$],
      $q$select public.join_reading_group('selftest_d', '9a000000-0000-4000-8000-000000000001', 'Dee', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      $q$select (group_id = '9a000000-0000-4000-8000-000000000001' and year_one = extract(year from current_date)::integer
                 and day_one = current_date and starts_on = current_date)::text
         from public.reading_journeys where id = 'e2000000-0000-4000-8000-000000000008'$q$) = 'ok|true'
    -- A group that begins next year, joined with a plan that runs: the plan waits for the group's start.
    and pg_temp.call_then(array[groups_setup, more_groups,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on)
         values ('e2000000-0000-4000-8000-000000000008', 'selftest_d', 'chronological-1-year', current_date - 10)$q$],
      $q$select public.join_reading_group('selftest_d', '9a000000-0000-4000-8000-000000000004', 'Dee', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      $q$select (starts_on = make_date(extract(year from current_date)::integer + 1, 1, 1) and day_one = starts_on
                 and group_id = '9a000000-0000-4000-8000-000000000004')::text
         from public.reading_journeys where id = 'e2000000-0000-4000-8000-000000000008'$q$) = 'ok|true'
    and pg_temp.call_then(array[groups_setup,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on, group_id, year_one)
         values ('e2000000-0000-4000-8000-000000000008', 'selftest_d', 'traditional-order', current_date,
                 '9a000000-0000-4000-8000-000000000002', extract(year from current_date)::integer)$q$],
      $q$select public.join_reading_group('selftest_d', '9a000000-0000-4000-8000-000000000001', 'Dee', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      g1_members) = 'other_group|3'
    and pg_temp.call_then(array[groups_setup,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e2000000-0000-4000-8000-000000000006', 'selftest_d', 'chronological-1-year', current_date),
           ('e2000000-0000-4000-8000-000000000007', 'selftest_d', 'balanced-1-year', current_date),
           ('e2000000-0000-4000-8000-000000000008', 'selftest_d', 'balanced-6-month', current_date)$q$],
      $q$select public.join_reading_group('selftest_d', '9a000000-0000-4000-8000-000000000001', 'Dee', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      g1_members) = 'plan_limit|3'
    -- The 50th member joins; the 51st is turned away.
    and pg_temp.call_then(array[groups_setup,
      $q$insert into public.users_profile (id) select 'selftest_m' || n from generate_series(1, 46) as n$q$,
      $q$insert into public.reading_group_members (group_id, user_id, display_name)
         select '9a000000-0000-4000-8000-000000000001', 'selftest_m' || n, 'M' from generate_series(1, 46) as n$q$],
      $q$select public.join_reading_group('selftest_d', '9a000000-0000-4000-8000-000000000001', 'Dee', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      g1_members) = 'ok|50'
    and pg_temp.call_then(array[groups_setup,
      $q$insert into public.users_profile (id) select 'selftest_m' || n from generate_series(1, 47) as n$q$,
      $q$insert into public.reading_group_members (group_id, user_id, display_name)
         select '9a000000-0000-4000-8000-000000000001', 'selftest_m' || n, 'M' from generate_series(1, 47) as n$q$],
      $q$select public.join_reading_group('selftest_d', '9a000000-0000-4000-8000-000000000001', 'Dee', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      g1_members) = 'full|50'
    -- A removed member cannot join again; one who left can, and joins anew.
    and pg_temp.call_then(array[groups_setup,
      $q$update public.reading_group_members set left_at = now(), removed_at = now()
         where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_c'$q$],
      $q$select public.join_reading_group('selftest_c', '9a000000-0000-4000-8000-000000000001', 'Cee', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      g1_members) = 'removed|2'
    and pg_temp.call_then(array[groups_setup, c_left],
      $q$select public.join_reading_group('selftest_c', '9a000000-0000-4000-8000-000000000001', 'Cee', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      $q$select (left_at is null and display_name = 'Cee' and joined_at > now() - interval '1 minute')::text
         from public.reading_group_members
         where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_c'$q$) = 'ok|true'
    and pg_temp.call_then(array[groups_setup],
      $q$select public.join_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000001', 'Bee', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      $q$select (select count(*) from public.reading_journeys where user_id = 'selftest_b')
             || ',' || (select display_name from public.reading_group_members
                         where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_b')$q$)
      = 'member|0,B'
    and pg_temp.call_then(array[groups_setup],
      $q$select public.join_reading_group('selftest_d', '9a000000-0000-4000-8000-000000000009', 'Dee', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      g1_members) = 'invalid|3');

  -- leave_reading_group: b's journey (and a's leadership) in group one. c joined before b, so c is next after a.
  insert into rls_results values (133, 'leaving keeps the member''s row and posts, unlinks their journey with its day one, and hands the group on or deletes it',
    pg_temp.call_then(array[groups_setup, journey_b_g1],
      $q$select public.leave_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000001', false, false)$q$,
      $q$select ((select left_at is not null and removed_at is null from public.reading_group_members
                   where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_b')
             and (select group_id is null and year_one = extract(year from current_date)::integer and day_one = current_date
                   from public.reading_journeys where id = 'e2000000-0000-4000-8000-000000000002')
             and (select count(*) = 1 from public.reading_group_posts where id = '9b000000-0000-4000-8000-000000000002')
             and (select leader_id = 'selftest_a' from public.reading_groups
                   where id = '9a000000-0000-4000-8000-000000000001'))::text$q$) = 'ok|true'
    -- "Stop this plan": the unfinished journey goes; a finished one read with the group stays, out of the group.
    and pg_temp.call_then(array[groups_setup, journey_b_g1,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on, finished_at, group_id, year_one)
         values ('e2000000-0000-4000-8000-000000000003', 'selftest_b', 'traditional-order', current_date - 400, now(),
                 '9a000000-0000-4000-8000-000000000001', extract(year from current_date)::integer)$q$],
      $q$select public.leave_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000001', true, false)$q$,
      $q$select ((select count(*) = 0 from public.reading_journeys where id = 'e2000000-0000-4000-8000-000000000002')
             and (select group_id is null from public.reading_journeys
                   where id = 'e2000000-0000-4000-8000-000000000003'))::text$q$) = 'ok|true'
    and pg_temp.call_then(array[groups_setup, journey_b_g1],
      $q$select public.leave_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000001', false, true)$q$,
      $q$select ((select left_at is not null and removed_at is not null from public.reading_group_members
                   where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_b')
             and (select count(*) = 1 from public.reading_journeys where id = 'e2000000-0000-4000-8000-000000000002'
                   and group_id is null))::text$q$) = 'ok|true'
    and pg_temp.call_then(array[groups_setup],
      $q$select public.leave_reading_group('selftest_a', '9a000000-0000-4000-8000-000000000001', false, false)$q$,
      $q$select leader_id from public.reading_groups where id = '9a000000-0000-4000-8000-000000000001'$q$) = 'ok|selftest_c'
    and pg_temp.call_then(array[groups_setup],
      $q$select public.leave_reading_group('selftest_d', '9a000000-0000-4000-8000-000000000002', false, false)$q$,
      $q$select ((select count(*) from public.reading_groups where id = '9a000000-0000-4000-8000-000000000002')
              + (select count(*) from public.reading_group_posts where group_id = '9a000000-0000-4000-8000-000000000002')
              + (select count(*) from public.reading_group_members where group_id = '9a000000-0000-4000-8000-000000000002'))::text$q$)
      = 'deleted|0'
    and pg_temp.call_then(array[groups_setup],
      $q$select public.leave_reading_group('selftest_d', '9a000000-0000-4000-8000-000000000001', false, false)$q$,
      g1_members) = 'not_member|3'
    and pg_temp.call_then(array[groups_setup],
      $q$select public.leave_reading_group('selftest_a', '9a000000-0000-4000-8000-000000000009', false, false)$q$,
      g1_members) = 'invalid|3');

  insert into rls_results values (134, 'release_reading_groups hands every group a person leads on, and a barred person is removed from every group',
    pg_temp.call_then(array[groups_setup, more_groups],
      $q$select public.release_reading_groups('selftest_a')$q$,
      $q$select ((select leader_id = 'selftest_c' from public.reading_groups where id = '9a000000-0000-4000-8000-000000000001')
             and (select count(*) = 0 from public.reading_groups
                   where id in ('9a000000-0000-4000-8000-000000000003', '9a000000-0000-4000-8000-000000000004'))
             and (select count(*) = 0 from public.reading_group_members where user_id = 'selftest_a' and left_at is null))::text$q$)
      = 'null|true'
    and pg_temp.call_then(array[groups_setup, journey_b_g1],
      $q$select public.bar_from_reading_groups('selftest_b')$q$,
      $q$select ((select groups_barred_at is not null from public.users_profile where id = 'selftest_b')
             and (select left_at is not null and removed_at is not null from public.reading_group_members
                   where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_b')
             and (select group_id is null from public.reading_journeys
                   where id = 'e2000000-0000-4000-8000-000000000002'))::text$q$) = 'null|true');

  -- A leader's account cannot go while it leads (the restrict), so delete-account releases first. Then everything of a's goes:
  -- posts (with the hearts on them), hearts, memberships, blocks either way and reports by or about a. b's post stays.
  -- The restrict answers 23001 from PostgreSQL 18 (PGlite 0.5.11) and 23503 before it (the hosted projects run 17; 2026-12-19).
  insert into rls_results values (135, 'an account''s deletion takes its posts, hearts, memberships, blocks and reports, once its groups are handed on',
    pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$delete from public.users_profile where id = 'selftest_a'$q$)
      = case when current_setting('server_version_num')::integer >= 180000 then '23001' else '23503' end
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, block_a_b,
      $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_c', 'selftest_a', 'A')$q$,
      $q$insert into public.reading_group_reports (reporter_id, group_id, post_id, reason)
         values ('selftest_a', '9a000000-0000-4000-8000-000000000001', '9b000000-0000-4000-8000-000000000002', 'spam')$q$,
      $q$insert into public.reading_group_reports (reporter_id, group_id, reported_user_id, reason)
         values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'selftest_a', 'unkind')$q$,
      $q$select public.release_reading_groups('selftest_a')$q$,
      $q$delete from public.users_profile where id = 'selftest_a'$q$],
      $q$select ((select count(*) from public.reading_group_posts where user_id = 'selftest_a')
              + (select count(*) from public.reading_group_hearts
                  where user_id = 'selftest_a' or post_id = '9b000000-0000-4000-8000-000000000001')
              + (select count(*) from public.reading_group_members where user_id = 'selftest_a')
              + (select count(*) from public.user_blocks where blocker_id = 'selftest_a' or blocked_id = 'selftest_a')
              + (select count(*) from public.reading_group_reports
                  where reporter_id = 'selftest_a' or reported_user_id = 'selftest_a'))::text
              || ',' || (select count(*) from public.reading_group_posts where id = '9b000000-0000-4000-8000-000000000002')
              || ',' || (select leader_id from public.reading_groups where id = '9a000000-0000-4000-8000-000000000001')$q$)
      = 'ok:0,1,selftest_c');

  insert into rls_results values (136, 'every policy on the group tables is for signed-in people and names the person or a private check; reports have none',
    (select count(*) from pg_policies where schemaname = 'public' and tablename = 'reading_groups') = 1
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'reading_group_members') = 1
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'reading_group_posts') = 1
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'reading_group_hearts') = 3
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'user_blocks') = 2
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'reading_group_reports') = 0
    and not exists (select 1 from pg_policies
                    where schemaname = 'public'
                      and tablename in ('reading_groups', 'reading_group_members', 'reading_group_posts',
                                        'reading_group_hearts', 'user_blocks')
                      and (roles <> '{authenticated}'::name[]
                        or (cmd in ('SELECT', 'DELETE', 'UPDATE', 'ALL')
                            and coalesce(qual, '') !~ '(requesting_user_id|private\.)')
                        or (cmd in ('INSERT', 'UPDATE', 'ALL')
                            and coalesce(with_check, '') !~ '(requesting_user_id|private\.)')))
    and (select count(*) from pg_class
          where oid in ('public.reading_groups'::regclass, 'public.reading_group_members'::regclass,
                        'public.reading_group_posts'::regclass, 'public.reading_group_hearts'::regclass,
                        'public.reading_group_reports'::regclass, 'public.user_blocks'::regclass)
            and relrowsecurity) = 6);

  insert into rls_results values (137, 'the checks that read blocks and reports run as their owner with an empty search path, in a schema visitors cannot use',
    (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'private'
        and p.proname in ('is_group_member', 'blocked_either_way', 'reported_by_me', 'post_visible', 'group_journey_allowed')
        and p.prosecdef and p.proconfig @> array['search_path=""']) = 5
    and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                     where n.nspname = 'public'
                       and p.proname in ('is_group_member', 'blocked_either_way', 'reported_by_me', 'post_visible',
                                         'group_journey_allowed'))
    and not has_schema_privilege('anon', 'private', 'usage')
    and has_schema_privilege('authenticated', 'private', 'usage')
    and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public'
            and p.proname in ('create_reading_group', 'join_reading_group', 'leave_reading_group', 'release_reading_groups',
                              'bar_from_reading_groups')
            and not p.prosecdef and p.proconfig @> array['search_path=""']) = 5);

  -- The columns' own rules, as the server (which bypasses row level security): each of these is refused by a check.
  all_ok := true;
  foreach stmt in array array[
    $q$insert into public.reading_groups (name, plan_id, starts_on, leader_id, invite_code)
       values ('A group', 'traditional-order', current_date, 'selftest_a', 'TESTOOO2')$q$,
    $q$insert into public.reading_groups (name, plan_id, starts_on, leader_id, invite_code)
       values ('A group', 'traditional-order', current_date, 'selftest_a', 'TESTAA2')$q$,
    $q$insert into public.reading_groups (name, plan_id, starts_on, leader_id, invite_code)
       values ('A group', 'traditional-order', current_date, 'selftest_a', 'testccc4')$q$,
    $q$insert into public.reading_groups (name, plan_id, starts_on, leader_id, invite_code)
       values (repeat('x', 61), 'traditional-order', current_date, 'selftest_a', 'TESTCCC4')$q$,
    $q$insert into public.reading_groups (name, plan_id, starts_on, leader_id, invite_code)
       values ('', 'traditional-order', current_date, 'selftest_a', 'TESTCCC4')$q$,
    $q$insert into public.reading_group_members (group_id, user_id, display_name)
       values ('9a000000-0000-4000-8000-000000000002', 'selftest_a', repeat('x', 41))$q$,
    $q$insert into public.reading_group_members (group_id, user_id, display_name, picture_url)
       values ('9a000000-0000-4000-8000-000000000002', 'selftest_a', 'A', 'https://example.com/a.png')$q$,
    $q$insert into public.reading_group_members (group_id, user_id, display_name, picture_url)
       values ('9a000000-0000-4000-8000-000000000002', 'selftest_a', 'A', 'http://img.clerk.com/a')$q$,
    $q$insert into public.reading_group_members (group_id, user_id, display_name, removed_at)
       values ('9a000000-0000-4000-8000-000000000002', 'selftest_a', 'A', now())$q$,
    $q$insert into public.reading_group_posts (group_id, user_id, day, body)
       values ('9a000000-0000-4000-8000-000000000001', 'selftest_a', 1, repeat('x', 1001))$q$,
    $q$insert into public.reading_group_posts (group_id, user_id, day, body)
       values ('9a000000-0000-4000-8000-000000000001', 'selftest_a', 1, '')$q$,
    $q$insert into public.reading_group_posts (group_id, user_id, day, body)
       values ('9a000000-0000-4000-8000-000000000001', 'selftest_a', 1461, 'words')$q$,
    $q$insert into public.reading_group_reports (reporter_id, group_id, post_id, reason)
       values ('selftest_c', '9a000000-0000-4000-8000-000000000001', '9b000000-0000-4000-8000-000000000002', 'rude')$q$,
    $q$insert into public.reading_group_reports (reporter_id, group_id, post_id, reported_user_id, reason)
       values ('selftest_c', '9a000000-0000-4000-8000-000000000001', '9b000000-0000-4000-8000-000000000002', 'selftest_b',
               'spam')$q$,
    -- Prompt 50: a report naming neither a post nor a member is about the group itself, and is refused as "worried".
    $q$insert into public.reading_group_reports (reporter_id, group_id, reason)
       values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'worried')$q$,
    $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_a', 'selftest_a', 'A')$q$,
    $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name)
       values ('selftest_a', 'selftest_b', repeat('x', 41))$q$,
    $q$update public.users_profile set group_name = repeat('x', 41) where id = 'selftest_a'$q$,
    $q$update public.users_profile set group_name = '' where id = 'selftest_a'$q$,
    $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on, group_id)
       values ('e2000000-0000-4000-8000-000000000007', 'selftest_b', 'chronological-1-year', current_date,
               '9a000000-0000-4000-8000-000000000001')$q$,
    $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on, year_one)
       values ('e2000000-0000-4000-8000-000000000007', 'selftest_b', 'chronological-1-year', current_date, 1999)$q$]
  loop
    outcome := pg_temp.try_as('service_role', no_claims, groups_setup, stmt);
    all_ok := all_ok and outcome = '23514';
  end loop;
  insert into rls_results values (138, 'the database refuses a look-alike code, a name or post out of length, a picture from elsewhere, and a malformed report, block or journey',
    all_ok
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$insert into public.reading_groups (name, plan_id, starts_on, leader_id, invite_code)
         values (repeat('x', 60), 'traditional-order', current_date, 'selftest_a', 'TESTCCC4')$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$insert into public.reading_groups (name, plan_id, starts_on, leader_id, invite_code)
         values ('A group', 'traditional-order', current_date, 'selftest_a', 'TESTAAA2')$q$) = '23505'
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$insert into public.reading_group_members (group_id, user_id, display_name, picture_url)
         values ('9a000000-0000-4000-8000-000000000002', 'selftest_a', repeat('x', 40), 'https://img.clerk.com/selftest-picture')$q$)
      = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$insert into public.reading_group_posts (group_id, user_id, day, body)
         values ('9a000000-0000-4000-8000-000000000001', 'selftest_a', 1460, repeat('x', 1000))$q$) = 'ok:1');

  -- Prompt 48. A fact is kept only while its switch is on: a switch goes off only in a write that clears its fact too.
  insert into rls_results values (139, 'a fact is refused while its switch is off, and a switch goes off only with its fact cleared',
    pg_temp.try_as('service_role', no_claims, groups_setup || ';' || facts_c,
      $q$update public.reading_group_members set share_progress = false
         where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_c'$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, groups_setup || ';' || facts_c,
      $q$update public.reading_group_members set share_finished_days = false
         where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_c'$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, groups_setup || ';' || facts_c,
      $q$update public.reading_group_members
         set share_progress = false, days_read = null, share_finished_days = false, finished_on = null
         where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_c'$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$insert into public.reading_group_members (group_id, user_id, display_name, share_progress, days_read)
         values ('9a000000-0000-4000-8000-000000000002', 'selftest_a', 'A', false, 2)$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$insert into public.reading_group_members (group_id, user_id, display_name, share_finished_days, finished_on)
         values ('9a000000-0000-4000-8000-000000000002', 'selftest_a', 'A', false, current_date)$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$insert into public.reading_group_members (group_id, user_id, display_name, finished_on, days_read)
         values ('9a000000-0000-4000-8000-000000000002', 'selftest_a', 'A', current_date, 2)$q$) = 'ok:1');

  -- The group reads a member's welcome and two facts as it reads their name; the switches (notifications among them) are the
  -- server's to read, and the app writes none of it.
  insert into rls_results values (140, 'a member''s welcome and two facts are read by their group, and their switches by the server alone',
    pg_temp.value_as('authenticated', claims_a, array[groups_setup, facts_c],
      $q$select finished_on::text || ',' || days_read || ',' || welcome_encouragement from public.reading_group_members
         where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_c'$q$)
      = 'ok:' || current_date || ',3,true'
    and pg_temp.value_as('authenticated', claims_d, array[groups_setup, facts_c],
      $q$select count(*)::text from public.reading_group_members where user_id = 'selftest_c'$q$) = 'ok:0'
    and pg_temp.try_as('authenticated', claims_a, groups_setup,
      'select share_finished_days from public.reading_group_members') = '42501'
    and pg_temp.try_as('authenticated', claims_a, groups_setup,
      'select share_progress from public.reading_group_members') = '42501'
    and pg_temp.try_as('authenticated', claims_a, groups_setup,
      'select notifications_on from public.reading_group_members') = '42501'
    and pg_temp.try_as('authenticated', claims_c, groups_setup,
      $q$select notifications_on from public.reading_group_members where user_id = 'selftest_c'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_c, groups_setup,
      $q$update public.reading_group_members set days_read = 5 where user_id = 'selftest_c'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_c, groups_setup,
      $q$update public.reading_group_members set notifications_on = false where user_id = 'selftest_c'$q$) = '42501'
    and pg_temp.try_as('anon', no_claims, groups_setup || ';' || facts_c,
      'select days_read from public.reading_group_members') = '42501');

  -- Leaving and removal (one function), and any other write that marks a member gone, clear both facts in that same write.
  insert into rls_results values (141, 'a member who leaves or is removed keeps no fact',
    pg_temp.call_then(array[groups_setup, facts_c],
      $q$select public.leave_reading_group('selftest_c', '9a000000-0000-4000-8000-000000000001', false, false)$q$, c_facts)
      = 'ok|null,null'
    and pg_temp.call_then(array[groups_setup, facts_c],
      $q$select public.leave_reading_group('selftest_c', '9a000000-0000-4000-8000-000000000001', false, true)$q$, c_facts)
      = 'ok|null,null'
    and pg_temp.call_then(array[groups_setup, facts_c, c_left], $q$select 'left'$q$, c_facts) = 'left|null,null'
    and pg_temp.call_then(array[groups_setup, c_left],
      $q$update public.reading_group_members set finished_on = current_date, days_read = 2
         where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_c' returning 'kept'$q$, c_facts)
      = 'kept|null,null'
    and pg_temp.call_then(array[groups_setup, facts_c], $q$select 'stayed'$q$, c_facts) = 'stayed|' || current_date || ',3');

  -- b encouraged a in group one: a and b read it, c (a third member) and d (outside the group) do not, nor do a and b once
  -- either blocked the other, nor a once a has left the group.
  insert into rls_results values (142, 'an encouragement is read by its sender and its receiver alone, while in the group and with no block either way',
    pg_temp.value_as('authenticated', claims_a, array[groups_setup, encourage_b_a],
      $q$select line || ' ' || sender_id || '>' || recipient_id from public.group_encouragements$q$)
      = 'ok:praying selftest_b>selftest_a'
    and pg_temp.value_as('authenticated', claims_b, array[groups_setup, encourage_b_a], encouragements) = 'ok:1'
    and pg_temp.value_as('authenticated', claims_c, array[groups_setup, encourage_b_a], encouragements) = 'ok:0'
    and pg_temp.value_as('authenticated', claims_d, array[groups_setup, encourage_b_a], encouragements) = 'ok:0'
    and pg_temp.value_as('authenticated', claims_a, array[groups_setup, encourage_b_a, block_a_b], encouragements) = 'ok:0'
    and pg_temp.value_as('authenticated', claims_b, array[groups_setup, encourage_b_a, block_a_b], encouragements) = 'ok:0'
    and pg_temp.value_as('authenticated', claims_a, array[groups_setup, encourage_b_a,
      $q$update public.reading_group_members set left_at = now()
         where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_a'$q$], encouragements) = 'ok:0');

  all_ok := true;
  foreach stmt in array array[
    $q$insert into public.group_encouragements (group_id, sender_id, recipient_id, line)
       values ('9a000000-0000-4000-8000-000000000001', 'selftest_b', 'selftest_a', 'together')$q$,
    $q$update public.group_encouragements set line = 'together'$q$,
    'delete from public.group_encouragements',
    'select count(*) from public.push_tokens',
    $q$insert into public.push_tokens (token, user_id) values ('ExponentPushToken[selftest-x]', 'selftest_b')$q$,
    $q$update public.push_tokens set user_id = 'selftest_b'$q$,
    'delete from public.push_tokens',
    send_b_a]
  loop
    all_ok := all_ok
      and pg_temp.try_as('authenticated', claims_b, groups_setup || ';' || encourage_b_a || ';' || tokens_a_b, stmt) = '42501'
      and pg_temp.try_as('anon', no_claims, groups_setup || ';' || encourage_b_a || ';' || tokens_a_b, stmt) = '42501';
  end loop;
  insert into rls_results values (143, 'only the server writes an encouragement or touches a push token: neither the app nor a visitor may',
    all_ok
    and pg_temp.try_as('anon', no_claims, groups_setup || ';' || encourage_b_a,
      'select count(*) from public.group_encouragements') = '42501'
    and pg_temp.try_as('service_role', no_claims, groups_setup, tokens_a_b) = 'ok:2'
    and pg_temp.try_as('service_role', no_claims, groups_setup, encourage_b_a) = 'ok:1'
    and not has_function_privilege('authenticated', 'public.send_group_encouragement(text, uuid, text, text)', 'execute')
    and not has_function_privilege('anon', 'public.send_group_encouragement(text, uuid, text, text)', 'execute')
    and has_function_privilege('service_role', 'public.send_group_encouragement(text, uuid, text, text)', 'execute'));

  -- Each answer of the function, and a row written only for `sent`. The 24 hours are a rolling window per sender, receiver and
  -- group: another sender's encouragement and one sent 25 hours ago do not count.
  insert into rls_results values (144, 'send_group_encouragement answers sent, already, not_welcome, not_member, no_recipient and blocked, and writes only when sent',
    pg_temp.call_then(array[groups_setup], send_b_a, encouragements) = 'sent|1'
    and pg_temp.call_then(array[groups_setup, encourage_b_a], send_b_a, encouragements) = 'already|1'
    and pg_temp.call_then(array[groups_setup, encourage_b_a,
      $q$update public.group_encouragements set sent_at = now() - interval '25 hours'$q$], send_b_a, encouragements)
      = 'sent|2'
    and pg_temp.call_then(array[groups_setup,
      $q$insert into public.group_encouragements (group_id, sender_id, recipient_id, line)
         values ('9a000000-0000-4000-8000-000000000001', 'selftest_c', 'selftest_a', 'together')$q$],
      send_b_a, encouragements) = 'sent|2'
    and pg_temp.call_then(array[groups_setup,
      $q$update public.reading_group_members set welcome_encouragement = false
         where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_a'$q$], send_b_a, encouragements)
      = 'not_welcome|0'
    and pg_temp.call_then(array[groups_setup],
      $q$select public.send_group_encouragement('selftest_d', '9a000000-0000-4000-8000-000000000001', 'selftest_a',
         'praying')$q$, encouragements) = 'not_member|0'
    and pg_temp.call_then(array[groups_setup, c_left],
      $q$select public.send_group_encouragement('selftest_c', '9a000000-0000-4000-8000-000000000001', 'selftest_a',
         'praying')$q$, encouragements) = 'not_member|0'
    and pg_temp.call_then(array[groups_setup],
      $q$select public.send_group_encouragement('selftest_b', '9a000000-0000-4000-8000-000000000001', 'selftest_d',
         'praying')$q$, encouragements) = 'no_recipient|0'
    and pg_temp.call_then(array[groups_setup],
      $q$select public.send_group_encouragement('selftest_b', '9a000000-0000-4000-8000-000000000001', 'selftest_b',
         'praying')$q$, encouragements) = 'no_recipient|0'
    and pg_temp.call_then(array[groups_setup, c_left],
      $q$select public.send_group_encouragement('selftest_b', '9a000000-0000-4000-8000-000000000001', 'selftest_c',
         'praying')$q$, encouragements) = 'no_recipient|0'
    and pg_temp.call_then(array[groups_setup, block_a_b], send_b_a, encouragements) = 'blocked|0'
    and pg_temp.call_then(array[groups_setup, block_a_b],
      $q$select public.send_group_encouragement('selftest_a', '9a000000-0000-4000-8000-000000000001', 'selftest_b',
         'keep_going')$q$, encouragements) = 'blocked|0'
    and pg_temp.call_then(array[groups_setup],
      $q$select public.send_group_encouragement('selftest_b', '9a000000-0000-4000-8000-000000000001', 'selftest_a',
         'hello')$q$, encouragements) = '22023');

  -- b's account goes: b's phone and every encouragement b sent or received go with it; a's phone and c's to a stay.
  insert into rls_results values (145, 'an account''s deletion takes its push tokens and the encouragements it sent or received',
    pg_temp.call_then(array[groups_setup, encourage_b_a, tokens_a_b,
      $q$insert into public.group_encouragements (group_id, sender_id, recipient_id, line)
         values ('9a000000-0000-4000-8000-000000000001', 'selftest_a', 'selftest_b', 'together'),
                ('9a000000-0000-4000-8000-000000000001', 'selftest_c', 'selftest_a', 'keep_going')$q$,
      $q$delete from public.users_profile where id = 'selftest_b'$q$],
      $q$select 'gone'$q$,
      $q$select (select count(*) from public.push_tokens where user_id = 'selftest_b')
             || ',' || (select count(*) from public.group_encouragements
                         where sender_id = 'selftest_b' or recipient_id = 'selftest_b')
             || ',' || (select count(*) from public.push_tokens where user_id like 'selftest\_%')
             || ',' || (select count(*) from public.group_encouragements where sender_id like 'selftest\_%')$q$) = 'gone|0,0,1,1');

  insert into rls_results values (146, 'the encouragements'' one policy is for signed-in people and names the person and the private checks; push tokens have none; the function and the trigger run as their caller with an empty search path',
    (select count(*) from pg_policies where schemaname = 'public' and tablename = 'group_encouragements') = 1
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'push_tokens') = 0
    and not exists (select 1 from pg_policies
                     where schemaname = 'public' and tablename = 'group_encouragements'
                       and (roles <> '{authenticated}'::name[] or cmd <> 'SELECT'
                         or coalesce(qual, '') !~ 'requesting_user_id'
                         or coalesce(qual, '') !~ 'is_group_member'
                         or coalesce(qual, '') !~ 'blocked_either_way'))
    and (select count(*) from pg_class
          where oid in ('public.group_encouragements'::regclass, 'public.push_tokens'::regclass) and relrowsecurity) = 2
    and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public'
            and p.proname in ('send_group_encouragement', 'reading_group_members_former_facts')
            and not p.prosecdef and p.proconfig @> array['search_path=""']) = 2);

  -- The columns' own rules, as the server: a token of Expo's shape (at most 200 characters) for an iPhone, a ticket with its
  -- time, one of the three lines, never to oneself, and a count of days from 0 to 1,460.
  all_ok := true;
  foreach stmt in array array[
    $q$insert into public.push_tokens (token, user_id) values ('not-a-token', 'selftest_a')$q$,
    $q$insert into public.push_tokens (token, user_id) values ('ExponentPushToken[]', 'selftest_a')$q$,
    $q$insert into public.push_tokens (token, user_id) values ('ExponentPushToken[a b]', 'selftest_a')$q$,
    $q$insert into public.push_tokens (token, user_id)
       values ('ExponentPushToken[' || repeat('x', 182) || ']', 'selftest_a')$q$,
    $q$insert into public.push_tokens (token, user_id, platform)
       values ('ExponentPushToken[selftest-a]', 'selftest_a', 'android')$q$,
    $q$insert into public.push_tokens (token, user_id, last_ticket_id)
       values ('ExponentPushToken[selftest-a]', 'selftest_a', 'a-ticket')$q$,
    $q$insert into public.group_encouragements (group_id, sender_id, recipient_id, line)
       values ('9a000000-0000-4000-8000-000000000001', 'selftest_b', 'selftest_a', 'hello')$q$,
    $q$insert into public.group_encouragements (group_id, sender_id, recipient_id, line)
       values ('9a000000-0000-4000-8000-000000000001', 'selftest_a', 'selftest_a', 'praying')$q$,
    $q$update public.reading_group_members set days_read = 1461 where user_id = 'selftest_a'$q$,
    $q$update public.reading_group_members set days_read = -1 where user_id = 'selftest_a'$q$]
  loop
    outcome := pg_temp.try_as('service_role', no_claims, groups_setup, stmt);
    all_ok := all_ok and outcome = '23514';
  end loop;
  insert into rls_results values (147, 'the database refuses a malformed push token, an unknown line, encouraging oneself and a count of days out of range',
    all_ok
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$insert into public.push_tokens (token, user_id, last_ticket_id, last_ticket_at)
         values ('ExponentPushToken[' || repeat('x', 181) || ']', 'selftest_a', null, null),
                ('ExpoPushToken[selftest-B_2]', 'selftest_a', 'a-ticket', now())$q$) = 'ok:2'
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$update public.reading_group_members set days_read = 1460, finished_on = current_date
         where user_id = 'selftest_a'$q$) = 'ok:1');

  -- A member who joins from now on starts with the three sharing switches on and notifications on. That the members already
  -- there started with sharing off is proven by run-in-pglite.mjs, which makes a member before this migration runs.
  insert into rls_results values (148, 'a member who joins from now on starts sharing, welcoming encouragement and with notifications on',
    pg_temp.call_then(array[groups_setup], $q$select 'joined'$q$,
      $q$select bool_and(share_finished_days and share_progress and welcome_encouragement and notifications_on
                         and finished_on is null and days_read is null)::text
         from public.reading_group_members
         where group_id in ('9a000000-0000-4000-8000-000000000001', '9a000000-0000-4000-8000-000000000002')$q$)
      = 'joined|true'
    and (select count(*) from information_schema.columns
          where table_schema = 'public' and table_name = 'reading_group_members'
            and column_name in ('share_finished_days', 'share_progress', 'welcome_encouragement', 'notifications_on')
            and column_default = 'true' and is_nullable = 'NO') = 4);

  -- ===== Groups anyone can find (prompt 50) =====

  -- The requests to join are the server's alone: row level security on, no policy, and no grant to the app (neither the asker
  -- nor the leader) or to visitors. A grant with no policy would read nothing, so the grant is what this check reads.
  all_ok := true;
  foreach stmt in array array[
    'select count(*) from public.reading_group_requests',
    $q$insert into public.reading_group_requests (group_id, user_id, display_name)
       values ('9a000000-0000-4000-8000-000000000001', 'selftest_e', 'Eve')$q$,
    $q$update public.reading_group_requests set decided_at = now(), decision = 'welcomed'$q$,
    'delete from public.reading_group_requests']
  loop
    all_ok := all_ok
      and pg_temp.try_as('authenticated', claims_e, groups_setup || ';' || disc_setup || ';' || request_e, stmt) = '42501'
      and pg_temp.try_as('authenticated', claims_a, groups_setup || ';' || disc_setup || ';' || request_e, stmt) = '42501'
      and pg_temp.try_as('anon', no_claims, groups_setup || ';' || disc_setup || ';' || request_e, stmt) = '42501';
  end loop;
  insert into rls_results values (149, 'the requests to join are the server''s alone: neither the app (the asker or the leader) nor a visitor may read or write one',
    all_ok
    and (select relrowsecurity from pg_class where oid = 'public.reading_group_requests'::regclass)
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'reading_group_requests') = 0
    and pg_temp.try_as('service_role', no_claims, groups_setup || ';' || disc_setup, request_e) = 'ok:1'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, request_e],
      $q$select count(*)::text from public.reading_group_requests where user_id like 'selftest\_%'$q$) = 'ok:1');

  -- Decision 5: an upheld report is recorded on the person by GraceHush alone (moderation.sql). The app reads its own row
  -- (step 17's table-wide select, as for groups_barred_at), never another person's, and writes none of it.
  insert into rls_results values (150, 'only the server records an upheld report on a person; the app reads its own row and nobody else''s',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set groups_upheld_at = null where id = 'selftest_a'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_n, null,
      $q$insert into public.users_profile (id, groups_upheld_at) values ('selftest_new', null)$q$) = '42501'
    and pg_temp.value_as('authenticated', claims_a, array[
      $q$update public.users_profile set groups_upheld_at = now() where id in ('selftest_a', 'selftest_b')$q$],
      $q$select string_agg(id || ':' || (groups_upheld_at is not null), ',' order by id) from public.users_profile$q$)
      = 'ok:selftest_a:true'
    and pg_temp.try_as('anon', no_claims, null, 'select groups_upheld_at from public.users_profile') = '42501'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.users_profile set groups_upheld_at = now() where id = 'selftest_b'$q$) = 'ok:1'
    and (select count(*) from information_schema.columns
          where table_schema = 'public' and table_name = 'users_profile' and column_name = 'groups_upheld_at'
            and data_type = 'timestamp with time zone' and is_nullable = 'YES' and column_default is null) = 1);

  -- Decision 2: private means invitation only, and a discoverable group asks ("request") or lets anyone in. Decision 4: a
  -- description belongs to a discoverable group, 1 to 200 characters. As the server, each of these is refused by a check.
  all_ok := true;
  foreach stmt in array array[
    $q$update public.reading_groups set visibility = 'discoverable' where id = '9a000000-0000-4000-8000-000000000001'$q$,
    $q$update public.reading_groups set join_rule = 'request' where id = '9a000000-0000-4000-8000-000000000001'$q$,
    $q$update public.reading_groups set join_rule = 'anyone' where id = '9a000000-0000-4000-8000-000000000001'$q$,
    $q$update public.reading_groups set visibility = 'public', join_rule = 'anyone'
       where id = '9a000000-0000-4000-8000-000000000001'$q$,
    $q$update public.reading_groups set visibility = 'discoverable', join_rule = 'open'
       where id = '9a000000-0000-4000-8000-000000000001'$q$,
    $q$update public.reading_groups set description = 'About' where id = '9a000000-0000-4000-8000-000000000001'$q$,
    $q$update public.reading_groups set visibility = 'discoverable', join_rule = 'anyone', description = ''
       where id = '9a000000-0000-4000-8000-000000000001'$q$,
    $q$update public.reading_groups set visibility = 'discoverable', join_rule = 'anyone', description = repeat('x', 201)
       where id = '9a000000-0000-4000-8000-000000000001'$q$]
  loop
    outcome := pg_temp.try_as('service_role', no_claims, groups_setup, stmt);
    all_ok := all_ok and outcome = '23514';
  end loop;
  insert into rls_results values (151, 'a group starts private and invitation only; a discoverable one asks or lets anyone in, and only it has a description, of 1 to 200 characters',
    all_ok
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$update public.reading_groups set visibility = 'discoverable', join_rule = 'request', description = repeat('x', 200)
         where id = '9a000000-0000-4000-8000-000000000001'$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$update public.reading_groups set visibility = 'discoverable', join_rule = 'anyone', description = null
         where id = '9a000000-0000-4000-8000-000000000001'$q$) = 'ok:1'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup],
      $q$select string_agg(visibility || '/' || join_rule || '/' || coalesce(description, 'none'), ',' order by name)
         from public.reading_groups where leader_id like 'selftest\_%'$q$) = 'ok:private/invite/none,private/invite/none'
    and pg_temp.try_as('authenticated', claims_a, groups_setup,
      $q$update public.reading_groups set visibility = 'discoverable', join_rule = 'anyone'
         where id = '9a000000-0000-4000-8000-000000000001'$q$) = '42501');

  -- The app reads its own groups' listing and last post through 47's select (members only); Find is the server's, so a
  -- stranger reads nothing of a discoverable group, and a visitor nothing at all.
  insert into rls_results values (152, 'a member reads their group''s listing and last post; a discoverable group shows nothing to a stranger or a visitor',
    pg_temp.value_as('authenticated', claims_b, array[groups_setup, disc_setup],
      $q$select string_agg(visibility || '/' || join_rule || '/' || description || '/' || (last_post_at is not null), ',')
         from public.reading_groups$q$) = 'ok:discoverable/request/About group one/true'
    and pg_temp.value_as('authenticated', claims_e, array[groups_setup, disc_setup], four_counts) = 'ok:0,0,0,0'
    and pg_temp.try_as('anon', no_claims, groups_setup || ';' || disc_setup,
      'select count(*) from public.reading_groups') = '42501');

  -- Decision 10: at most 50 current members in a private group and 200 in a discoverable one; a group made private keeps its
  -- members and takes nobody new while it holds 50 or more. Group one holds a, b and c.
  insert into rls_results values (153, 'a discoverable group takes its 200th member and turns away the 201st; a group made private with 50 or more takes nobody',
    pg_temp.call_then(array[groups_setup, disc_setup, format(fill_g1, 196, 196)],
      $q$select public.join_reading_group('selftest_e', '9a000000-0000-4000-8000-000000000001', 'Eve', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      g1_members) = 'ok|200'
    and pg_temp.call_then(array[groups_setup, disc_setup, format(fill_g1, 197, 197)],
      $q$select public.join_reading_group('selftest_e', '9a000000-0000-4000-8000-000000000001', 'Eve', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      g1_members) = 'full|200'
    and pg_temp.call_then(array[groups_setup, disc_setup, format(fill_g1, 57, 57)],
      $q$select public.join_reading_group('selftest_e', '9a000000-0000-4000-8000-000000000001', 'Eve', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      g1_members) = 'ok|61'
    and pg_temp.call_then(array[groups_setup, disc_setup, format(fill_g1, 57, 57),
      $q$select public.set_reading_group_listing('selftest_a', '9a000000-0000-4000-8000-000000000001', 'private', null, null)$q$],
      $q$select public.join_reading_group('selftest_e', '9a000000-0000-4000-8000-000000000001', 'Eve', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      g1_members) = 'full|60');

  -- Decision 8: a welcome puts the person in through join_reading_group in the same call, with the name they asked with, the
  -- picture read again and their own day (the journey starts on it), and marks the request welcomed. Only the group's leader
  -- answers, and only a request of that group still waiting.
  insert into rls_results values (154, 'a welcome makes the member and the journey and marks the request welcomed in one call; only the leader answers a waiting request of the group',
    pg_temp.call_then(array[groups_setup, disc_setup, request_e], welcome_e,
      $q$select (select decision from public.reading_group_requests where id = '9d000000-0000-4000-8000-000000000001')
             || ',' || (select display_name || ',' || picture_url || ',' || (left_at is null)
                          from public.reading_group_members
                         where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_e')
             || ',' || (select (starts_on = current_date + 1 and plan_id = 'traditional-order'
                                and group_id = '9a000000-0000-4000-8000-000000000001')::text
                          from public.reading_journeys where id = 'e2000000-0000-4000-8000-000000000009')$q$)
      = 'welcomed|welcomed,Eve,https://img.clerk.com/selftest-e,true,true'
    -- In the group already (an invitation meanwhile): nothing new, and the request is marked welcomed.
    and pg_temp.call_then(array[groups_setup, disc_setup, request_e,
      $q$insert into public.reading_group_members (group_id, user_id, display_name)
         values ('9a000000-0000-4000-8000-000000000001', 'selftest_e', 'E')$q$],
      welcome_e,
      e_request || $q$ || ',' || (select count(*) from public.reading_journeys where user_id = 'selftest_e')$q$)
      = 'member|welcomed,0'
    and pg_temp.call_then(array[groups_setup, disc_setup, request_e,
      $q$update public.reading_group_requests set decided_at = now(), decision = 'declined'$q$], welcome_e, g1_members)
      = 'gone|3'
    and pg_temp.call_then(array[groups_setup, disc_setup, request_e],
      $q$select public.answer_reading_group_request('selftest_d', '9a000000-0000-4000-8000-000000000002',
           '9d000000-0000-4000-8000-000000000001', true, null, current_date, 'e2000000-0000-4000-8000-000000000009')$q$,
      e_request) = 'gone|waiting'
    and pg_temp.call_then(array[groups_setup, disc_setup, request_e],
      $q$select public.answer_reading_group_request('selftest_b', '9a000000-0000-4000-8000-000000000001',
           '9d000000-0000-4000-8000-000000000001', true, null, current_date, 'e2000000-0000-4000-8000-000000000009')$q$,
      e_request) = 'not_leader|waiting'
    and pg_temp.call_then(array[groups_setup, disc_setup, request_e],
      $q$select public.answer_reading_group_request('selftest_d', '9a000000-0000-4000-8000-000000000001',
           '9d000000-0000-4000-8000-000000000001', true, null, current_date, 'e2000000-0000-4000-8000-000000000009')$q$,
      e_request) = 'not_leader|waiting');

  -- A welcome the person can no longer take marks the request lapsed and changes nothing else: a request over 30 days old, a
  -- bar, a block either way, or join_reading_group's own refusal (three plans running, removed from the group). A full group
  -- answers full and the request still waits.
  all_ok := true;
  foreach stmt in array array[
    $q$update public.reading_group_requests set created_at = now() - interval '31 days'$q$,
    $q$update public.users_profile set groups_barred_at = now() where id = 'selftest_e'$q$,
    $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_a', 'selftest_e', 'Eve')$q$,
    $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_e', 'selftest_a', 'A')$q$,
    $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
         ('e2000000-0000-4000-8000-000000000006', 'selftest_e', 'chronological-1-year', current_date),
         ('e2000000-0000-4000-8000-000000000007', 'selftest_e', 'balanced-1-year', current_date),
         ('e2000000-0000-4000-8000-000000000008', 'selftest_e', 'balanced-6-month', current_date)$q$,
    $q$insert into public.reading_group_members (group_id, user_id, display_name, left_at, removed_at)
         values ('9a000000-0000-4000-8000-000000000001', 'selftest_e', 'E', now(), now())$q$]
  loop
    outcome := pg_temp.call_then(array[groups_setup, disc_setup, request_e, stmt], welcome_e,
      e_request || $q$ || ',' || (select count(*) from public.reading_group_members
                                    where user_id = 'selftest_e' and left_at is null)$q$);
    all_ok := all_ok and outcome = 'lapsed|lapsed,0';
  end loop;
  insert into rls_results values (155, 'a welcome the person cannot take (over 30 days, barred, blocked either way, three plans, removed) lapses the request; a full group keeps it waiting',
    all_ok
    and pg_temp.call_then(array[groups_setup, disc_setup, request_e, format(fill_g1, 197, 197)], welcome_e,
      e_request || $q$ || ',' || (select count(*) from public.reading_journeys where user_id = 'selftest_e')$q$)
      = 'full|waiting,0'
    and pg_temp.call_then(array[groups_setup, disc_setup, request_e,
      $q$update public.reading_group_requests set created_at = now() - interval '29 days'$q$], welcome_e, e_request)
      = 'welcomed|welcomed');

  -- Decision 8: a decline is kept, and the door says declined to that person for 30 days (a lapsed request holds nothing).
  -- The door's other words, in its order: membership first (a member is let in whatever else holds, one removed is turned
  -- away), then a private or delisted group, the current leader's Decision 5 (7 days, no bar, no strike), the person's own
  -- report of the group (prompt 50b: nobody else's report, and no report of a post or a member, closes it) and a block either
  -- way between its leader and the person close it.
  all_ok := true;
  foreach stmt in array array[
    $q$update public.reading_groups set visibility = 'private', join_rule = 'invite', description = null
       where id = '9a000000-0000-4000-8000-000000000001'$q$,
    $q$update public.users_profile set created_at = now() - interval '6 days' where id = 'selftest_a'$q$,
    $q$update public.users_profile set groups_barred_at = now() where id = 'selftest_a'$q$,
    $q$update public.users_profile set groups_upheld_at = now() where id = 'selftest_a'$q$,
    $q$update public.reading_groups set leader_id = 'selftest_c' where id = '9a000000-0000-4000-8000-000000000001';
       update public.users_profile set created_at = now() where id = 'selftest_c'$q$,
    $q$update public.reading_groups set delisted_at = now() where id = '9a000000-0000-4000-8000-000000000001'$q$,
    $q$insert into public.reading_group_reports (reporter_id, group_id, reason)
       values ('selftest_e', '9a000000-0000-4000-8000-000000000001', 'spam')$q$,
    $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_a', 'selftest_e', 'Eve')$q$,
    $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_e', 'selftest_a', 'A')$q$,
    request_e || $q$;
       update public.reading_group_requests set decided_at = now() - interval '1 day', decision = 'declined';
       update public.reading_groups set visibility = 'private', join_rule = 'invite', description = null
         where id = '9a000000-0000-4000-8000-000000000001'$q$]
  loop
    all_ok := all_ok
      and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, stmt], door_e) = 'ok:closed';
  end loop;
  -- Someone else's report of the group, and any report of a post or a member in it (the person's own too), leave the door open.
  foreach stmt in array array[
    report_p2_by_c,
    $q$insert into public.reading_group_reports (reporter_id, group_id, reported_user_id, reason)
       values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'selftest_b', 'unkind')$q$,
    $q$insert into public.reading_group_reports (reporter_id, group_id, reason)
       values ('selftest_d', '9a000000-0000-4000-8000-000000000001', 'spam')$q$,
    $q$insert into public.reading_group_reports (reporter_id, group_id, post_id, reason)
       values ('selftest_e', '9a000000-0000-4000-8000-000000000001', '9b000000-0000-4000-8000-000000000002', 'unkind')$q$,
    $q$insert into public.reading_group_reports (reporter_id, group_id, reported_user_id, reason)
       values ('selftest_e', '9a000000-0000-4000-8000-000000000001', 'selftest_b', 'unkind')$q$]
  loop
    all_ok := all_ok
      and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, stmt], door_e) = 'ok:open';
  end loop;
  insert into rls_results values (156, 'a decline is kept and the door says declined for 30 days; the door lets a member in first, closes on a private or delisted group, the leader''s age, bar or strike, the person''s own report of the group or a block either way, and never on another''s report',
    all_ok
    and pg_temp.call_then(array[groups_setup, disc_setup, request_e],
      $q$select public.answer_reading_group_request('selftest_a', '9a000000-0000-4000-8000-000000000001',
           '9d000000-0000-4000-8000-000000000001', false, null, current_date, 'e2000000-0000-4000-8000-000000000009')$q$,
      $q$select (select decision from public.reading_group_requests where id = '9d000000-0000-4000-8000-000000000001')
             || ',' || (select count(*) from public.reading_group_members where user_id = 'selftest_e')
             || ',' || public.reading_group_door('selftest_e', '9a000000-0000-4000-8000-000000000001')$q$)
      = 'declined|declined,0,declined'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup], door_e) = 'ok:open'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, request_e,
      $q$update public.reading_group_requests set decided_at = now() - interval '29 days', decision = 'declined'$q$],
      door_e) = 'ok:declined'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, request_e,
      $q$update public.reading_group_requests set decided_at = now() - interval '31 days', decision = 'declined'$q$],
      door_e) = 'ok:open'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, request_e,
      $q$update public.reading_group_requests set decided_at = now(), decision = 'lapsed'$q$], door_e) = 'ok:open'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup,
      $q$insert into public.reading_group_reports (reporter_id, group_id, reason)
         values ('selftest_e', '9a000000-0000-4000-8000-000000000001', 'spam');
       update public.reading_group_reports set resolution = 'noted', resolved_at = now()$q$], door_e) = 'ok:closed'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup,
      $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_b', 'selftest_e', 'Eve')$q$],
      door_e) = 'ok:open'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup],
      $q$select public.reading_group_door('selftest_e', '9a000000-0000-4000-8000-000000000009')$q$) = 'ok:closed'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup],
      $q$select public.reading_group_door('selftest_b', '9a000000-0000-4000-8000-000000000001')$q$) = 'ok:member'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, report_p2_by_c,
      $q$update public.reading_groups set visibility = 'private', join_rule = 'invite', description = null
         where id = '9a000000-0000-4000-8000-000000000001'$q$],
      $q$select public.reading_group_door('selftest_b', '9a000000-0000-4000-8000-000000000001')$q$) = 'ok:member'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, c_left],
      $q$select public.reading_group_door('selftest_c', '9a000000-0000-4000-8000-000000000001')$q$) = 'ok:open'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup,
      $q$update public.reading_group_members set left_at = now(), removed_at = now()
         where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_c'$q$,
      $q$update public.reading_groups set visibility = 'private', join_rule = 'invite', description = null
         where id = '9a000000-0000-4000-8000-000000000001'$q$],
      $q$select public.reading_group_door('selftest_c', '9a000000-0000-4000-8000-000000000001')$q$) = 'ok:removed');

  -- Find's order: every published post (a reply too) moves its group's last post forward, never back, and no other group's.
  -- The setup's posts were written now; the two later groups have none.
  insert into rls_results values (157, 'every post, a reply too, moves its own group''s last post forward and never back',
    pg_temp.value_as('service_role', no_claims, array[groups_setup, more_groups],
      $q$select string_agg(coalesce((last_post_at = now())::text, 'none'), ',' order by name) from public.reading_groups
         where leader_id like 'selftest\_%'$q$)
      = 'ok:true,true,none,none'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup,
      $q$insert into public.reading_group_posts (group_id, user_id, day, body, created_at)
         values ('9a000000-0000-4000-8000-000000000001', 'selftest_b', 2, 'later', now() + interval '1 hour')$q$],
      $q$select string_agg((last_post_at = now() + interval '1 hour')::text, ',' order by name)
         from public.reading_groups where leader_id like 'selftest\_%'$q$) = 'ok:true,false'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup,
      $q$insert into public.reading_group_posts (group_id, user_id, day, parent_id, body, created_at)
         values ('9a000000-0000-4000-8000-000000000001', 'selftest_c', 1, '9b000000-0000-4000-8000-000000000001', 'a reply',
                 now() + interval '2 hours')$q$],
      $q$select (last_post_at = now() + interval '2 hours')::text from public.reading_groups
         where id = '9a000000-0000-4000-8000-000000000001'$q$) = 'ok:true'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup,
      $q$insert into public.reading_group_posts (group_id, user_id, day, body, created_at)
         values ('9a000000-0000-4000-8000-000000000001', 'selftest_b', 2, 'older', now() - interval '1 day')$q$],
      $q$select (last_post_at = now())::text from public.reading_groups
         where id = '9a000000-0000-4000-8000-000000000001'$q$) = 'ok:true');

  -- A report may now be about the group itself (no post, no member), never "worried" (that is about a person), with one report
  -- about a group per reporter and group, for good (prompt 50b): an answered one is still the one.
  insert into rls_results values (158, 'a report about the group itself is taken, never as worried, and once per reporter and group for good',
    pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$insert into public.reading_group_reports (reporter_id, group_id, reason)
         values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'spam')$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$insert into public.reading_group_reports (reporter_id, group_id, reason)
         values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'worried')$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, groups_setup || $q$;
      insert into public.reading_group_reports (reporter_id, group_id, reason)
        values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'spam')$q$,
      $q$insert into public.reading_group_reports (reporter_id, group_id, reason)
         values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'unkind')$q$) = '23505'
    and pg_temp.try_as('service_role', no_claims, groups_setup || $q$;
      insert into public.reading_group_reports (reporter_id, group_id, reason)
        values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'spam');
      update public.reading_group_reports set resolution = 'noted', resolved_at = now()$q$,
      $q$insert into public.reading_group_reports (reporter_id, group_id, reason)
         values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'unkind')$q$) = '23505'
    and pg_temp.try_as('service_role', no_claims, groups_setup || $q$;
      insert into public.reading_group_reports (reporter_id, group_id, reason)
        values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'spam')$q$,
      $q$insert into public.reading_group_reports (reporter_id, group_id, reason)
         values ('selftest_b', '9a000000-0000-4000-8000-000000000001', 'spam'),
                ('selftest_c', '9a000000-0000-4000-8000-000000000002', 'spam')$q$) = 'ok:2'
    and pg_temp.try_as('service_role', no_claims, groups_setup || $q$;
      insert into public.reading_group_reports (reporter_id, group_id, reason)
        values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'spam')$q$,
      $q$insert into public.reading_group_reports (reporter_id, group_id, post_id, reported_user_id, reason)
         values ('selftest_c', '9a000000-0000-4000-8000-000000000001', '9b000000-0000-4000-8000-000000000002', null, 'worried'),
                ('selftest_c', '9a000000-0000-4000-8000-000000000001', null, 'selftest_b', 'worried')$q$) = 'ok:2');

  -- Decision 2: made private, the group is invitation only, its description goes and every waiting request of the group lapses
  -- (the members stay, and an answered request keeps its answer). Only the leader sets the listing.
  insert into rls_results values (159, 'set_reading_group_listing: made private, the description goes and the group''s waiting requests lapse; only the leader sets it',
    pg_temp.call_then(array[groups_setup, disc_setup, request_e,
      $q$insert into public.reading_group_requests (group_id, user_id, display_name, decided_at, decision)
         values ('9a000000-0000-4000-8000-000000000001', 'selftest_d', 'Dee', now() - interval '1 day', 'declined')$q$],
      $q$select public.set_reading_group_listing('selftest_a', '9a000000-0000-4000-8000-000000000001', 'private', null, null)$q$,
      $q$select (select visibility || '/' || join_rule || '/' || coalesce(description, 'none') from public.reading_groups
                  where id = '9a000000-0000-4000-8000-000000000001')
             || ',' || (select string_agg(user_id || ':' || decision, ' ' order by user_id) from public.reading_group_requests
                         where user_id like 'selftest\_%')
             || ',' || (select count(*) from public.reading_group_members
                         where group_id = '9a000000-0000-4000-8000-000000000001' and left_at is null)$q$)
      = 'ok|private/invite/none,selftest_d:declined selftest_e:lapsed,3'
    and pg_temp.call_then(array[groups_setup],
      $q$select public.set_reading_group_listing('selftest_a', '9a000000-0000-4000-8000-000000000001', 'discoverable',
           'anyone', 'Come and read')$q$,
      $q$select visibility || '/' || join_rule || '/' || description from public.reading_groups
         where id = '9a000000-0000-4000-8000-000000000001'$q$) = 'ok|discoverable/anyone/Come and read'
    and pg_temp.call_then(array[groups_setup, disc_setup, request_e],
      $q$select public.set_reading_group_listing('selftest_d', '9a000000-0000-4000-8000-000000000002', 'private', null,
           null)$q$, e_request) = 'ok|waiting'
    and pg_temp.call_then(array[groups_setup, disc_setup],
      $q$select public.set_reading_group_listing('selftest_b', '9a000000-0000-4000-8000-000000000001', 'private', null,
           null)$q$,
      $q$select visibility from public.reading_groups where id = '9a000000-0000-4000-8000-000000000001'$q$)
      = 'not_leader|discoverable');

  -- Decision 7: ask answers ok (a request now waits), waiting, member, closed (the door is not open for them, or the group is
  -- not "Request to join") or full, and writes a request only for ok. A waiting request over 30 days old lapses first.
  all_ok := true;
  foreach stmt in array array[
    $q$update public.reading_groups set visibility = 'private', join_rule = 'invite', description = null
       where id = '9a000000-0000-4000-8000-000000000001'$q$,
    $q$insert into public.reading_group_requests (group_id, user_id, display_name, decided_at, decision)
       values ('9a000000-0000-4000-8000-000000000001', 'selftest_e', 'Eve', now() - interval '1 day', 'declined')$q$,
    $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_a', 'selftest_e', 'Eve')$q$,
    $q$insert into public.reading_group_members (group_id, user_id, display_name, left_at, removed_at)
       values ('9a000000-0000-4000-8000-000000000001', 'selftest_e', 'E', now(), now())$q$,
    $q$insert into public.reading_group_reports (reporter_id, group_id, reason)
       values ('selftest_e', '9a000000-0000-4000-8000-000000000001', 'spam')$q$,
    $q$update public.reading_groups set delisted_at = now() where id = '9a000000-0000-4000-8000-000000000001'$q$,
    $q$update public.users_profile set groups_upheld_at = now() where id = 'selftest_a'$q$]
  loop
    all_ok := all_ok
      and pg_temp.call_then(array[groups_setup, disc_setup, stmt], ask_e, e_waiting) = 'closed|0';
  end loop;
  insert into rls_results values (160, 'ask_reading_group answers ok, waiting, member, closed and full, writes a request only for ok, and lapses one over 30 days old first',
    all_ok
    and pg_temp.call_then(array[groups_setup, disc_setup], ask_e,
      $q$select display_name || ',' || coalesce(picture_url, 'none') from public.reading_group_requests
         where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_e' and decided_at is null$q$)
      = 'ok|Eve,none'
    and pg_temp.call_then(array[groups_setup, disc_setup, request_e], ask_e, e_waiting) = 'waiting|1'
    and pg_temp.call_then(array[groups_setup, disc_setup, request_e,
      $q$update public.reading_group_requests set created_at = now() - interval '29 days'$q$], ask_e, e_waiting)
      = 'waiting|1'
    and pg_temp.call_then(array[groups_setup, disc_setup, request_e,
      $q$update public.reading_group_requests set created_at = now() - interval '31 days'$q$], ask_e,
      $q$select string_agg(coalesce(decision, 'waiting'), ',' order by created_at) from public.reading_group_requests
         where user_id like 'selftest\_%'$q$)
      = 'ok|lapsed,waiting'
    and pg_temp.call_then(array[groups_setup, disc_setup],
      $q$select public.ask_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000001', 'Bee', null)$q$,
      $q$select count(*)::text from public.reading_group_requests where user_id like 'selftest\_%'$q$) = 'member|0'
    and pg_temp.call_then(array[groups_setup, disc_setup],
      $q$select public.ask_reading_group('selftest_e', '9a000000-0000-4000-8000-000000000002', 'Eve', null)$q$,
      $q$select count(*)::text from public.reading_group_requests where user_id like 'selftest\_%'$q$) = 'closed|0'
    and pg_temp.call_then(array[groups_setup, disc_setup],
      $q$select public.ask_reading_group('selftest_e', '9a000000-0000-4000-8000-000000000009', 'Eve', null)$q$,
      $q$select count(*)::text from public.reading_group_requests where user_id like 'selftest\_%'$q$) = 'closed|0'
    and pg_temp.call_then(array[groups_setup, disc_setup, format(fill_g1, 196, 196)], ask_e, e_waiting) = 'ok|1'
    and pg_temp.call_then(array[groups_setup, disc_setup, format(fill_g1, 197, 197)], ask_e, e_waiting) = 'full|0');

  -- Decision 6: Find lists a discoverable group whose current leader meets Decision 5 (7 days, no bar, no upheld report), with
  -- Decision 3's fields alone: never a member's name but the leader's, a post or the invitation code. e is in neither group.
  all_ok := true;
  foreach stmt in array array[
    $q$update public.reading_groups set visibility = 'private', join_rule = 'invite', description = null
       where id = '9a000000-0000-4000-8000-000000000001'$q$,
    $q$update public.users_profile set created_at = now() - interval '6 days' where id = 'selftest_a'$q$,
    $q$update public.users_profile set groups_barred_at = now() where id = 'selftest_a'$q$,
    $q$update public.users_profile set groups_upheld_at = now() where id = 'selftest_a'$q$,
    $q$update public.reading_groups set leader_id = 'selftest_c' where id = '9a000000-0000-4000-8000-000000000001';
       update public.users_profile set created_at = now() where id = 'selftest_c'$q$]
  loop
    all_ok := all_ok
      and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, stmt], find_e) = 'ok:Group two:false';
  end loop;
  insert into rls_results values (161, 'find_reading_groups lists a discoverable group whose leader is 7 days old, not barred and never upheld, with its listing''s fields alone',
    all_ok
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup], find_e)
      = 'ok:Group one:false,Group two:false'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup],
      $q$select f.group_id || '/' || f.name || '/' || f.plan_id || '/' || f.members || '/' || f.leader_name || '/'
                || f.description || '/' || f.join_rule || '/' || f.member
         from public.find_reading_groups('selftest_e', null, null, 0) f
        where f.name = 'Group one' and f.group_id in (select g.id from public.reading_groups g where g.leader_id like 'selftest\_%')$q$)
      = 'ok:9a000000-0000-4000-8000-000000000001/Group one/traditional-order/3/A/About group one/request/false'
    -- Handed on by an upheld leader to one who meets the rule: listed again, under the new leader's name.
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup,
      $q$update public.users_profile set groups_upheld_at = now() where id = 'selftest_a'$q$,
      $q$update public.reading_groups set leader_id = 'selftest_c' where id = '9a000000-0000-4000-8000-000000000001'$q$],
      $q$select string_agg(f.name || ':' || f.leader_name, ',' order by f.name)
         from public.find_reading_groups('selftest_e', null, null, 0) f
        where f.group_id in (select g.id from public.reading_groups g where g.leader_id like 'selftest\_%')$q$) = 'ok:Group one:C,Group two:D'
    and pg_get_function_result('public.find_reading_groups(text, text, text, integer)'::regprocedure)
      = 'TABLE(group_id uuid, name text, plan_id text, members integer, leader_name text, description text, join_rule text, member boolean)');

  -- Decision 6, as prompt 50b changed it: left out are a group the person reported themselves, a delisted group, a full group
  -- (200), a group the person was removed from, and a group whose leader and the person blocked each other, either way. A group
  -- the person is in is listed and marked; one they left is listed unmarked.
  all_ok := true;
  foreach stmt in array array[
    $q$insert into public.reading_group_reports (reporter_id, group_id, reason)
       values ('selftest_e', '9a000000-0000-4000-8000-000000000001', 'spam')$q$,
    $q$update public.reading_groups set delisted_at = now() where id = '9a000000-0000-4000-8000-000000000001'$q$,
    format(fill_g1, 197, 197),
    $q$insert into public.reading_group_members (group_id, user_id, display_name, left_at, removed_at)
       values ('9a000000-0000-4000-8000-000000000001', 'selftest_e', 'E', now(), now())$q$,
    $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_a', 'selftest_e', 'Eve')$q$,
    $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_e', 'selftest_a', 'A')$q$]
  loop
    all_ok := all_ok
      and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, stmt], find_e) = 'ok:Group two:false';
  end loop;
  -- Someone else's report of the group, or a report of a post or a member in it (the person's own too), leaves it listed.
  foreach stmt in array array[
    report_p2_by_c,
    $q$insert into public.reading_group_reports (reporter_id, group_id, reported_user_id, reason)
       values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'selftest_b', 'worried')$q$,
    $q$insert into public.reading_group_reports (reporter_id, group_id, reason)
       values ('selftest_d', '9a000000-0000-4000-8000-000000000001', 'spam')$q$,
    $q$insert into public.reading_group_reports (reporter_id, group_id, post_id, reason)
       values ('selftest_e', '9a000000-0000-4000-8000-000000000001', '9b000000-0000-4000-8000-000000000002', 'unkind')$q$,
    $q$insert into public.reading_group_reports (reporter_id, group_id, reported_user_id, reason)
       values ('selftest_e', '9a000000-0000-4000-8000-000000000001', 'selftest_b', 'unkind')$q$]
  loop
    all_ok := all_ok
      and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, stmt], find_e)
        = 'ok:Group one:false,Group two:false';
  end loop;
  insert into rls_results values (162, 'find_reading_groups leaves out a group the person reported, a delisted, full or blocked group and one the person was removed from, and marks the person''s own',
    all_ok
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, format(fill_g1, 196, 196)], find_e)
      = 'ok:Group one:false,Group two:false'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup,
      $q$insert into public.reading_group_members (group_id, user_id, display_name, left_at)
         values ('9a000000-0000-4000-8000-000000000001', 'selftest_e', 'E', now())$q$], find_e)
      = 'ok:Group one:false,Group two:false'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup,
      $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_b', 'selftest_e', 'Eve')$q$],
      find_e) = 'ok:Group one:false,Group two:false'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup],
      $q$select string_agg(f.name || ':' || f.member, ',' order by f.name)
         from public.find_reading_groups('selftest_b', null, null, 0) f
        where f.group_id in (select g.id from public.reading_groups g where g.leader_id like 'selftest\_%')$q$) = 'ok:Group one:true,Group two:false');

  -- Find's order (the most recent post first, then the newest group), its filters (the plan's order; a part of the name, case
  -- ignored, % and _ taken literally), its pages (21 rows from the offset: the function answers 20 and knows there is more) and
  -- the words it refuses (22023).
  insert into rls_results values (163, 'find_reading_groups orders by the last post then the newest group, filters by order and name (% and _ literal), and pages 21 rows at a time',
    pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, more_found], format(found_names, null, null))
      = 'ok:Group one,Group two,Busier,Busy,Quiet new,Quiet old'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, more_found],
      format(found_names, 'balanced', null)) = 'ok:Busier,Busy'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, more_found],
      format(found_names, null, 'quiet')) = 'ok:Quiet new,Quiet old'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, odd_names],
      format(found_names, null, 'A_B')) = 'ok:A_B group'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, odd_names],
      format(found_names, null, '0%')) = 'ok:100% sure'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, many_found],
      $q$select (select count(*) from public.find_reading_groups('selftest_e', null, 'selftest many', 0))
             || ',' || (select count(*) from public.find_reading_groups('selftest_e', null, 'selftest many', 20))
             || ',' || (select count(*) from public.find_reading_groups('selftest_e', null, 'selftest many', 25))$q$) = 'ok:21,5,0'
    and pg_temp.value_as('service_role', no_claims, null,
      $q$select count(*)::text from public.find_reading_groups('selftest_e', 'alphabetical', null, 0)$q$) = '22023'
    and pg_temp.value_as('service_role', no_claims, null,
      $q$select count(*)::text from public.find_reading_groups('selftest_e', null, 'a', 0)$q$) = '22023'
    and pg_temp.value_as('service_role', no_claims, null,
      $q$select count(*)::text from public.find_reading_groups('selftest_e', null, repeat('a', 41), 0)$q$) = '22023'
    and pg_temp.value_as('service_role', no_claims, null,
      $q$select count(*)::text from public.find_reading_groups('selftest_e', null, null, -1)$q$) = '22023');

  -- The five functions are the server's alone, as join_reading_group is (check 129): neither the app nor a visitor may run
  -- them. They, join and the last-post trigger run as their caller with an empty search path; nobody may call the trigger's.
  all_ok := true;
  foreach stmt in array array[
    $q$select public.reading_group_door('selftest_e', '9a000000-0000-4000-8000-000000000001')$q$,
    $q$select count(*) from public.find_reading_groups('selftest_e', null, null, 0)$q$,
    $q$select public.ask_reading_group('selftest_e', '9a000000-0000-4000-8000-000000000001', 'Eve', null)$q$,
    $q$select public.answer_reading_group_request('selftest_a', '9a000000-0000-4000-8000-000000000001',
         '9d000000-0000-4000-8000-000000000001', false, null, current_date, 'e2000000-0000-4000-8000-000000000009')$q$,
    $q$select public.set_reading_group_listing('selftest_a', '9a000000-0000-4000-8000-000000000001', 'private', null,
         null)$q$]
  loop
    all_ok := all_ok
      and pg_temp.try_as('authenticated', claims_a, groups_setup || ';' || disc_setup || ';' || request_e, stmt) = '42501'
      and pg_temp.try_as('anon', no_claims, groups_setup || ';' || disc_setup || ';' || request_e, stmt) = '42501'
      and pg_temp.try_as('service_role', no_claims, groups_setup || ';' || disc_setup || ';' || request_e, stmt) = 'ok:1';
  end loop;
  foreach stmt in array array[
    'public.reading_group_door(text, uuid)',
    'public.find_reading_groups(text, text, text, integer)',
    'public.ask_reading_group(text, uuid, text, text)',
    'public.answer_reading_group_request(text, uuid, uuid, boolean, text, date, uuid)',
    'public.set_reading_group_listing(text, uuid, text, text, text)',
    'public.reading_group_posts_last_post()']
  loop
    all_ok := all_ok
      and not has_function_privilege('authenticated', stmt, 'execute')
      and not has_function_privilege('anon', stmt, 'execute');
  end loop;
  insert into rls_results values (164, 'only the server runs the five new functions; they, join and the last-post trigger run as their caller with an empty search path',
    all_ok
    and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public'
            and p.proname in ('reading_group_door', 'find_reading_groups', 'ask_reading_group', 'answer_reading_group_request',
                              'set_reading_group_listing', 'reading_group_posts_last_post', 'join_reading_group')
            and not p.prosecdef and p.proconfig @> array['search_path=""']) = 7);

  -- The requests' own rules, as the server: a name of 1 to 40 characters, a picture from Clerk, an answer of the three words
  -- with its time, and one waiting request per person and group. A request goes with the person's account and with the group.
  all_ok := true;
  foreach stmt in array array[
    $q$insert into public.reading_group_requests (group_id, user_id, display_name)
       values ('9a000000-0000-4000-8000-000000000001', 'selftest_e', '')$q$,
    $q$insert into public.reading_group_requests (group_id, user_id, display_name)
       values ('9a000000-0000-4000-8000-000000000001', 'selftest_e', repeat('x', 41))$q$,
    $q$insert into public.reading_group_requests (group_id, user_id, display_name, picture_url)
       values ('9a000000-0000-4000-8000-000000000001', 'selftest_e', 'Eve', 'https://example.com/e.png')$q$,
    $q$insert into public.reading_group_requests (group_id, user_id, display_name, decided_at, decision)
       values ('9a000000-0000-4000-8000-000000000001', 'selftest_e', 'Eve', now(), 'maybe')$q$,
    $q$insert into public.reading_group_requests (group_id, user_id, display_name, decision)
       values ('9a000000-0000-4000-8000-000000000001', 'selftest_e', 'Eve', 'declined')$q$,
    $q$insert into public.reading_group_requests (group_id, user_id, display_name, decided_at)
       values ('9a000000-0000-4000-8000-000000000001', 'selftest_e', 'Eve', now())$q$]
  loop
    outcome := pg_temp.try_as('service_role', no_claims, groups_setup || ';' || disc_setup, stmt);
    all_ok := all_ok and outcome = '23514';
  end loop;
  insert into rls_results values (165, 'the database refuses a request''s name out of length, a picture from elsewhere and an answer without its word or time, keeps one waiting request per person and group, and lets requests go with the account and the group',
    all_ok
    and pg_temp.try_as('service_role', no_claims, groups_setup || ';' || disc_setup || ';' || request_e,
      $q$insert into public.reading_group_requests (group_id, user_id, display_name)
         values ('9a000000-0000-4000-8000-000000000001', 'selftest_e', 'Eve')$q$) = '23505'
    and pg_temp.try_as('service_role', no_claims, groups_setup || ';' || disc_setup || ';' || request_e || $q$;
      update public.reading_group_requests set decided_at = now(), decision = 'declined'$q$,
      $q$insert into public.reading_group_requests (group_id, user_id, display_name, picture_url)
         values ('9a000000-0000-4000-8000-000000000001', 'selftest_e', repeat('x', 40), 'https://img.clerk.com/selftest-e'),
                ('9a000000-0000-4000-8000-000000000002', 'selftest_e', 'Eve', null)$q$) = 'ok:2'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, request_e,
      $q$delete from public.users_profile where id = 'selftest_e'$q$],
      $q$select count(*)::text from public.reading_group_requests where user_id like 'selftest\_%'$q$) = 'ok:0'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup, request_e,
      $q$delete from public.reading_groups where id = '9a000000-0000-4000-8000-000000000001'$q$],
      $q$select count(*)::text from public.reading_group_requests where user_id like 'selftest\_%'$q$) = 'ok:0');

  -- Prompt 50b: the database answers every report the moment it is kept (report_in_group), by fixed rules, counting the distinct
  -- reporters whose account is at least 7 days old (disc_setup makes every self-test account 8 days old; fresh_f one made now).
  -- A post: the first report is noted and hides nothing more; a second by the same person is 'already' and keeps one; a fresh
  -- account counts for nothing; the second week-old reporter hides the post from everyone and strikes its writer, the first time.
  -- A post of another group is 'invalid' and nothing is kept.
  insert into rls_results values (166, 'report_in_group answers a post''s report at once: noted, already, a fresh account uncounted, hidden for everyone at the second week-old reporter with a strike for its writer, invalid for a post of another group',
    pg_temp.call_then(array[groups_setup, disc_setup], format(report_p2, 'selftest_c', 'unkind'),
      $q$select (p.hidden_at is not null)::text || ',' || r.resolution || ',' || (r.resolved_at is not null)::text
         from public.reading_group_posts p join public.reading_group_reports r on r.post_id = p.id
         where p.id = '9b000000-0000-4000-8000-000000000002' and r.reporter_id = 'selftest_c'$q$) = 'noted|false,noted,true'
    and pg_temp.call_then(array[groups_setup, disc_setup, format(report_p2, 'selftest_c', 'unkind')],
      format(report_p2, 'selftest_c', 'spam'),
      $q$select count(*)::text from public.reading_group_reports where post_id = '9b000000-0000-4000-8000-000000000002'$q$)
      = 'already|1'
    and pg_temp.call_then(array[groups_setup, disc_setup, fresh_f, format(report_p2, 'selftest_c', 'unkind')],
      format(report_p2, 'selftest_f', 'unkind'), p2_state) = 'noted|false,false,none,false'
    and pg_temp.call_then(array[groups_setup, disc_setup, format(report_p2, 'selftest_c', 'unkind')],
      format(report_p2, 'selftest_a', 'spam'), p2_state) = 'post_removed|true,true,9a000000-0000-4000-8000-000000000001,false'
    and pg_temp.call_then(array[groups_setup, disc_setup],
      $q$select public.report_in_group('selftest_c', '9a000000-0000-4000-8000-000000000002',
         '9b000000-0000-4000-8000-000000000002', null, 'spam')$q$,
      $q$select count(*)::text from public.reading_group_reports where reporter_id like 'selftest\_%'$q$) = 'invalid|0');

  -- "Worried" is care for a person, never a count against them. A member two week-old reporters named is removed from the group
  -- (their journey reads on alone and keeps its year one) and struck once; a report of them afterwards is noted.
  insert into rls_results values (167, 'report_in_group: worried never counts; a member two week-old reporters named is removed, their journey reads on alone, they are struck once, and a report of them afterwards is noted',
    pg_temp.call_then(array[groups_setup, disc_setup, format(report_member, 'selftest_a', 'selftest_b', 'worried')],
      format(report_member, 'selftest_c', 'selftest_b', 'worried'),
      $q$select (left_at is null)::text from public.reading_group_members
         where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_b'$q$) = 'noted|true'
    and pg_temp.call_then(array[groups_setup, disc_setup, format(report_member, 'selftest_a', 'selftest_b', 'worried')],
      format(report_member, 'selftest_c', 'selftest_b', 'unkind'),
      $q$select (left_at is null)::text from public.reading_group_members
         where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_b'$q$) = 'noted|true'
    and pg_temp.call_then(array[groups_setup, disc_setup, journey_b_g1,
        format(report_member, 'selftest_a', 'selftest_b', 'unkind')],
      format(report_member, 'selftest_c', 'selftest_b', 'spam'),
      $q$select (m.left_at is not null)::text || ',' || (m.removed_at is not null)::text || ','
          || coalesce(j.group_id::text, 'none') || ',' || (j.year_one = extract(year from current_date)::integer)::text
          || ',' || (u.groups_upheld_at is not null)::text || ',' || coalesce(u.groups_upheld_group::text, 'none')
          || ',' || (u.groups_barred_at is not null)::text
        from public.reading_group_members m
        join public.reading_journeys j on j.id = 'e2000000-0000-4000-8000-000000000002'
        join public.users_profile u on u.id = 'selftest_b'
        where m.group_id = '9a000000-0000-4000-8000-000000000001' and m.user_id = 'selftest_b'$q$)
      = 'member_removed|true,true,none,true,true,9a000000-0000-4000-8000-000000000001,false'
    and pg_temp.call_then(array[groups_setup, disc_setup, format(report_member, 'selftest_a', 'selftest_b', 'unkind'),
        format(report_member, 'selftest_c', 'selftest_b', 'spam')],
      format(report_member, 'selftest_d', 'selftest_b', 'unkind'),
      $q$select count(*)::text || ',' || string_agg(resolution, ' ' order by resolution) from public.reading_group_reports
         where reported_user_id = 'selftest_b'$q$) = 'noted|3,member_removed noted noted');

  -- A leader is never voted out of their own group: two reports strike them (they can no longer list a group, and their
  -- discoverable group leaves Find and closes its door, Decision 5); a third report is noted.
  insert into rls_results values (168, 'report_in_group: a leader two reporters named is struck and keeps the group, their discoverable group leaves Find, and a third report is noted',
    pg_temp.call_then(array[groups_setup, disc_setup, format(report_member, 'selftest_b', 'selftest_a', 'unkind')],
      format(report_member, 'selftest_c', 'selftest_a', 'unkind'),
      $q$select g.leader_id || ',' || (select (left_at is null)::text from public.reading_group_members
             where group_id = g.id and user_id = 'selftest_a') || ',' || (u.groups_upheld_at is not null)::text || ','
          || coalesce(u.groups_upheld_group::text, 'none') || ',' || (u.groups_barred_at is not null)::text
        from public.reading_groups g join public.users_profile u on u.id = g.leader_id
        where g.id = '9a000000-0000-4000-8000-000000000001'$q$)
      = 'leader_struck|selftest_a,true,true,9a000000-0000-4000-8000-000000000001,false'
    and pg_temp.call_then(array[groups_setup, disc_setup, format(report_member, 'selftest_b', 'selftest_a', 'unkind')],
      format(report_member, 'selftest_c', 'selftest_a', 'unkind'), find_e) = 'leader_struck|Group two:false'
    and pg_temp.call_then(array[groups_setup, disc_setup, format(report_member, 'selftest_b', 'selftest_a', 'unkind'),
        format(report_member, 'selftest_c', 'selftest_a', 'unkind')],
      format(report_member, 'selftest_d', 'selftest_a', 'spam'), format(strike_of, 'selftest_a'))
      = 'noted|true,9a000000-0000-4000-8000-000000000001,false');

  -- The group itself: two week-old reporters leave it listed; the third delists it for good (private, invitation only, the
  -- description gone, every waiting request lapsed, its leader struck). It is never discoverable again (set_reading_group_listing
  -- answers 'delisted'; private is still fine), a later report is noted, and Find and the door leave a delisted group out.
  insert into rls_results values (169, 'report_in_group: three week-old reporters delist a group for good (private, invitation only, no description, waiting requests lapsed, its leader struck); it is never discoverable again, and Find and the door leave a delisted group out',
    pg_temp.call_then(array[groups_setup, disc_setup, request_e,
        format(report_group, 'selftest_e', '9a000000-0000-4000-8000-000000000001', 'spam')],
      format(report_group, 'selftest_d', '9a000000-0000-4000-8000-000000000001', 'spam'),
      $q$select visibility || ',' || (delisted_at is null)::text from public.reading_groups
         where id = '9a000000-0000-4000-8000-000000000001'$q$) = 'noted|discoverable,true'
    and pg_temp.call_then(array[groups_setup, disc_setup, request_e,
        format(report_group, 'selftest_e', '9a000000-0000-4000-8000-000000000001', 'spam'),
        format(report_group, 'selftest_d', '9a000000-0000-4000-8000-000000000001', 'spam')],
      format(report_group, 'selftest_c', '9a000000-0000-4000-8000-000000000001', 'inappropriate'),
      $q$select g.visibility || ',' || g.join_rule || ',' || coalesce(g.description, 'none') || ','
          || (g.delisted_at is not null)::text || ','
          || (select coalesce(decision, 'waiting') from public.reading_group_requests
               where id = '9d000000-0000-4000-8000-000000000001') || ','
          || (u.groups_upheld_at is not null)::text || ',' || coalesce(u.groups_upheld_group::text, 'none')
        from public.reading_groups g join public.users_profile u on u.id = g.leader_id
        where g.id = '9a000000-0000-4000-8000-000000000001'$q$)
      = 'group_delisted|private,invite,none,true,lapsed,true,9a000000-0000-4000-8000-000000000001'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup,
        format(report_group, 'selftest_e', '9a000000-0000-4000-8000-000000000001', 'spam'),
        format(report_group, 'selftest_d', '9a000000-0000-4000-8000-000000000001', 'spam'),
        format(report_group, 'selftest_c', '9a000000-0000-4000-8000-000000000001', 'spam')],
      $q$select public.set_reading_group_listing('selftest_a', '9a000000-0000-4000-8000-000000000001', 'discoverable',
         'anyone', null)$q$) = 'ok:delisted'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup,
        format(report_group, 'selftest_e', '9a000000-0000-4000-8000-000000000001', 'spam'),
        format(report_group, 'selftest_d', '9a000000-0000-4000-8000-000000000001', 'spam'),
        format(report_group, 'selftest_c', '9a000000-0000-4000-8000-000000000001', 'spam')],
      $q$select public.set_reading_group_listing('selftest_a', '9a000000-0000-4000-8000-000000000001', 'private', null,
         null)$q$) = 'ok:ok'
    and pg_temp.call_then(array[groups_setup, disc_setup,
        format(report_group, 'selftest_e', '9a000000-0000-4000-8000-000000000001', 'spam'),
        format(report_group, 'selftest_d', '9a000000-0000-4000-8000-000000000001', 'spam'),
        format(report_group, 'selftest_c', '9a000000-0000-4000-8000-000000000001', 'spam')],
      format(report_group, 'selftest_b', '9a000000-0000-4000-8000-000000000001', 'unkind'),
      $q$select count(*)::text from public.reading_group_reports
         where group_id = '9a000000-0000-4000-8000-000000000001' and post_id is null and reported_user_id is null$q$)
      = 'noted|4'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup,
        $q$update public.reading_groups set delisted_at = now() where id = '9a000000-0000-4000-8000-000000000002'$q$],
      find_e) = 'ok:Group one:false'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup,
        $q$update public.reading_groups set delisted_at = now() where id = '9a000000-0000-4000-8000-000000000002'$q$],
      $q$select public.reading_group_door('selftest_e', '9a000000-0000-4000-8000-000000000002')$q$) = 'ok:closed');

  -- A strike: the first stamps the person and its group; a second automatic action in the same group changes nothing more (the
  -- same two people cannot escalate a disagreement); a second in a different group bars them from every group when two of its
  -- counted reporters reported nothing in the first group (d and e), and never when one of them did (d and a): the same people
  -- cannot bar someone by following them into another group.
  insert into rls_results values (170, 'strikes: a second automatic action in the same group changes nothing more; a second in a different group bars the person from every group when two of its reporters reported nothing in the first group, and not otherwise',
    pg_temp.call_then(array[groups_setup, disc_setup,
        format(report_p2, 'selftest_c', 'unkind'), format(report_p2, 'selftest_a', 'unkind'),
        format(report_member, 'selftest_a', 'selftest_b', 'unkind')],
      format(report_member, 'selftest_c', 'selftest_b', 'spam'), format(strike_of, 'selftest_b'))
      = 'member_removed|true,9a000000-0000-4000-8000-000000000001,false'
    and pg_temp.call_then(array[groups_setup, disc_setup, b_in_g2,
        format(report_p2, 'selftest_c', 'unkind'), format(report_p2, 'selftest_a', 'unkind'),
        $q$select public.report_in_group('selftest_d', '9a000000-0000-4000-8000-000000000002',
           '9b000000-0000-4000-8000-000000000004', null, 'spam')$q$],
      $q$select public.report_in_group('selftest_e', '9a000000-0000-4000-8000-000000000002',
         '9b000000-0000-4000-8000-000000000004', null, 'spam')$q$,
      $q$select (u.groups_barred_at is not null)::text || ',' || coalesce(u.groups_upheld_group::text, 'none') || ','
          || (select count(*) from public.reading_group_members where user_id = 'selftest_b' and left_at is null) || ','
          || (select count(*) from public.reading_group_members where user_id = 'selftest_b' and removed_at is not null)
        from public.users_profile u where u.id = 'selftest_b'$q$)
      = 'post_removed|true,9a000000-0000-4000-8000-000000000001,0,2'
    and pg_temp.call_then(array[groups_setup, disc_setup, b_in_g2,
        format(report_p2, 'selftest_c', 'unkind'), format(report_p2, 'selftest_a', 'unkind'),
        $q$select public.report_in_group('selftest_d', '9a000000-0000-4000-8000-000000000002',
           '9b000000-0000-4000-8000-000000000004', null, 'spam')$q$],
      $q$select public.report_in_group('selftest_a', '9a000000-0000-4000-8000-000000000002',
         '9b000000-0000-4000-8000-000000000004', null, 'spam')$q$,
      $q$select (u.groups_barred_at is not null)::text || ',' || coalesce(u.groups_upheld_group::text, 'none') || ','
          || (select count(*) from public.reading_group_members where user_id = 'selftest_b' and left_at is null) || ','
          || (select count(*) from public.reading_group_members where user_id = 'selftest_b' and removed_at is not null)
        from public.users_profile u where u.id = 'selftest_b'$q$)
      = 'post_removed|false,9a000000-0000-4000-8000-000000000001,2,0');

  -- The reports' own rules, as the server: one report per reporter and post, member or group, whatever the first led to; a
  -- resolution exactly when the report is answered, one of the five words; a report goes with its post and with the accounts.
  all_ok := true;
  foreach stmt in array array[
    $q$insert into public.reading_group_reports (reporter_id, group_id, reason, resolution)
       values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'spam', 'noted')$q$,
    $q$insert into public.reading_group_reports (reporter_id, group_id, reason, resolved_at)
       values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'spam', now())$q$,
    $q$insert into public.reading_group_reports (reporter_id, group_id, reason, resolution, resolved_at)
       values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'spam', 'upheld', now())$q$]
  loop
    outcome := pg_temp.try_as('service_role', no_claims, groups_setup, stmt);
    all_ok := all_ok and outcome = '23514';
  end loop;
  insert into rls_results values (171, 'the database keeps one report per reporter and post, member or group whatever it led to, a resolution exactly with its time and one of five words, and deletes a report with its post or either account',
    all_ok
    and pg_temp.try_as('service_role', no_claims, groups_setup || ';' || report_p2_by_c || $q$;
      update public.reading_group_reports set resolution = 'noted', resolved_at = now()$q$, report_p2_by_c) = '23505'
    and pg_temp.try_as('service_role', no_claims, groups_setup || $q$;
      insert into public.reading_group_reports (reporter_id, group_id, reported_user_id, reason)
        values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'selftest_b', 'spam')$q$,
      $q$insert into public.reading_group_reports (reporter_id, group_id, reported_user_id, reason)
         values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'selftest_b', 'worried')$q$) = '23505'
    and pg_temp.try_as('service_role', no_claims, groups_setup || $q$;
      insert into public.reading_group_reports (reporter_id, group_id, reason, resolution, resolved_at)
        values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'spam', 'group_delisted', now())$q$,
      $q$insert into public.reading_group_reports (reporter_id, group_id, reason)
         values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'unkind')$q$) = '23505'
    and pg_temp.try_as('service_role', no_claims, groups_setup || ';' || report_p2_by_c,
      $q$insert into public.reading_group_reports (reporter_id, group_id, post_id, reason)
         values ('selftest_c', '9a000000-0000-4000-8000-000000000001', '9b000000-0000-4000-8000-000000000001', 'spam'),
                ('selftest_a', '9a000000-0000-4000-8000-000000000001', '9b000000-0000-4000-8000-000000000002', 'spam')$q$) = 'ok:2'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, report_p2_by_c,
        $q$delete from public.reading_group_posts where id = '9b000000-0000-4000-8000-000000000002'$q$],
      $q$select count(*)::text from public.reading_group_reports where reporter_id like 'selftest\_%'$q$) = 'ok:0'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, report_p2_by_c,
        $q$delete from public.users_profile where id = 'selftest_c'$q$],
      $q$select count(*)::text from public.reading_group_reports where reporter_id like 'selftest\_%'$q$) = 'ok:0');

  -- Only the server answers a report, as its caller with an empty search path; the app writes no strike of its own.
  insert into rls_results values (172, 'only the server runs report_in_group, as its caller with an empty search path; the app writes no strike',
    not has_function_privilege('authenticated', 'public.report_in_group(text, uuid, uuid, text, text)', 'execute')
    and not has_function_privilege('anon', 'public.report_in_group(text, uuid, uuid, text, text)', 'execute')
    and has_function_privilege('service_role', 'public.report_in_group(text, uuid, uuid, text, text)', 'execute')
    and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = 'report_in_group'
            and not p.prosecdef and p.proconfig @> array['search_path=""']) = 1
    and pg_temp.try_as('authenticated', claims_a, groups_setup || ';' || disc_setup, format(report_p2, 'selftest_a', 'spam'))
      = '42501'
    and pg_temp.try_as('anon', no_claims, groups_setup || ';' || disc_setup, format(report_p2, 'selftest_a', 'spam')) = '42501'
    and pg_temp.try_as('service_role', no_claims, groups_setup || ';' || disc_setup, format(report_p2, 'selftest_c', 'spam'))
      = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set groups_upheld_group = null where id = 'selftest_a'$q$) = '42501');

  -- An action undone on appeal marks the reports behind it overturned: they stay on record (the same reporter is still
  -- 'already'), count no more (the next report is the first that counts, and the second acts again), and only an answered
  -- report can be overturned.
  insert into rls_results values (173, 'a report overturned on appeal stays on record and counts no more, for a post, a member and a group, and only an answered report is overturned',
    pg_temp.call_then(array[groups_setup, disc_setup,
        format(report_p2, 'selftest_c', 'unkind'), format(report_p2, 'selftest_a', 'spam'), overturn_p2],
      format(report_p2, 'selftest_d', 'unkind'), p2_state)
      = 'noted|false,true,9a000000-0000-4000-8000-000000000001,false'
    and pg_temp.call_then(array[groups_setup, disc_setup,
        format(report_p2, 'selftest_c', 'unkind'), format(report_p2, 'selftest_a', 'spam'), overturn_p2,
        format(report_p2, 'selftest_d', 'unkind')],
      format(report_p2, 'selftest_e', 'unkind'), p2_state)
      = 'post_removed|true,true,9a000000-0000-4000-8000-000000000001,false'
    and pg_temp.call_then(array[groups_setup, disc_setup,
        format(report_p2, 'selftest_c', 'unkind'), format(report_p2, 'selftest_a', 'spam'), overturn_p2],
      format(report_p2, 'selftest_c', 'spam'),
      $q$select count(*)::text || ',' || (count(*) filter (where overturned_at is not null))::text
         from public.reading_group_reports where post_id = '9b000000-0000-4000-8000-000000000002'$q$) = 'already|2,2'
    and pg_temp.value_as('service_role', no_claims, array[groups_setup, disc_setup,
        format(report_member, 'selftest_c', 'selftest_b', 'unkind'), format(report_member, 'selftest_a', 'selftest_b', 'spam'),
        overturn_b],
      $q$select public.reading_group_door('selftest_b', '9a000000-0000-4000-8000-000000000001')$q$) = 'ok:open'
    and pg_temp.call_then(array[groups_setup, disc_setup,
        format(report_member, 'selftest_c', 'selftest_b', 'unkind'), format(report_member, 'selftest_a', 'selftest_b', 'spam'),
        overturn_b, rejoin_b],
      format(report_member, 'selftest_d', 'selftest_b', 'unkind'),
      $q$select (left_at is null)::text || ',' || coalesce(removed_at::text, 'none') from public.reading_group_members
         where group_id = '9a000000-0000-4000-8000-000000000001' and user_id = 'selftest_b'$q$) = 'noted|true,none'
    and pg_temp.call_then(array[groups_setup, disc_setup,
        format(report_group, 'selftest_c', '9a000000-0000-4000-8000-000000000001', 'spam'),
        format(report_group, 'selftest_d', '9a000000-0000-4000-8000-000000000001', 'spam'),
        format(report_group, 'selftest_e', '9a000000-0000-4000-8000-000000000001', 'unkind'),
        overturn_g1,
        $q$select public.set_reading_group_listing('selftest_a', '9a000000-0000-4000-8000-000000000001', 'discoverable',
             'request', 'About group one')$q$],
      format(report_group, 'selftest_b', '9a000000-0000-4000-8000-000000000001', 'spam'),
      $q$select coalesce(delisted_at::text, 'listed') || ',' || visibility from public.reading_groups
         where id = '9a000000-0000-4000-8000-000000000001'$q$) = 'noted|listed,discoverable'
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$insert into public.reading_group_reports (reporter_id, group_id, reason, overturned_at)
         values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'spam', now())$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$insert into public.reading_group_reports (reporter_id, group_id, reason, resolution, resolved_at, overturned_at)
         values ('selftest_c', '9a000000-0000-4000-8000-000000000001', 'spam', 'group_delisted', now(), now())$q$) = 'ok:1');

  -- ===== The Bible in four translations (prompt 43b) =====

  insert into rls_results values (174, 'a user writes their own Bible translation, on a new profile and later, reads it back, and writes no other row''s',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set bible_translation = 'KJV' where id = 'selftest_a'$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set bible_translation = 'KJV' where id = 'selftest_b'$q$) = 'ok:0'
    and pg_temp.try_as('authenticated', claims_n, null,
      $q$insert into public.users_profile (id, timezone, ambient_sound, bible_translation)
         values ('selftest_new', 'Africa/Lagos', 'off', 'WEB')$q$) = 'ok:1'
    and pg_temp.value_as('authenticated', claims_a,
      array[$q$update public.users_profile set bible_translation = 'ASV' where id = 'selftest_a'$q$],
      $q$select string_agg(bible_translation, ',') from public.users_profile$q$) = 'ok:ASV');

  insert into rls_results values (175, 'a code outside the four translations is refused on the profile, the entry and the affirmation',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set bible_translation = 'NIV' where id = 'selftest_a'$q$) = '23514'
    and pg_temp.try_as('authenticated', claims_n, null,
      $q$insert into public.users_profile (id, bible_translation) values ('selftest_new', 'kjv')$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.journal_entries set scripture_translation = 'NIV'
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.daily_affirmations set verse_translation = 'BBE'
         where id = 'a0000000-0000-4000-8000-0000000000f1'$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.journal_entries set scripture_translation = null
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '23502');

  insert into rls_results values (176, 'a profile, an entry and an affirmation are in the BSB until something says otherwise',
    pg_temp.value_as('service_role', no_claims, null,
      $q$select (select bible_translation from public.users_profile where id = 'selftest_a')
             || ',' || (select scripture_translation from public.journal_entries
                         where id = 'a0000000-0000-4000-8000-000000000001')
             || ',' || (select verse_translation from public.daily_affirmations
                         where id = 'a0000000-0000-4000-8000-0000000000f1')$q$) = 'ok:BSB,BSB,BSB'
    and (select count(*) from information_schema.columns
          where table_schema = 'public'
            and (table_name, column_name) in (('users_profile', 'bible_translation'),
                                              ('journal_entries', 'scripture_translation'),
                                              ('daily_affirmations', 'verse_translation'))
            and is_nullable = 'NO' and column_default like '''BSB''%') = 3);

  insert into rls_results values (177, 'only the server writes the translation a passage and a verse were made in',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.journal_entries set scripture_translation = 'KJV'
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.daily_affirmations set verse_translation = 'KJV'
         where id = 'a0000000-0000-4000-8000-0000000000f1'$q$) = '42501'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.journal_entries set scripture_translation = 'KJV'
         where id = 'a0000000-0000-4000-8000-000000000001'$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.daily_affirmations set verse_translation = 'WEB'
         where id = 'a0000000-0000-4000-8000-0000000000f1'$q$) = 'ok:1'
    and not has_column_privilege('authenticated', 'public.journal_entries', 'scripture_translation', 'insert, update')
    and not has_column_privilege('authenticated', 'public.daily_affirmations', 'verse_translation', 'insert, update')
    and not has_column_privilege('anon', 'public.users_profile', 'bible_translation', 'select, insert, update'));

  insert into rls_results values (178, 'the Bible''s text lives in a private bucket of JSON up to 1 MiB that no app role may read or write',
    exists (select 1 from storage.buckets
            where id = 'bible-text' and not public and file_size_limit = 1048576
              and allowed_mime_types = array['application/json'])
    and not exists (select 1 from pg_policies
                    where schemaname = 'storage' and tablename = 'objects'
                      and (coalesce(qual, '') like '%bible-text%' or coalesce(with_check, '') like '%bible-text%'))
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into storage.objects (bucket_id, name) values ('bible-text', 'selftest-KJV-JHN.json')$q$,
      $q$select * from storage.objects where bucket_id = 'bible-text'$q$) in ('ok:0', '42501')
    and pg_temp.try_as('anon', no_claims,
      $q$insert into storage.objects (bucket_id, name) values ('bible-text', 'selftest-KJV-JHN.json')$q$,
      $q$select * from storage.objects where bucket_id = 'bible-text'$q$) in ('ok:0', '42501')
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into storage.objects (bucket_id, name) values ('bible-text', 'selftest-KJV-JHN.json')$q$) = '42501'
    and pg_temp.try_as('anon', no_claims, null,
      $q$insert into storage.objects (bucket_id, name) values ('bible-text', 'selftest-KJV-JHN.json')$q$) = '42501');

  -- ===== Short plans and the plans saved for later (prompt 54) =====

  -- The catalog's own rules: 3 to 40 days for a short plan, whose span is 'days', and the five day counts for the others, which
  -- never have it. Since 2026-12-26 a short plan's id begins with 'short-', and no other plan's does.
  all_ok := true;
  foreach stmt in array array[
    $q$('short-98', 'short', 'days', 2)$q$, $q$('short-98', 'short', 'days', 41)$q$,
    $q$('short-98', 'short', '1_year', 7)$q$, $q$('selftest-plan', 'traditional', '1_year', 7)$q$,
    $q$('selftest-plan', 'traditional', 'days', 365)$q$, $q$('selftest-plan', 'topical', '1_year', 365)$q$,
    $q$('selftest-plan', 'traditional', 'weeks', 365)$q$,
    $q$('selftest-plan', 'short', 'days', 7)$q$, $q$('short-98', 'traditional', '1_year', 365)$q$]
  loop
    outcome := pg_temp.try_as('service_role', no_claims, null, 'insert into public.reading_plans values ' || stmt);
    all_ok := all_ok and outcome = '23514';
  end loop;
  insert into rls_results values (179, 'a short plan is 3 to 40 days with the span of days and is known by its id, and a calendar plan keeps its five day counts',
    all_ok
    and pg_temp.try_as('service_role', no_claims, null, $q$insert into public.reading_plans values
      ('short-98', 'short', 'days', 3), ('short-99', 'short', 'days', 40),
      ('selftest-plan-3', 'balanced', '4_years', 1460)$q$) = 'ok:3');

  -- A short plan is a journey like any other: the app starts it, ticks it and finishes it (what it counts for is checks 247 and
  -- 248). It is never read with a group, whoever asks: not from the plan, not from a journey, not by moving a group to it. A calendar plan
  -- still is, and a plan the catalog lacks is still the foreign key's to refuse.
  insert into rls_results values (180, 'a short plan is started and ticked like any other, and is never read with a group',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.reading_journeys (id, plan_id, starts_on)
         values ('e1000000-0000-4000-8000-000000000001', 'short-01', current_date)$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'short-01', current_date)$q$,
      $q$insert into public.reading_progress (journey_id, day, position, read_at)
         values ('e1000000-0000-4000-8000-000000000001', 7, 0, now())$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.create_reading_group('selftest_a', '9a000000-0000-4000-8000-000000000011', 'G', 'A', null, 'TESTGGG8',
           'e1000000-0000-4000-8000-000000000001', 'short-01', current_date)$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims,
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
           ('e1000000-0000-4000-8000-000000000001', 'selftest_a', 'short-01', current_date)$q$,
      $q$select public.create_reading_group('selftest_a', '9a000000-0000-4000-8000-000000000011', 'G', 'A', null, 'TESTGGG8',
           'e1000000-0000-4000-8000-000000000001', null, null)$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$update public.reading_groups set plan_id = 'short-01'
         where id = '9a000000-0000-4000-8000-000000000001'$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$select public.create_reading_group('selftest_a', '9a000000-0000-4000-8000-000000000011', 'G', 'A', null, 'TESTGGG8',
           'e1000000-0000-4000-8000-000000000001', 'traditional-order', current_date)$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$insert into public.reading_groups (name, plan_id, starts_on, leader_id, invite_code)
         values ('G', 'no-such-plan', current_date, 'selftest_a', 'TESTGGG8')$q$) = '23503');

  insert into rls_results values (181, 'a person saves a plan of the catalog for later, once, and sees and takes off their own alone',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.plan_bookmarks (plan_id) values ('short-01')$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, two_bookmarks,
      $q$insert into public.plan_bookmarks (plan_id) values ('short-01')$q$) = '23505'
    and pg_temp.try_as('authenticated', claims_a, two_bookmarks,
      $q$insert into public.plan_bookmarks (plan_id) values ('short-02')$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.plan_bookmarks (plan_id) values ('no-such-plan')$q$) = '23503'
    and pg_temp.value_as('authenticated', claims_a, array[two_bookmarks],
      $q$select string_agg(user_id || ':' || plan_id, ',') from public.plan_bookmarks$q$) = 'ok:selftest_a:short-01'
    and pg_temp.try_as('authenticated', claims_a, two_bookmarks,
      $q$delete from public.plan_bookmarks where plan_id = 'short-01'$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, two_bookmarks,
      $q$delete from public.plan_bookmarks where plan_id = 'short-02'$q$) = 'ok:0');

  insert into rls_results values (182, 'the app writes the plan of a saved plan and nothing else, and a visitor touches nothing',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.plan_bookmarks (user_id, plan_id) values ('selftest_a', 'short-01')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.plan_bookmarks (user_id, plan_id) values ('selftest_b', 'short-01')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.plan_bookmarks (plan_id, created_at) values ('short-01', now())$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, two_bookmarks,
      $q$update public.plan_bookmarks set plan_id = 'short-03'$q$) = '42501'
    and pg_temp.try_as('anon', no_claims, two_bookmarks, 'select * from public.plan_bookmarks') = '42501'
    and pg_temp.try_as('anon', no_claims, null,
      $q$insert into public.plan_bookmarks (plan_id) values ('short-01')$q$) = '42501'
    and pg_temp.try_as('anon', no_claims, two_bookmarks, 'delete from public.plan_bookmarks') = '42501');

  insert into rls_results values (183, 'the server reads and deletes saved plans, they go with the account, and each of the three policies names the person',
    pg_temp.value_as('service_role', no_claims, array[two_bookmarks],
      $q$select count(*)::text from public.plan_bookmarks where user_id like 'selftest\_%'$q$) = 'ok:2'
    and pg_temp.try_as('service_role', no_claims, two_bookmarks,
      $q$delete from public.plan_bookmarks where user_id = 'selftest_a'$q$) = 'ok:1'
    and pg_temp.value_as('service_role', no_claims, array[
      $q$insert into public.users_profile (id) values ('selftest_rp')$q$,
      $q$insert into public.plan_bookmarks (user_id, plan_id) values ('selftest_rp', 'short-01')$q$,
      $q$delete from public.users_profile where id = 'selftest_rp'$q$],
      $q$select count(*)::text from public.plan_bookmarks where user_id = 'selftest_rp'$q$) = 'ok:0'
    and (select relrowsecurity from pg_class where oid = 'public.plan_bookmarks'::regclass)
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'plan_bookmarks') = 3
    and not exists (select 1 from pg_policies
                    where schemaname = 'public' and tablename = 'plan_bookmarks'
                      and ((cmd in ('SELECT', 'DELETE') and coalesce(qual, '') not like '%requesting_user_id%')
                        or (cmd = 'INSERT' and coalesce(with_check, '') not like '%requesting_user_id%'))));

  -- ===== Highlights and saved verses (prompt 52) =====

  -- The app writes a mark in one way only, an upsert of the verse's whole state: the first makes the row, the next finds it
  -- there. The update's grant must name every column it sets, the key's too, or every such upsert is refused, the first as well.
  insert into rls_results values (184, 'a person marks a verse and changes its color, its save or both with the app''s one upsert, the last state is kept, and they take it off',
    pg_temp.value_as('authenticated', claims_a, array[format(in_app, claims_a),
      format(mark_verse, 'JHN', 3, 16, 'rose', null)], marks_seen) = 'ok:selftest_a JHN 3:16 rose -'
    and pg_temp.value_as('authenticated', claims_a, array[format(in_app, claims_a),
      format(mark_verse, 'JHN', 3, 16, 'rose', null),
      format(mark_verse, 'JHN', 3, 16, 'gold', null)], marks_seen) = 'ok:selftest_a JHN 3:16 gold -'
    and pg_temp.value_as('authenticated', claims_a, array[format(in_app, claims_a),
      format(mark_verse, 'JHN', 3, 16, 'rose', null),
      format(mark_verse, 'JHN', 3, 16, 'rose', '2026-12-24T10:00Z')], marks_seen) = 'ok:selftest_a JHN 3:16 rose 10:00'
    and pg_temp.value_as('authenticated', claims_a, array[format(in_app, claims_a),
      format(mark_verse, 'JHN', 3, 16, null, '2026-12-24T10:00Z'),
      format(mark_verse, 'JHN', 3, 16, 'sage', '2026-12-24T11:00Z')], marks_seen) = 'ok:selftest_a JHN 3:16 sage 11:00'
    and pg_temp.value_as('authenticated', claims_a, array[format(in_app, claims_a),
      format(mark_verse, 'JHN', 3, 16, 'rose', '2026-12-24T10:00Z'),
      format(mark_verse, 'JHN', 3, 16, 'lavender', null),
      format(mark_verse, 'JHN', 3, 16, null, '2026-12-24T11:00Z')], marks_seen) = 'ok:selftest_a JHN 3:16 - 11:00'
    and pg_temp.try_as('authenticated', claims_a, two_marks,
      $q$delete from public.bible_marks
         where user_id = 'selftest_a' and book = 'JHN' and chapter = 3 and verse = 16$q$) = 'ok:1');

  -- A row is there only while the verse has a color or a save. The last insert has the four colors, on the widest places there
  -- are: the 150th psalm, the 176th verse of another, and a numbered book.
  all_ok := true;
  foreach stmt in array array[
    format(mark_verse, 'JHN', 3, 16, null, null), format(mark_verse, 'JHN', 3, 16, 'blue', null),
    format(mark_verse, 'JOHN', 3, 16, 'rose', null), format(mark_verse, 'jhn', 3, 16, 'rose', null),
    format(mark_verse, '4JN', 1, 1, 'rose', null),
    format(mark_verse, 'JHN', 0, 16, 'rose', null), format(mark_verse, 'JHN', 151, 16, 'rose', null),
    format(mark_verse, 'JHN', 3, 0, 'rose', null), format(mark_verse, 'JHN', 3, 177, 'rose', null)]
  loop
    all_ok := all_ok and pg_temp.try_as('authenticated', claims_a, null, stmt) = '23514';
  end loop;
  insert into rls_results values (185, 'a mark with neither a color nor a save, an unknown color and a place no Bible has are refused, and the widest places are taken',
    all_ok
    and pg_temp.try_as('authenticated', claims_a, two_marks, 'update public.bible_marks set color = null') = '23514'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.bible_marks (book, chapter, verse, color) values
         ('GEN', 1, 1, 'rose'), ('PSA', 119, 176, 'gold'), ('PSA', 150, 6, 'sage'), ('1JN', 5, 21, 'lavender')$q$) = 'ok:4');

  -- b's update and delete have no filter, so they show what their own policies allow (with one, the select policy alone would
  -- hide a's row). The server then reads what is left.
  insert into rls_results values (186, 'another account sees, changes and deletes nothing of a person''s marks, and marks the same verse for itself',
    pg_temp.value_as('authenticated', claims_b, array[two_marks], marks_seen) = 'ok:selftest_b JHN 3:16 gold 10:00'
    and pg_temp.value_as('service_role', no_claims, array[two_marks, format(in_app, claims_b),
      $q$update public.bible_marks set color = 'sage'$q$], marks_seen)
      = 'ok:selftest_a JHN 3:16 rose -, selftest_b JHN 3:16 sage 10:00'
    and pg_temp.value_as('service_role', no_claims, array[two_marks, format(in_app, claims_b),
      'delete from public.bible_marks'], marks_seen) = 'ok:selftest_a JHN 3:16 rose -'
    and pg_temp.value_as('service_role', no_claims, array[
      format(in_app, claims_a), format(mark_verse, 'JHN', 3, 16, 'rose', null),
      format(in_app, claims_b), format(mark_verse, 'JHN', 3, 16, 'gold', null)], marks_seen)
      = 'ok:selftest_a JHN 3:16 rose -, selftest_b JHN 3:16 gold -');

  -- Naming oneself is refused like naming another: the column is granted to nobody, and the token alone says whose a mark is.
  -- A session with no claims is nobody: it sees no mark, reaches none and makes none.
  insert into rls_results values (187, 'the app never writes whose a mark is, by insert or by update, and a visitor or a session with no claims touches none',
    pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.bible_marks (user_id, book, chapter, verse, color)
         values ('selftest_a', 'JHN', 3, 16, 'rose')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.bible_marks (user_id, book, chapter, verse, color)
         values ('selftest_b', 'JHN', 3, 16, 'rose')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, two_marks,
      $q$update public.bible_marks set user_id = 'selftest_a'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, two_marks,
      $q$update public.bible_marks set user_id = 'selftest_b'$q$) = '42501'
    and pg_temp.try_as('anon', no_claims, two_marks, 'select * from public.bible_marks') = '42501'
    and pg_temp.try_as('anon', no_claims, null, format(mark_verse, 'JHN', 3, 16, 'rose', null)) = '42501'
    and pg_temp.try_as('anon', no_claims, two_marks, $q$update public.bible_marks set color = 'sage'$q$) = '42501'
    and pg_temp.try_as('anon', no_claims, two_marks, 'delete from public.bible_marks') = '42501'
    and pg_temp.value_as('authenticated', no_claims, array[two_marks], marks_seen) = 'ok:none'
    and pg_temp.try_as('authenticated', no_claims, null,
      $q$insert into public.bible_marks (book, chapter, verse, color) values ('JHN', 3, 16, 'rose')$q$) = '42501'
    and pg_temp.try_as('authenticated', no_claims, two_marks, $q$update public.bible_marks set color = 'sage'$q$) = 'ok:0'
    and pg_temp.try_as('authenticated', no_claims, two_marks, 'delete from public.bible_marks') = 'ok:0');

  -- The last two clauses list every right that a visitor, the app or everyone ('-') holds on the table, and every right anyone
  -- holds on a single column: a grant beyond the migration's shows there, whatever it is for.
  insert into rls_results values (188, 'the server reads and deletes marks, they go with the account, each of the four policies names the person, and no app role holds any other right',
    pg_temp.value_as('service_role', no_claims, array[two_marks], marks_seen)
      = 'ok:selftest_a JHN 3:16 rose -, selftest_b JHN 3:16 gold 10:00'
    and pg_temp.try_as('service_role', no_claims, two_marks,
      $q$delete from public.bible_marks where user_id = 'selftest_a'$q$) = 'ok:1'
    and pg_temp.value_as('service_role', no_claims, array[
      $q$insert into public.users_profile (id) values ('selftest_rp')$q$,
      $q$insert into public.bible_marks (user_id, book, chapter, verse, color)
         values ('selftest_rp', 'JHN', 3, 16, 'rose')$q$,
      $q$delete from public.users_profile where id = 'selftest_rp'$q$],
      $q$select count(*)::text from public.bible_marks where user_id = 'selftest_rp'$q$) = 'ok:0'
    and (select relrowsecurity from pg_class where oid = 'public.bible_marks'::regclass)
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'bible_marks') = 4
    and not exists (select 1 from pg_policies
                    where schemaname = 'public' and tablename = 'bible_marks'
                      and (roles <> '{authenticated}'::name[]
                        or (cmd in ('SELECT', 'DELETE', 'UPDATE', 'ALL') and coalesce(qual, '') not like '%requesting_user_id%')
                        or (cmd in ('INSERT', 'UPDATE', 'ALL') and coalesce(with_check, '') not like '%requesting_user_id%')))
    and coalesce((select string_agg(x.grantee::regrole || ' ' || x.privilege_type, ', ' order by x.grantee, x.privilege_type)
                    from pg_class c cross join lateral aclexplode(c.relacl) x
                   where c.oid = 'public.bible_marks'::regclass
                     and x.grantee::regrole::text in ('-', 'anon', 'authenticated')), 'none')
      = 'authenticated DELETE, authenticated SELECT'
    and coalesce((select string_agg(g.held, ', ' order by g.held)
                    from (select x.grantee::regrole || ' ' || x.privilege_type || ' '
                                 || string_agg(a.attname, ' ' order by a.attnum) as held
                            from pg_attribute a cross join lateral aclexplode(a.attacl) x
                           where a.attrelid = 'public.bible_marks'::regclass
                           group by x.grantee, x.privilege_type) g), 'none')
      = 'authenticated INSERT book chapter verse color saved_at, authenticated UPDATE book chapter verse color saved_at');

  -- Prompt 50c. The switch is read with the group and turned by the server alone. When the leader leaves, c leads (c joined before
  -- b) and decides anew; so does a member the lead is handed to. A change of anything else leaves the switch as it was.
  insert into rls_results values (189, 'approving posts first is off to begin with, read by a member and turned by the server alone, and goes off whenever the lead passes on',
    pg_temp.value_as('authenticated', claims_b, array[groups_setup],
      'select string_agg(approve_posts::text, '','') from public.reading_groups') = 'ok:false'
    and pg_temp.try_as('authenticated', claims_a, groups_setup, 'update public.reading_groups set approve_posts = true') = '42501'
    and pg_temp.try_as('service_role', no_claims, groups_setup,
      $q$update public.reading_groups set approve_posts = true where id = '9a000000-0000-4000-8000-000000000001'$q$) = 'ok:1'
    and pg_temp.call_then(array[groups_setup, two_wait],
      $q$select public.leave_reading_group('selftest_a', '9a000000-0000-4000-8000-000000000001', false, false)$q$,
      $q$select leader_id || ',' || approve_posts from public.reading_groups
         where id = '9a000000-0000-4000-8000-000000000001'$q$) = 'ok|selftest_c,false'
    and pg_temp.call_then(array[groups_setup, two_wait],
      $q$update public.reading_groups set leader_id = 'selftest_b' where id = '9a000000-0000-4000-8000-000000000001'
         returning leader_id$q$,
      $q$select approve_posts::text from public.reading_groups where id = '9a000000-0000-4000-8000-000000000001'$q$)
      = 'selftest_b|false'
    and pg_temp.call_then(array[groups_setup, two_wait],
      $q$update public.reading_groups set name = 'Renamed' where id = '9a000000-0000-4000-8000-000000000001' returning name$q$,
      $q$select approve_posts::text from public.reading_groups where id = '9a000000-0000-4000-8000-000000000001'$q$)
      = 'Renamed|true');

  -- c sees only the reply c wrote, d leads another group, and the group's thread and its place in Find know nothing of either.
  insert into rls_results values (190, 'a post that waits is read by its writer and by the group''s leader, by nobody else, and it is in no thread and moves nothing in Find',
    pg_temp.value_as('authenticated', claims_b, array[groups_setup, two_wait], waiting_seen) = 'ok:b waits'
    and pg_temp.value_as('authenticated', claims_a, array[groups_setup, two_wait], waiting_seen) = 'ok:b waits, c replies'
    and pg_temp.value_as('authenticated', claims_c, array[groups_setup, two_wait], waiting_seen) = 'ok:c replies'
    and pg_temp.value_as('authenticated', claims_d, array[groups_setup, two_wait], waiting_seen) = 'ok:none'
    and pg_temp.value_as('authenticated', no_claims, array[groups_setup, two_wait], waiting_seen) = 'ok:none'
    and pg_temp.value_as('anon', no_claims, array[groups_setup, two_wait], waiting_seen) = '42501'
    and pg_temp.value_as('authenticated', claims_a, array[groups_setup,
        $q$update public.reading_groups set last_post_at = null where id = '9a000000-0000-4000-8000-000000000001'$q$, two_wait],
      $q$select (select string_agg(body, ', ' order by body) from public.reading_group_posts) || ' / '
           || (select coalesce(last_post_at::text, 'never') from public.reading_groups)$q$)
      = 'ok:a post by a, a post by b / never');

  -- Declined, or after 7 days, or across a block (either way), the leader no longer sees it and its writer still does. A minute
  -- before the 7 days are over the leader sees it.
  insert into rls_results values (191, 'declined, 7 days old or between two people who blocked each other, a post that waits is its writer''s alone',
    pg_temp.value_as('authenticated', claims_a, array[groups_setup, two_wait, format(answer_b, 'selftest_a', false)], waiting_seen)
      = 'ok:c replies'
    and pg_temp.value_as('authenticated', claims_b, array[groups_setup, two_wait, format(answer_b, 'selftest_a', false)], waiting_seen)
      = 'ok:b waits'
    and pg_temp.value_as('authenticated', claims_a, array[groups_setup, two_wait,
        $q$update public.reading_group_waiting_posts set created_at = now() - interval '7 days' where user_id = 'selftest_b'$q$],
      waiting_seen) = 'ok:c replies'
    and pg_temp.value_as('authenticated', claims_b, array[groups_setup, two_wait,
        $q$update public.reading_group_waiting_posts set created_at = now() - interval '7 days' where user_id = 'selftest_b'$q$],
      waiting_seen) = 'ok:b waits'
    and pg_temp.value_as('authenticated', claims_a, array[groups_setup, two_wait,
        $q$update public.reading_group_waiting_posts set created_at = now() - interval '6 days 23 hours 59 minutes'$q$],
      waiting_seen) = 'ok:b waits, c replies'
    and pg_temp.value_as('authenticated', claims_a, array[groups_setup, two_wait, block_a_b], waiting_seen) = 'ok:c replies'
    and pg_temp.value_as('authenticated', claims_a, array[groups_setup, two_wait,
        $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_b', 'selftest_a', 'A')$q$],
      waiting_seen) = 'ok:c replies'
    and pg_temp.value_as('authenticated', claims_b, array[groups_setup, two_wait, block_a_b], waiting_seen) = 'ok:b waits');

  -- The server's writes meet a post's own checks: 1 to 1,000 characters, a day of the longest plan, and a reply to a post of the
  -- same group and day that is not itself a reply. The last clause lists every right a visitor, the app or everyone ('-') holds.
  all_ok := true;
  foreach stmt in array array[
    format(wait_as_b, 1, null, ''), format(wait_as_b, 1, null, repeat('x', 1001)),
    format(wait_as_b, 0, null, 'x'), format(wait_as_b, 1461, null, 'x'),
    format(wait_as_b, 2, '9b000000-0000-4000-8000-000000000001', 'a reply to another day'),
    format(wait_as_b, 1, '9b000000-0000-4000-8000-000000000003', 'a reply to another group')]
  loop
    all_ok := all_ok and pg_temp.try_as('service_role', no_claims, groups_setup, stmt) = '23514';
  end loop;
  insert into rls_results values (192, 'only the server writes a waiting post or answers one, a waiting post keeps a post''s checks and a reply its rule, and the app may read and no more',
    all_ok
    and pg_temp.try_as('service_role', no_claims, groups_setup, format(wait_as_b, 1460, null, repeat('x', 1000))) = 'ok:1'
    and pg_temp.call_then(array[groups_setup, two_wait,
        $q$insert into public.reading_group_posts (id, group_id, user_id, day, parent_id, body)
           values ('9b000000-0000-4000-8000-000000000009', '9a000000-0000-4000-8000-000000000001', 'selftest_c', 1,
                   '9b000000-0000-4000-8000-000000000001', 'a reply')$q$],
      format(wait_as_b, 1, '9b000000-0000-4000-8000-000000000009', 'a reply to a reply') || ' returning id::text', 'select 1') = '23514'
    and pg_temp.try_as('authenticated', claims_b, groups_setup, format(wait_as_b, 1, null, 'x')) = '42501'
    and pg_temp.value_as('authenticated', claims_b, array[groups_setup, two_wait],
      $q$update public.reading_group_waiting_posts set body = 'changed' returning body$q$) = '42501'
    and pg_temp.value_as('authenticated', claims_b, array[groups_setup, two_wait],
      $q$delete from public.reading_group_waiting_posts returning body$q$) = '42501'
    and pg_temp.value_as('authenticated', claims_a, array[groups_setup, two_wait], format(answer_b, 'selftest_a', true)) = '42501'
    and has_function_privilege('service_role', 'public.answer_waiting_post(text, uuid, boolean)', 'execute')
    and not has_function_privilege('authenticated', 'public.answer_waiting_post(text, uuid, boolean)', 'execute')
    and not has_function_privilege('anon', 'public.answer_waiting_post(text, uuid, boolean)', 'execute')
    and (select relrowsecurity from pg_class where oid = 'public.reading_group_waiting_posts'::regclass)
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'reading_group_waiting_posts') = 1
    and coalesce((select string_agg(x.grantee::regrole || ' ' || x.privilege_type, ', ' order by x.grantee, x.privilege_type)
                    from pg_class c cross join lateral aclexplode(c.relacl) x
                   where c.oid = 'public.reading_group_waiting_posts'::regclass
                     and x.grantee::regrole::text in ('-', 'anon', 'authenticated')), 'none') = 'authenticated SELECT');

  -- The post had waited two days: it joins its day with the time of the yes, so it is the day's newest.
  insert into rls_results values (193, 'the leader''s yes puts a waiting post in its day under its own id, with the time of the yes, a reply under its post, and nothing is answered twice',
    pg_temp.call_then(array[groups_setup, two_wait,
        $q$update public.reading_group_waiting_posts set created_at = now() - interval '2 days'$q$],
      format(answer_b, 'selftest_a', true),
      $q$select concat_ws(',', p.group_id = '9a000000-0000-4000-8000-000000000001', p.user_id, p.day, p.body, p.parent_id is null,
                p.created_at = now(), (select count(*) from public.reading_group_waiting_posts where id = p.id))
         from public.reading_group_posts p where p.id = '9f000000-0000-4000-8000-000000000001'$q$)
      = 'approved|t,selftest_b,1,b waits,t,t,0'
    and pg_temp.call_then(array[groups_setup, two_wait],
      $q$select public.answer_waiting_post('selftest_a', '9f000000-0000-4000-8000-000000000002', true)$q$,
      $q$select parent_id::text from public.reading_group_posts where id = '9f000000-0000-4000-8000-000000000002'$q$)
      = 'approved|9b000000-0000-4000-8000-000000000001'
    and pg_temp.call_then(array[groups_setup, two_wait, format(answer_b, 'selftest_a', true)],
      format(answer_b, 'selftest_a', true), after_b) = 'gone|1,gone'
    and pg_temp.call_then(array[groups_setup, two_wait], format(answer_b, 'selftest_a', false), after_b) = 'declined|0,true'
    and pg_temp.call_then(array[groups_setup, two_wait, format(answer_b, 'selftest_a', false)],
      format(answer_b, 'selftest_a', true), after_b) = 'gone|0,true');

  -- 'gone' for its writer, another member, the leader of another group, a leader who handed the group on, after 7 days, and
  -- across a block; the new leader answers what already waited.
  all_ok := true;
  foreach outcome in array array['selftest_b', 'selftest_c', 'selftest_d', 'selftest_x'] loop
    all_ok := all_ok and pg_temp.call_then(array[groups_setup, two_wait], format(answer_b, outcome, true), after_b) = 'gone|0,false';
  end loop;
  insert into rls_results values (194, 'nobody but the group''s leader of the moment answers, and not after 7 days or across a block',
    all_ok
    and pg_temp.call_then(array[groups_setup, two_wait,
        $q$select public.leave_reading_group('selftest_a', '9a000000-0000-4000-8000-000000000001', false, false)$q$],
      format(answer_b, 'selftest_a', true), after_b) = 'gone|0,false'
    and pg_temp.call_then(array[groups_setup, two_wait,
        $q$select public.leave_reading_group('selftest_a', '9a000000-0000-4000-8000-000000000001', false, false)$q$],
      format(answer_b, 'selftest_c', true), after_b) = 'approved|1,gone'
    and pg_temp.call_then(array[groups_setup, two_wait,
        $q$update public.reading_group_waiting_posts set created_at = now() - interval '7 days'$q$],
      format(answer_b, 'selftest_a', true), after_b) = 'gone|0,false'
    and pg_temp.call_then(array[groups_setup, two_wait, block_a_b], format(answer_b, 'selftest_a', true), after_b) = 'gone|0,false'
    and pg_temp.call_then(array[groups_setup, two_wait,
        $q$insert into public.user_blocks (blocker_id, blocked_id, blocked_name) values ('selftest_b', 'selftest_a', 'A')$q$],
      format(answer_b, 'selftest_a', true), after_b) = 'gone|0,false'
    and pg_temp.call_then(array[groups_setup, two_wait], format(answer_b, null, true), after_b) = '22023');

  insert into rls_results values (195, 'a member who leaves, is removed or is barred takes what waits with them, a deleted post takes the replies that wait for it, and the rest stays',
    pg_temp.call_then(array[groups_setup, two_wait],
      $q$select public.leave_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000001', false, false)$q$, waiting_seen)
      = 'ok|c replies'
    and pg_temp.call_then(array[groups_setup, two_wait],
      $q$select public.leave_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000001', false, true)$q$, waiting_seen)
      = 'ok|c replies'
    and pg_temp.call_then(array[groups_setup, two_wait], $q$select public.bar_from_reading_groups('selftest_b')$q$, waiting_seen)
      = 'null|c replies'
    and pg_temp.call_then(array[groups_setup, two_wait],
      $q$delete from public.reading_group_posts where id = '9b000000-0000-4000-8000-000000000001' returning body$q$, waiting_seen)
      = 'a post by a|b waits'
    and pg_temp.call_then(array[groups_setup, two_wait],
      $q$update public.reading_group_members set display_name = 'B two' where user_id = 'selftest_b' returning display_name$q$,
      waiting_seen) = 'B two|b waits, c replies');

  insert into rls_results values (196, 'what waits goes with the account and with the group',
    pg_temp.call_then(array[groups_setup, two_wait],
      $q$delete from public.users_profile where id = 'selftest_c' returning id$q$, waiting_seen) = 'selftest_c|b waits'
    and pg_temp.call_then(array[groups_setup, two_wait],
      $q$delete from public.reading_groups where id = '9a000000-0000-4000-8000-000000000001' returning name$q$, waiting_seen)
      = 'Group one|none');

  -- Prompt 55. The last clauses list every right a visitor, the app or everyone ('-') holds on the four tables or on one of their
  -- columns, and every function of friends one of them may run.
  all_ok := true;
  foreach stmt in array array['friend_profiles', 'friendships', 'friend_requests', 'friend_reports'] loop
    all_ok := all_ok
      and pg_temp.try_as('authenticated', claims_a, friends_setup, format('select * from public.%I', stmt)) = '42501'
      and pg_temp.try_as('anon', no_claims, friends_setup, format('select * from public.%I', stmt)) = '42501'
      and pg_temp.try_as('authenticated', claims_a, friends_setup, format('delete from public.%I', stmt)) = '42501'
      and pg_temp.try_as('service_role', no_claims, friends_setup, format('select * from public.%I', stmt)) like 'ok:%'
      and (select relrowsecurity from pg_class where oid = ('public.' || stmt)::regclass);
  end loop;
  insert into rls_results values (197, 'friends are the server''s alone: row level security on, no policy, and neither the app nor a visitor touches a table or runs a function',
    all_ok
    and pg_temp.try_as('authenticated', claims_a, friends_setup,
      $q$insert into public.friend_requests (from_id, to_id) values ('selftest_a', 'selftest_b')$q$) = '42501'
    and pg_temp.value_as('authenticated', claims_a, array[friends_setup], a_asks_b) = '42501'
    and pg_temp.value_as('authenticated', claims_a, array[friends_setup], format(home_of, 'selftest_a')) = '42501'
    and pg_temp.value_as('anon', no_claims, array[friends_setup], format(home_of, 'selftest_a')) = '42501'
    and not exists (select 1 from pg_policies where schemaname = 'public'
                      and tablename in ('friend_profiles', 'friendships', 'friend_requests', 'friend_reports'))
    and not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) x
                     where c.oid in ('public.friend_profiles'::regclass, 'public.friendships'::regclass,
                                     'public.friend_requests'::regclass, 'public.friend_reports'::regclass)
                       and x.grantee::regrole::text in ('-', 'anon', 'authenticated'))
    and not exists (select 1 from pg_attribute t cross join lateral aclexplode(t.attacl) x
                     where t.attrelid in ('public.friend_profiles'::regclass, 'public.friendships'::regclass,
                                          'public.friend_requests'::regclass, 'public.friend_reports'::regclass))
    and (select count(*) = 9
                and bool_and(not has_function_privilege('authenticated', p.oid, 'execute')
                             and not has_function_privilege('anon', p.oid, 'execute'))
                and count(*) filter (where p.prorettype <> 'trigger'::regtype
                                       and has_function_privilege('service_role', p.oid, 'execute')) = 7
           from pg_proc p
          where p.pronamespace = 'public'::regnamespace
            and p.proname in ('lock_friend_pair', 'friend_count', 'ask_friend', 'answer_friend_request', 'strike_friend',
                              'report_friend', 'friends_home', 'friend_block_ends', 'friend_bar_ends')));

  insert into rls_results values (198, 'a person reads on their own row whether they are closed to new friends, never another''s, and the app never writes it',
    pg_temp.value_as('authenticated', claims_a, array[
        $q$update public.users_profile set friends_closed_at = now() where id in ('selftest_a', 'selftest_b')$q$],
      $q$select string_agg(id || ':' || (friends_closed_at is not null), ',' order by id) from public.users_profile$q$)
      = 'ok:selftest_a:true'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$update public.users_profile set friends_closed_at = null where id = 'selftest_a'$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_n, null,
      $q$insert into public.users_profile (id, friends_closed_at) values ('selftest_new', null)$q$) = '42501'
    and pg_temp.try_as('anon', no_claims, null, 'select friends_closed_at from public.users_profile') = '42501'
    and pg_temp.try_as('service_role', no_claims, null,
      $q$update public.users_profile set friends_closed_at = now() where id = 'selftest_b'$q$) = 'ok:1');

  insert into rls_results values (199, 'a code asks once; the person asked sees the name and how many wait, the asker only whom they asked, and nobody else anything',
    pg_temp.call_then(array[friends_setup], a_asks_b, friends_state) = 'asked|none / a>b'
    and pg_temp.call_then(array[friends_setup, a_asks_b], a_asks_b, friends_state) = 'waiting|none / a>b'
    and pg_temp.value_as('service_role', no_claims, array[friends_setup, a_asks_b], format(home_of, 'selftest_b'))
      = 'ok:Ben | none | Ann | 1 | none'
    and pg_temp.value_as('service_role', no_claims, array[friends_setup, a_asks_b], format(home_of, 'selftest_a'))
      = 'ok:Ann | none | none | 0 | b'
    and pg_temp.value_as('service_role', no_claims, array[friends_setup, a_asks_b], format(home_of, 'selftest_c'))
      = 'ok:Cal | none | none | 0 | none'
    and pg_temp.call_then(array[friends_setup], format(ask_code, 'selftest_a', 'FRNDAAA2'), friends_state) = 'self|none / none'
    and pg_temp.call_then(array[friends_setup], format(ask_code, 'selftest_a', 'FRNDXXX9'), friends_state) = 'invalid|none / none'
    and pg_temp.call_then(array[friends_setup], format(ask_code, 'selftest_f', 'FRNDBBB3'), friends_state) = 'no_profile|none / none'
    and pg_temp.call_then(array[friends_setup], $q$select public.ask_friend('selftest_a', 'FRNDBBB3', 'selftest_b')$q$, 'select 1')
      = '22023'
    and pg_temp.call_then(array[friends_setup], $q$select public.ask_friend('selftest_a', null, null)$q$, 'select 1') = '22023');

  -- Z's id is an upper-case one: the pair is ordered by its bytes, so it comes before a on every database.
  insert into rls_results values (200, 'a yes makes one friendship, in both lists, with who asked, and leaves no request; a second yes and a second ask change nothing',
    pg_temp.call_then(array[friends_setup, a_asks_b], format(answer_friend, 'selftest_b', 'selftest_a', true), friends_state)
      = 'made|a-b:a / none'
    and pg_temp.call_then(array[friends_setup, a_asks_b, format(answer_friend, 'selftest_b', 'selftest_a', true)],
      format(answer_friend, 'selftest_b', 'selftest_a', true), friends_state) = 'friends|a-b:a / none'
    and pg_temp.call_then(array[friends_setup, friends_of_a], a_asks_b, friends_state) = 'friends|a-b:b a-c:c a-d:d a-e:e / none'
    and pg_temp.value_as('service_role', no_claims, array[friends_setup, friends_of_a], format(home_of, 'selftest_a'))
      = 'ok:Ann | Ben Cal Dan Eve | none | 0 | none'
    and pg_temp.value_as('service_role', no_claims, array[friends_setup, friends_of_a], format(home_of, 'selftest_c'))
      = 'ok:Cal | Ann | none | 0 | none'
    and pg_temp.call_then(array[friends_setup, format(ask_code, 'selftest_Z', 'FRNDAAA2')],
      format(answer_friend, 'selftest_a', 'selftest_Z', true), friends_state) = 'made|Z-a:Z / none'
    and pg_temp.call_then(array[friends_setup], format(answer_friend, 'selftest_b', 'selftest_a', true), friends_state)
      = 'gone|none / none');

  insert into rls_results values (201, 'two people who ask each other are friends at once, and the first is the one who asked',
    pg_temp.call_then(array[friends_setup, format(ask_code, 'selftest_c', 'FRNDDDD5')],
      format(ask_code, 'selftest_d', 'FRNDCCC4'), friends_state) = 'made|c-d:c / none'
    and pg_temp.call_then(array[friends_setup, format(ask_code, 'selftest_d', 'FRNDCCC4')],
      format(ask_code, 'selftest_c', 'FRNDDDD5'), friends_state) = 'made|c-d:d / none');

  insert into rls_results values (202, '"Not now" hides the request from the person asked and is never told to the asker; asking back later is a yes',
    pg_temp.call_then(array[friends_setup, a_asks_b], format(answer_friend, 'selftest_b', 'selftest_a', false), friends_state)
      = 'passed|none / a>b passed'
    and pg_temp.value_as('service_role', no_claims, array[friends_setup, a_asks_b,
        format(answer_friend, 'selftest_b', 'selftest_a', false)], format(home_of, 'selftest_b')) = 'ok:Ben | none | none | 0 | none'
    and pg_temp.value_as('service_role', no_claims, array[friends_setup, a_asks_b,
        format(answer_friend, 'selftest_b', 'selftest_a', false)], format(home_of, 'selftest_a')) = 'ok:Ann | none | none | 0 | b'
    and pg_temp.call_then(array[friends_setup, a_asks_b, format(answer_friend, 'selftest_b', 'selftest_a', false)], a_asks_b,
      friends_state) = 'waiting|none / a>b passed'
    and pg_temp.call_then(array[friends_setup, a_asks_b, format(answer_friend, 'selftest_b', 'selftest_a', false)],
      format(answer_friend, 'selftest_b', 'selftest_a', true), friends_state) = 'gone|none / a>b passed'
    and pg_temp.call_then(array[friends_setup, a_asks_b, format(answer_friend, 'selftest_b', 'selftest_a', false)],
      format(ask_code, 'selftest_b', 'FRNDAAA2'), friends_state) = 'made|a-b:a / none');

  -- A minute before the 30 days are over it still waits. Over, it is nobody's: the other's ask starts anew, and so may the asker's.
  insert into rls_results values (203, 'a request ends quietly after 30 days and can then be sent again',
    pg_temp.value_as('service_role', no_claims, array[friends_setup, a_asks_b,
        $q$update public.friend_requests set created_at = now() - interval '29 days 23 hours 59 minutes' where from_id = 'selftest_a'$q$],
      format(home_of, 'selftest_b')) = 'ok:Ben | none | Ann | 1 | none'
    and pg_temp.value_as('service_role', no_claims, array[friends_setup, a_asks_b, old_request], format(home_of, 'selftest_b'))
      = 'ok:Ben | none | none | 0 | none'
    and pg_temp.value_as('service_role', no_claims, array[friends_setup, a_asks_b, old_request], format(home_of, 'selftest_a'))
      = 'ok:Ann | none | none | 0 | none'
    and pg_temp.call_then(array[friends_setup, a_asks_b, old_request], format(answer_friend, 'selftest_b', 'selftest_a', true),
      friends_state) = 'gone|none / a>b'
    and pg_temp.call_then(array[friends_setup, a_asks_b, old_request], format(ask_code, 'selftest_b', 'FRNDAAA2'), friends_state)
      = 'asked|none / a>b b>a'
    and pg_temp.call_then(array[friends_setup, a_asks_b, old_request], a_asks_b,
      $q$select (created_at = now())::text from public.friend_requests where from_id = 'selftest_a'$q$) = 'asked|true');

  -- a, b and c are in group one, d alone in group two. b without a name for friends learns only that someone waits.
  insert into rls_results values (204, 'only a member of a group both are in now is asked without a code, and one who is not in Friends yet sees only that someone waits',
    pg_temp.call_then(array[groups_setup, friends_setup], format(ask_member, 'selftest_a', 'selftest_b'), friends_state)
      = 'asked|none / a>b'
    and pg_temp.call_then(array[groups_setup, friends_setup], format(ask_member, 'selftest_a', 'selftest_d'), friends_state)
      = 'invalid|none / none'
    and pg_temp.call_then(array[groups_setup, friends_setup, c_left], format(ask_member, 'selftest_a', 'selftest_c'), friends_state)
      = 'invalid|none / none'
    and pg_temp.call_then(array[groups_setup, friends_setup, c_left], format(ask_member, 'selftest_c', 'selftest_a'), friends_state)
      = 'invalid|none / none'
    and pg_temp.call_then(array[groups_setup, friends_setup], format(ask_member, 'selftest_a', 'selftest_a'), friends_state)
      = 'self|none / none'
    and pg_temp.call_then(array[groups_setup, friends_setup], format(ask_member, 'selftest_a', 'nobody'), friends_state)
      = 'invalid|none / none'
    and pg_temp.call_then(array[groups_setup, friends_setup, b_not_in], format(ask_member, 'selftest_a', 'selftest_b'),
      format(home_of, 'selftest_b')) = 'asked|not in | none | none | 1 | none'
    and pg_temp.call_then(array[groups_setup, friends_setup, b_not_in, format(ask_member, 'selftest_a', 'selftest_b')],
      format(answer_friend, 'selftest_b', 'selftest_a', true), friends_state) = 'no_profile|none / a>b'
    and pg_temp.call_then(array[groups_setup, friends_setup, b_not_in, format(ask_member, 'selftest_a', 'selftest_b')],
      format(answer_friend, 'selftest_b', 'selftest_a', false), friends_state) = 'passed|none / a>b passed');

  -- The block of a reading group is a row of user_blocks as well: the trigger is on the table, so its path makes no difference.
  insert into rls_results values (205, 'a block either way ends the friendship and every request between the two, and a blocked person''s code is as if there were none',
    pg_temp.call_then(array[friends_setup, friends_of_a], block_a_b || ' returning blocked_id', friends_state)
      = 'selftest_b|a-c:c a-d:d a-e:e / none'
    and pg_temp.call_then(array[friends_setup, friends_of_a], block_b_a || ' returning blocked_id', friends_state)
      = 'selftest_a|a-c:c a-d:d a-e:e / none'
    and pg_temp.call_then(array[friends_setup, a_asks_b, format(ask_code, 'selftest_a', 'FRNDCCC4')],
      block_b_a || ' returning blocked_id', friends_state) = 'selftest_a|none / a>c'
    and pg_temp.call_then(array[friends_setup, a_asks_b], block_a_b || ' returning blocked_id', friends_state)
      = 'selftest_b|none / none'
    and pg_temp.call_then(array[friends_setup, block_a_b], a_asks_b, friends_state) = 'invalid|none / none'
    and pg_temp.call_then(array[friends_setup, block_b_a], a_asks_b, friends_state) = 'invalid|none / none'
    and pg_temp.call_then(array[groups_setup, friends_setup, block_b_a], format(ask_member, 'selftest_a', 'selftest_b'), friends_state)
      = 'invalid|none / none'
    and pg_temp.call_then(array[friends_setup, friends_of_a, block_a_b, $q$delete from public.user_blocks where blocker_id = 'selftest_a'$q$],
      'select 1::text', friends_state) = '1|a-c:c a-d:d a-e:e / none');

  -- The codes of the many keep the alphabet: the digits 0 and 1 become X and Y.
  insert into rls_results values (206, '20 requests wait at a time and nobody has more than 150 friends, asking, answering or asking back',
    pg_temp.call_then(array[friends_setup, format(a_asked_many, 20)], a_asks_b, 'select 1') = 'limit|1'
    and pg_temp.call_then(array[friends_setup, format(a_asked_many, 19)], a_asks_b, 'select 1') = 'asked|1'
    and pg_temp.call_then(array[friends_setup, format(a_asked_many, 20),
        $q$update public.friend_requests set created_at = now() - interval '30 days' where to_id = 'selftest_m7'$q$], a_asks_b, 'select 1')
      = 'asked|1'
    and pg_temp.call_then(array[friends_setup, format(a_has_many, 150)], a_asks_b, 'select 1') = 'full|1'
    and pg_temp.call_then(array[friends_setup, format(a_has_many, 149)], a_asks_b, 'select 1') = 'asked|1'
    and pg_temp.call_then(array[friends_setup, format(a_has_many, 150), format(ask_code, 'selftest_b', 'FRNDAAA2')],
      format(answer_friend, 'selftest_a', 'selftest_b', true), 'select 1') = 'full|1'
    and pg_temp.call_then(array[friends_setup, format(a_has_many, 150), format(ask_code, 'selftest_b', 'FRNDAAA2')], a_asks_b, 'select 1')
      = 'full|1'
    and pg_temp.call_then(array[friends_setup, a_asks_b, format(a_has_many, 150)],
      format(answer_friend, 'selftest_b', 'selftest_a', true), 'select 1') = 'full|1'
    and pg_temp.call_then(array[friends_setup, format(a_has_many, 149), format(ask_code, 'selftest_b', 'FRNDAAA2')],
      format(answer_friend, 'selftest_a', 'selftest_b', true), $q$select public.friend_count('selftest_a')::text$q$) = 'made|150');

  insert into rls_results values (207, 'a report is about a friend or a person who asked, ends what is between the two with a block, and is kept once',
    pg_temp.call_then(array[friends_setup], format(report_person, 'selftest_b', 'selftest_a', 'unkind'), reports_and_blocks)
      = 'invalid|0,0'
    and pg_temp.call_then(array[friends_setup, friends_of_a], format(report_person, 'selftest_b', 'selftest_a', 'unkind'),
      reports_and_blocks) = 'noted|1,1:Ann'
    and pg_temp.call_then(array[friends_setup, friends_of_a], format(report_person, 'selftest_b', 'selftest_a', 'spam'), friends_state)
      = 'noted|a-c:c a-d:d a-e:e / none'
    and pg_temp.call_then(array[friends_setup, a_asks_b], format(report_person, 'selftest_b', 'selftest_a', 'inappropriate'),
      friends_state) = 'noted|none / none'
    and pg_temp.call_then(array[friends_setup, a_asks_b], format(report_person, 'selftest_a', 'selftest_b', 'unkind'), friends_state)
      = 'invalid|none / a>b'
    and pg_temp.call_then(array[friends_setup, friends_of_a, format(report_person, 'selftest_b', 'selftest_a', 'unkind'),
        $q$delete from public.user_blocks where blocker_id = 'selftest_b'$q$, a_asks_b],
      format(report_person, 'selftest_b', 'selftest_a', 'spam'), reports_and_blocks) = 'already|1,1:Ann'
    and pg_temp.call_then(array[friends_setup, friends_of_a], format(report_person, 'selftest_b', 'selftest_a', 'worried'), 'select 1')
      = '23514'
    and pg_temp.call_then(array[friends_setup], format(report_person, 'selftest_a', 'selftest_a', 'unkind'), 'select 1') = '22023');

  -- b's report was made in setup, c's is the call. A new account's report is kept and does not count.
  insert into rls_results values (208, 'two reporters whose accounts are a week old close a person''s way to new friends: their requests end, they ask nobody, and their other friends stay',
    pg_temp.call_then(array[friends_setup, friends_of_a, format(ask_code, 'selftest_a', 'FRNDZZZ7'),
        format(report_person, 'selftest_b', 'selftest_a', 'unkind')], format(report_person, 'selftest_c', 'selftest_a', 'spam'), about_a)
      = 'closed|t,f,1,noted closed'
    and pg_temp.call_then(array[friends_setup, friends_of_a, format(ask_code, 'selftest_a', 'FRNDZZZ7'),
        format(report_person, 'selftest_b', 'selftest_a', 'unkind')], format(report_person, 'selftest_c', 'selftest_a', 'spam'),
      friends_state) = 'closed|a-d:d a-e:e / none'
    and pg_temp.call_then(a_closed, format(ask_code, 'selftest_a', 'FRNDZZZ7'), friends_state) = 'closed|a-d:d a-e:e / none'
    and pg_temp.call_then(a_closed || format(ask_code, 'selftest_Z', 'FRNDAAA2'),
      format(answer_friend, 'selftest_a', 'selftest_Z', true), friends_state) = 'made|Z-a:Z a-d:d a-e:e / none'
    and pg_temp.call_then(a_closed || format(ask_code, 'selftest_Z', 'FRNDAAA2'), format(ask_code, 'selftest_a', 'FRNDZZZ7'),
      friends_state) = 'made|Z-a:Z a-d:d a-e:e / none'
    and pg_temp.call_then(array[friends_setup, friends_of_a,
        $q$update public.users_profile set created_at = now() - interval '6 days 23 hours' where id = 'selftest_b'$q$,
        format(report_person, 'selftest_b', 'selftest_a', 'unkind')], format(report_person, 'selftest_c', 'selftest_a', 'spam'), about_a)
      = 'noted|f,f,1,noted noted');

  -- b and c closed it; d is the third, e the fourth. d and e had reported nothing before a was closed. When d had, e is one new
  -- voice alone, and nothing more happens.
  insert into rls_results values (209, 'two others bar a person who was closed, from Friends and from every group, and the people who closed it never can',
    pg_temp.call_then(a_closed || days_later, format(report_person, 'selftest_d', 'selftest_a', 'unkind'), about_a)
      = 'noted|t,f,1,noted closed noted'
    and pg_temp.call_then(a_closed || days_later || format(report_person, 'selftest_d', 'selftest_a', 'unkind'),
      format(report_person, 'selftest_e', 'selftest_a', 'unkind'), about_a) = 'barred|t,t,0,noted closed noted barred'
    and pg_temp.call_then(array[groups_setup] || a_closed || days_later || format(report_person, 'selftest_d', 'selftest_a', 'unkind'),
      format(report_person, 'selftest_e', 'selftest_a', 'unkind'),
      $q$select count(*)::text from public.reading_group_members where user_id = 'selftest_a' and left_at is null$q$) = 'barred|0'
    and pg_temp.call_then(a_closed || days_later, $q$select public.strike_friend('selftest_a', array['selftest_b', 'selftest_c'])$q$,
      about_a) = 'noted|t,f,1,noted closed'
    and pg_temp.call_then(a_closed || days_later || format(report_person, 'selftest_d', 'selftest_a', 'unkind')
        || $q$update public.friend_reports set created_at = now() - interval '2 days' where reporter_id = 'selftest_d'$q$::text,
      format(report_person, 'selftest_e', 'selftest_a', 'unkind'), about_a) = 'noted|t,f,1,noted closed noted noted');

  -- a was struck in group one, on the reports of b and c.
  insert into rls_results values (210, 'a person already struck in a group is barred by the first two reports among friends when both people reported nothing in that group',
    pg_temp.call_then(array[groups_setup, friends_setup, friends_of_a, a_struck_by_b_c,
        format(report_person, 'selftest_b', 'selftest_a', 'unkind')], format(report_person, 'selftest_c', 'selftest_a', 'unkind'), about_a)
      = 'closed|t,f,1,noted closed'
    and pg_temp.call_then(array[groups_setup, friends_setup, friends_of_a, a_struck_by_b_c,
        format(report_person, 'selftest_c', 'selftest_a', 'unkind')], format(report_person, 'selftest_d', 'selftest_a', 'unkind'), about_a)
      = 'closed|t,f,1,noted closed'
    and pg_temp.call_then(array[groups_setup, friends_setup, friends_of_a, a_struck_by_b_c,
        format(report_person, 'selftest_d', 'selftest_a', 'unkind')], format(report_person, 'selftest_e', 'selftest_a', 'unkind'), about_a)
      = 'barred|t,t,0,noted barred');

  insert into rls_results values (211, 'a bar from the groups takes a person out of Friends whichever path set it, and lifting it brings nothing back',
    pg_temp.call_then(array[friends_setup, friends_of_a, format(ask_code, 'selftest_Z', 'FRNDAAA2')],
      $q$select 'x' from (select public.bar_from_reading_groups('selftest_a')) s$q$, friends_state) = 'x|none / none'
    and pg_temp.call_then(array[friends_setup, friends_of_a],
      $q$update public.users_profile set groups_barred_at = now() where id = 'selftest_a' returning 'x'$q$, about_a) = 'x|f,t,0,none'
    and pg_temp.call_then(array[friends_setup, friends_of_a,
        $q$update public.users_profile set groups_barred_at = now() where id = 'selftest_a'$q$],
      $q$update public.users_profile set groups_barred_at = null where id = 'selftest_a' returning 'x'$q$, friends_state) = 'x|none / none'
    and pg_temp.call_then(array[groups_setup, friends_setup,
        $q$update public.users_profile set groups_barred_at = now() where id = 'selftest_b'$q$],
      format(ask_member, 'selftest_a', 'selftest_b'), friends_state) = 'invalid|none / none'
    and pg_temp.call_then(array[friends_setup, friends_of_a],
      $q$update public.users_profile set group_name = 'Ann B' where id = 'selftest_a' returning 'x'$q$, about_a) = 'x|f,f,1,none');

  insert into rls_results values (212, 'a report undone on appeal counts no more',
    pg_temp.call_then(array[friends_setup, friends_of_a, format(report_person, 'selftest_b', 'selftest_a', 'unkind'),
        $q$update public.friend_reports set overturned_at = now() where reported_user_id = 'selftest_a'$q$],
      format(report_person, 'selftest_c', 'selftest_a', 'unkind'), about_a) = 'noted|f,f,1,noted noted'
    and pg_temp.call_then(array[friends_setup, friends_of_a, format(report_person, 'selftest_b', 'selftest_a', 'unkind'),
        $q$update public.friend_reports set overturned_at = now() where reported_user_id = 'selftest_a'$q$,
        format(report_person, 'selftest_c', 'selftest_a', 'unkind')],
      format(report_person, 'selftest_d', 'selftest_a', 'unkind'), about_a) = 'closed|t,f,1,noted noted closed');

  -- Leaving is the end of the row in friend_profiles: the friendships and the person's own requests go with it, reports and blocks stay.
  insert into rls_results values (213, 'everything of a person among friends goes with their account, and leaving takes their friendships and their requests',
    pg_temp.call_then(array[friends_setup, friends_of_a, format(ask_code, 'selftest_Z', 'FRNDAAA2'),
        format(ask_code, 'selftest_b', 'FRNDCCC4'), format(report_person, 'selftest_e', 'selftest_a', 'unkind')],
      $q$delete from public.users_profile where id = 'selftest_a' returning 'x'$q$,
      'select (' || friends_state || $q$) || ' / ' || (select count(*) from public.friend_reports where 'selftest_a' in (reporter_id, reported_user_id))$q$)
      = 'x|none / b>c / 0'
    and pg_temp.call_then(array[friends_setup, friends_of_a, format(ask_code, 'selftest_a', 'FRNDZZZ7'),
        format(report_person, 'selftest_e', 'selftest_a', 'unkind')],
      $q$delete from public.friend_profiles where user_id = 'selftest_a' returning 'x'$q$, reports_and_blocks) = 'x|1,1:Ann'
    and pg_temp.call_then(array[friends_setup, friends_of_a, format(ask_code, 'selftest_a', 'FRNDZZZ7')],
      $q$delete from public.friend_profiles where user_id = 'selftest_a' returning 'x'$q$, friends_state) = 'x|none / none');

  -- Each statement breaks one rule: a name of 0 and of 41 characters, a picture from another host, a code with a letter the
  -- alphabet leaves out, a pair in the wrong order, an asker who is neither of the two, a request to oneself, an unknown reason and
  -- an unknown resolution. A code is one person's, and a report by one person about another is kept once.
  all_ok := true;
  foreach stmt in array array[
    $q$update public.friend_profiles set display_name = '' where user_id = 'selftest_a'$q$,
    $q$update public.friend_profiles set display_name = repeat('x', 41) where user_id = 'selftest_a'$q$,
    $q$update public.friend_profiles set picture_url = 'https://example.com/a.jpg' where user_id = 'selftest_a'$q$,
    $q$update public.friend_profiles set code = 'FRNDAAO2' where user_id = 'selftest_a'$q$,
    $q$insert into public.friendships (user_low, user_high, asked_by) values ('selftest_b', 'selftest_a', 'selftest_a')$q$,
    $q$insert into public.friendships (user_low, user_high, asked_by) values ('selftest_a', 'selftest_b', 'selftest_c')$q$,
    $q$insert into public.friend_requests (from_id, to_id) values ('selftest_a', 'selftest_a')$q$,
    $q$insert into public.friend_reports (reporter_id, reported_user_id, reason) values ('selftest_a', 'selftest_b', 'worried')$q$,
    $q$insert into public.friend_reports (reporter_id, reported_user_id, reason) values ('selftest_a', 'selftest_a', 'spam')$q$,
    $q$insert into public.friend_reports (reporter_id, reported_user_id, reason, resolution)
       values ('selftest_a', 'selftest_b', 'spam', 'post_removed')$q$]
  loop
    all_ok := all_ok and pg_temp.try_as('service_role', no_claims, friends_setup, stmt) = '23514';
  end loop;
  insert into rls_results values (214, 'a name for friends, a picture, a code, a pair, a request and a report each keep their rules',
    all_ok
    and pg_temp.try_as('service_role', no_claims, friends_setup,
      $q$update public.friend_profiles set display_name = repeat('x', 40), picture_url = 'https://img.clerk.com/a', code = 'FRNDAAA3'
         where user_id = 'selftest_a'$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, friends_setup,
      $q$update public.friend_profiles set code = 'FRNDBBB3' where user_id = 'selftest_a'$q$) = '23505'
    and pg_temp.try_as('service_role', no_claims, friends_setup,
      $q$insert into public.friend_reports (reporter_id, reported_user_id, reason) values
           ('selftest_a', 'selftest_b', 'spam'), ('selftest_a', 'selftest_b', 'unkind')$q$) = '23505');

  -- Prompt 56.
  all_ok := true;
  foreach stmt in array array['prayer_requests', 'prayer_request_friends', 'prayer_responses'] loop
    all_ok := all_ok
      and pg_temp.try_as('authenticated', claims_a, null, format('select * from public.%I', stmt)) = '42501'
      and pg_temp.try_as('anon', no_claims, null, format('select * from public.%I', stmt)) = '42501'
      and pg_temp.try_as('authenticated', claims_a, null, format('delete from public.%I', stmt)) = '42501'
      and pg_temp.try_as('service_role', no_claims, null, format('select * from public.%I', stmt)) like 'ok:%'
      and (select relrowsecurity from pg_class where oid = ('public.' || stmt)::regclass);
  end loop;
  insert into rls_results values (215, 'prayer requests are the server''s alone: row level security on, no policy, and neither the app nor a visitor touches a table or runs a function',
    all_ok
    and pg_temp.value_as('authenticated', claims_a, array[friends_setup, friends_of_a], a_shares) = '42501'
    and pg_temp.value_as('authenticated', claims_a, a_asked, format(asked_of, 'selftest_a')) = '42501'
    and pg_temp.value_as('anon', no_claims, a_asked, format(asked_of, 'selftest_b')) = '42501'
    and not exists (select 1 from pg_policies where schemaname = 'public'
                      and tablename in ('prayer_requests', 'prayer_request_friends', 'prayer_responses'))
    and not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) x
                     where c.oid in ('public.prayer_requests'::regclass, 'public.prayer_request_friends'::regclass,
                                     'public.prayer_responses'::regclass)
                       and x.grantee::regrole::text in ('-', 'anon', 'authenticated'))
    and (select count(*) = 6
                and bool_and(has_function_privilege('service_role', p.oid, 'execute')
                             and not has_function_privilege('authenticated', p.oid, 'execute')
                             and not has_function_privilege('anon', p.oid, 'execute'))
           from pg_proc p
          where p.pronamespace = 'public'::regnamespace
            and p.proname in ('prayer_request_shown', 'prayer_request_audience', 'share_prayer_request', 'pray_for_request',
                              'report_prayer_request', 'friend_prayers')));

  insert into rls_results values (216, 'a request goes to every friend of that moment, or to the chosen ones, and to nobody else; the same one sent twice is one',
    pg_temp.call_then(array[friends_setup, friends_of_a], a_shares, format(asked_of, 'selftest_b')) = 'shared|1:a'
    and pg_temp.call_then(array[friends_setup, friends_of_a], a_shares, prayers_left) = 'shared|1,4,0'
    and pg_temp.call_then(array[friends_setup, friends_of_a], a_shares, format(asked_of, 'selftest_Z')) = 'shared|none'
    and pg_temp.call_then(array[friends_setup, friends_of_a], a_shares, format(mine_of, 'selftest_a')) = 'shared|1:true 4 -'
    and pg_temp.call_then(array[friends_setup, friends_of_a], format(share_prayer, 'selftest_a', 2, '{selftest_b,selftest_Z}'),
      format(asked_of, 'selftest_b')) = 'shared|2:a'
    and pg_temp.call_then(array[friends_setup, friends_of_a], format(share_prayer, 'selftest_a', 2, '{selftest_b,selftest_Z}'),
      format(asked_of, 'selftest_c')) = 'shared|none'
    and pg_temp.call_then(array[friends_setup, friends_of_a], format(share_prayer, 'selftest_a', 2, '{selftest_b,selftest_Z}'),
      prayers_left) = 'shared|1,1,0'
    and pg_temp.call_then(a_asked || $q$insert into public.friendships (user_low, user_high, asked_by)
        values ('selftest_Z', 'selftest_a', 'selftest_Z')$q$::text, 'select 1::text', format(asked_of, 'selftest_Z')) = '1|none'
    and pg_temp.call_then(array[friends_setup, friends_of_a], format(share_prayer, 'selftest_a', 1, '{selftest_Z}'), prayers_left)
      = 'nobody|0,0,0'
    and pg_temp.call_then(array[friends_setup, friends_of_a], format(share_prayer, 'selftest_Z', 1, null), prayers_left)
      = 'nobody|0,0,0'
    and pg_temp.call_then(a_asked, a_shares, prayers_left) = 'already|1,4,0'
    and pg_temp.call_then(a_asked, format(share_prayer, 'selftest_b', 1, null), prayers_left) = '23505'
    and pg_temp.call_then(array[friends_setup, friends_of_a], format(share_prayer, null, 1, null), prayers_left) = '22023');

  insert into rls_results values (217, 'five requests in 24 hours, and no more',
    pg_temp.call_then(a_asked || format(share_prayer, 'selftest_a', 2, null) || format(share_prayer, 'selftest_a', 3, null)
        || format(share_prayer, 'selftest_a', 4, null) || format(share_prayer, 'selftest_a', 5, null),
      format(share_prayer, 'selftest_a', 6, null), prayers_left) = 'limit|5,20,0'
    and pg_temp.call_then(a_asked || format(share_prayer, 'selftest_a', 2, null) || format(share_prayer, 'selftest_a', 3, null)
        || format(share_prayer, 'selftest_a', 4, null), format(share_prayer, 'selftest_a', 5, null), prayers_left) = 'shared|5,20,0'
    and pg_temp.call_then(a_asked || format(shared_ago, '24 hours') || format(share_prayer, 'selftest_a', 2, null)
        || format(share_prayer, 'selftest_a', 3, null) || format(share_prayer, 'selftest_a', 4, null)
        || format(share_prayer, 'selftest_a', 5, null), format(share_prayer, 'selftest_a', 6, null), prayers_left) = 'shared|6,24,0'
    and pg_temp.call_then(a_asked || format(share_prayer, 'selftest_a', 2, null) || format(share_prayer, 'selftest_a', 3, null)
        || format(share_prayer, 'selftest_a', 4, null) || format(share_prayer, 'selftest_a', 5, null),
      format(share_prayer, 'selftest_b', 6, null), prayers_left) = 'shared|6,21,0');

  -- A block either way ends the friendship (205), whichever path made it. Friends again, they see what is still in its 30 days.
  insert into rls_results values (218, 'a request is seen only while the two are friends, and a friend who is gone is no longer named among those who prayed',
    pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25'), $q$delete from public.friendships
        where user_high = 'selftest_b' returning 'x'$q$, format(asked_of, 'selftest_b')) = 'x|none'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25'), $q$delete from public.friendships
        where user_high = 'selftest_b' returning 'x'$q$, format(mine_of, 'selftest_a')) = 'x|1:true 3 -'
    and pg_temp.call_then(a_asked || block_a_b, format(pray, 'selftest_b', 1, '2026-12-25'), prayers_left) = 'invalid|1,4,0'
    and pg_temp.call_then(a_asked || block_b_a, 'select 1::text', format(asked_of, 'selftest_b')) = '1|none'
    and pg_temp.call_then(a_asked || block_b_a, 'select 1::text', format(asked_of, 'selftest_c')) = '1|1:a'
    and pg_temp.call_then(a_asked || $q$delete from public.friendships where user_high = 'selftest_b'$q$::text
        || $q$insert into public.friendships (user_low, user_high, asked_by) values ('selftest_a', 'selftest_b', 'selftest_a')$q$::text,
      'select 1::text', format(asked_of, 'selftest_b')) = '1|1:a'
    -- Whom a notification goes to: of the request, everyone who sees it (d is gone, e reported it); of its answer, those of them who prayed (b).
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25') || format(pray, 'selftest_d', 1, '2026-12-25')
        || $q$delete from public.friendships where user_high = 'selftest_d'$q$::text || format(report_prayer, 'selftest_e', 1, 'spam'),
      format(told_of_1, false), format(told_of_1, true)) = 'bc|b');

  insert into rls_results values (219, 'friends see a request for 30 days, and after that its writer alone does',
    pg_temp.call_then(a_asked || format(shared_ago, '29 days 23 hours 59 minutes'), format(pray, 'selftest_b', 1, '2026-12-25'),
      format(asked_of, 'selftest_b')) = 'told|1:a prayed 2026-12-25'
    and pg_temp.call_then(a_asked || format(shared_ago, '30 days'), format(pray, 'selftest_b', 1, '2026-12-25'),
      format(asked_of, 'selftest_b')) = 'invalid|none'
    and pg_temp.call_then(a_asked || format(shared_ago, '30 days'), 'select 1::text', format(mine_of, 'selftest_a')) = '1|1:false 4 -'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25') || format(shared_ago, '30 days'), 'select 1::text',
      format(asked_of, 'selftest_b')) = '1|none');

  insert into rls_results values (220, '"I prayed" is kept once for each of a friend''s days, and the person who asked hears of a friend''s first, at most once an hour',
    pg_temp.call_then(a_asked, format(pray, 'selftest_b', 1, '2026-12-25'), format(mine_of, 'selftest_a')) = 'told|1:true 4 b'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25'), format(pray, 'selftest_b', 1, '2026-12-25'),
      prayers_left) = 'already|1,4,1'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25') || prayed_before,
      format(pray, 'selftest_b', 1, '2026-12-26'), prayers_left) = 'kept|1,4,2'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25'), format(pray, 'selftest_c', 1, '2026-12-25'),
      prayers_left) = 'kept|1,4,2'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25') || prayed_before,
      format(pray, 'selftest_c', 1, '2026-12-25'), format(mine_of, 'selftest_a')) = 'told|1:true 4 cb'
    and pg_temp.call_then(a_asked, format(pray, 'selftest_Z', 1, '2026-12-25'), prayers_left) = 'invalid|1,4,0'
    and pg_temp.call_then(a_asked, format(pray, 'selftest_a', 1, '2026-12-25'), prayers_left) = 'invalid|1,4,0'
    and pg_temp.call_then(array[friends_setup, friends_of_a, format(share_prayer, 'selftest_a', 2, '{selftest_b}')],
      format(pray, 'selftest_c', 2, '2026-12-25'), prayers_left) = 'invalid|1,1,0'
    and pg_temp.call_then(a_asked, format(pray, 'selftest_b', 1, null), prayers_left) = '22023');

  -- b and c prayed. The one who asked reads who, once each; d reads neither their names nor how many, and b their own day alone.
  insert into rls_results values (221, 'the person who asked sees who prayed, and a friend only their own day, never who else was asked or prayed',
    pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25') || format(pray, 'selftest_b', 1, '2026-12-26') || prayed_before
        || format(pray, 'selftest_c', 1, '2026-12-25'), 'select 1::text', format(mine_of, 'selftest_a')) = '1|1:true 4 cb'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25') || format(pray, 'selftest_b', 1, '2026-12-26')
        || format(pray, 'selftest_c', 1, '2026-12-25'), 'select 1::text', format(asked_of, 'selftest_b')) = '1|1:a prayed 2026-12-26'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25') || format(pray, 'selftest_c', 1, '2026-12-25'),
      'select 1::text', format(asked_of, 'selftest_d')) = '1|1:a'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25'), 'select 1::text',
      $q$select (public.friend_prayers('selftest_d')::text like '%selftest\_b%')::text || ','
           || (select string_agg(k, ' ' order by k collate "C")
                 from jsonb_object_keys(public.friend_prayers('selftest_d') -> 'asked' -> 0) k)$q$)
      = '1|false,answerLine answeredAt prayedOn requestId sharedAt userId words'
    and pg_temp.call_then(a_asked, 'select 1::text', format(mine_of, 'selftest_b')) = '1|none'
    and pg_temp.call_then(a_asked || format(share_prayer, 'selftest_a', 2, null) || $q$update public.prayer_requests
        set created_at = now() - interval '1 day' where user_id = 'selftest_a' and right(id::text, 1) = '1'$q$::text,
      'select 1::text', format(asked_of, 'selftest_b')) = '1|2:a, 1:a'
    and pg_temp.call_then(array[friends_setup, friends_of_a,
        $q$insert into public.prayer_requests (id, user_id, words, created_at)
             select ('9e000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'selftest_a', 'Please pray for me', now() - n * interval '1 minute'
               from generate_series(1, 51) n$q$,
        $q$insert into public.prayer_request_friends (request_id, friend_id)
             select id, 'selftest_b' from public.prayer_requests where user_id = 'selftest_a'$q$],
      'select 1::text', $q$select concat_ws(',', jsonb_array_length(m), jsonb_array_length(b), right(m -> 0 ->> 'requestId', 2),
             right(b -> 49 ->> 'requestId', 2))
        from (select public.friend_prayers('selftest_a') -> 'mine' as m, public.friend_prayers('selftest_b') -> 'asked' as b) s$q$)
      = '1|50,50,01,50');

  insert into rls_results values (222, 'an answered request takes no more prayers; its answer is seen for 30 days by the friends who prayed, also when the 30 days of the request are over',
    pg_temp.call_then(a_asked || answered_now, format(pray, 'selftest_b', 1, '2026-12-25'), format(asked_of, 'selftest_d'))
      = 'answered|1:a answered I got the job.'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25') || format(shared_ago, '40 days') || answered_now,
      'select 1::text', format(asked_of, 'selftest_b')) = '1|1:a prayed 2026-12-25 answered I got the job.'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25') || format(shared_ago, '40 days') || answered_now,
      'select 1::text', format(asked_of, 'selftest_d')) = '1|none'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25') || format(shared_ago, '40 days') || answered_now,
      'select 1::text', format(mine_of, 'selftest_a')) = '1|1:true 4 b answered I got the job.'
    and pg_temp.call_then(a_asked || format(shared_ago, '40 days') || answered_now, 'select 1::text', format(mine_of, 'selftest_a'))
      = '1|1:false 4 - answered I got the job.'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25') || format(shared_ago, '60 days')
        || $q$update public.prayer_requests set answered_at = now() - interval '30 days' where user_id = 'selftest_a'$q$::text,
      'select 1::text', format(asked_of, 'selftest_b')) = '1|none'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25') || format(shared_ago, '60 days')
        || $q$update public.prayer_requests set answered_at = now() - interval '30 days' where user_id = 'selftest_a'$q$::text,
      'select 1::text', format(mine_of, 'selftest_a')) = '1|1:false 4 b answered -'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25') || format(shared_ago, '60 days')
        || $q$update public.prayer_requests set answered_at = now() - interval '30 days' where user_id = 'selftest_a'$q$::text,
      format(pray, 'selftest_b', 1, '2026-12-26'), 'select 1::text') = 'invalid|1'
    -- An answer brings an older request to the top of both lists.
    and pg_temp.call_then(a_asked || format(share_prayer, 'selftest_a', 2, null) || format(shared_ago, '2 days')
        || $q$update public.prayer_requests set created_at = now() - interval '1 day' where right(id::text, 1) = '2'$q$::text || answered_now,
      'select 1::text', format(mine_of, 'selftest_a')) = '1|1:true 4 - answered I got the job., 2:true 4 -'
    and pg_temp.call_then(a_asked || format(share_prayer, 'selftest_a', 2, null) || format(shared_ago, '2 days')
        || $q$update public.prayer_requests set created_at = now() - interval '1 day' where right(id::text, 1) = '2'$q$::text || answered_now,
      'select 1::text', format(asked_of, 'selftest_b')) = '1|1:a answered I got the job., 2:a');

  insert into rls_results values (223, 'a worry about a request hides nothing, acts on nobody and is kept once; the same person may report it later, never the other way round',
    pg_temp.call_then(a_asked, format(report_prayer, 'selftest_b', 1, 'worried'), about_1) = 'noted|b:worried:noted'
    and pg_temp.call_then(a_asked, format(report_prayer, 'selftest_b', 1, 'worried'), format(asked_of, 'selftest_b')) = 'noted|1:a'
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'worried'), format(report_prayer, 'selftest_b', 1, 'worried'),
      about_1) = 'already|b:worried:noted'
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'worried') || format(report_prayer, 'selftest_c', 1, 'worried'),
      format(report_prayer, 'selftest_d', 1, 'worried'), about_a) = 'noted|f,f,1,noted noted noted'
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'worried') || format(report_prayer, 'selftest_c', 1, 'worried'),
      format(report_prayer, 'selftest_d', 1, 'unkind'), format(mine_of, 'selftest_a')) = 'noted|1:true 4 -'
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'worried'), format(report_prayer, 'selftest_b', 1, 'unkind'),
      about_1) = 'noted|b:unkind:noted'
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'unkind'), format(report_prayer, 'selftest_b', 1, 'worried'),
      about_1) = 'invalid|b:unkind:noted'
    and pg_temp.call_then(a_asked, format(report_prayer, 'selftest_Z', 1, 'unkind'), about_1) = 'invalid|none'
    and pg_temp.call_then(a_asked, format(report_prayer, 'selftest_a', 1, 'unkind'), about_1) = 'invalid|none'
    and pg_temp.call_then(a_asked, format(report_prayer, 'selftest_b', 9, 'unkind'), about_1) = 'invalid|none'
    and pg_temp.call_then(a_asked, format(report_prayer, 'selftest_b', 1, null), about_1) = '22023');

  -- One report hides it from the reporter alone. The friendships stay whatever the reports lead to.
  insert into rls_results values (224, 'two reports by accounts a week old take a request away from everyone, its writer included, and close the way to new friends; the friendships stay',
    pg_temp.call_then(a_asked, format(report_prayer, 'selftest_b', 1, 'unkind'), format(asked_of, 'selftest_b')) = 'noted|none'
    and pg_temp.call_then(a_asked, format(report_prayer, 'selftest_b', 1, 'unkind'), format(asked_of, 'selftest_c')) = 'noted|1:a'
    and pg_temp.call_then(a_asked, format(report_prayer, 'selftest_b', 1, 'unkind'), format(mine_of, 'selftest_a')) = 'noted|1:true 4 -'
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'unkind'), format(report_prayer, 'selftest_c', 1, 'spam'),
      format(asked_of, 'selftest_d')) = 'removed|none'
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'unkind'), format(report_prayer, 'selftest_c', 1, 'spam'),
      format(mine_of, 'selftest_a')) = 'removed|none'
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'unkind'), format(report_prayer, 'selftest_c', 1, 'spam'),
      about_a) = 'removed|t,f,1,noted removed'
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'unkind'), format(report_prayer, 'selftest_c', 1, 'spam'),
      friends_state) = 'removed|a-b:b a-c:c a-d:d a-e:e / none'
    and pg_temp.call_then(a_asked || $q$update public.users_profile set created_at = now() - interval '6 days 23 hours'
        where id = 'selftest_b'$q$::text || format(report_prayer, 'selftest_b', 1, 'unkind'), format(report_prayer, 'selftest_c', 1, 'spam'),
      about_a) = 'noted|f,f,1,noted noted'
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'unkind')
        || $q$update public.friend_reports set overturned_at = now() where reported_user_id = 'selftest_a'$q$::text,
      format(report_prayer, 'selftest_c', 1, 'spam'), about_a) = 'noted|f,f,1,noted noted');

  -- b and c took request 1 away; the same two take request 2 away as well, and never bar. d and e do.
  insert into rls_results values (225, 'the same two people never bar anyone, two others do, and then nothing of the person''s is left',
    pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'unkind') || format(report_prayer, 'selftest_c', 1, 'unkind')
        || days_later || format(share_prayer, 'selftest_a', 2, null) || format(report_prayer, 'selftest_b', 2, 'unkind'),
      format(report_prayer, 'selftest_c', 2, 'unkind'), about_a) = 'removed|t,f,1,noted noted removed removed'
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'unkind') || format(report_prayer, 'selftest_c', 1, 'unkind')
        || days_later || format(share_prayer, 'selftest_a', 2, null) || format(report_prayer, 'selftest_d', 2, 'unkind'),
      format(report_prayer, 'selftest_e', 2, 'unkind'), about_a) = 'barred|t,t,0,noted removed noted barred'
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'unkind') || format(report_prayer, 'selftest_c', 1, 'unkind')
        || days_later || format(share_prayer, 'selftest_a', 2, null) || format(report_prayer, 'selftest_d', 2, 'unkind'),
      format(report_prayer, 'selftest_e', 2, 'unkind'), prayers_left) = 'barred|0,0,0'
    -- b and c were worried about request 1, which d and e took away: when b and c report later, they are two new voices.
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'worried') || format(report_prayer, 'selftest_c', 1, 'worried')
        || format(report_prayer, 'selftest_d', 1, 'unkind') || format(report_prayer, 'selftest_e', 1, 'unkind')
        || days_later || format(share_prayer, 'selftest_a', 2, null) || format(report_prayer, 'selftest_b', 2, 'unkind'),
      format(report_prayer, 'selftest_c', 2, 'unkind'), prayers_left) = 'barred|0,0,0');

  insert into rls_results values (226, 'a report about a request is no voice about the person, and does not stand in the way of one',
    pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'unkind'), format(report_person, 'selftest_c', 'selftest_a', 'unkind'),
      about_a) = 'noted|f,f,1,noted noted'
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'worried') || format(report_prayer, 'selftest_d', 1, 'worried'),
      format(report_person, 'selftest_c', 'selftest_a', 'unkind'), about_a) = 'noted|f,f,1,noted noted noted'
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'unkind'), format(report_person, 'selftest_b', 'selftest_a', 'unkind'),
      reports_and_blocks) = 'noted|2,1:Ann'
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'unkind') || format(report_person, 'selftest_b', 'selftest_a', 'unkind'),
      format(report_person, 'selftest_c', 'selftest_a', 'unkind'), about_a) = 'closed|t,f,1,noted noted closed');

  -- Removing the request leaves the record: b, who reported it before a was closed, is no new voice afterwards.
  insert into rls_results values (227, 'a report outlives its request, so taking down what was reported does not clear the record',
    pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'unkind'),
      $q$delete from public.prayer_requests where user_id = 'selftest_a' returning 'x'$q$, about_1) = 'x|b:unkind:noted'
    and pg_temp.call_then(a_asked || format(report_prayer, 'selftest_b', 1, 'unkind')
        || $q$delete from public.prayer_requests where user_id = 'selftest_a'$q$::text
        || format(report_person, 'selftest_c', 'selftest_a', 'unkind') || format(report_person, 'selftest_d', 'selftest_a', 'unkind')
        || days_later || format(share_prayer, 'selftest_a', 2, null) || format(report_prayer, 'selftest_b', 2, 'unkind'),
      format(report_prayer, 'selftest_e', 2, 'unkind'), about_a) = 'removed|t,f,1,noted noted noted closed removed');

  insert into rls_results values (228, 'everything goes with Friends and with the account: a person''s requests, and the prayers of a friend who goes',
    pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25'),
      $q$delete from public.friend_profiles where user_id = 'selftest_a' returning 'x'$q$, prayers_left) = 'x|0,0,0'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25') || format(pray, 'selftest_c', 1, '2026-12-25'),
      $q$delete from public.friend_profiles where user_id = 'selftest_b' returning 'x'$q$, prayers_left) = 'x|1,3,1'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25'),
      $q$delete from public.users_profile where id = 'selftest_a' returning 'x'$q$, prayers_left) = 'x|0,0,0'
    and pg_temp.call_then(a_asked || format(pray, 'selftest_b', 1, '2026-12-25'),
      $q$delete from public.prayer_requests where user_id = 'selftest_a' returning 'x'$q$, prayers_left) = 'x|0,0,0');

  -- 9 and 501 characters, a line with no answer, a line of 0 and of 201; then what is still right.
  all_ok := true;
  foreach stmt in array array[
    $q$update public.prayer_requests set words = 'Pray, now' where user_id = 'selftest_a'$q$,
    $q$update public.prayer_requests set words = repeat('x', 501) where user_id = 'selftest_a'$q$,
    $q$update public.prayer_requests set answer_line = 'Thank you' where user_id = 'selftest_a'$q$,
    $q$update public.prayer_requests set answered_at = now(), answer_line = '' where user_id = 'selftest_a'$q$,
    $q$update public.prayer_requests set answered_at = now(), answer_line = repeat('x', 201) where user_id = 'selftest_a'$q$]
  loop
    all_ok := all_ok and pg_temp.call_then(a_asked, stmt || $q$ returning 'x'$q$, prayers_left) = '23514';
  end loop;
  insert into rls_results values (229, 'a request, an answer and a report about a request each keep their rules',
    all_ok
    and pg_temp.call_then(a_asked, $q$update public.prayer_requests set words = repeat('x', 500), answered_at = now(),
        answer_line = repeat('x', 200) where user_id = 'selftest_a' returning 'x'$q$, prayers_left) = 'x|1,4,0'
    and pg_temp.call_then(a_asked, $q$update public.prayer_requests set words = 'Pray for m' where user_id = 'selftest_a' returning 'x'$q$,
      prayers_left) = 'x|1,4,0'
    and pg_temp.try_as('service_role', no_claims, friends_setup, $q$insert into public.friend_reports
        (reporter_id, reported_user_id, request_id, reason) values ('selftest_b', 'selftest_a', '9d000000-0000-4000-8000-000000000001', 'boring')$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, friends_setup, $q$insert into public.friend_reports
        (reporter_id, reported_user_id, request_id, reason) values ('selftest_b', 'selftest_a', '9d000000-0000-4000-8000-000000000001', 'worried'),
          ('selftest_b', 'selftest_a', '9d000000-0000-4000-8000-000000000001', 'spam')$q$) = '23505'
    and pg_temp.try_as('service_role', no_claims, friends_setup, $q$insert into public.friend_reports
        (reporter_id, reported_user_id, request_id, reason, resolution) values
          ('selftest_b', 'selftest_a', '9d000000-0000-4000-8000-000000000001', 'worried', 'noted'), ('selftest_b', 'selftest_a', '9d000000-0000-4000-8000-000000000002', 'spam', 'removed'),
          ('selftest_b', 'selftest_a', null, 'spam', 'noted')$q$) = 'ok:3');

  -- Prompt 57.
  all_ok := true;
  foreach stmt in array array['friend_shares', 'friend_share_hearts'] loop
    all_ok := all_ok
      and pg_temp.try_as('authenticated', claims_a, null, format('select * from public.%I', stmt)) = '42501'
      and pg_temp.try_as('anon', no_claims, null, format('select * from public.%I', stmt)) = '42501'
      and pg_temp.try_as('authenticated', claims_a, null, format('delete from public.%I', stmt)) = '42501'
      and pg_temp.try_as('service_role', no_claims, null, format('select * from public.%I', stmt)) like 'ok:%'
      and (select relrowsecurity from pg_class where oid = ('public.' || stmt)::regclass);
  end loop;
  insert into rls_results values (230, 'what friends share is the server''s alone: row level security on, no policy, and neither the app nor a visitor touches a table or runs a function',
    all_ok
    and pg_temp.value_as('authenticated', claims_a, array[friends_setup, friends_of_a], format(share_verse, 'selftest_a', 16, 16)) = '42501'
    and pg_temp.value_as('authenticated', claims_a, a_shared, format(feed_of, 'selftest_a')) = '42501'
    and pg_temp.value_as('authenticated', claims_a, a_shared, format(inbox_of, 'selftest_a')) = '42501'
    and pg_temp.value_as('anon', no_claims, a_shared, format(feed_of, 'selftest_b')) = '42501'
    and not exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('friend_shares', 'friend_share_hearts'))
    and not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) x
                     where c.oid in ('public.friend_shares'::regclass, 'public.friend_share_hearts'::regclass)
                       and x.grantee::regrole::text in ('-', 'anon', 'authenticated'))
    and (select count(*) = 4
                and bool_and(has_function_privilege('service_role', p.oid, 'execute')
                             and not has_function_privilege('authenticated', p.oid, 'execute')
                             and not has_function_privilege('anon', p.oid, 'execute'))
           from pg_proc p
          where p.pronamespace = 'public'::regnamespace
            and p.proname in ('share_with_friends', 'heart_share', 'friend_feed', 'friend_inbox')));

  -- The only columns that hold text are whose it is, a book's three letters and a plan's id.
  insert into rls_results values (231, 'a verse or a plan is shared with every friend and nobody else, as a place and never as words, and someone without a friend shares with nobody',
    pg_temp.call_then(array[friends_setup, friends_of_a], format(share_verse, 'selftest_a', 16, 17), format(feed_of, 'selftest_b')) = 'shared|a 16-17'
    and pg_temp.call_then(a_shared, 'select 1::text', format(feed_of, 'selftest_e')) = '1|a 16'
    and pg_temp.call_then(a_shared, 'select 1::text', format(feed_of, 'selftest_Z')) = '1|none'
    and pg_temp.call_then(a_shared, 'select 1::text', format(feed_of, 'selftest_a')) = '1|a 16 ()'
    and pg_temp.call_then(array[friends_setup, friends_of_a], format(share_plan, 'selftest_a', 'traditional-order'),
      format(feed_of, 'selftest_b')) = 'shared|a traditional-order'
    and pg_temp.call_then(a_shared, 'select 1::text', $q$select string_agg(k, ' ' order by k collate "C")
        from jsonb_object_keys(public.friend_feed('selftest_b') -> 0) k$q$)
      = '1|book chapter first hearted hearts last planId shareId sharedAt userId'
    and (select string_agg(column_name, ' ' order by column_name) from information_schema.columns
          where table_schema = 'public' and table_name = 'friend_shares' and data_type in ('text', 'character varying', 'jsonb', 'json'))
      = 'book plan_id user_id'
    and pg_temp.call_then(array[friends_setup, friends_of_a], format(share_verse, 'selftest_Z', 16, 16), shares_left) = 'nobody|0,0'
    and pg_temp.call_then(array[friends_setup, friends_of_a], format(share_verse, 'selftest_f', 16, 16), shares_left) = 'nobody|0,0'
    and pg_temp.call_then(array[friends_setup, friends_of_a], format(share_verse, null, 16, 16), shares_left) = '22023'
    and pg_temp.call_then(array[friends_setup, friends_of_a], format(share_plan, 'selftest_a', null), shares_left) = '22023'
    and pg_temp.call_then(array[friends_setup, friends_of_a],
      $q$select public.share_with_friends('selftest_a', 'JHN', 3, 16, 16, 'traditional-order')$q$, shares_left) = '22023'
    and pg_temp.call_then(array[friends_setup, friends_of_a], format(share_plan, 'selftest_a', 'no-such-plan'), shares_left) = '23503');

  insert into rls_results values (232, 'the same verse or plan again is the same share, back on top with its hearts; once its 30 days are over it is a new one',
    pg_temp.call_then(a_shared || format(heart_on, 'selftest_b', '16', true) || format(shares_ago, '5 days')
        || format(share_plan, 'selftest_a', 'traditional-order') || format(shares_ago, '1 hour'),
      format(share_verse, 'selftest_a', 16, 16), format(feed_of, 'selftest_a')) = 'shared|a 16 (b), a traditional-order ()'
    and pg_temp.call_then(a_shared || format(share_plan, 'selftest_a', 'traditional-order') || format(shares_ago, '1 hour'),
      format(share_plan, 'selftest_a', 'traditional-order'), format(feed_of, 'selftest_b')) = 'shared|a traditional-order, a 16'
    and pg_temp.call_then(a_shared || format(shares_ago, '1 hour'), format(share_verse, 'selftest_a', 16, 17), format(feed_of, 'selftest_b'))
      = 'shared|a 16-17, a 16'
    and pg_temp.call_then(a_shared || format(shares_ago, '1 hour'), format(share_verse, 'selftest_b', 16, 16), shares_left) = 'shared|2,0'
    and pg_temp.call_then(a_shared || format(heart_on, 'selftest_b', '16', true) || format(shares_ago, '30 days'),
      format(share_verse, 'selftest_a', 16, 16), format(feed_of, 'selftest_a')) = 'shared|a 16 ()');

  insert into rls_results values (233, 'three at a time: a fourth takes the oldest''s place, its hearts go with it, and another person''s stay',
    pg_temp.call_then(a_shared_three, 'select 1::text', format(feed_of, 'selftest_a')) = '1|a 18 (), a 17 (), a 16 (b), b 1'
    and pg_temp.call_then(a_shared_three, format(share_plan, 'selftest_a', 'traditional-order'), format(feed_of, 'selftest_a'))
      = 'shared|a traditional-order (), a 18 (), a 17 (), b 1'
    and pg_temp.call_then(a_shared_three, format(share_plan, 'selftest_a', 'traditional-order'), shares_left) = 'shared|4,0');

  insert into rls_results values (234, 'friends see a share for 30 days, and so does the person who shared it; then nobody gives it a heart, and it goes with the next one',
    pg_temp.call_then(a_shared || format(shares_ago, '29 days 23 hours 59 minutes'), format(heart_on, 'selftest_b', '16', true),
      format(feed_of, 'selftest_b')) = 'ok|a 16 +'
    and pg_temp.call_then(a_shared || format(shares_ago, '30 days'), format(heart_on, 'selftest_b', '16', true),
      format(feed_of, 'selftest_b')) = 'invalid|none'
    and pg_temp.call_then(a_shared || format(shares_ago, '30 days'), 'select 1::text', format(feed_of, 'selftest_a')) = '1|none'
    and pg_temp.call_then(a_shared || format(shares_ago, '30 days'), format(share_verse, 'selftest_a', 17, 17), shares_left) = 'shared|1,0');

  -- b's and c's hearts: a reads whose, the latest first; b their own alone, d none, and neither of them how many there are.
  insert into rls_results values (235, 'a heart is given once and taken back by a friend, never on one''s own or a stranger''s, and only the person who shared sees whose it is',
    pg_temp.call_then(a_shared, format(heart_on, 'selftest_b', '16', true), format(feed_of, 'selftest_b')) = 'ok|a 16 +'
    and pg_temp.call_then(a_shared || format(heart_on, 'selftest_b', '16', true), format(heart_on, 'selftest_b', '16', true), shares_left) = 'ok|1,1'
    and pg_temp.call_then(a_shared || format(heart_on, 'selftest_b', '16', true) || format(heart_on, 'selftest_c', '16', true),
      format(heart_on, 'selftest_b', '16', false), format(feed_of, 'selftest_a')) = 'ok|a 16 (c)'
    and pg_temp.call_then(a_shared, format(heart_on, 'selftest_b', '16', false), shares_left) = 'ok|1,0'
    and pg_temp.call_then(a_shared || format(heart_on, 'selftest_b', '16', true)
        || $q$update public.friend_share_hearts set created_at = created_at - interval '1 hour'$q$::text || format(heart_on, 'selftest_c', '16', true),
      'select 1::text', format(feed_of, 'selftest_a')) = '1|a 16 (cb)'
    and pg_temp.call_then(a_shared || format(heart_on, 'selftest_b', '16', true) || format(heart_on, 'selftest_c', '16', true),
      'select 1::text', format(feed_of, 'selftest_d')) = '1|a 16'
    and pg_temp.call_then(a_shared || format(heart_on, 'selftest_b', '16', true) || format(heart_on, 'selftest_c', '16', true),
      'select 1::text', $q$select (public.friend_feed('selftest_b')::text ~ 'selftest_[bc]')::text || ' ' || (public.friend_feed('selftest_b') -> 0 ->> 'hearts' is null)$q$)
      = '1|false true'
    and pg_temp.call_then(a_shared, format(heart_on, 'selftest_a', '16', true), shares_left) = 'invalid|1,0'
    and pg_temp.call_then(a_shared, format(heart_on, 'selftest_Z', '16', true), shares_left) = 'invalid|1,0'
    and pg_temp.call_then(a_shared, $q$select public.heart_share('selftest_b', '9d000000-0000-4000-8000-000000000099', true)$q$, shares_left) = 'invalid|1,0'
    and pg_temp.call_then(a_shared, format(heart_on, 'selftest_b', 'none', true), shares_left) = '22023'
    and pg_temp.call_then(a_shared, format(heart_on, 'selftest_b', '16', null), shares_left) = '22023');

  insert into rls_results values (236, 'what is shared ends with the friendship, on both sides at once, and so do the hearts',
    pg_temp.call_then(a_shared || format(heart_on, 'selftest_b', '16', true) || format(share_verse, 'selftest_b', 1, 1), unfriend_b || $q$ returning 'x'$q$,
      format(feed_of, 'selftest_b')) = 'x|b 1 ()'
    and pg_temp.call_then(a_shared || format(heart_on, 'selftest_b', '16', true) || format(share_verse, 'selftest_b', 1, 1), unfriend_b || $q$ returning 'x'$q$,
      format(feed_of, 'selftest_a')) = 'x|a 16 ()'
    and pg_temp.call_then(a_shared || unfriend_b, format(heart_on, 'selftest_b', '16', true), shares_left) = 'invalid|1,0'
    and pg_temp.call_then(a_shared || block_b_a, 'select 1::text', format(feed_of, 'selftest_b')) = '1|none'
    and pg_temp.call_then(a_shared || block_b_a, 'select 1::text', format(feed_of, 'selftest_c')) = '1|a 16');

  -- Seven friends with three each, a minute apart, and a's own from the day before: the newest 20 of theirs, then a's.
  insert into rls_results values (237, 'a person sees the newest 20 of their friends'' and always their own, though it is older',
    pg_temp.call_then(array[friends_setup, format(a_has_many, 7), format(share_verse, 'selftest_a', 16, 16), format(shares_ago, '1 day'),
        $q$insert into public.friend_shares (user_id, book, chapter, first_verse, last_verse, created_at)
             select 'selftest_m' || (n % 7 + 1), 'PSA', 119, n, n, now() - n * interval '1 minute' from generate_series(1, 21) n$q$],
      'select 1::text', $q$select concat_ws(' ', jsonb_array_length(f), f -> 0 ->> 'first', f -> 19 ->> 'first', f -> 20 ->> 'userId')
        from (select public.friend_feed('selftest_a') as f) s$q$) = '1|21 1 20 selftest_a');

  -- a's four friends had asked a, so the yes is news to them alone. What friends did, one kind after the other, and what ends each line.
  insert into rls_results values (238, 'the bell says what friends did, to the person it is about alone: a request, a yes, prayer asked, given and answered, and a heart; and a line goes with its cause',
    pg_temp.call_then(array[friends_setup, friends_of_a], 'select 1::text', format(inbox_of, 'selftest_b')) = '1|a:friend'
    and pg_temp.call_then(array[friends_setup, friends_of_a], 'select 1::text', format(inbox_of, 'selftest_a')) = '1|none'
    and pg_temp.call_then(array[friends_setup], format(ask_code, 'selftest_Z', 'FRNDAAA2'), format(inbox_of, 'selftest_a')) = 'asked|Z:request'
    and pg_temp.call_then(array[friends_setup], format(ask_code, 'selftest_Z', 'FRNDAAA2'), format(inbox_of, 'selftest_Z')) = 'asked|none'
    and pg_temp.call_then(array[friends_setup, format(ask_code, 'selftest_Z', 'FRNDAAA2')], format(answer_friend, 'selftest_a', 'selftest_Z', false),
      format(inbox_of, 'selftest_a')) = 'passed|none'
    and pg_temp.call_then(array[friends_setup, format(ask_code, 'selftest_Z', 'FRNDAAA2')], format(answer_friend, 'selftest_a', 'selftest_Z', true),
      format(inbox_of, 'selftest_Z')) = 'made|a:friend'
    and pg_temp.call_then(a_asked || long_friends, 'select 1::text', format(inbox_of, 'selftest_b')) = '1|a:asked'
    and pg_temp.call_then(a_asked || long_friends || format(share_prayer, 'selftest_a', 2, null), 'select 1::text', format(inbox_of, 'selftest_b')) = '1|a:asked'
    and pg_temp.call_then(a_asked || long_friends, $q$delete from public.prayer_requests where user_id = 'selftest_a' returning 'x'$q$,
      format(inbox_of, 'selftest_b')) = 'x|none'
    and pg_temp.call_then(a_asked || long_friends || format(report_prayer, 'selftest_b', 1, 'spam'), 'select 1::text', format(inbox_of, 'selftest_b')) = '1|none'
    and pg_temp.call_then(a_asked || long_friends || format(pray, 'selftest_b', 1, '2026-12-24') || format(pray, 'selftest_b', 1, '2026-12-25'), 'select 1::text',
      format(inbox_of, 'selftest_a')) = '1|b:prayed'
    and pg_temp.call_then(a_asked || long_friends || format(pray, 'selftest_b', 1, '2026-12-25') || $q$update public.prayer_requests set hidden_at = now()$q$::text,
      'select 1::text', format(inbox_of, 'selftest_a')) = '1|none'
    and pg_temp.call_then(a_asked || long_friends || format(pray, 'selftest_b', 1, '2026-12-25') || answered_now, 'select 1::text',
      format(inbox_of, 'selftest_b')) = '1|a:answered'
    and pg_temp.call_then(a_asked || long_friends || format(pray, 'selftest_b', 1, '2026-12-25') || answered_now, 'select 1::text',
      format(inbox_of, 'selftest_c')) = '1|none'
    and pg_temp.call_then(a_shared || long_friends, format(heart_on, 'selftest_b', '16', true), format(inbox_of, 'selftest_a')) = 'ok|b:hearted'
    and pg_temp.call_then(a_shared || long_friends || format(heart_on, 'selftest_b', '16', true), 'select 1::text', format(inbox_of, 'selftest_c')) = '1|none'
    and pg_temp.call_then(a_shared || long_friends || format(heart_on, 'selftest_b', '16', true), format(heart_on, 'selftest_b', '16', false),
      format(inbox_of, 'selftest_a')) = 'ok|none'
    and pg_temp.call_then(a_shared || long_friends || format(heart_on, 'selftest_b', '16', true), $q$delete from public.friend_shares
        where user_id = 'selftest_a' returning 'x'$q$, format(inbox_of, 'selftest_a')) = 'x|none'
    and pg_temp.call_then(a_asked || long_friends || format(pray, 'selftest_b', 1, '2026-12-25') || format(share_verse, 'selftest_a', 16, 16)
        || format(heart_on, 'selftest_b', '16', true), unfriend_b || $q$ returning 'x'$q$, format(inbox_of, 'selftest_a')) = 'x|none'
    and pg_temp.call_then(a_asked || long_friends || format(pray, 'selftest_b', 1, '2026-12-25') || format(share_verse, 'selftest_a', 16, 16)
        || format(heart_on, 'selftest_b', '16', true), unfriend_b || $q$ returning 'x'$q$, format(inbox_of, 'selftest_b')) = 'x|none'
    and pg_temp.call_then(a_asked || long_friends || format(pray, 'selftest_b', 1, '2026-12-25') || answered_now, unfriend_b || $q$ returning 'x'$q$,
      format(inbox_of, 'selftest_b')) = 'x|none');

  -- A request three hours old, two prayers of b's (now and two hours ago) and a heart one hour old, on a share as old as the request.
  insert into rls_results values (239, 'the bell has one line for each friend and kind with its latest time, the newest first, for 30 days and 50 at most, and nothing for someone who is not in Friends',
    pg_temp.call_then(a_asked || long_friends || format(pray, 'selftest_b', 1, '2026-12-24') || prayed_before || format(pray, 'selftest_b', 1, '2026-12-25')
        || format(ask_code, 'selftest_Z', 'FRNDAAA2') || $q$update public.friend_requests set created_at = now() - interval '3 hours'$q$::text
        || format(share_verse, 'selftest_a', 16, 16) || format(heart_on, 'selftest_c', '16', true) || format(shares_ago, '3 hours')
        || $q$update public.friend_share_hearts set created_at = now() - interval '1 hour'$q$::text,
      'select 1::text', format(inbox_of, 'selftest_a')) = '1|b:prayed, c:hearted, Z:request'
    and pg_temp.call_then(a_asked || long_friends || format(pray, 'selftest_b', 1, '2026-12-24') || prayed_before || format(pray, 'selftest_b', 1, '2026-12-25'),
      'select 1::text', $q$select ((public.friend_inbox('selftest_a') -> 'items' -> 0 ->> 'at')::timestamptz = now())::text$q$) = '1|true'
    and pg_temp.call_then(a_asked || long_friends || format(pray, 'selftest_b', 1, '2026-12-25') || format(share_verse, 'selftest_a', 16, 16)
        || format(heart_on, 'selftest_c', '16', true) || format(ask_code, 'selftest_Z', 'FRNDAAA2')
        || $q$update public.prayer_responses set prayed_at = now() - interval '30 days'$q$::text
        || $q$update public.friend_share_hearts set created_at = now() - interval '30 days'$q$::text
        || $q$update public.friend_requests set created_at = now() - interval '30 days'$q$::text,
      'select 1::text', format(inbox_of, 'selftest_a')) = '1|none'
    and pg_temp.call_then(array[friends_setup, $q$insert into public.users_profile (id) select 'selftest_m' || n from generate_series(1, 51) n$q$,
        $q$insert into public.friend_profiles (user_id, display_name, code)
             select 'selftest_m' || n, 'M' || n, 'MANY' || translate(lpad(n::text, 4, '0'), '01', 'XY') from generate_series(1, 51) n$q$,
        $q$insert into public.friend_requests (from_id, to_id, created_at)
             select 'selftest_m' || n, 'selftest_a', now() - n * interval '1 minute' from generate_series(1, 51) n$q$],
      'select 1::text', $q$select concat_ws(' ', jsonb_array_length(i), i -> 0 ->> 'userId', i -> 49 ->> 'userId')
        from (select public.friend_inbox('selftest_a') -> 'items' as i) s$q$) = '1|50 selftest_m1 selftest_m50'
    and pg_temp.call_then(array[friends_setup], 'select 1::text', $q$select ((public.friend_inbox('selftest_a') ->> 'seenAt')::timestamptz = now())::text$q$) = '1|true'
    and pg_temp.call_then(array[friends_setup, $q$insert into public.friend_requests (from_id, to_id) values ('selftest_a', 'selftest_f')$q$],
      'select 1::text', $q$select public.friend_inbox('selftest_f')::text$q$) = '1|{"items": [], "seenAt": null}');

  insert into rls_results values (240, 'everything goes with Friends and with the account: a person''s shares with their hearts, and the hearts of a friend who goes',
    pg_temp.call_then(a_shared || format(heart_on, 'selftest_b', '16', true), $q$delete from public.friend_profiles
        where user_id = 'selftest_a' returning 'x'$q$, shares_left) = 'x|0,0'
    and pg_temp.call_then(a_shared || format(heart_on, 'selftest_b', '16', true) || format(heart_on, 'selftest_c', '16', true), $q$delete from public.friend_profiles
        where user_id = 'selftest_b' returning 'x'$q$, shares_left) = 'x|1,1'
    and pg_temp.call_then(a_shared || format(heart_on, 'selftest_b', '16', true), $q$delete from public.users_profile
        where id = 'selftest_a' returning 'x'$q$, shares_left) = 'x|0,0'
    and pg_temp.call_then(a_shared || format(heart_on, 'selftest_b', '16', true), $q$delete from public.friend_shares
        where user_id = 'selftest_a' returning 'x'$q$, shares_left) = 'x|0,0');

  -- A passage that runs backward, a verse and a chapter no book has, a book's name, a verse with a plan, half a place; then what is still right.
  all_ok := true;
  foreach stmt in array array[
    $q$'JHN', 3, 9, 2, null$q$, $q$'JHN', 3, 0, 1, null$q$, $q$'JHN', 3, 176, 177, null$q$, $q$'JHN', 151, 1, 1, null$q$, $q$'JHN', 0, 1, 1, null$q$,
    $q$'John', 3, 1, 1, null$q$, $q$'JHN', 3, 1, 2, 'traditional-order'$q$, $q$'JHN', null, 1, 1, null$q$, $q$'JHN', 3, 1, null, null$q$,
    $q$null, 3, null, null, 'traditional-order'$q$, $q$null, null, null, null, null$q$]
  loop
    all_ok := all_ok and pg_temp.try_as('service_role', no_claims, friends_setup,
      format($q$insert into public.friend_shares (user_id, book, chapter, first_verse, last_verse, plan_id) values ('selftest_a', %s)$q$, stmt)) = '23514';
  end loop;
  insert into rls_results values (241, 'a share is a passage that runs forward or a plan there is, never both and never neither',
    all_ok
    and pg_temp.try_as('service_role', no_claims, friends_setup, $q$insert into public.friend_shares
        (user_id, book, chapter, first_verse, last_verse, plan_id) values ('selftest_a', '1CO', 13, 4, 7, null),
          ('selftest_a', 'PSA', 150, 1, 176, null), ('selftest_a', null, null, null, null, 'traditional-order')$q$) = 'ok:3'
    and pg_temp.try_as('service_role', no_claims, friends_setup, $q$insert into public.friend_shares (user_id, plan_id)
        values ('selftest_a', 'no-such-plan')$q$) = '23503');

  -- Prompt 59. The same list again is nothing and no error, and one date the server has never refuses the rest: a plain insert of a
  -- list would be refused whole (23505), and the phone would take that for saved.
  insert into rls_results values (242, 'a day with the Bible is added by the one request the app sends: once, alone or in a list that holds a known date',
    pg_temp.try_as('authenticated', claims_a, null, format(add_days, '[{"day":"2026-12-24"}]')) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, two_days, format(add_days, json_build_array(json_build_object('day', utc_today))::text)) = 'ok:0'
    and pg_temp.value_as('authenticated', claims_a, array[two_days, format(in_app, claims_a),
      format(add_days, json_build_array(json_build_object('day', utc_today - 3), json_build_object('day', utc_today - 1),
        json_build_object('day', utc_today), json_build_object('day', utc_today + 1))::text)], days_seen) = 'ok:a:-3 a:-1 a:0 a:1'
    and pg_temp.value_as('authenticated', claims_a, array[format(in_app, claims_a),
      format(add_days, json_build_array(json_build_object('day', utc_today), json_build_object('day', utc_today))::text)], days_seen) = 'ok:a:0'
    and pg_temp.try_as('authenticated', claims_a, two_days,
      format('insert into public.bible_days (day) values (%L), (%L)', utc_today, utc_today - 5)) = '23505');

  -- The phone's own date can be one ahead of the server's (UTC+14). A request can put its session in any time zone, even one a whole
  -- day from UTC: the check must not move with it. The last two clauses: one date that is refused refuses its list.
  insert into rls_results values (243, 'a date up to one day after UTC''s is taken, none further ahead and none before December 2026, whatever time zone the request sets',
    pg_temp.try_as('authenticated', claims_a, null, format(add_days, json_build_array(json_build_object('day', utc_today + 1))::text)) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, null, format(add_days, json_build_array(json_build_object('day', utc_today + 2))::text)) = '23514'
    and pg_temp.try_as('authenticated', claims_a, $q$set local timezone to '24'$q$,
      format(add_days, json_build_array(json_build_object('day', utc_today + 2))::text)) = '23514'
    and pg_temp.try_as('authenticated', claims_a, $q$set local timezone to '-24'$q$,
      format(add_days, json_build_array(json_build_object('day', utc_today + 1))::text)) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, null, format(add_days, '[{"day":"2031-05-03"}]')) = '23514'
    and pg_temp.try_as('authenticated', claims_a, null, format(add_days, '[{"day":"2026-12-01"}]')) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, null, format(add_days, '[{"day":"2026-11-30"}]')) = '23514'
    and pg_temp.try_as('authenticated', claims_a, null,
      format(add_days, json_build_array(json_build_object('day', utc_today), json_build_object('day', '1970-01-01'))::text)) = '23514'
    and pg_temp.value_as('authenticated', claims_a, array[two_days], days_seen) = 'ok:a:-1 a:0');

  insert into rls_results values (244, 'another account sees none of a person''s days with the Bible, and adds the same date for itself',
    pg_temp.value_as('authenticated', claims_b, array[two_days], days_seen) = 'ok:b:0'
    and pg_temp.value_as('authenticated', claims_a, array[two_days], days_seen) = 'ok:a:-1 a:0'
    and pg_temp.value_as('service_role', no_claims, array[
      format(in_app, claims_a), format(add_days, json_build_array(json_build_object('day', utc_today))::text),
      format(in_app, claims_b), format(add_days, json_build_array(json_build_object('day', utc_today))::text)], days_seen) = 'ok:a:0 b:0');

  -- The number only goes up: there is no way for the app to move or remove a day, its own included. Naming oneself is refused like naming
  -- another: the token alone says whose a day is.
  insert into rls_results values (245, 'the app never changes or takes away a day with the Bible and never writes whose it is, and a visitor or a session with no claims touches none',
    pg_temp.try_as('authenticated', claims_a, two_days, 'update public.bible_days set day = day - 7') = '42501'
    and pg_temp.try_as('authenticated', claims_a, two_days, 'delete from public.bible_days') = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.bible_days (user_id, day) values ('selftest_a', '2026-12-24')$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_a, null,
      $q$insert into public.bible_days (user_id, day) values ('selftest_b', '2026-12-24')$q$) = '42501'
    and pg_temp.try_as('anon', no_claims, two_days, 'select day from public.bible_days') = '42501'
    and pg_temp.try_as('anon', no_claims, null, format(add_days, '[{"day":"2026-12-24"}]')) = '42501'
    and pg_temp.try_as('anon', no_claims, two_days, 'update public.bible_days set day = day - 7') = '42501'
    and pg_temp.try_as('anon', no_claims, two_days, 'delete from public.bible_days') = '42501'
    and pg_temp.value_as('authenticated', no_claims, array[two_days], days_seen) = 'ok:none'
    and pg_temp.try_as('authenticated', no_claims, null, format(add_days, '[{"day":"2026-12-24"}]')) = '42501');

  -- The columns are listed whole: a time, a book, a chapter or a plan beside the date would show there. The last two clauses list every
  -- right that a visitor, the app or everyone ('-') holds on the table and on a single column, as check 188 does.
  insert into rls_results values (246, 'the table holds a person and a date alone; the server reads and deletes them, they go with the account, both policies name the person, and no app role holds any other right',
    (select string_agg(a.attname::text, ' ' order by a.attnum) from pg_attribute a
      where a.attrelid = 'public.bible_days'::regclass and a.attnum > 0 and not a.attisdropped) = 'user_id day'
    and pg_temp.value_as('service_role', no_claims, array[two_days], days_seen) = 'ok:a:-1 a:0 b:0'
    and pg_temp.try_as('service_role', no_claims, two_days, $q$delete from public.bible_days where user_id = 'selftest_a'$q$) = 'ok:2'
    and pg_temp.value_as('service_role', no_claims, array[
      $q$insert into public.users_profile (id) values ('selftest_rp')$q$,
      $q$insert into public.bible_days (user_id, day) values ('selftest_rp', '2026-12-24')$q$,
      $q$delete from public.users_profile where id = 'selftest_rp'$q$],
      $q$select count(*)::text from public.bible_days where user_id = 'selftest_rp'$q$) = 'ok:0'
    and (select relrowsecurity from pg_class where oid = 'public.bible_days'::regclass)
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'bible_days') = 2
    and not exists (select 1 from pg_policies
                    where schemaname = 'public' and tablename = 'bible_days'
                      and (roles <> '{authenticated}'::name[]
                        or (cmd <> 'INSERT' and coalesce(qual, '') not like '%requesting_user_id%')
                        or (cmd <> 'SELECT' and coalesce(with_check, '') not like '%requesting_user_id%')))
    and coalesce((select string_agg(x.grantee::regrole || ' ' || x.privilege_type, ', ' order by x.grantee, x.privilege_type)
                    from pg_class c cross join lateral aclexplode(c.relacl) x
                   where c.oid = 'public.bible_days'::regclass
                     and x.grantee::regrole::text in ('-', 'anon', 'authenticated')), 'none') = 'authenticated SELECT'
    and coalesce((select string_agg(g.held, ', ' order by g.held)
                    from (select x.grantee::regrole || ' ' || x.privilege_type || ' '
                                 || string_agg(a.attname, ' ' order by a.attnum) as held
                            from pg_attribute a cross join lateral aclexplode(a.attacl) x
                           where a.attrelid = 'public.bible_days'::regclass
                           group by x.grantee, x.privilege_type) g), 'none') = 'authenticated INSERT day');

  -- ===== A short plan never counts among the three at a time (2026-12-26) =====

  -- It starts beside three whole-Bible plans, for the app and for the server, and beside any number of short ones; it takes no
  -- whole-Bible plan's place; a fourth of those is refused as before, with short ones running too; and one short plan still never
  -- runs twice at once.
  insert into rls_results values (247, 'a short plan never counts among the three at a time: it starts beside them, and leaves the three to the plans through the whole Bible',
    pg_temp.try_as('authenticated', claims_a, format(three_whole, 'a'),
      $q$insert into public.reading_journeys (id, plan_id, starts_on)
         values ('e3000000-0000-4000-8000-000000000009', 'short-02', current_date)$q$) = 'ok:1'
    and pg_temp.try_as('service_role', no_claims, format(three_whole, 'a'),
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on)
         values ('e3000000-0000-4000-8000-000000000009', 'selftest_a', 'short-02', current_date)$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, format(four_short, 'a'),
      $q$insert into public.reading_journeys (id, plan_id, starts_on)
         values ('e3000000-0000-4000-8000-000000000009', 'short-34', current_date)$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, format(four_short, 'a'),
      $q$insert into public.reading_journeys (id, plan_id, starts_on)
         values ('e3000000-0000-4000-8000-000000000009', 'traditional-order', current_date)$q$) = 'ok:1'
    and pg_temp.try_as('authenticated', claims_a, format(three_whole, 'a') || ';' || format(four_short, 'a'),
      $q$insert into public.reading_journeys (id, plan_id, starts_on)
         values ('e3000000-0000-4000-8000-000000000009', 'traditional-order', current_date)$q$) = '23514'
    and pg_temp.try_as('service_role', no_claims, format(three_whole, 'a') || ';' || format(four_short, 'a'),
      $q$insert into public.reading_journeys (id, user_id, plan_id, starts_on)
         values ('e3000000-0000-4000-8000-000000000009', 'selftest_a', 'traditional-order', current_date)$q$) = '23514'
    and pg_temp.try_as('authenticated', claims_a, format(four_short, 'a'),
      $q$insert into public.reading_journeys (id, plan_id, starts_on)
         values ('e3000000-0000-4000-8000-000000000009', 'short-01', current_date)$q$) = '23505');

  -- The server's two functions count the same way: with four short plans running a person makes a group and joins one; with three
  -- whole-Bible plans beside them neither.
  insert into rls_results values (248, 'short plans take nobody''s place where a group is made or joined, and three whole-Bible plans still do',
    pg_temp.call_then(array[groups_setup, format(four_short, 'b')],
      $q$select public.create_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000009', 'New group', 'Bee', null,
           'TESTCCC4', 'e2000000-0000-4000-8000-000000000009', 'balanced-2-year', current_date)$q$,
      group_count) = 'ok|3'
    and pg_temp.call_then(array[groups_setup, format(four_short, 'd')],
      $q$select public.join_reading_group('selftest_d', '9a000000-0000-4000-8000-000000000001', 'Dee', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      g1_members) = 'ok|4'
    and pg_temp.call_then(array[groups_setup, format(four_short, 'b'), format(three_whole, 'b')],
      $q$select public.create_reading_group('selftest_b', '9a000000-0000-4000-8000-000000000009', 'New group', 'Bee', null,
           'TESTCCC4', 'e2000000-0000-4000-8000-000000000009', 'balanced-2-year', current_date)$q$,
      group_count) = 'plan_limit|2'
    and pg_temp.call_then(array[groups_setup, format(four_short, 'd'), format(three_whole, 'd')],
      $q$select public.join_reading_group('selftest_d', '9a000000-0000-4000-8000-000000000001', 'Dee', null, current_date,
           'e2000000-0000-4000-8000-000000000009')$q$,
      g1_members) = 'plan_limit|3');

  -- 2026-12-30: a journey's day one. The app inserts one group journey itself (the next after a finish, check 126): it gets its
  -- group's start from the trigger, as a journey the server inserts does. b is in group one, which here began thirty days ago.
  insert into rls_results values (249, 'a journey inserted with a group takes the group''s start as its day one, one read alone has none, and the app never writes it',
    pg_temp.value_as('authenticated', claims_b, array[groups_setup,
      $q$update public.reading_groups set starts_on = current_date - 30 where id = '9a000000-0000-4000-8000-000000000001'$q$,
      format(in_app, claims_b),
      $q$insert into public.reading_journeys (id, plan_id, starts_on, group_id, year_one)
         values ('e2000000-0000-4000-8000-000000000003', 'traditional-order', current_date,
                 '9a000000-0000-4000-8000-000000000001', extract(year from current_date - 30)::integer)$q$],
      $q$select (day_one = current_date - 30 and starts_on = current_date)::text
         from public.reading_journeys where id = 'e2000000-0000-4000-8000-000000000003'$q$) = 'ok:true'
    and pg_temp.value_as('authenticated', claims_b, array[groups_setup, format(in_app, claims_b),
      $q$insert into public.reading_journeys (id, plan_id, starts_on)
         values ('e2000000-0000-4000-8000-000000000003', 'traditional-order', current_date)$q$],
      $q$select (day_one is null)::text from public.reading_journeys where id = 'e2000000-0000-4000-8000-000000000003'$q$)
      = 'ok:true'
    -- The app may not name it: not with a group, not alone.
    and pg_temp.try_as('authenticated', claims_b, groups_setup,
      $q$insert into public.reading_journeys (id, plan_id, starts_on, group_id, year_one, day_one)
         values ('e2000000-0000-4000-8000-000000000003', 'traditional-order', current_date,
                 '9a000000-0000-4000-8000-000000000001', extract(year from current_date)::integer, current_date - 5)$q$) = '42501'
    and pg_temp.try_as('authenticated', claims_b, groups_setup,
      $q$insert into public.reading_journeys (id, plan_id, starts_on, day_one)
         values ('e2000000-0000-4000-8000-000000000003', 'traditional-order', current_date, current_date - 5)$q$) = '42501'
    -- The server's own insert takes the group's start too, whatever it names.
    and pg_temp.call_then(array[groups_setup,
      $q$update public.reading_groups set starts_on = current_date - 30 where id = '9a000000-0000-4000-8000-000000000001'$q$],
      $q$with made as (insert into public.reading_journeys (id, user_id, plan_id, starts_on, group_id, year_one, day_one)
           values ('e2000000-0000-4000-8000-000000000003', 'selftest_b', 'traditional-order', current_date,
                   '9a000000-0000-4000-8000-000000000001', extract(year from current_date - 30)::integer, current_date - 7)
           returning 1) select 'made' from made$q$,
      $q$select (day_one = current_date - 30)::text from public.reading_journeys
         where id = 'e2000000-0000-4000-8000-000000000003'$q$) = 'made|true'
    -- The trigger's function is nobody's to call, and runs as the inserter with an empty search path.
    and not has_function_privilege('authenticated', 'public.reading_journeys_day_one()', 'execute')
    and not has_function_privilege('anon', 'public.reading_journeys_day_one()', 'execute')
    and (select count(*) = 1 from pg_proc p
          where p.oid = 'public.reading_journeys_day_one()'::regprocedure
            and not p.prosecdef and p.proconfig @> array['search_path=""']));

  -- 2026-12-31: a link is accepted once. a sends FRNDXXX2; whoever accepts it first is a friend with nothing for a to answer.
  insert into rls_results values (250, 'the links of friends are the server''s alone',
    pg_temp.try_as('authenticated', claims_a, friends_setup, 'select * from public.friend_links') = '42501'
    and pg_temp.try_as('anon', no_claims, friends_setup, 'select * from public.friend_links') = '42501'
    and pg_temp.try_as('authenticated', claims_a, friends_setup,
      $q$insert into public.friend_links (code, user_id) values ('FRNDXXX2', 'selftest_a')$q$) = '42501'
    and pg_temp.try_as('service_role', no_claims, friends_setup, 'select * from public.friend_links') like 'ok:%'
    and pg_temp.value_as('authenticated', claims_a, array[friends_setup], a_link) = '42501'
    and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'friend_links')
    and (select c.relrowsecurity from pg_class c where c.oid = 'public.friend_links'::regclass)
    and not exists (select 1 from pg_attribute t cross join lateral aclexplode(t.attacl) x
                     where t.attrelid = 'public.friend_links'::regclass and x.grantee::regrole::text in ('-', 'anon', 'authenticated'))
    and (select count(*) = 2 and bool_and(not p.prosecdef and p.proconfig @> array['search_path=""']
                                          and not has_function_privilege('authenticated', p.oid, 'execute')
                                          and not has_function_privilege('anon', p.oid, 'execute'))
           from pg_proc p
          where p.pronamespace = 'public'::regnamespace and p.proname in ('make_friend_link', 'friend_links_close')));

  insert into rls_results values (251, 'the first to accept a link is a friend at once, asked by its sender, and it ends every request between the two; it is used once',
    pg_temp.call_then(array[friends_setup, a_link], b_accepts, friends_state) = 'made|a-b:a / none'
    and pg_temp.call_then(array[friends_setup, a_link, format(ask_code, 'selftest_b', 'FRNDAAA2'), a_asks_b], b_accepts, friends_state)
      = 'friends|a-b:b / none'
    and pg_temp.call_then(array[friends_setup, a_link, format(ask_code, 'selftest_b', 'FRNDAAA2')], b_accepts, friends_state)
      = 'made|a-b:a / none'
    and pg_temp.call_then(array[friends_setup, a_link, b_accepts], b_accepts, friends_state) = 'friends|a-b:a / none'
    and pg_temp.call_then(array[friends_setup, a_link, b_accepts], format(ask_code, 'selftest_c', 'FRNDXXX2'), friends_state)
      = 'invalid|a-b:a / none'
    -- A friend removed cannot come back by the link they used.
    and pg_temp.call_then(array[friends_setup, a_link, b_accepts, 'delete from public.friendships'], b_accepts, friends_state)
      = 'invalid|none / none'
    and pg_temp.call_then(array[friends_setup, a_link], format(ask_code, 'selftest_a', 'FRNDXXX2'), friends_state) = 'self|none / none'
    and pg_temp.call_then(array[friends_setup, a_link], format(ask_code, 'selftest_f', 'FRNDXXX2'), links_of_a) = 'no_profile|FRNDXXX2'
    and pg_temp.call_then(array[friends_setup, a_link, block_a_b], b_accepts, links_of_a) = 'invalid|FRNDXXX2'
    -- Its sender's list and bell say who came.
    and pg_temp.value_as('service_role', no_claims, array[friends_setup, a_link, b_accepts], format(home_of, 'selftest_a'))
      = 'ok:Ann | Ben | none | 0 | none');

  insert into rls_results values (252, 'a link ends after 30 days, with reports that close the way to new friends, with leaving, and never past 150 friends',
    pg_temp.call_then(array[friends_setup, a_link,
        $q$update public.friend_links set created_at = now() - interval '29 days 23 hours 59 minutes'$q$], b_accepts, friends_state)
      = 'made|a-b:a / none'
    and pg_temp.call_then(array[friends_setup, a_link, links_old], b_accepts, friends_state) = 'invalid|none / none'
    and pg_temp.call_then(array[friends_setup, a_link, a_closes], b_accepts, links_of_a) = 'invalid|none'
    and pg_temp.call_then(array[friends_setup, a_link, b_accepts, a_closes], 'select 1::text', links_of_a) = '1|FRNDXXX2 used'
    and pg_temp.call_then(array[friends_setup, a_link, $q$delete from public.friend_profiles where user_id = 'selftest_a'$q$],
      b_accepts, links_of_a) = 'invalid|none'
    and pg_temp.call_then(array[friends_setup, a_link, format(a_has_many, 150)], b_accepts, links_of_a) = 'full|FRNDXXX2'
    and pg_temp.call_then(array[friends_setup, a_link, format(a_has_many, 149)], b_accepts,
      $q$select public.friend_count('selftest_a')::text$q$) = 'made|150');

  insert into rls_results values (253, 'a link is made by someone in Friends who is not closed to new friends, 20 in a day, with a code nobody holds',
    pg_temp.call_then(array[friends_setup], a_link, links_of_a) = 'made|FRNDXXX2'
    and pg_temp.call_then(array[friends_setup, a_link], a_link, links_of_a) = 'code_taken|FRNDXXX2'
    and pg_temp.call_then(array[friends_setup], format(make_link, 'selftest_a', 'FRNDBBB3'), links_of_a) = 'code_taken|none'
    and pg_temp.call_then(array[friends_setup], format(make_link, 'selftest_f', 'FRNDXXX2'), links_of_a) = 'no_profile|none'
    and pg_temp.call_then(array[friends_setup, a_closes], a_link, links_of_a) = 'closed|none'
    and pg_temp.call_then(array[friends_setup, format(a_has_many, 150)], a_link, links_of_a) = 'full|none'
    and pg_temp.call_then(array[friends_setup, format(a_sent_many, 20)], a_link, 'select 1') = 'limit|1'
    and pg_temp.call_then(array[friends_setup, format(a_sent_many, 19)], a_link, 'select 1') = 'made|1'
    and pg_temp.call_then(array[friends_setup, format(a_sent_many, 20),
        $q$update public.friend_links set created_at = now() - interval '24 hours'$q$], a_link, 'select 1') = 'made|1'
    -- What is past its 30 days goes when the next is made, whoever made it.
    and pg_temp.call_then(array[friends_setup, a_link, links_old], format(make_link, 'selftest_c', 'FRNDXXX3'), links_of_a)
      = 'made|none'
    and pg_temp.call_then(array[friends_setup], $q$select public.make_friend_link('selftest_a', null)$q$, 'select 1') = '22023'
    and pg_temp.call_then(array[friends_setup], format(make_link, 'selftest_a', 'frndxxx2'), 'select 1') = '23514');

  -- Leave nothing behind: the fixtures go, and with them (cascade) their entries, affirmations, Scholar's rows, talks, journeys
  -- and ticks.
  -- A group led by a self-test user goes first (its leader cannot be deleted before it; the checks leave none).
  delete from public.reading_groups where leader_id like 'selftest\_%';
  delete from public.users_profile where id like 'selftest\_%';
  -- The fixtures fired the broadcast triggers (step 33). Their messages went to self-test topics that no account can join; they go
  -- too where this role may delete them (a hosted project's editor may not: they stay until Supabase drops the day's table).
  begin
    delete from realtime.messages where topic like 'user:selftest\_%';
  exception when others then
    null;
  end;
end $$;

select position, check_name, passed from rls_results order by position;
