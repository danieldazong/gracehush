// Runs the Gracehush migrations and self-tests offline in PGlite, a real Postgres engine compiled to WebAssembly: no
// Docker, no network and no Supabase project. It is how the SQL was proven before it was applied to the hosted project.
//
// It stands in for what a Supabase project already has: the three API roles, auth.jwt(), and the storage schema with
// its guard against SQL deletes. It runs the whole suite twice, for both settings of the dashboard option
// "Automatically expose new tables": OFF (a table nobody granted is invisible: this project) and ON (every new table is
// granted to the API roles at creation: the older default). The migrations must end in the same safe state in both.
//
// PGlite is not a dependency of the app. Install it in a scratch folder OUTSIDE the repo, then point PGLITE at it:
//   npm install @electric-sql/pglite@0.5.11            (run in the scratch folder)
//   PGLITE=<scratch>/node_modules/@electric-sql/pglite/dist/index.js node supabase/tests/run-in-pglite.mjs
//   add --negative to also run deliberately broken variants and prove that the tests catch them
//   (--negative --only=<text>: only the variants whose label or migration name contains the text;
//   --negative --shard=2/3: the second third of them, and the first shard also runs everything else, so the whole list can run
//   as several processes side by side: about 500 MB of memory each).
//
// Exit code 0 only when every check passes (and, with --negative, when every broken variant is caught).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const entry = process.env.PGLITE;
if (!entry) {
  console.error("Set PGLITE to the path of @electric-sql/pglite/dist/index.js (see the comment at the top of this file).");
  process.exit(2);
}
const { PGlite } = await import(pathToFileURL(path.resolve(entry)).href);
const option = (name, otherwise) => process.argv.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1) ?? otherwise;
const [SHARD, SHARDS] = option("--shard", "1/1").split("/").map(Number);

const supabaseDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Always with LF line ends: a Windows checkout has CRLF, and the broken variants below look for whole lines of the SQL.
const read = (relative) => fs.readFileSync(path.join(supabaseDir, relative), "utf8").replace(/\r\n/g, "\n");

const migrations = fs
  .readdirSync(path.join(supabaseDir, "migrations"))
  .filter((name) => name.endsWith(".sql"))
  .sort();
const V1 = migrations.find((name) => name.includes("gracehush_v1_schema"));
const BASELINE = migrations.find((name) => name.includes("baseline"));
const WAV = migrations.find((name) => name.includes("journal_media_accepts_wav"));
const DELETED = migrations.find((name) => name.includes("deleted_devotionals"));
const SUBSCRIPTION = migrations.find((name) => name.includes("subscription_sync"));
const EXPORTS = migrations.find((name) => name.includes("exports_bucket"));
const REALTIME = migrations.find((name) => name.includes("realtime_broadcast"));
const VALIDATION = migrations.find((name) => name.includes("validation_line"));
const HEAVY = migrations.find((name) => name.includes("heavy_moments"));
const VERSES = migrations.find((name) => name.includes("affirmation_verses"));
const MORE = migrations.find((name) => name.includes("more_affirmations"));
const SCHOLAR = migrations.find((name) => name.includes("scholar_conversations"));
const HELP = migrations.find((name) => name.includes("help_lines"));
const VOICE = migrations.find((name) => name.includes("scholar_voice"));
const CREDITS = migrations.find((name) => name.includes("scholar_credits"));
const FREE = migrations.find((name) => name.includes("scholar_free_conversation"));
const PRAYERS = migrations.find((name) => name.includes("prayers_of_their_own"));
const ENTRY = migrations.find((name) => name.includes("one_entry_two_views"));
const READING = migrations.find((name) => name.includes("reading_plans"));
const AUDIO = migrations.find((name) => name.includes("bible_audio"));
const GROUPS = migrations.find((name) => name.includes("reading_groups"));
const SHARING = migrations.find((name) => name.includes("group_sharing"));
const DISCOVER = migrations.find((name) => name.includes("discoverable_groups"));
const REPORTS = migrations.find((name) => name.includes("report_actions"));
const BIBLE = migrations.find((name) => name.includes("bible_translations"));
const SHORT = migrations.find((name) => name.includes("short_plans"));
const MARKS = migrations.find((name) => name.includes("bible_marks"));
const APPROVAL = migrations.find((name) => name.includes("group_post_approval"));
const FRIENDS = migrations.find((name) => name.endsWith("_friends.sql"));
const ASKED = migrations.find((name) => name.endsWith("_prayer_requests.sql"));
const SHARED = migrations.find((name) => name.endsWith("_friend_shares.sql"));
const DAYS = migrations.find((name) => name.endsWith("_bible_days.sql"));
const COUNTED = migrations.find((name) => name.endsWith("_short_plans_not_counted.sql"));
const LINKS = migrations.find((name) => name.endsWith("_friend_links.sql"));
const GROUP_DAYS = migrations.find((name) => name.endsWith("_group_days.sql"));

// The baseline migration is supabase/schema.sql under a short header: if one changes, the other must change with it.
if (!read(`migrations/${BASELINE}`).endsWith(read("schema.sql"))) {
  console.error(`migrations/${BASELINE} is no longer a copy of supabase/schema.sql`);
  process.exit(1);
}

// What a Supabase project has before our SQL runs.
const STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;

  create schema auth;
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')
    )::jsonb
  $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  grant execute on function auth.jwt() to anon, authenticated, service_role;

  create schema storage;
  create table storage.buckets (
    id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[], created_at timestamptz default now());
  create table storage.objects (
    id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id),
    name text, owner_id text, created_at timestamptz default now(), metadata jsonb);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language plpgsql as $$
  declare _parts text[];
  begin
    select string_to_array(name, '/') into _parts;
    return _parts[1:array_length(_parts, 1) - 1];
  end
  $$;
  -- The guard a hosted project puts on storage tables: a SQL delete is refused, whatever the policies say.
  create function storage.protect_delete() returns trigger language plpgsql as $$
  begin
    raise exception 'Direct deletion from storage tables is not allowed. Use the Storage API instead.';
  end
  $$;
  create trigger protect_objects_delete before delete on storage.objects
    for each statement execute function storage.protect_delete();
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on all tables in schema storage to anon, authenticated, service_role;

  -- Realtime (step 33): realtime.messages, realtime.topic() and realtime.send() as Supabase defines them (github.com/supabase/realtime,
  -- lib/realtime/tenants/repo/migrations, read 2026-10-31), with the same grants on the table. send adds an id to a payload that has
  -- none, sets realtime.topic, writes a broadcast row and turns any error into a warning. Two differences for the tests: the table
  -- is not partitioned by day (so a message can always be written), and while test.realtime_send_fails is on, send raises instead,
  -- so that a trigger's own net can be proven.
  create schema realtime;
  create table realtime.messages (
    id uuid not null default gen_random_uuid(),
    topic text not null,
    extension text not null,
    event text,
    payload jsonb,
    private boolean default false,
    inserted_at timestamp not null default timezone('utc', clock_timestamp()),
    updated_at timestamp not null default timezone('utc', clock_timestamp()),
    primary key (id, inserted_at));
  alter table realtime.messages enable row level security;
  create function realtime.topic() returns text language sql stable as $$
    select nullif(current_setting('realtime.topic', true), '')::text
  $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void
  language plpgsql as $$
  declare
    generated_id uuid := gen_random_uuid();
  begin
    if current_setting('test.realtime_send_fails', true) = 'on' then
      raise exception 'realtime.send fails on purpose (test)' using errcode = '55000';
    end if;
    begin
      perform set_config('realtime.topic', topic, true);
      insert into realtime.messages (id, payload, event, topic, private, extension)
      values (generated_id,
              case when payload ? 'id' then payload else jsonb_set(payload, '{id}', to_jsonb(generated_id)) end,
              event, topic, private, 'broadcast');
    exception when others then
      raise warning 'WarnSendingBroadcastMessage: %', sqlerrm;
    end;
  end
  $$;
  grant usage on schema realtime to anon, authenticated, service_role;
  grant select, insert, update on realtime.messages to anon, authenticated, service_role;
`;

// A hosted project on a day no client has connected to Realtime yet: there is no message table for the day, so writing a message
// fails as a missing partition does (23514).
const NO_MESSAGE_TABLE_TODAY = `
  create function realtime.no_table_today() returns trigger language plpgsql as $$
  begin
    raise exception 'no partition of relation "messages" found for row' using errcode = '23514';
  end
  $$;
  create trigger no_table_today before insert on realtime.messages
    for each row execute function realtime.no_table_today();
`;

// "Automatically expose new tables" ON: every table, function and sequence made later is granted to the API roles.
const EXPOSE_NEW_OBJECTS = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

const MODELS = [
  { id: "off", label: 'Automatically expose new tables: OFF (this project)', setup: "" },
  { id: "on", label: 'Automatically expose new tables: ON (the older default)', setup: EXPOSE_NEW_OBJECTS },
];

// `extraStub` changes what the project has before our SQL runs (a broken variant of the project, not of a migration).
async function freshDatabase(model, extraStub = "") {
  const db = new PGlite();
  await db.exec(STUB);
  if (extraStub) await db.exec(extraStub);
  if (model.setup) await db.exec(model.setup);
  return db;
}

// `transforms` maps a migration's file name to a function that changes its SQL (the broken variants below).
// `from` and `until` (not included) take a part of them, by file name.
async function applyMigrations(db, { transforms = {}, twice = false, from = "", until = "~" } = {}) {
  for (const name of migrations.filter((file) => file >= from && file < until)) {
    const transform = transforms[name];
    const sql = transform ? transform(read(`migrations/${name}`)) : read(`migrations/${name}`);
    await db.exec(sql);
    if (twice) await db.exec(sql);
  }
}

// A database as it is before `file` is applied: every variant of that migration starts from it, in place of a new database and all
// the earlier migrations again. Only the latest is kept (about 40 MB), so the variants run in the migrations' order.
let snapshot = { key: "", data: null };
async function databaseBefore(model, stub, file) {
  const key = [model.id, file, stub].join("|");
  if (snapshot.key !== key) {
    const db = await freshDatabase(model, stub);
    await applyMigrations(db, { until: file });
    snapshot = { key, data: await db.dumpDataDir("none") };
    await db.close();
  }
  return new PGlite({ loadDataDir: snapshot.data });
}

async function runSqlFile(db, file) {
  const results = await db.exec(read(file));
  return results[results.length - 1].rows;
}

// A check says passed = null when it could not run (step 33: no message table today). Offline that never happens, so it counts as
// a problem here like a failure.
function printRows(rows) {
  for (const row of rows) {
    const verdict = row.passed === true ? "PASS" : row.passed === null ? "SKIP" : "FAIL";
    console.log(`  ${String(row.position).padStart(2)} ${verdict}  ${row.check_name}`);
  }
}

let failures = 0;

// ---- 1. the real thing: each migration twice, then both self-tests twice each, for both settings of the option
for (const model of SHARD === 1 ? MODELS : []) {
  console.log(`\n===== ${model.label} =====`);
  const db = await freshDatabase(model);
  await applyMigrations(db, { twice: true });
  console.log(`migrations applied twice without an error: ${migrations.join(", ")}`);

  for (const [label, file] of [
    ["step 17 selftest.sql (users_profile)", "selftest.sql"],
    ["step 18 tests/rls_selftest.sql", "tests/rls_selftest.sql"],
  ]) {
    for (let run = 1; run <= 2; run++) {
      const rows = await runSqlFile(db, file);
      const failed = rows.filter((row) => row.passed !== true);
      console.log(`${label}, run ${run}: ${rows.length - failed.length} of ${rows.length} passed`);
      if (failed.length > 0) printRows(failed);
      failures += failed.length;
    }
  }

  const left = await db.query(
    `select (select count(*) from public.users_profile)::int as profiles,
            (select count(*) from public.journal_entries)::int as entries,
            (select count(*) from public.daily_affirmations)::int as affirmations,
            (select count(*) from public.deleted_devotionals)::int as deleted_devotionals,
            (select count(*) from storage.objects)::int as objects,
            (select count(*) from realtime.messages)::int as messages,
            (select count(*) from public.scholar_conversations)::int as scholar_conversations,
            (select count(*) from public.scholar_messages)::int as scholar_messages,
            (select count(*) from public.scholar_usage)::int as scholar_usage,
            (select count(*) from public.scholar_safety_daily)::int as scholar_safety_daily,
            (select count(*) from public.scholar_voice_sessions)::int as scholar_voice_sessions,
            (select count(*) from public.scholar_credits)::int as scholar_credits,
            (select count(*) from public.scholar_free_use)::int as scholar_free_use,
            (select count(*) from public.reading_journeys)::int as reading_journeys,
            (select count(*) from public.reading_progress)::int as reading_progress,
            (select count(*) from public.plan_bookmarks)::int as plan_bookmarks,
            (select count(*) from public.bible_marks)::int as bible_marks,
            (select count(*) from public.bible_days)::int as bible_days,
            (select count(*) from public.reading_groups)::int as reading_groups,
            (select count(*) from public.reading_group_members)::int as reading_group_members,
            (select count(*) from public.reading_group_posts)::int as reading_group_posts,
            (select count(*) from public.reading_group_waiting_posts)::int as reading_group_waiting_posts,
            (select count(*) from public.reading_group_hearts)::int as reading_group_hearts,
            (select count(*) from public.reading_group_reports)::int as reading_group_reports,
            (select count(*) from public.user_blocks)::int as user_blocks,
            (select count(*) from public.group_encouragements)::int as group_encouragements,
            (select count(*) from public.push_tokens)::int as push_tokens,
            (select count(*) from public.reading_group_requests)::int as reading_group_requests,
            (select count(*) from public.friend_profiles)::int as friend_profiles,
            (select count(*) from public.friendships)::int as friendships,
            (select count(*) from public.friend_requests)::int as friend_requests,
            (select count(*) from public.friend_links)::int as friend_links,
            (select count(*) from public.friend_reports)::int as friend_reports,
            (select count(*) from public.prayer_requests)::int as prayer_requests,
            (select count(*) from public.prayer_request_friends)::int as prayer_request_friends,
            (select count(*) from public.prayer_responses)::int as prayer_responses,
            (select count(*) from public.friend_shares)::int as friend_shares,
            (select count(*) from public.friend_share_hearts)::int as friend_share_hearts`,
  );
  console.log("rows left behind by the tests:", JSON.stringify(left.rows[0]));
  if (Object.values(left.rows[0]).some((count) => count !== 0)) failures += 1;

  if (model.id === "off") {
    // The preflight is read-only and must run on a migrated database as well as on a bare one.
    const preflight = await db.exec(read("tests/preflight.sql"));
    console.log(`tests/preflight.sql ran on the migrated database: ${preflight[preflight.length - 1].rows.length} rows`);

    const grants = await db.query(`
      select table_name, grantee, privilege_type,
             (select string_agg(c.column_name, ', ' order by c.column_name)
                from information_schema.column_privileges c
               where c.table_schema = 'public' and c.table_name = g.table_name and c.grantee = g.grantee
                 and c.privilege_type = g.privilege_type) as columns
        from (select distinct table_name, grantee, privilege_type from information_schema.column_privileges
               where table_schema = 'public' and grantee in ('anon', 'authenticated', 'service_role')) g
       order by table_name, grantee, privilege_type`);
    console.log("what each API role may do (SELECT, INSERT and UPDATE are listed per column; DELETE is proven by check 34):");
    for (const row of grants.rows) {
      const columns = row.columns.split(", ");
      console.log(`  ${row.table_name.padEnd(20)} ${row.grantee.padEnd(14)} ${row.privilege_type.padEnd(11)} ${columns.length > 8 ? "(all columns)" : columns.join(", ")}`);
    }
  }
  await db.close();
}

// ---- 2. a bare database: the preflight must work before anything is applied (no tables, no bucket)
if (SHARD === 1) {
  const db = await freshDatabase(MODELS[0]);
  const preflight = await db.exec(read("tests/preflight.sql"));
  console.log(`\ntests/preflight.sql ran on a bare database: ${preflight[preflight.length - 1].rows.length} rows`);
  await db.close();
}

// ---- 2b. prompt 48: a member row made before group_sharing starts with the three sharing switches off and notifications on,
// and a member who joins afterwards starts with all four on. The self-test cannot see this (its rows are made after every
// migration), so it is proven here: the migrations up to group_sharing, a member, then group_sharing (twice) and the rest.
async function membersBeforeSharing(transform = (sql) => sql) {
  const db = await freshDatabase(MODELS[0]);
  const at = migrations.indexOf(SHARING);
  for (const name of migrations.slice(0, at)) await db.exec(read(`migrations/${name}`));
  await db.exec(`
    insert into public.users_profile (id) values ('before_a'), ('before_b');
    insert into public.reading_groups (id, name, plan_id, starts_on, leader_id, invite_code)
      values ('9a000000-0000-4000-8000-0000000000b1', 'Before', 'traditional-order', current_date, 'before_a', 'TESTFFF7');
    insert into public.reading_group_members (group_id, user_id, display_name)
      values ('9a000000-0000-4000-8000-0000000000b1', 'before_a', 'A');`);
  const sharing = transform(read(`migrations/${SHARING}`));
  await db.exec(sharing);
  await db.exec(sharing);
  for (const name of migrations.slice(at + 1)) await db.exec(read(`migrations/${name}`));
  await db.exec(`insert into public.reading_group_members (group_id, user_id, display_name)
    values ('9a000000-0000-4000-8000-0000000000b1', 'before_b', 'B');`);
  const { rows } = await db.query(`select user_id, share_finished_days, share_progress, welcome_encouragement, notifications_on
    from public.reading_group_members order by user_id`);
  await db.close();
  const [before, after] = rows;
  return (
    rows.length === 2 &&
    before.share_finished_days === false &&
    before.share_progress === false &&
    before.welcome_encouragement === false &&
    before.notifications_on === true &&
    after.share_finished_days === true &&
    after.share_progress === true &&
    after.welcome_encouragement === true &&
    after.notifications_on === true
  );
}
if (SHARD === 1) {
  const right = await membersBeforeSharing();
  console.log(`a member from before group_sharing starts with sharing off and notifications on, a later one with all on: ${right ? "PASS" : "FAIL"}`);
  if (!right) failures += 1;
}

// ---- 2b (2026-12-30). The journeys made before group_days: one read with a group gets its group's start as its day one, its
// own start staying as it was; one that left its group before (a year one and no group) and one always read alone get none,
// and count from their own start. No tick and no post is renumbered. The self-test cannot see this (its rows are made after
// every migration), so it is proven here: the migrations up to group_days, the rows, then group_days (twice) and the rest.
async function journeysBeforeGroupDays(transform = (sql) => sql) {
  const db = await freshDatabase(MODELS[0]);
  const at = migrations.indexOf(GROUP_DAYS);
  for (const name of migrations.slice(0, at)) await db.exec(read(`migrations/${name}`));
  await db.exec(`
    insert into public.users_profile (id) values ('before_a'), ('before_b'), ('before_c');
    insert into public.reading_groups (id, name, plan_id, starts_on, leader_id, invite_code)
      values ('9a000000-0000-4000-8000-0000000000b2', 'Before', 'traditional-order', current_date - 11, 'before_a', 'TESTGGG8');
    insert into public.reading_group_members (group_id, user_id, display_name) values
      ('9a000000-0000-4000-8000-0000000000b2', 'before_a', 'A'), ('9a000000-0000-4000-8000-0000000000b2', 'before_b', 'B');
    insert into public.reading_journeys (id, user_id, plan_id, starts_on, group_id, year_one) values
      ('e2000000-0000-4000-8000-0000000000b1', 'before_a', 'traditional-order', current_date - 11,
       '9a000000-0000-4000-8000-0000000000b2', extract(year from current_date - 11)::integer),
      ('e2000000-0000-4000-8000-0000000000b2', 'before_b', 'traditional-order', current_date - 3,
       '9a000000-0000-4000-8000-0000000000b2', extract(year from current_date - 11)::integer);
    insert into public.reading_journeys (id, user_id, plan_id, starts_on, year_one) values
      ('e2000000-0000-4000-8000-0000000000b3', 'before_c', 'traditional-order', current_date - 5,
       extract(year from current_date)::integer - 1);
    insert into public.reading_journeys (id, user_id, plan_id, starts_on) values
      ('e2000000-0000-4000-8000-0000000000b4', 'before_c', 'balanced-1-year', current_date - 5);
    insert into public.reading_progress (journey_id, user_id, day, position)
      values ('e2000000-0000-4000-8000-0000000000b1', 'before_a', 300, 0);
    insert into public.reading_group_posts (group_id, user_id, day, body)
      values ('9a000000-0000-4000-8000-0000000000b2', 'before_a', 300, 'a post from before');`);
  const days = transform(read(`migrations/${GROUP_DAYS}`));
  await db.exec(days);
  await db.exec(days);
  for (const name of migrations.slice(at + 1)) await db.exec(read(`migrations/${name}`));
  const { rows } = await db.query(`select (day_one - current_date)::integer as day_one, (starts_on - current_date)::integer as starts_on
    from public.reading_journeys order by id`);
  const kept = await db.query(`select (select day from public.reading_progress) as tick, (select day from public.reading_group_posts) as post`);
  await db.close();
  const journeys = rows.map((row) => `${row.day_one}/${row.starts_on}`).join(" ");
  return journeys === "-11/-11 -11/-3 null/-5 null/-5" && kept.rows[0].tick === 300 && kept.rows[0].post === 300;
}
if (SHARD === 1) {
  const right = await journeysBeforeGroupDays();
  console.log(`a journey from before group_days gets its group's start as its day one, one outside a group gets none, and nothing is renumbered: ${right ? "PASS" : "FAIL"}`);
  if (!right) failures += 1;
}

// ---- 2c. prompt 50b: the reports already kept when report_actions runs. The schema before it allowed what the new keys
// refuse (the same reporter and post twice; an answered report about a group and an open one after it) and a report marked
// answered (a time and no word). The migration must take them all: every report answered 'noted', an answered one keeping its
// time, the earliest kept per reporter and target, nothing hidden and nobody struck, and report_in_group knowing them.
async function reportsBeforeActions(transform = (sql) => sql) {
  const db = await freshDatabase(MODELS[0]);
  try {
    const at = migrations.indexOf(REPORTS);
    for (const name of migrations.slice(0, at)) await db.exec(read(`migrations/${name}`));
    const G = "9a000000-0000-4000-8000-0000000000c1";
    const P = "9b000000-0000-4000-8000-0000000000c1";
    const R = (n) => `9c000000-0000-4000-8000-0000000000c${n}`;
    await db.exec(`
      insert into public.users_profile (id, created_at) values
        ('before_a', now() - interval '30 days'), ('before_b', now() - interval '30 days'), ('before_c', now() - interval '30 days');
      insert into public.reading_groups (id, name, plan_id, starts_on, leader_id, invite_code)
        values ('${G}', 'Before', 'traditional-order', current_date, 'before_a', 'TESTGGG8');
      insert into public.reading_group_members (group_id, user_id, display_name)
        values ('${G}', 'before_a', 'A'), ('${G}', 'before_b', 'B'), ('${G}', 'before_c', 'C');
      insert into public.reading_group_posts (id, group_id, user_id, day, body) values ('${P}', '${G}', 'before_b', 1, 'a post');
      insert into public.reading_group_reports (id, reporter_id, group_id, post_id, reported_user_id, reason, created_at, resolved_at) values
        ('${R(1)}', 'before_c', '${G}', '${P}', null, 'unkind', now() - interval '3 days', now() - interval '2 days'),
        ('${R(2)}', 'before_c', '${G}', '${P}', null, 'spam', now() - interval '1 day', null),
        ('${R(3)}', 'before_a', '${G}', null, 'before_b', 'worried', now() - interval '2 days', null),
        ('${R(4)}', 'before_c', '${G}', null, null, 'spam', now() - interval '5 days', now() - interval '4 days'),
        ('${R(5)}', 'before_c', '${G}', null, null, 'unkind', now() - interval '1 day', null);`);
    const actions = transform(read(`migrations/${REPORTS}`));
    await db.exec(actions);
    await db.exec(actions);
    for (const name of migrations.slice(at + 1)) await db.exec(read(`migrations/${name}`));
    const { rows } = await db.query(`select id, resolution, resolved_at < now() - interval '1 day' as kept_its_time
      from public.reading_group_reports order by id`);
    const kept = rows.map((row) => `${row.id.slice(-1)}:${row.resolution}:${row.kept_its_time}`).join(" ");
    const untouched = await db.query(`select
      (select count(*) from public.reading_group_posts where hidden_at is not null)::int as hidden,
      (select count(*) from public.users_profile where groups_upheld_at is not null or groups_barred_at is not null)::int as struck,
      (select count(*) from public.reading_group_members where left_at is not null)::int as gone`);
    const again = await db.query(`select public.report_in_group('before_c', '${G}', '${P}', null, 'inappropriate') as post,
      public.report_in_group('before_c', '${G}', null, null, 'inappropriate') as about_group,
      public.report_in_group('before_a', '${G}', null, 'before_b', 'unkind') as member`);
    const { hidden, struck, gone } = untouched.rows[0];
    const { post, about_group, member } = again.rows[0];
    return (
      kept === "1:noted:true 3:noted:false 4:noted:true" &&
      hidden === 0 && struck === 0 && gone === 0 &&
      post === "already" && about_group === "already" && member === "already"
    );
  } catch {
    return false;
  } finally {
    await db.close();
  }
}
if (SHARD === 1) {
  const right = await reportsBeforeActions();
  console.log(`reports from before report_actions are answered 'noted', an answered one keeps its time, the earliest is kept per reporter and target, and nothing is acted on: ${right ? "PASS" : "FAIL"}`);
  if (!right) failures += 1;
}

// ---- 2d. prompt 50b: supabase/moderation.sql, the appeals tool, run statement by statement on a test database with its <...>
// filled. Each undo must hold (the reports behind it count no more: the next report is the first that counts), lifting a bar
// must reopen the groups the bar closed and only those (never a group whose reports removed the person in the bar's own
// transaction, where both removals carry the same time), and the by-hand statements and the list must run.
function moderationStatements(text) {
  const statements = new Map();
  for (const block of text.replace(/\r\n/g, "\n").split(/\n\s*\n/)) {
    const lines = block.split("\n");
    const head = lines[0].match(/^-- (\d+)\. /);
    if (!head) continue;
    const sql = lines.filter((line) => !line.startsWith("--")).join("\n").trim();
    if (sql) statements.set(Number(head[1]), sql);
  }
  return statements;
}
const APPEALS_EXPECTED = [
  "noted", "post_removed", "noted", "already", "true",
  "noted", "member_removed", "open", "noted",
  "noted", "leader_struck", "noted", "true",
  "noted", "noted", "group_delisted", "ok", "noted",
  "noted", "post_removed", "true,2", "false,0",
  "noted", "member_removed", "true,2", "false,1",
  "2,true,0", "4:true",
  // Prompt 55: closed to new friends by two reports, opened again (12); the next report is the first that counts, and the list (11).
  "noted", "closed", "true,2", "false,0", "noted", "1:true",
  // Prompt 56: a request two reports took away is shown again (13), to its writer and to a friend who did not report it; the next report
  // is the first that counts; and the list says what it said.
  "noted", "removed", "0,0", "1,1,0", "noted", "1,1,1", "Please pray for my interview.",
].join(" ");
async function appealsTool(transform = (text) => text) {
  const db = await freshDatabase(MODELS[0]);
  try {
    await applyMigrations(db);
    const statements = moderationStatements(transform(read("moderation.sql")));
    if (statements.size !== 13) return false;
    const G1 = "9a000000-0000-4000-8000-0000000000d1";
    const G2 = "9a000000-0000-4000-8000-0000000000d2";
    const P1 = "9b000000-0000-4000-8000-0000000000d1";
    const P2 = "9b000000-0000-4000-8000-0000000000d2";
    const run = (n, ids = {}) => {
      let sql = statements.get(n);
      for (const [name, value] of Object.entries(ids)) sql = sql.split(`'<${name} id>'`).join(`'${value}'`);
      if (/'<[a-z ]+>'/.test(sql)) throw new Error(`statement ${n} still holds a placeholder`);
      return db.query(sql);
    };
    const word = async (user, group, post, reported, reason) =>
      (await db.query("select public.report_in_group($1, $2, $3, $4, $5) as w", [user, group, post, reported, reason])).rows[0].w;
    const value = async (sql) => String(Object.values((await db.query(sql)).rows[0])[0]);
    await db.exec(`
      insert into public.users_profile (id, created_at)
        select 'ap_' || x, now() - interval '30 days' from unnest(array['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']) x;
      update public.users_profile set groups_upheld_at = now() - interval '1 day', groups_upheld_group = '${G1}'
       where id = 'ap_h';
      insert into public.reading_groups (id, name, plan_id, starts_on, leader_id, invite_code, visibility, join_rule, description) values
        ('${G1}', 'Appeals one', 'traditional-order', current_date, 'ap_a', 'TESTHHH9', 'discoverable', 'request', 'About'),
        ('${G2}', 'Appeals two', 'traditional-order', current_date, 'ap_e', 'TESTJJJ2', 'private', 'invite', null);
      insert into public.reading_group_members (group_id, user_id, display_name) values
        ('${G1}', 'ap_a', 'A'), ('${G1}', 'ap_b', 'B'), ('${G1}', 'ap_c', 'C'), ('${G1}', 'ap_d', 'D'),
        ('${G1}', 'ap_h', 'H'), ('${G2}', 'ap_e', 'E'), ('${G2}', 'ap_b', 'B'), ('${G2}', 'ap_h', 'H');
      insert into public.reading_group_posts (id, group_id, user_id, day, body) values
        ('${P1}', '${G1}', 'ap_b', 1, 'a post by b'), ('${P2}', '${G2}', 'ap_b', 1, 'another by b');`);
    const seen = [];
    // A post: hidden by two, shown again (2); the next report is the first that counts, and a reporter is still "already".
    seen.push(await word("ap_c", G1, P1, null, "unkind"), await word("ap_d", G1, P1, null, "spam"));
    await run(2, { post: P1 });
    seen.push(await word("ap_a", G1, P1, null, "spam"), await word("ap_c", G1, P1, null, "spam"));
    seen.push(await value(`select hidden_at is null from public.reading_group_posts where id = '${P1}'`));
    // A member: removed by two, let back (3); the door is open, and once back in, the next report is the first that counts.
    seen.push(await word("ap_c", G1, null, "ap_b", "unkind"), await word("ap_d", G1, null, "ap_b", "unkind"));
    await run(3, { group: G1, user: "ap_b" });
    seen.push(await value(`select public.reading_group_door('ap_b', '${G1}')`));
    await db.exec(`update public.reading_group_members set left_at = null where group_id = '${G1}' and user_id = 'ap_b'`);
    seen.push(await word("ap_a", G1, null, "ap_b", "unkind"));
    // A leader: struck by two, the reports cleared (4) and the strike lifted (6); the next report is the first that counts.
    seen.push(await word("ap_c", G1, null, "ap_a", "unkind"), await word("ap_d", G1, null, "ap_a", "spam"));
    await run(4, { group: G1, user: "ap_a" });
    await run(6, { user: "ap_a" });
    seen.push(await word("ap_b", G1, null, "ap_a", "unkind"));
    seen.push(await value(`select groups_upheld_at is null from public.users_profile where id = 'ap_a'`));
    // A group: delisted by three, found again (5) with the leader's strike lifted (6) and listed again by its leader; the
    // next report is the first that counts.
    seen.push(await word("ap_c", G1, null, null, "spam"), await word("ap_d", G1, null, null, "spam"));
    seen.push(await word("ap_f", G1, null, null, "unkind"));
    await run(5, { group: G1 });
    await run(6, { user: "ap_a" });
    seen.push(await value(`select public.set_reading_group_listing('ap_a', '${G1}', 'discoverable', 'request', 'About')`));
    seen.push(await word("ap_g", G1, null, null, "spam"));
    // A bar: b's strike from group one and b's post removed in group two by two new voices (e and i reported nothing in group
    // one) bar b from both groups; lifting the bar (7) reopens both.
    seen.push(await word("ap_e", G2, P2, null, "unkind"), await word("ap_i", G2, P2, null, "unkind"));
    const barState = (user) => `select (groups_barred_at is not null)::text || ',' || (select count(*)
      from public.reading_group_members where user_id = '${user}' and removed_at is not null)::text
      from public.users_profile where id = '${user}'`;
    seen.push(await value(barState("ap_b")));
    await run(7, { user: "ap_b" });
    seen.push(await value(barState("ap_b")));
    // A removal by reports in the bar's own transaction: h, struck in group one, is removed from group two by two reports
    // and barred at once, so both removals carry the bar's time. Lifting the bar (7) reopens group one (the bar's) and keeps
    // group two closed (its reports still stand; 3 would let h back).
    seen.push(await word("ap_e", G2, null, "ap_h", "unkind"), await word("ap_i", G2, null, "ap_h", "spam"));
    seen.push(await value(barState("ap_h")));
    await run(7, { user: "ap_h" });
    seen.push(await value(barState("ap_h")));
    // By hand: d removed from group one (8), c barred (9), group two closed (10).
    await run(8, { user: "ap_d", group: G1 });
    await run(9, { user: "ap_c" });
    await run(10, { group: G2 });
    seen.push(await value(`select (select count(*) from public.reading_group_members where group_id = '${G1}' and removed_at is not null)::text
      || ',' || (select (groups_barred_at is not null)::text from public.users_profile where id = 'ap_c')
      || ',' || (select count(*) from public.reading_groups where id = '${G2}')::text`));
    // The list: group one's four actions, each undone (group two's went with it).
    const list = await run(1);
    seen.push(`${list.rows.length}:${list.rows.every((row) => row.undone_at !== null)}`);
    // Friends: j is closed to new friends by k and l and may add them again (12); m's report is then the first that counts.
    await db.exec(`
      insert into public.users_profile (id, created_at)
        select 'ap_' || x, now() - interval '30 days' from unnest(array['j', 'k', 'l', 'm']) x;
      insert into public.friend_profiles (user_id, display_name, code) values
        ('ap_j', 'J', 'TESTJJJ3'), ('ap_k', 'K', 'TESTKKK4'), ('ap_l', 'Lou', 'TESTMMM5'), ('ap_m', 'M', 'TESTNNN6');
      insert into public.friendships (user_low, user_high, asked_by) values
        ('ap_j', 'ap_k', 'ap_k'), ('ap_j', 'ap_l', 'ap_l'), ('ap_j', 'ap_m', 'ap_m');`);
    const about = (reporter) => value(`select public.report_friend('${reporter}', 'ap_j', 'unkind')`);
    const closed = `select (friends_closed_at is not null)::text || ',' || (select count(*) from public.friend_reports
      where reported_user_id = 'ap_j' and overturned_at is null)::text from public.users_profile where id = 'ap_j'`;
    seen.push(await about("ap_k"), await about("ap_l"), await value(closed));
    await run(12, { user: "ap_j" });
    seen.push(await value(closed), await about("ap_m"));
    const amongFriends = await run(11);
    seen.push(`${amongFriends.rows.length}:${amongFriends.rows.every((row) => row.undone_at !== null && row.reported_name === "J")}`);
    // A prayer request of k's, shared with l, m and j: l and m report it, it is shown again, and then j's report is the first that counts.
    const R1 = "9d000000-0000-4000-8000-0000000000d1";
    await db.exec(`
      insert into public.friendships (user_low, user_high, asked_by) values
        ('ap_k', 'ap_l', 'ap_k'), ('ap_k', 'ap_m', 'ap_k'), ('ap_j', 'ap_k', 'ap_k');
      select public.share_prayer_request('ap_k', '${R1}', 'Please pray for my interview.', null);`);
    const aboutRequest = (reporter) => value(`select public.report_prayer_request('${reporter}', '${R1}', 'unkind')`);
    const sees = (user, list) => `(select jsonb_array_length(public.friend_prayers('${user}') -> '${list}'))`;
    seen.push(await aboutRequest("ap_l"), await aboutRequest("ap_m"), await value(`select concat_ws(',', ${sees("ap_k", "mine")}, ${sees("ap_j", "asked")})`));
    await run(13, { request: R1 });
    seen.push(await value(`select concat_ws(',', ${sees("ap_k", "mine")}, ${sees("ap_j", "asked")}, ${sees("ap_l", "asked")})`), await aboutRequest("ap_j"));
    seen.push(await value(`select concat_ws(',', ${sees("ap_k", "mine")}, count(*) filter (where overturned_at is null), count(*) filter (where resolution = 'removed'))
      from public.friend_reports where request_id = '${R1}'`));
    const withRequests = await run(11);
    seen.push(withRequests.rows.find((row) => row.request_id === R1 && row.resolution === "removed" && row.undone_at !== null)?.request_words ?? "none");
    return seen.join(" ") === APPEALS_EXPECTED ? true : seen.join(" ");
  } catch (error) {
    return `raised: ${String(error.message).split("\n")[0].slice(0, 120)}`;
  } finally {
    await db.close();
  }
}
if (SHARD === 1) {
  const right = await appealsTool();
  console.log(`supabase/moderation.sql: every undo holds, lifting a bar reopens only the groups it closed, the by-hand statements and the list run: ${right === true ? "PASS" : `FAIL (${right})`}`);
  if (right !== true) failures += 1;
}

// ---- 3. deliberately broken variants: each must make the checks it should fail
if (process.argv.includes("--negative")) {
  const dropLine = (text) => (sql) => sql.replace(text, "");
  const variants = [
    ["no service_role grants", "off", dropLine(/grant select, insert, update, delete\s+on public\.users_profile, public\.journal_entries, public\.daily_affirmations to service_role;/), [34, 35]],
    ["table-wide UPDATE for authenticated on journal_entries", "off", (sql) => sql + "\ngrant update on public.journal_entries to authenticated;", [15]],
    ["row level security off on daily_affirmations", "off", (sql) => sql + "\nalter table public.daily_affirmations disable row level security;", [23, 26]],
    ["storage insert policy lets anyone upload anywhere", "off", (sql) => sql.replace(/with check \(\s*bucket_id = 'journal_media'\s*and \(storage\.foldername\(name\)\)\[1\] = \(select public\.requesting_user_id\(\)\)\s*and \(storage\.foldername\(name\)\)\[2\] = 'raw'\s*and array_length\(storage\.foldername\(name\), 1\) = 2\s*\)/, "with check (true)"), [38, 39]],
    ["a delete policy for the app on storage (masked by the hosted guard)", "off", (sql) => sql + "\ncreate policy journal_media_delete_own on storage.objects for delete to authenticated using (bucket_id = 'journal_media' and (storage.foldername(name))[1] = (select public.requesting_user_id()));", [41]],
    ["the app may insert entries", "off", (sql) => sql + "\ngrant insert on public.journal_entries to authenticated;\ncreate policy journal_entries_insert_any on public.journal_entries for insert to authenticated with check (true);", [13]],
    ["the bucket is public", "off", (sql) => sql.replace("values ('journal_media', 'journal_media', false,", "values ('journal_media', 'journal_media', true,").replace("      public = false,", "      public = true,"), [36]],
    // 2026-11-09: the eleventh migration drops the v1 constraint and makes a partial unique index in its place, so the break is now
    // that index missing (the v1 constraint stripped alone would be repaired by it).
    ["no unique (entry_id, time_slot) once the slot is nullable", "off", (sql) => sql.replace(/create unique index if not exists daily_affirmations_entry_slot_key\s+on public\.daily_affirmations \(entry_id, time_slot\)\s+where time_slot is not null;/, ""), [29, 73], MORE],
    ["no composite owner key on affirmations", "off", (sql) => sql.replace(/constraint daily_affirmations_entry_user_fkey foreign key \(entry_id, user_id\)\s*references public\.journal_entries \(id, user_id\) on delete cascade/, "constraint daily_affirmations_entry_fkey foreign key (entry_id) references public.journal_entries (id) on delete cascade"), [28]],
    ["the app may change the plan again", "off", (sql) => sql + "\ngrant update (subscription_tier) on public.users_profile to authenticated;", [3, 35]],
    ["no rule that an answered prayer has its date", "off", (sql) => sql.replace("answered_fields_match check (is_answered = (answered_at is not null))", "answered_fields_match check (true)"), [43]],
    ["no limit on the gratitude note", "off", (sql) => sql.replace("answered_note_length check (answered_notes is null or char_length(answered_notes) <= 1000)", "answered_note_length check (true)"), [43]],
    ["verified scripture without its text", "off", (sql) => sql.replace("check (not scripture_verified or (scripture_reference is not null and scripture_text is not null))", "check (true)"), [45]],
    ["the bucket does not take WAV (the migration adds another type instead)", "off", (sql) => sql.replaceAll("'audio/wav'", "'audio/flac'"), [46], WAV],
    ["ON: the new tables keep anon's default grants", "on", dropLine("revoke all on public.users_profile, public.journal_entries, public.daily_affirmations from anon;"), [33]],
    // An insert stays refused by row level security (no insert policy), so check 13 still passes: the grants are the
    // first lock and the policies the second, and the checks insist on both.
    ["ON: the new tables keep authenticated's default grants", "on", dropLine("revoke all on public.journal_entries, public.daily_affirmations from authenticated;"), [15, 17, 25, 27]],
    // The record of deleted devotionals (step 29b, its own migration).
    ["the app may read the record (grant and policy)", "off", (sql) => sql + "\ngrant select on public.deleted_devotionals to authenticated;\ncreate policy deleted_devotionals_read_all on public.deleted_devotionals for select to authenticated using (true);", [47, 50], DELETED],
    ["ON: the record keeps the API roles' default grants", "on", dropLine("revoke all on public.deleted_devotionals from anon, authenticated;"), [47], DELETED],
    ["row level security off on the record", "off", (sql) => sql.replace("enable row level security", "disable row level security"), [50], DELETED],
    ["no primary key on the record's entry_id", "off", (sql) => sql.replace("uuid        primary key,", "uuid        not null,"), [48], DELETED],
    ["the record is tied to the reflection (it would vanish with it)", "off", (sql) => sql + "\nalter table public.deleted_devotionals add constraint deleted_devotionals_entry_fkey foreign key (entry_id) references public.journal_entries (id) on delete cascade;", [48, 49], DELETED],
    ["the record does not follow the account", "off", (sql) => sql.replace("references public.users_profile (id) on delete cascade", "references public.users_profile (id)"), [49], DELETED],
    // The subscription columns (step 30, their own migration). A column-level REVOKE is ignored while a table-wide GRANT
    // exists, so the server's grant is taken away table-wide (checks 34 and 35 fail with it).
    ["the app may write when its plan ends", "off", (sql) => sql + "\ngrant update (subscription_expires_at) on public.users_profile to authenticated;", [51], SUBSCRIPTION],
    ["the app may write when its plan was last checked", "off", (sql) => sql + "\ngrant update (subscription_synced_at) on public.users_profile to authenticated;", [52], SUBSCRIPTION],
    ["the server may not write the plan's columns", "off", (sql) => sql + "\nrevoke update on public.users_profile from service_role;", [53], SUBSCRIPTION],
    // The exports bucket (step 31, its own migration): only the server reads and writes it, and people get signed links.
    ["the exports bucket is public", "off", (sql) => sql.replace("values ('exports', 'exports', false,", "values ('exports', 'exports', true,").replace("      public = false,", "      public = true,"), [54], EXPORTS],
    ["the app may read and list the exports bucket", "off", (sql) => sql + "\ncreate policy exports_select_own on storage.objects for select to authenticated using (bucket_id = 'exports' and (storage.foldername(name))[1] = (select public.requesting_user_id()));", [55], EXPORTS],
    ["the app may upload into the exports bucket", "off", (sql) => sql + "\ncreate policy exports_insert_own on storage.objects for insert to authenticated with check (bucket_id = 'exports' and (storage.foldername(name))[1] = (select public.requesting_user_id()));", [55], EXPORTS],
    ["visitors may read the exports bucket", "off", (sql) => sql + "\ncreate policy exports_select_anyone on storage.objects for select to anon using (bucket_id = 'exports');", [56], EXPORTS],
    // Realtime messages and the run of reflection days (step 33, its own migration).
    ["the entry trigger without its own net for a failed send", "off", (sql) => sql.replace(/ {2}begin\s+(perform realtime\.send\(\s+payload => jsonb_build_object\(\s+'id', r\.id[\s\S]*?private => true\);)\s+exception when others then\s+--[^\n]*\n\s+raise warning 'broadcast_entry_change: not sent';\s+end;/, "  $1"), [59], REALTIME],
    ["a broadcast function runs as the caller", "off", (sql) => sql.replace("security definer", "security invoker"), [58], REALTIME],
    ["a broadcast function without its empty search path", "off", (sql) => sql.replace(/(function public\.broadcast_affirmations_change\(\)\s+returns trigger\s+language plpgsql\s+security definer\s+)set search_path = ''\s+/, "$1"), [58], REALTIME],
    ["the app may call a broadcast function", "off", (sql) => sql + "\ngrant execute on function public.broadcast_entry_change() to authenticated;", [58], REALTIME],
    ["the entry message carries the transcript", "off", (sql) => sql.replace("'updated_at', r.updated_at)", "'updated_at', r.updated_at, 'transcript', r.transcript)"), [60], REALTIME],
    ["the entry message goes to a shared topic", "off", (sql) => sql.replace("topic => 'user:' || r.user_id,", "topic => 'entries',"), [60], REALTIME],
    ["the entry message is public", "off", (sql) => sql.replace(/(event => 'entry_changed',\s+topic => 'user:' \|\| r\.user_id,\s+)private => true/, "$1private => false"), [60], REALTIME],
    ["the affirmations message carries the headline", "off", (sql) => sql.replace("jsonb_build_object('id', new.id, 'entry_id', new.entry_id)", "jsonb_build_object('id', new.id, 'entry_id', new.entry_id, 'headline', new.headline)"), [61], REALTIME],
    ["anyone signed in may join any topic", "off", (sql) => sql.replace(/using \(\s+\(select realtime\.topic\(\)\) = 'user:' \|\| \(select public\.requesting_user_id\(\)\)\s+and realtime\.messages\.extension = 'broadcast'\s+\);/, "using (true);"), [62], REALTIME],
    ["the app may send on its own topic", "off", (sql) => sql + "\ncreate policy user_broadcast_insert_own on realtime.messages for insert to authenticated with check ((select realtime.topic()) = 'user:' || (select public.requesting_user_id()));", [63], REALTIME],
    ["the entry trigger misses deletes", "off", (sql) => sql.replace("after insert or update or delete on public.journal_entries", "after insert or update on public.journal_entries"), [57, 60], REALTIME],
    // The validation line (step 36, its own migration).
    ["a validation line of any length", "off", dropLine(/alter table public\.journal_entries add constraint validation_line_length\s+check \(validation_line is null or char_length\(validation_line\) <= 240\);/), [65], VALIDATION],
    ["the app may write the validation line", "off", (sql) => sql + "\ngrant update (validation_line) on public.journal_entries to authenticated;", [66], VALIDATION],
    // Heavy moments (2026-11-08, their own migration): each rule that kept a crisis entry empty, left in place, and the run of
    // reflection days, which this migration defines last (so the variants of step 33's function are made here).
    ["the crisis check stays (a heavy moment cannot hold its reflection)", "off", dropLine("alter table public.journal_entries drop constraint if exists journal_entries_crisis_check;"), [21, 67], HEAVY],
    ["a heavy moment is never a prayer (crisis_not_prayer stays)", "off", dropLine("alter table public.journal_entries drop constraint if exists crisis_not_prayer;"), [44, 67], HEAVY],
    ["a heavy moment has no first line (validation_line_crisis stays)", "off", dropLine("alter table public.journal_entries drop constraint if exists validation_line_crisis;"), [65, 67], HEAVY],
    ["a heavy moment gets no affirmations (the old trigger stays)", "off", (sql) => sql.replace("drop trigger if exists daily_affirmations_no_crisis on public.daily_affirmations;", "").replace("drop function if exists public.reject_affirmation_for_crisis_entry();", ""), [31, 67], HEAVY],
    // The run of days is made again by prompt 44's migration (it counts a saved entry's day too), so these four variants break
    // that copy of the function: broken in the heavy-moments migration alone, they would be written over and never caught.
    ["the run skips heavy moments", "off", (sql) => sql.replace("and e.devotional_script is not null", "and not e.is_crisis"), [64], ENTRY],
    ["the run counts entries with no devotional", "off", (sql) => sql.replace(/\s+and e\.devotional_script is not null/, ""), [64], ENTRY],
    ["the run counts every day with a reflection", "off", (sql) => sql.replace("(select count(*)::int from ranked where local_day = start_day - (n - 1))", "(select count(*)::int from days)"), [64], ENTRY],
    ["visitors may ask for the run of reflection days", "off", (sql) => sql + "\ngrant execute on function public.reflection_streak_days(text) to anon;", [64], ENTRY],
    // Affirmation verses (step 37, its own migration).
    ["a verse with no reference, or a reference with no words", "off", dropLine(/alter table public\.daily_affirmations add constraint affirmation_verse_pair\s+check \(\(verse_reference is null\) = \(verse_text is null\)\);/), [68], VERSES],
    ["a verse of any length", "off", (sql) => sql.replace("char_length(verse_text) between 1 and 200", "true").replace("char_length(verse_reference) between 1 and 60", "true"), [68], VERSES],
    ["the app may write an affirmation's verse", "off", (sql) => sql + "\ngrant update (verse_reference, verse_text) on public.daily_affirmations to authenticated;", [69], VERSES],
    // More affirmations (2026-11-09, its own migration). Without the trigger the fixtures (no position, a not-null column) cannot be
    // made and the self-test itself raises, which the runner counts as caught.
    ["no trigger fills a missing position", "off", (sql) => sql.replace(/create trigger daily_affirmations_position\s+before insert on public\.daily_affirmations\s+for each row execute function public\.set_affirmation_position\(\);/, ""), [29, 31, 67, 70], MORE],
    ["a position of any number", "off", (sql) => sql.replace("check (position between 1 and 10)", "check (position is not null)"), [70], MORE],
    ["two affirmations may share a position", "off", dropLine(/alter table public\.daily_affirmations add constraint daily_affirmations_entry_position_key unique \(entry_id, position\);/), [70], MORE],
    ["the slot column stays required (no affirmation without a slot)", "off", dropLine("alter table public.daily_affirmations alter column time_slot drop not null;"), [29, 70, 71], MORE],
    ["the app may move a slot", "off", (sql) => sql + "\ngrant execute on function public.feature_affirmation(uuid, uuid, text) to authenticated;", [72], MORE],
    // Scholar conversations (step 38, its own migration).
    ["row level security off on Scholar conversations", "off", (sql) => sql + "\nalter table public.scholar_conversations disable row level security;", [74, 75], SCHOLAR],
    ["row level security off on Scholar messages", "off", (sql) => sql + "\nalter table public.scholar_messages disable row level security;", [74, 75], SCHOLAR],
    ["a select policy for everyone on Scholar messages", "off", (sql) => sql + "\ncreate policy scholar_messages_select_any on public.scholar_messages for select to authenticated using (true);", [75], SCHOLAR],
    ["the app may insert a Scholar message", "off", (sql) => sql + "\ngrant insert on public.scholar_messages to authenticated;\ncreate policy scholar_messages_insert_any on public.scholar_messages for insert to authenticated with check (true);", [76], SCHOLAR],
    ["the app may update a Scholar conversation", "off", (sql) => sql + "\ngrant update on public.scholar_conversations to authenticated;\ncreate policy scholar_conversations_update_own on public.scholar_conversations for update to authenticated using (user_id = (select public.requesting_user_id()));", [76], SCHOLAR],
    ["the delete policy covers anyone's Scholar conversation", "off", (sql) => sql.replace(/(create policy scholar_conversations_delete_own on public\.scholar_conversations\s+for delete to authenticated\s+)using \(user_id = \(select public\.requesting_user_id\(\)\)\);/, "$1using (true);"), [77], SCHOLAR],
    ["no unique Scholar conversation per reflection", "off", (sql) => sql.replace(/create unique index if not exists scholar_conversations_user_entry_key\s+on public\.scholar_conversations \(user_id, entry_id\)\s+where entry_id is not null;/, ""), [78], SCHOLAR],
    ["a Scholar question may have two answers (reply_to not unique)", "off", (sql) => sql.replace(/create unique index if not exists scholar_messages_reply_to_key\s+on public\.scholar_messages \(reply_to\)\s+where reply_to is not null;/, ""), [79], SCHOLAR],
    ["no cascade from the reflection to its Scholar conversation", "off", (sql) => sql.replace("references public.journal_entries (id, user_id) on delete cascade", "references public.journal_entries (id, user_id)"), [81], SCHOLAR],
    ["no cascade from the profile to Scholar usage", "off", (sql) => sql.replace("user_id  text    not null references public.users_profile (id) on delete cascade,", "user_id  text    not null references public.users_profile (id),"), [82], SCHOLAR],
    ["the app may read Scholar usage", "off", (sql) => sql + "\ngrant select on public.scholar_usage to authenticated;\ncreate policy scholar_usage_select_any on public.scholar_usage for select to authenticated using (true);", [83], SCHOLAR],
    ["the app may run a Scholar counter", "off", (sql) => sql + "\ngrant execute on function public.bump_scholar_usage(text, date, integer, integer) to authenticated;", [85], SCHOLAR],
    // Help lines and Scholar's closing time (2026-11-11, its own migration).
    ["a help line of any word", "off", (sql) => sql.replace("help_line in ('crisis', 'abuse', 'harm_others', 'emergency')", "true"), [86], HELP],
    ["a help line on an entry that is not a heavy moment", "off", dropLine(/alter table public\.journal_entries add constraint help_line_crisis\s+check \(help_line is null or is_crisis\);/), [86, 88], HELP],
    ["the app may write a help line", "off", (sql) => sql + "\ngrant update (help_line) on public.journal_entries to authenticated;", [87], HELP],
    ["the app may reopen Scholar (write its closing time)", "off", (sql) => sql + "\ngrant update (scholar_closed_at) on public.users_profile to authenticated;", [87], HELP],
    ["Scholar's closing time is required", "off", (sql) => sql.replace("add column if not exists scholar_closed_at timestamptz;", "add column if not exists scholar_closed_at timestamptz not null default now();"), [88], HELP],
    // The record of live talks (step 39, its own migration).
    ["the app may read the record of talks (grant and policy)", "off", (sql) => sql + "\ngrant select on public.scholar_voice_sessions to authenticated;\ncreate policy scholar_voice_sessions_read_all on public.scholar_voice_sessions for select to authenticated using (true);", [90], VOICE],
    ["row level security off on the record of talks", "off", (sql) => sql.replace("enable row level security", "disable row level security"), [90], VOICE],
    ["the record of talks does not follow the account", "off", (sql) => sql.replace("references public.users_profile (id) on delete cascade", "references public.users_profile (id)"), [91], VOICE],
    ["a talk's record is tied to its conversation (deleting one gives time back)", "off", (sql) => sql + "\nalter table public.scholar_voice_sessions add constraint scholar_voice_sessions_conversation_fkey foreign key (conversation_id) references public.scholar_conversations (id) on delete cascade;", [92], VOICE],
    ["ON: the record of talks keeps the API roles' default grants", "on", dropLine("revoke all on public.scholar_voice_sessions from anon, authenticated;"), [90], VOICE],
    // Scholar's credits (2026-11-18, its own migration).
    ["a spend of no credits is accepted", "off", (sql) => sql.replace("or p_cost < 1 or p_allowance < 1 or p_window_seconds < 60", "or p_allowance < 1 or p_window_seconds < 60"), [93], CREDITS],
    ["credits may go below zero", "off", dropLine("  constraint scholar_credits_used check (used >= 0),"), [93], CREDITS],
    ["an ended window keeps counting", "off", (sql) => sql.replace("set used = case when c.renews_at <= now() then excluded.used else c.used + excluded.used end,", "set used = c.used + excluded.used,"), [94], CREDITS],
    ["a running window is pushed back by every spend", "off", (sql) => sql.replace("renews_at = case when c.renews_at <= now() then excluded.renews_at else c.renews_at end,", "renews_at = excluded.renews_at,"), [94], CREDITS],
    ["the app may read everyone's credits", "off", (sql) => sql.replace("using (user_id = (select public.requesting_user_id()));", "using (true);"), [95], CREDITS],
    ["the app may write its credits", "off", (sql) => sql + "\ngrant insert, update on public.scholar_credits to authenticated;\ncreate policy scholar_credits_write_own on public.scholar_credits for all to authenticated using (true) with check (true);", [95], CREDITS],
    ["the app may spend credits", "off", (sql) => sql + "\ngrant execute on function public.spend_scholar_credits(text, integer, integer, integer) to authenticated;", [93], CREDITS],
    ["row level security off on the credits", "off", (sql) => sql.replace("enable row level security", "disable row level security"), [95], CREDITS],
    ["the credits do not follow the account", "off", (sql) => sql.replace("references public.users_profile (id) on delete cascade", "references public.users_profile (id)"), [96], CREDITS],
    ["ON: the credits keep the API roles' default grants", "on", dropLine("revoke all on public.scholar_credits from anon, authenticated;"), [95], CREDITS],
    // The free conversation (2026-11-20, its own migration).
    ["a free message with no conversation is accepted", "off", (sql) => sql.replace("  if p_user is null or p_conversation is null then\n    raise exception 'user and conversation are required' using errcode = '22023';\n  end if;\n  insert into public.scholar_free_use as f", "  insert into public.scholar_free_use as f"), [97], FREE],
    ["free messages may go below zero", "off", dropLine(",\n  constraint scholar_free_use_messages check (messages >= 0)"), [97], FREE],
    ["a message in another conversation is counted too", "off", (sql) => sql.replace("    where f.conversation_id = excluded.conversation_id;", "    ;"), [98], FREE],
    ["a message in another conversation takes the free one over", "off", (sql) => sql.replace("    set messages = f.messages + 1,\n        updated_at = now()\n    where f.conversation_id = excluded.conversation_id;", "    set conversation_id = excluded.conversation_id, messages = f.messages + 1, updated_at = now();"), [98], FREE],
    ["a talk takes the free conversation over", "off", (sql) => sql.replace("  on conflict (user_id) do nothing;", "  on conflict (user_id) do update set conversation_id = excluded.conversation_id, messages = 0;"), [98], FREE],
    ["the app may read everyone's free conversation", "off", (sql) => sql.replace("using (user_id = (select public.requesting_user_id()));", "using (true);"), [99], FREE],
    ["the app may write its free conversation", "off", (sql) => sql + "\ngrant insert, update, delete on public.scholar_free_use to authenticated;\ncreate policy scholar_free_use_write_own on public.scholar_free_use for all to authenticated using (true) with check (true);", [99], FREE],
    ["the app may use a free message", "off", (sql) => sql + "\ngrant execute on function public.use_scholar_free_message(text, uuid) to authenticated;", [97], FREE],
    ["the app may claim the free conversation", "off", (sql) => sql + "\ngrant execute on function public.claim_scholar_free_conversation(text, uuid) to authenticated;", [97], FREE],
    ["row level security off on the free conversation", "off", (sql) => sql.replace("enable row level security", "disable row level security"), [99], FREE],
    ["the free conversation does not follow the account", "off", (sql) => sql.replace("references public.users_profile (id) on delete cascade", "references public.users_profile (id)"), [100], FREE],
    ["deleting the free conversation gives it back", "off", (sql) => sql.replace("  conversation_id uuid        not null,", "  conversation_id uuid        not null references public.scholar_conversations (id) on delete cascade,"), [100], FREE],
    ["ON: the free conversation keeps the API roles' default grants", "on", dropLine("revoke all on public.scholar_free_use from anon, authenticated;"), [99], FREE],
    // A prayer of the person's own (prompt 42, its own migration). The row shape is made again by prompt 44's migration, so its
    // variants are made there.
    ["no status for a saved prayer", "off", (sql) => sql.replace("'ready', 'failed', 'prayer')", "'ready', 'failed')"), [101, 102], PRAYERS],
    ["the app may write a prayer's day", "off", (sql) => sql + "\ngrant update (prayed_at) on public.journal_entries to authenticated;", [103], PRAYERS],
    ["the app may write a prayer's words and name", "off", (sql) => sql + "\ngrant update (transcript, prayer_title) on public.journal_entries to authenticated;", [103], PRAYERS],
    ["no index for the daily ceiling", "off", dropLine(/create index if not exists journal_entries_user_prayed_idx\s+on public\.journal_entries \(user_id, prayed_at\) where prayed_at is not null;/), [104], PRAYERS],
    // One entry, two views (prompt 44, its own migration).
    ["a prayer row of any shape (no prayer_row_shape)", "off", dropLine(/alter table public\.journal_entries add constraint prayer_row_shape\s+check \(processing_status <> 'prayer' or \(\s+prayed_at is not null and transcript is not null and devotional_script is null\)\);/), [101], ENTRY],
    ["a saved entry must still be tracked or answered (prompt 42's clause kept)", "off", (sql) => sql.replace("transcript is not null and devotional_script is null));", "transcript is not null and devotional_script is null\n    and (is_active_prayer or is_answered)));"), [101, 102], ENTRY],
    ["the run of days ignores a saved entry", "off", (sql) => sql.replace(" or e.processing_status = 'prayer')", ")"), [105], ENTRY],
    ["the run of days counts an entry still being saved", "off", (sql) => sql.replace("or e.processing_status = 'prayer')", "or e.prayed_at is not null)"), [105], ENTRY],
    // Reading plans (prompt 45, its own migration).
    ["row level security off on the journeys", "off", (sql) => sql.replace("alter table public.reading_journeys enable row level security;", "alter table public.reading_journeys disable row level security;"), [107], READING],
    ["row level security off on the ticks", "off", (sql) => sql.replace("alter table public.reading_progress enable row level security;", "alter table public.reading_progress disable row level security;"), [108], READING],
    // 2026-12-18: the groups migration (prompt 47) makes the journeys' insert policy last, so the break is made there (one made
    // in this migration would be repaired by it).
    ["the insert policy on journeys does not name the person (only the group rules)", "off", (sql) => sql.replace("  with check (\n    user_id = (select public.requesting_user_id())\n    and ((group_id is null and year_one is null) or private.group_journey_allowed(group_id, plan_id, year_one)));", "  with check (\n    (group_id is null and year_one is null) or private.group_journey_allowed(group_id, plan_id, year_one));"), [115], GROUPS],
    ["the app may write user_id (in the insert grant)", "off", (sql) => sql.replace("grant insert (id, plan_id, starts_on) on public.reading_journeys to authenticated;", "grant insert (id, user_id, plan_id, starts_on) on public.reading_journeys to authenticated;"), [111], READING],
    ["the app may move a journey's start (in the update grant)", "off", (sql) => sql.replace("grant update (finished_at) on public.reading_journeys to authenticated;", "grant update (finished_at, starts_on) on public.reading_journeys to authenticated;"), [111], READING],
    ["no limit of three open journeys (no trigger)", "off", dropLine(/create trigger reading_journeys_open_limit\s+before insert on public\.reading_journeys\s+for each row execute function public\.reading_journeys_open_limit\(\);/), [110], READING],
    ["the same plan may run twice (no unique index)", "off", dropLine(/create unique index if not exists reading_journeys_one_open_per_plan\s+on public\.reading_journeys \(user_id, plan_id\)\s+where finished_at is null;/), [109], READING],
    ["ticks do not go with their journey (no cascade)", "off", (sql) => sql.replace("references public.reading_journeys (id, user_id) on delete cascade,", "references public.reading_journeys (id, user_id),"), [108, 114], READING],
    ["journeys do not go with the account (no cascade)", "off", (sql) => sql.replace("references public.users_profile (id) on delete cascade,", "references public.users_profile (id),"), [114], READING],
    ["the plan files' bucket is public", "off", (sql) => sql.replace("values ('reading-plans', 'reading-plans', false,", "values ('reading-plans', 'reading-plans', true,").replace("      public = false,", "      public = true,"), [113], READING],
    ["a storage policy lets the app read the plan files", "off", (sql) => sql + "\ncreate policy reading_plans_read_any on storage.objects for select to authenticated using (bucket_id = 'reading-plans');", [113], READING],
    ["the app may read the catalog", "off", (sql) => sql + "\ngrant select on public.reading_plans to authenticated;\ncreate policy reading_plans_read_all on public.reading_plans for select to authenticated using (true);", [106], READING],
    ["a tick may be updated", "off", (sql) => sql + "\ngrant update on public.reading_progress to authenticated;\ncreate policy reading_progress_update_own on public.reading_progress for update to authenticated using (user_id = (select public.requesting_user_id())) with check (user_id = (select public.requesting_user_id()));", [111], READING],
    ["ON: the reading tables keep the API roles' default grants", "on", dropLine("revoke all on public.reading_journeys, public.reading_progress from public, anon, authenticated;"), [112], READING],
    // The spoken readings' bucket (prompt 46, its own migration).
    ["the spoken readings' bucket is public", "off", (sql) => sql.replace("values ('bible-audio', 'bible-audio', false,", "values ('bible-audio', 'bible-audio', true,").replace("      public = false,", "      public = true,"), [116], AUDIO],
    ["a storage policy lets the app read the spoken readings", "off", (sql) => sql + " create policy bible_audio_read_any on storage.objects for select to authenticated using (bucket_id = 'bible-audio');", [116], AUDIO],
    ["the spoken readings' bucket takes a file of any size", "off", (sql) => sql.replace("false, 26214400, array['audio/wav', 'audio/mpeg']", "false, null, array['audio/wav', 'audio/mpeg']").replace("      file_size_limit = excluded.file_size_limit,", "      file_size_limit = null,"), [116], AUDIO],
    ["the spoken readings' bucket takes a file of any type", "off", (sql) => sql.replace("array['audio/wav', 'audio/mpeg'])", "null)").replace("      allowed_mime_types = excluded.allowed_mime_types;", "      allowed_mime_types = null;"), [116], AUDIO],
    // Reading groups (prompt 47, its own migration).
    ["row level security off on the groups", "off", (sql) => sql.replace("alter table public.reading_groups enable row level security;", "alter table public.reading_groups disable row level security;"), [117, 136], GROUPS],
    ["row level security off on the posts", "off", (sql) => sql.replace("alter table public.reading_group_posts enable row level security;", "alter table public.reading_group_posts disable row level security;"), [117, 119, 136], GROUPS],
    ["every member row visible to anyone signed in", "off", (sql) => sql.replace("  using (\n    user_id = (select public.requesting_user_id())\n    or (private.is_group_member(group_id) and not private.blocked_either_way(user_id)));", "  using (true);"), [117, 119, 136], GROUPS],
    ["a member who left cannot see their own row", "off", (sql) => sql.replace("    user_id = (select public.requesting_user_id())\n    or (private.is_group_member(group_id) and not private.blocked_either_way(user_id)));", "    private.is_group_member(group_id) and not private.blocked_either_way(user_id));"), [117], GROUPS],
    ["posts shown whatever a block says", "off", (sql) => sql.replace("    and not private.reported_by_me(id)\n    and not private.blocked_either_way(user_id));", "    and not private.reported_by_me(id));"), [119], GROUPS],
    ["member rows shown whatever a block says", "off", (sql) => sql.replace("    or (private.is_group_member(group_id) and not private.blocked_either_way(user_id)));", "    or private.is_group_member(group_id));"), [119], GROUPS],
    ["hearts shown whatever a block says", "off", (sql) => sql.replace("  using (private.post_visible(post_id) and not private.blocked_either_way(user_id));", "  using (private.post_visible(post_id));"), [119], GROUPS],
    ["a block hides only one way", "off", (sql) => sql.replace("    where (b.blocker_id = (select public.requesting_user_id()) and b.blocked_id = p_other)\n       or (b.blocker_id = p_other and b.blocked_id = (select public.requesting_user_id())))", "    where b.blocker_id = (select public.requesting_user_id()) and b.blocked_id = p_other)"), [119], GROUPS],
    ["the blocked person can read the block", "off", (sql) => sql.replace("create policy user_blocks_select_own on public.user_blocks\n  for select to authenticated\n  using (blocker_id = (select public.requesting_user_id()));", "create policy user_blocks_select_own on public.user_blocks\n  for select to authenticated\n  using (blocker_id = (select public.requesting_user_id()) or blocked_id = (select public.requesting_user_id()));"), [119, 127], GROUPS],
    ["a reported post stays visible to its reporter", "off", (sql) => sql.replace("    and not private.reported_by_me(id)\n", ""), [120], GROUPS],
    ["a reported post is hidden from everyone", "off", (sql) => sql.replace("    where r.post_id = p_post and r.reporter_id = (select public.requesting_user_id()))", "    where r.post_id = p_post)"), [120], GROUPS],
    ["a hidden post stays visible", "off", (sql) => sql.replace("  using (\n    hidden_at is null\n    and private.is_group_member(group_id)", "  using (\n    private.is_group_member(group_id)"), [121], GROUPS],
    ["a heart on any post", "off", (sql) => sql.replace("  with check (user_id = (select public.requesting_user_id()) and private.post_visible(post_id));", "  with check (user_id = (select public.requesting_user_id()));"), [122], GROUPS],
    ["the app may take back anyone's heart", "off", (sql) => sql.replace("create policy reading_group_hearts_delete_own on public.reading_group_hearts\n  for delete to authenticated\n  using (user_id = (select public.requesting_user_id()));", "create policy reading_group_hearts_delete_own on public.reading_group_hearts\n  for delete to authenticated\n  using (true);"), [122, 136], GROUPS],
    ["the app may insert a post", "off", (sql) => sql + "\ngrant insert on public.reading_group_posts to authenticated;\ncreate policy reading_group_posts_insert_any on public.reading_group_posts for insert to authenticated with check (true);", [123, 136], GROUPS],
    ["the app may add itself to a group", "off", (sql) => sql + "\ngrant insert on public.reading_group_members to authenticated;\ncreate policy reading_group_members_insert_own on public.reading_group_members for insert to authenticated with check (user_id = (select public.requesting_user_id()));", [123, 136], GROUPS],
    ["the app may read its reports", "off", (sql) => sql + "\ngrant select on public.reading_group_reports to authenticated;\ncreate policy reading_group_reports_read_own on public.reading_group_reports for select to authenticated using (reporter_id = (select public.requesting_user_id()));", [123, 136], GROUPS],
    ["the app may read who was removed", "off", (sql) => sql.replace("grant select (group_id, user_id, display_name, picture_url, joined_at, left_at) on public.reading_group_members", "grant select (group_id, user_id, display_name, picture_url, joined_at, left_at, removed_at) on public.reading_group_members"), [123], GROUPS],
    ["the app may write its name in groups", "off", (sql) => sql + "\ngrant update (group_name) on public.users_profile to authenticated;", [124], GROUPS],
    ["the app may lift its own bar", "off", (sql) => sql + "\ngrant update (groups_barred_at) on public.users_profile to authenticated;", [124], GROUPS],
    ["the app may move a journey into a group", "off", (sql) => sql + "\ngrant update (group_id, year_one) on public.reading_journeys to authenticated;", [125], GROUPS],
    ["a journey with any group", "off", (sql) => sql.replace("\n    and ((group_id is null and year_one is null) or private.group_journey_allowed(group_id, plan_id, year_one)));", ");"), [126], GROUPS],
    ["a journey with a group of another plan", "off", (sql) => sql.replace("      and g.plan_id = p_plan\n", ""), [126], GROUPS],
    ["a journey with another year one than the group's", "off", (sql) => sql.replace("      and extract(year from g.starts_on)::integer = p_year\n", ""), [126], GROUPS],
    ["a member who left still counts as one", "off", (sql) => sql.replace("m.user_id = (select public.requesting_user_id()) and m.left_at is null)", "m.user_id = (select public.requesting_user_id()))"), [117, 126], GROUPS],
    // Since prompt 55 the trigger on user_blocks refuses the app as well (it may not run lock_friend_pair), so the write of check 127
    // fails here too: the grants alone give it away.
    ["the app may record a block", "off", (sql) => sql + "\ngrant insert on public.user_blocks to authenticated;\ncreate policy user_blocks_insert_own on public.user_blocks for insert to authenticated with check (blocker_id = (select public.requesting_user_id()));", [136], GROUPS],
    ["the app may take back anyone's block", "off", (sql) => sql.replace("create policy user_blocks_delete_own on public.user_blocks\n  for delete to authenticated\n  using (blocker_id = (select public.requesting_user_id()));", "create policy user_blocks_delete_own on public.user_blocks\n  for delete to authenticated\n  using (true);"), [127, 136], GROUPS],
    ["visitors may use the private checks", "off", (sql) => sql.replace("revoke all on schema private from public, anon;", "grant usage on schema private to anon;").replace("revoke all on function private.is_group_member(uuid) from public, anon;", "grant execute on function private.is_group_member(uuid) to anon;"), [128, 137], GROUPS],
    ["the private checks in the public schema", "off", (sql) => sql.replace("create schema if not exists private;\nrevoke all on schema private from public, anon;\ngrant usage on schema private to authenticated, service_role;\n", "").replaceAll("private.", "public."), [128, 137], GROUPS],
    ["a private check runs as the caller", "off", (sql) => sql.replace("create or replace function private.blocked_either_way(p_other text)\nreturns boolean\nlanguage sql\nstable\nsecurity definer", "create or replace function private.blocked_either_way(p_other text)\nreturns boolean\nlanguage sql\nstable\nsecurity invoker"), [119, 137], GROUPS],
    ["a private check without its empty search path", "off", (sql) => sql.replace("create or replace function private.reported_by_me(p_post uuid)\nreturns boolean\nlanguage sql\nstable\nsecurity definer\nset search_path = ''\n", "create or replace function private.reported_by_me(p_post uuid)\nreturns boolean\nlanguage sql\nstable\nsecurity definer\n"), [137], GROUPS],
    ["the app may create a group by itself", "off", (sql) => sql + "\ngrant execute on function public.create_reading_group(text, uuid, text, text, text, text, uuid, text, date) to authenticated;", [129], GROUP_DAYS],
    // 2026-12-20: the discoverable groups migration (prompt 50) makes join_reading_group again (Decision 10's two caps) and sets
    // its grants again, so the join variants break that copy: broken in this migration alone, they would be written over and
    // never caught.
    ["the app may join a group by itself", "off", (sql) => sql + "\ngrant execute on function public.join_reading_group(text, uuid, text, text, date, uuid) to authenticated;", [129], GROUP_DAYS],
    ["the app may remove a member by itself", "off", (sql) => sql + "\ngrant execute on function public.leave_reading_group(text, uuid, boolean, boolean) to authenticated;", [129], GROUPS],
    ["visitors may bar a person", "off", (sql) => sql + "\ngrant execute on function public.bar_from_reading_groups(text) to anon;", [129], GROUPS],
    ["no rule for replies (no trigger)", "off", (sql) => sql.replace("create trigger reading_group_posts_reply_check\n  before insert or update of parent_id, group_id, day on public.reading_group_posts\n  for each row execute function public.reading_group_posts_reply_check();", ""), [130], GROUPS],
    ["a reply to a reply", "off", (sql) => sql.replace("and p.day = new.day and p.parent_id is null) then", "and p.day = new.day) then"), [130], GROUPS],
    ["a reply on another day", "off", (sql) => sql.replace("and p.group_id = new.group_id and p.day = new.day and", "and p.group_id = new.group_id and"), [130], GROUPS],
    ["a reply in another group", "off", (sql) => sql.replace("where p.id = new.parent_id and p.group_id = new.group_id and", "where p.id = new.parent_id and"), [130], GROUPS],
    ["replies outlive their post", "off", (sql) => sql.replace("  parent_id  uuid        references public.reading_group_posts (id) on delete cascade,", "  parent_id  uuid        references public.reading_group_posts (id),"), [130], GROUPS],
    ["create takes a plan the person already follows", "off", (sql) => sql.replace("    if exists (select 1 from public.reading_journeys r\n               where r.user_id = p_user and r.plan_id = p_plan and r.finished_at is null) then\n      return 'plan_running';\n    end if;\n", ""), [131], GROUP_DAYS],
    ["create takes a code already in use", "off", (sql) => sql.replace("  if exists (select 1 from public.reading_groups g where g.invite_code = p_code) then\n    return 'code_taken';\n  end if;\n", ""), [131], GROUP_DAYS],
    ["create moves a journey from its group", "off", (sql) => sql.replace("    if j.group_id is not null then return 'journey_grouped'; end if;\n", ""), [131], GROUP_DAYS],
    ["create starts the group on a journey's own start when it kept a day one", "off", (sql) => sql.replace("    g_start := coalesce(j.day_one, j.starts_on);", "    g_start := j.starts_on;"), [131], GROUP_DAYS],
    ["a journey made into a group gets no day one", "off", (sql) => sql.replace("year_one = extract(year from g_start)::integer, day_one = g_start", "year_one = extract(year from g_start)::integer"), [131], GROUP_DAYS],
    // Retargeted to the discoverable groups migration's copy of join_reading_group (see above). Its door has the same "removed"
    // line, so that variant names the join's own next line.
    ["the 51st member joins", "off", (sql) => sql.replace("then 200 else 50 end) then", "then 200 else 51 end) then"), [132], GROUP_DAYS],
    ["a removed member joins again", "off", (sql) => sql.replace("  if found and m.removed_at is not null then return 'removed'; end if;\n  if found and m.left_at is null then return 'member'; end if;\n  if (select count(*)", "  if found and m.left_at is null then return 'member'; end if;\n  if (select count(*)"), [132], GROUP_DAYS],
    ["a joined journey's year one from the day of joining", "off", (sql) => sql.replace("values (p_journey, p_user, g.plan_id, greatest(g.starts_on, p_today), p_group, g_year);", "values (p_journey, p_user, g.plan_id, greatest(g.starts_on, p_today), p_group, extract(year from p_today)::integer);"), [132], GROUP_DAYS],
    ["a join before the group's start starts that day", "off", (sql) => sql.replace("greatest(g.starts_on, p_today)", "p_today"), [132], GROUP_DAYS],
    ["a journey on another day than the group is turned away", "off", (sql) => sql.replace("    if j.group_id is not null then return 'other_group'; end if;\n    update public.reading_journeys\n", "    if j.group_id is not null then return 'other_group'; end if;\n    if true then return 'other_year'; end if;\n    update public.reading_journeys\n"), [132], GROUP_DAYS],
    ["a linked journey keeps the day one it had", "off", (sql) => sql.replace("year_one = g_year, day_one = g.starts_on, starts_on", "year_one = g_year, starts_on"), [132], GROUP_DAYS],
    ["a linked journey keeps its own start", "off", (sql) => sql.replace(", starts_on = greatest(p_today, g.starts_on)", ""), [132], GROUP_DAYS],
    ["a linked journey starts on the day of joining, before the group has begun", "off", (sql) => sql.replace("starts_on = greatest(p_today, g.starts_on)", "starts_on = p_today"), [132], GROUP_DAYS],
    ["a linked journey starts on the group's start, long before it joined", "off", (sql) => sql.replace("starts_on = greatest(p_today, g.starts_on)", "starts_on = g.starts_on"), [132], GROUP_DAYS],
    ["a journey that reads with another group is taken", "off", (sql) => sql.replace("    if j.group_id is not null then return 'other_group'; end if;\n", ""), [132], GROUP_DAYS],
    ["a join past three running plans (the function's own answer)", "off", (sql) => sql.replace("      return 'plan_limit';\n    end if;\n    insert into public.reading_journeys (id, user_id, plan_id, starts_on, group_id, year_one)\n      values (p_journey, p_user, g.plan_id", "      null;\n    end if;\n    insert into public.reading_journeys (id, user_id, plan_id, starts_on, group_id, year_one)\n      values (p_journey, p_user, g.plan_id"), [132], GROUP_DAYS],
    ["leaving deletes the journey without stop", "off", (sql) => sql.replace("  if coalesce(p_stop, false) then\n", "  if true then\n"), [133], GROUPS],
    ["leaving keeps the journey in the group", "off", (sql) => sql.replace("  update public.reading_journeys set group_id = null where user_id = p_user and group_id = p_group;\n", ""), [133, 134], GROUPS],
    ["a leader who leaves keeps the group", "off", (sql) => sql.replace("    update public.reading_groups set leader_id = next_leader where id = p_group;\n", ""), [133, 134], GROUPS],
    ["the group goes to the newest member", "off", (sql) => sql.replace("      order by r.joined_at, r.user_id\n", "      order by r.joined_at desc, r.user_id\n"), [133], GROUPS],
    ["a group with no member stays", "off", (sql) => sql.replace("      delete from public.reading_groups where id = p_group;\n      return 'deleted';", "      return 'deleted';"), [133], GROUPS],
    ["release hands nothing on", "off", (sql) => sql.replace("    perform public.leave_reading_group(p_user, g, false, false);", "    null;"), [134, 135], GROUPS],
    ["a barred person stays in their groups", "off", (sql) => sql.replace("    perform public.leave_reading_group(p_user, g, false, true);", "    null;"), [134], GROUPS],
    ["a leader's account may go before its groups (cascade)", "off", (sql) => sql.replace("  leader_id   text        not null references public.users_profile (id) on delete restrict,", "  leader_id   text        not null references public.users_profile (id) on delete cascade,"), [135], GROUPS],
    ["posts stay when their writer's account goes", "off", (sql) => sql.replace("  user_id    text        not null references public.users_profile (id) on delete cascade,\n  day        integer     not null,", "  user_id    text        not null references public.users_profile (id),\n  day        integer     not null,"), [135], GROUPS],
    ["blocks stay when the blocker's account goes", "off", (sql) => sql.replace("  blocker_id   text        not null references public.users_profile (id) on delete cascade,", "  blocker_id   text        not null references public.users_profile (id),"), [135], GROUPS],
    ["reports stay when the reporter's account goes", "off", (sql) => sql.replace("  reporter_id      text        not null references public.users_profile (id) on delete cascade,", "  reporter_id      text        not null references public.users_profile (id),"), [135], GROUPS],
    // A function gives the new text as it is: in a replacement string, "$'" would put the rest of the migration there.
    ["an invitation code with look-alikes", "off", (sql) => sql.replace("check (invite_code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$')", () => "check (invite_code ~ '^[A-Za-z0-9]{7,8}$')"), [138], GROUPS],
    ["a post of any length", "off", (sql) => sql.replace("check (char_length(body) between 1 and 1000)", "check (char_length(body) >= 0)"), [138], GROUPS],
    ["a picture from anywhere", "off", (sql) => sql.replace("picture_url ~ '^https://img\\.clerk\\.com/[^[:space:]]+$'", "picture_url ~ '^http'"), [138], GROUPS],
    ["a person may block themselves", "off", (sql) => sql.replace(",\n  constraint user_blocks_not_self check (blocker_id <> blocked_id)", ""), [138], GROUPS],
    // Prompt 50 makes the report's target rule again (a report may be about the group itself), so the break is made there.
    ["a report of a post and a member at once", "off", (sql) => sql.replace("check (num_nonnulls(post_id, reported_user_id) <= 1)", "check (num_nonnulls(post_id, reported_user_id) >= 0)"), [138], DISCOVER],
    ["ON: the group tables keep the API roles' default grants", "on", dropLine("revoke all on public.reading_groups, public.reading_group_members, public.reading_group_posts, public.reading_group_hearts,\n  public.reading_group_reports, public.user_blocks from public, anon, authenticated;"), [123, 128], GROUPS],
    ["ON: the group functions keep the API roles' default grants", "on", dropLine("revoke all on function public.create_reading_group(text, uuid, text, text, text, text, uuid, text, date)\n  from public, anon, authenticated;"), [129], GROUPS, { also: { [COUNTED]: dropLine("revoke all on function public.create_reading_group(text, uuid, text, text, text, text, uuid, text, date)\n  from public, anon, authenticated;"), [GROUP_DAYS]: dropLine("revoke all on function public.create_reading_group(text, uuid, text, text, text, text, uuid, text, date)\n  from public, anon, authenticated;") } }],
    // Prompt 48: sharing, encouragement and push tokens (their own migration).
    ["a finished day kept while its switch is off", "off", (sql) => sql.replace("check (share_finished_days or finished_on is null)", "check (true)"), [139], SHARING],
    ["a count of days kept while its switch is off", "off", (sql) => sql.replace("check ((share_progress or days_read is null) and (days_read is null or days_read between 0 and 1460))", "check (days_read is null or days_read between 0 and 1460)"), [139], SHARING],
    ["any count of days", "off", (sql) => sql.replace("days_read between 0 and 1460", "days_read >= -1000000"), [147], SHARING],
    ["the app may read a member's switches", "off", (sql) => sql.replace("grant select (welcome_encouragement, finished_on, days_read) on public.reading_group_members to authenticated;", "grant select (welcome_encouragement, finished_on, days_read, share_finished_days, share_progress, notifications_on) on public.reading_group_members to authenticated;"), [140], SHARING],
    ["the app may write its facts", "off", (sql) => sql + "\ngrant update (finished_on, days_read) on public.reading_group_members to authenticated;", [140], SHARING],
    ["a former member keeps their facts (no trigger)", "off", (sql) => sql.replace("create trigger reading_group_members_former_facts\n  before insert or update on public.reading_group_members\n  for each row execute function public.reading_group_members_former_facts();", ""), [141], SHARING],
    ["the trigger keeps a former member's facts", "off", (sql) => sql.replace("  if new.left_at is not null then", "  if false then"), [141], SHARING],
    ["an encouragement read by the whole group", "off", (sql) => sql.replace("  using (\n    private.is_group_member(group_id)\n    and ((sender_id = (select public.requesting_user_id()) and not private.blocked_either_way(recipient_id))\n      or (recipient_id = (select public.requesting_user_id()) and not private.blocked_either_way(sender_id))));", "  using (private.is_group_member(group_id));"), [142, 146], SHARING],
    ["an encouragement read by anyone signed in", "off", (sql) => sql.replace("  using (\n    private.is_group_member(group_id)\n    and ((sender_id = (select public.requesting_user_id()) and not private.blocked_either_way(recipient_id))\n      or (recipient_id = (select public.requesting_user_id()) and not private.blocked_either_way(sender_id))));", "  using (true);"), [142, 146], SHARING],
    ["an encouragement read whatever a block says", "off", (sql) => sql.replace("(sender_id = (select public.requesting_user_id()) and not private.blocked_either_way(recipient_id))\n      or (recipient_id = (select public.requesting_user_id()) and not private.blocked_either_way(sender_id))", "sender_id = (select public.requesting_user_id())\n      or recipient_id = (select public.requesting_user_id())"), [142, 146], SHARING],
    ["a former member still reads their encouragements", "off", (sql) => sql.replace("    private.is_group_member(group_id)\n    and ((sender_id", "    ((sender_id"), [142, 146], SHARING],
    ["the app may insert an encouragement", "off", (sql) => sql + "\ngrant insert on public.group_encouragements to authenticated;\ncreate policy group_encouragements_insert_own on public.group_encouragements for insert to authenticated with check (sender_id = (select public.requesting_user_id()));", [143, 146], SHARING],
    ["the app may read its push tokens", "off", (sql) => sql + "\ngrant select on public.push_tokens to authenticated;\ncreate policy push_tokens_select_own on public.push_tokens for select to authenticated using (user_id = (select public.requesting_user_id()));", [143, 146], SHARING],
    ["row level security off on push tokens", "off", (sql) => sql.replace("alter table public.push_tokens enable row level security;", "alter table public.push_tokens disable row level security;"), [146], SHARING],
    ["the app may send an encouragement by itself", "off", (sql) => sql + "\ngrant execute on function public.send_group_encouragement(text, uuid, text, text) to authenticated;", [143], SHARING],
    ["a second encouragement within 24 hours", "off", (sql) => sql.replace("  if exists (select 1 from public.group_encouragements e\n             where e.group_id = p_group and e.sender_id = p_sender and e.recipient_id = p_recipient\n               and e.sent_at > now() - interval '24 hours') then\n    return 'already';\n  end if;\n", ""), [144], SHARING],
    ["the 24 hours count every sender's encouragement", "off", (sql) => sql.replace("where e.group_id = p_group and e.sender_id = p_sender and e.recipient_id = p_recipient", "where e.group_id = p_group and e.recipient_id = p_recipient"), [144], SHARING],
    ["encouragement for a member who does not welcome it", "off", (sql) => sql.replace("  if not exists (select 1 from public.reading_group_members m\n                 where m.group_id = p_group and m.user_id = p_recipient and m.welcome_encouragement) then\n    return 'not_welcome';\n  end if;\n", ""), [144], SHARING],
    ["encouragement between people who blocked each other", "off", (sql) => sql.replace("  if exists (select 1 from public.user_blocks b\n             where (b.blocker_id = p_sender and b.blocked_id = p_recipient)\n                or (b.blocker_id = p_recipient and b.blocked_id = p_sender)) then\n    return 'blocked';\n  end if;\n", ""), [144], SHARING],
    ["a block stops encouragement only one way", "off", (sql) => sql.replace("\n                or (b.blocker_id = p_recipient and b.blocked_id = p_sender)) then", ") then"), [144], SHARING],
    ["a former member sends encouragement", "off", (sql) => sql.replace("    where m.group_id = p_group and m.user_id = p_sender and m.left_at is null\n    for update;", "    where m.group_id = p_group and m.user_id = p_sender\n    for update;"), [144], SHARING],
    ["encouragement for a former member", "off", (sql) => sql.replace("where m.group_id = p_group and m.user_id = p_recipient and m.left_at is null) then", "where m.group_id = p_group and m.user_id = p_recipient) then"), [144], SHARING],
    ["the function lets a member encourage themselves", "off", (sql) => sql.replace("  if p_recipient = p_sender then return 'no_recipient'; end if;\n", ""), [144], SHARING],
    ["an encouragement to oneself (no check)", "off", (sql) => sql.replace(",\n  constraint group_encouragements_not_self check (sender_id <> recipient_id)", ""), [147], SHARING],
    ["an encouragement of any words", "off", (sql) => sql.replace("check (line in ('keep_going', 'praying', 'together'))", "check (line <> '')"), [147], SHARING],
    ["a push token of any shape", "off", (sql) => sql.replace("char_length(token) <= 200 and token ~ ", "char_length(token) <= 1000 or token ~ "), [147], SHARING],
    ["a push token for another platform", "off", (sql) => sql.replace("check (platform = 'ios')", "check (platform in ('ios', 'android'))"), [147], SHARING],
    ["push tokens stay when their account goes", "off", (sql) => sql.replace("  user_id        text        not null references public.users_profile (id) on delete cascade,", "  user_id        text        not null references public.users_profile (id),"), [145], SHARING],
    ["encouragements stay when their receiver's account goes", "off", (sql) => sql.replace("  recipient_id text        not null references public.users_profile (id) on delete cascade,", "  recipient_id text        not null references public.users_profile (id),"), [145], SHARING],
    ["the encouragement function runs as its owner", "off", (sql) => sql.replace("function public.send_group_encouragement(p_sender text, p_group uuid, p_recipient text, p_line text)\nreturns text\nlanguage plpgsql\nsecurity invoker", "function public.send_group_encouragement(p_sender text, p_group uuid, p_recipient text, p_line text)\nreturns text\nlanguage plpgsql\nsecurity definer"), [146], SHARING],
    ["a new member starts with sharing off", "off", (sql) => sql.replace("alter table public.reading_group_members alter column share_finished_days set default true;\nalter table public.reading_group_members alter column share_progress set default true;\nalter table public.reading_group_members alter column welcome_encouragement set default true;\n", ""), [148], SHARING],
    ["notifications start off", "off", (sql) => sql.replace("notifications_on boolean not null default true", "notifications_on boolean not null default false"), [148], SHARING],
    ["ON: the new tables keep the API roles' default grants", "on", dropLine("revoke all on public.group_encouragements, public.push_tokens from public, anon, authenticated;"), [143], SHARING],
    ["ON: the encouragement function keeps the API roles' default grants", "on", dropLine("revoke all on function public.send_group_encouragement(text, uuid, text, text) from public, anon, authenticated;"), [143], SHARING],
    // Prompt 50: groups anyone can find (their own migration). The door's leader lines are indented deeper than Find's, so a
    // Find variant begins its text with the line break before it (Find's text alone is also found inside the door's line).
    ["row level security off on the requests", "off", (sql) => sql.replace("alter table public.reading_group_requests enable row level security;", "alter table public.reading_group_requests disable row level security;"), [149], DISCOVER],
    ["the app may read its requests (grant and policy)", "off", (sql) => sql + "\ngrant select on public.reading_group_requests to authenticated;\ncreate policy reading_group_requests_read_own on public.reading_group_requests for select to authenticated using (user_id = (select public.requesting_user_id()));", [149], DISCOVER],
    ["the server may only read the requests", "off", (sql) => sql.replace("grant select, insert, update, delete on public.reading_group_requests to service_role;", "grant select on public.reading_group_requests to service_role;"), [149], DISCOVER],
    ["ON: the requests keep the API roles' default grants", "on", dropLine("revoke all on public.reading_group_requests from public, anon, authenticated;"), [149], DISCOVER],
    ["the app may clear its upheld report", "off", (sql) => sql + "\ngrant update (groups_upheld_at) on public.users_profile to authenticated;", [150], DISCOVER],
    ["every profile starts with an upheld report", "off", (sql) => sql.replace("add column if not exists groups_upheld_at timestamptz;", "add column if not exists groups_upheld_at timestamptz default now();"), [150], DISCOVER],
    ["a private group open to requests", "off", (sql) => sql.replace(" and (visibility = 'private') = (join_rule = 'invite'))", ")"), [151], DISCOVER],
    ["a visibility of any word", "off", (sql) => sql.replace("check (visibility in ('private', 'discoverable'))", "check (visibility <> '')"), [151], DISCOVER],
    ["a join rule of any word", "off", (sql) => sql.replace("check (join_rule in ('invite', 'request', 'anyone') and ", "check ("), [151], DISCOVER],
    ["a description on a private group", "off", (sql) => sql.replace(" and visibility = 'discoverable'))", "))"), [151], DISCOVER],
    ["a description of any length", "off", (sql) => sql.replace("char_length(description) between 1 and 200 and ", ""), [151], DISCOVER],
    ["a new group starts discoverable", "off", (sql) => sql.replace("visibility text not null default 'private'", "visibility text not null default 'discoverable'").replace("join_rule text not null default 'invite'", "join_rule text not null default 'anyone'"), [151], DISCOVER],
    ["the app may write a group's listing", "off", (sql) => sql + "\ngrant update (visibility, join_rule, description) on public.reading_groups to authenticated;", [151], DISCOVER],
    ["a discoverable group shown to anyone signed in", "off", (sql) => sql + "\ncreate policy reading_groups_select_discoverable on public.reading_groups for select to authenticated using (visibility = 'discoverable');", [136, 152], DISCOVER],
    ["the app cannot read its group's listing", "off", (sql) => sql + "\nrevoke select on public.reading_groups from authenticated;\ngrant select (id, name, plan_id, starts_on, leader_id, invite_code, created_at) on public.reading_groups to authenticated;", [152], DISCOVER],
    ["a discoverable group holds 50", "off", (sql) => sql.replace("then 200 else 50 end) then", "then 50 else 50 end) then"), [153], GROUP_DAYS],
    ["a discoverable group takes a 201st member", "off", (sql) => sql.replace("then 200 else 50 end) then", "then 201 else 50 end) then"), [153], GROUP_DAYS],
    ["a group made private keeps the cap of 200", "off", (sql) => sql.replace("(case when g.visibility = 'discoverable' then 200 else 50 end)", "200"), [132, 153], GROUP_DAYS],
    ["a welcome leaves its request waiting", "off", (sql) => sql.replace("    update public.reading_group_requests set decided_at = now(), decision = 'welcomed' where id = p_request;\n", ""), [154], DISCOVER],
    ["a welcome starts the journey on the server's day", "off", (sql) => sql.replace("q.display_name, p_picture_url, p_today, p_journey);", "q.display_name, p_picture_url, current_date, p_journey);"), [154], DISCOVER],
    ["a welcome keeps no picture", "off", (sql) => sql.replace("q.display_name, p_picture_url, p_today, p_journey);", "q.display_name, null, p_today, p_journey);"), [154], DISCOVER],
    ["anyone may answer a request", "off", (sql) => sql.replace("r.leader_id = p_leader for update;\n  if not found then return 'not_leader'; end if;\n  select r.user_id, r.display_name", "true for update;\n  if not found then return 'not_leader'; end if;\n  select r.user_id, r.display_name"), [154], DISCOVER],
    ["a request of another group is answered", "off", (sql) => sql.replace("where r.id = p_request and r.group_id = p_group and r.decided_at is null", "where r.id = p_request and r.decided_at is null"), [154], DISCOVER],
    ["a request is answered twice", "off", (sql) => sql.replace("where r.id = p_request and r.group_id = p_group and r.decided_at is null", "where r.id = p_request and r.group_id = p_group"), [154], DISCOVER],
    ["an old request is welcomed", "off", (sql) => sql.replace("  if q.created_at <= now() - interval '30 days'\n     or exists", "  if exists"), [155], DISCOVER],
    ["a barred person is welcomed", "off", (sql) => sql.replace("\n     or exists (select 1 from public.users_profile u where u.id = q.user_id and u.groups_barred_at is not null)", ""), [155], DISCOVER],
    ["a welcome across a block", "off", (sql) => sql.replace("\n     or exists (select 1 from public.user_blocks b\n                where (b.blocker_id = p_leader and b.blocked_id = q.user_id)\n                   or (b.blocker_id = q.user_id and b.blocked_id = p_leader))", ""), [155], DISCOVER],
    ["a block stops a welcome only one way", "off", (sql) => sql.replace("\n                   or (b.blocker_id = q.user_id and b.blocked_id = p_leader)) then", ") then"), [155], DISCOVER],
    ["a welcome the join refuses leaves the request waiting", "off", (sql) => sql.replace("\n  update public.reading_group_requests set decided_at = now(), decision = 'lapsed' where id = p_request;\n  return 'lapsed';\nend", "\n  return 'lapsed';\nend"), [155], DISCOVER],
    ["a welcome to a full group lapses the request", "off", (sql) => sql.replace("  if said = 'full' then return 'full'; end if;\n", ""), [155], DISCOVER],
    ["a decline leaves the request waiting", "off", (sql) => sql.replace("    update public.reading_group_requests set decided_at = now(), decision = 'declined' where id = p_request;\n", ""), [156], DISCOVER],
    ["the door opens to a private group", "off", (sql) => sql.replace("  if g.visibility <> 'discoverable' or g.delisted_at is not null then return 'closed'; end if;\n", "  if g.delisted_at is not null then return 'closed'; end if;\n"), [156], REPORTS],
    ["the door asks about the group before the person", "off", (sql) => sql.replace("  select r.left_at, r.removed_at into m\n    from public.reading_group_members r where r.group_id = p_group and r.user_id = p_user;\n  if found and m.removed_at is not null then return 'removed'; end if;\n  if found and m.left_at is null then return 'member'; end if;\n  if g.visibility <> 'discoverable' or g.delisted_at is not null then return 'closed'; end if;\n", "  if g.visibility <> 'discoverable' or g.delisted_at is not null then return 'closed'; end if;\n  select r.left_at, r.removed_at into m\n    from public.reading_group_members r where r.group_id = p_group and r.user_id = p_user;\n  if found and m.removed_at is not null then return 'removed'; end if;\n  if found and m.left_at is null then return 'member'; end if;\n"), [156], REPORTS],
    ["the door ignores the leader's age", "off", (sql) => sql.replace("                   and u.created_at <= now() - interval '7 days'\n", ""), [156], REPORTS],
    ["the door ignores the leader's bar", "off", (sql) => sql.replace("                   and u.groups_barred_at is null\n", ""), [156], REPORTS],
    ["the door ignores the leader's upheld report", "off", (sql) => sql.replace("\n                   and u.groups_upheld_at is null) then", ") then"), [156], REPORTS],
    ["the door ignores the person's own report of the group", "off", (sql) => sql.replace("  if exists (select 1 from public.reading_group_reports r\n             where r.group_id = p_group and r.reporter_id = p_user\n               and r.post_id is null and r.reported_user_id is null) then\n    return 'closed';\n  end if;\n", ""), [156], REPORTS],
    ["the door closes on another person's report of the group", "off", (sql) => sql.replace("             where r.group_id = p_group and r.reporter_id = p_user\n", "             where r.group_id = p_group\n"), [156], REPORTS],
    ["the door closes on a report of a post or a member", "off", (sql) => sql.replace("             where r.group_id = p_group and r.reporter_id = p_user\n               and r.post_id is null and r.reported_user_id is null) then", "             where r.group_id = p_group and r.reporter_id = p_user) then"), [156], REPORTS],
    ["the door ignores a block", "off", (sql) => sql.replace("  if exists (select 1 from public.user_blocks b\n             where (b.blocker_id = g.leader_id and b.blocked_id = p_user)\n                or (b.blocker_id = p_user and b.blocked_id = g.leader_id)) then\n    return 'closed';\n  end if;\n", ""), [156], REPORTS],
    ["the door minds a block only one way", "off", (sql) => sql.replace("\n                or (b.blocker_id = p_user and b.blocked_id = g.leader_id)) then", ") then"), [156], REPORTS],
    ["the door lets a removed person back", "off", (sql) => sql.replace("  if found and m.removed_at is not null then return 'removed'; end if;\n  if found and m.left_at is null then return 'member'; end if;\n  if g.visibility", "  if found and m.left_at is null then return 'member'; end if;\n  if g.visibility"), [156], REPORTS],
    ["the door counts one who left as a member", "off", (sql) => sql.replace("  if found and m.left_at is null then return 'member'; end if;\n  if g.visibility", "  if found then return 'member'; end if;\n  if g.visibility"), [156], REPORTS],
    ["the door forgets a decline at once", "off", (sql) => sql.replace("and q.decided_at > now() - interval '30 days') then", "and q.decided_at > now()) then"), [156], REPORTS],
    ["the door remembers a decline for good", "off", (sql) => sql.replace("\n               and q.decided_at > now() - interval '30 days') then", ") then"), [156], REPORTS],
    ["the door says declined for any answer", "off", (sql) => sql.replace("q.user_id = p_user and q.decision = 'declined'", "q.user_id = p_user and q.decision is not null"), [156], REPORTS],
    ["no last post (no trigger)", "off", (sql) => sql.replace("create trigger reading_group_posts_last_post\n  after insert on public.reading_group_posts\n  for each row execute function public.reading_group_posts_last_post();", ""), [157], DISCOVER],
    ["the last post moves back", "off", (sql) => sql.replace("set last_post_at = greatest(coalesce(last_post_at, new.created_at), new.created_at)", "set last_post_at = new.created_at"), [157], DISCOVER],
    ["a reply does not move the last post", "off", (sql) => sql.replace("  for each row execute function public.reading_group_posts_last_post();", "  for each row when (new.parent_id is null) execute function public.reading_group_posts_last_post();"), [157], DISCOVER],
    ["a post moves every group's last post", "off", (sql) => sql.replace("    where id = new.group_id;\n  return null;", ";\n  return null;"), [157], DISCOVER],
    ["a worried report about a group", "off", dropLine("alter table public.reading_group_reports add constraint reading_group_reports_worried_check\n  check (reason <> 'worried' or num_nonnulls(post_id, reported_user_id) = 1);"), [138, 158], DISCOVER],
    ["a report about the group itself is refused", "off", (sql) => sql.replace("check (num_nonnulls(post_id, reported_user_id) <= 1)", "check (num_nonnulls(post_id, reported_user_id) = 1)"), [158], DISCOVER],
    ["two reports about a group by one reporter", "off", dropLine("create unique index if not exists reading_group_reports_group_key\n  on public.reading_group_reports (reporter_id, group_id)\n  where post_id is null and reported_user_id is null;\n"), [158, 171], REPORTS],
    ["one report of any kind per reporter and group", "off", (sql) => sql.replace("  on public.reading_group_reports (reporter_id, group_id)\n  where post_id is null and reported_user_id is null;", "  on public.reading_group_reports (reporter_id, group_id);"), [158, 171], REPORTS],
    ["one report about a group per reporter, in every group", "off", (sql) => sql.replace("  on public.reading_group_reports (reporter_id, group_id)\n  where post_id is null and reported_user_id is null;", "  on public.reading_group_reports (reporter_id)\n  where post_id is null and reported_user_id is null;"), [158], REPORTS],
    ["a person may report a member twice", "off", dropLine("create unique index if not exists reading_group_reports_member_key\n  on public.reading_group_reports (reporter_id, group_id, reported_user_id)\n  where reported_user_id is not null;\n"), [171], REPORTS],
    ["a group made private keeps its waiting requests", "off", (sql) => sql.replace("    update public.reading_group_requests\n      set decided_at = now(), decision = 'lapsed'\n      where group_id = p_group and decided_at is null;\n", ""), [159], REPORTS],
    ["a group made private keeps its description", "off", (sql) => sql.replace("set visibility = 'private', join_rule = 'invite', description = null where id = p_group;", "set visibility = 'private', join_rule = 'invite' where id = p_group;"), [159], REPORTS],
    ["anyone may change a group's listing", "off", (sql) => sql.replace("r.leader_id = p_leader for update;\n  if not found then return 'not_leader'; end if;\n  if p_visibility = 'private' then", "true for update;\n  if not found then return 'not_leader'; end if;\n  if p_visibility = 'private' then"), [159], REPORTS],
    ["a group made private lapses answered requests again", "off", (sql) => sql.replace("      where group_id = p_group and decided_at is null;\n  else", "      where group_id = p_group;\n  else"), [159], REPORTS],
    ["a group made private lapses every group's requests", "off", (sql) => sql.replace("      where group_id = p_group and decided_at is null;\n  else", "      where decided_at is null;\n  else"), [159], REPORTS],
    ["an ask to a group anyone can join", "off", (sql) => sql.replace("if door <> 'open' or g.join_rule <> 'request' then", "if door <> 'open' then"), [160], DISCOVER],
    ["an ask past 200", "off", (sql) => sql.replace("  if (select count(*) from public.reading_group_members r where r.group_id = p_group and r.left_at is null) >= 200 then\n    return 'full';\n  end if;\n", ""), [160], DISCOVER],
    ["an ask through a closed door", "off", (sql) => sql.replace("door := public.reading_group_door(p_user, p_group);", "door := 'open';"), [160], DISCOVER],
    ["an ask while declined", "off", (sql) => sql.replace("if door <> 'open' or g.join_rule", "if door not in ('open', 'declined') or g.join_rule"), [160], DISCOVER],
    ["an old request keeps waiting (no lapse)", "off", (sql) => sql.replace("  update public.reading_group_requests\n    set decided_at = now(), decision = 'lapsed'\n    where group_id = p_group and decided_at is null and created_at <= now() - interval '30 days';\n", ""), [160], DISCOVER],
    ["a waiting request lapses at once", "off", (sql) => sql.replace("decided_at is null and created_at <= now() - interval '30 days';", "decided_at is null and created_at <= now();"), [160], DISCOVER],
    ["a second waiting request from one person", "off", (sql) => sql.replace("  if exists (select 1 from public.reading_group_requests q\n             where q.group_id = p_group and q.user_id = p_user and q.decided_at is null) then\n    return 'waiting';\n  end if;\n", ""), [160], DISCOVER],
    ["an ask from a member is turned away", "off", (sql) => sql.replace("  if door = 'member' then return 'member'; end if;\n", ""), [160], DISCOVER],
    ["Find lists a private group", "off", (sql) => sql.replace("       where g.visibility = 'discoverable'\n", "       where true\n"), [161], REPORTS],
    ["Find lists a new account's group", "off", (sql) => sql.replace("\n         and u.created_at <= now() - interval '7 days'\n", "\n"), [161], REPORTS],
    ["Find lists a barred leader's group", "off", (sql) => sql.replace("\n         and u.groups_barred_at is null\n", "\n"), [161], REPORTS],
    ["Find lists an upheld leader's group", "off", (sql) => sql.replace("\n         and u.groups_upheld_at is null\n", "\n"), [161], REPORTS],
    ["Find shows the invitation code", "off", (sql) => sql.replace("  member boolean)\nlanguage plpgsql", "  member boolean,\n  invite_code text)\nlanguage plpgsql").replace("select g.id, g.name, g.plan_id, g.leader_id,", "select g.id, g.name, g.plan_id, g.leader_id, g.invite_code,").replace("and y.left_at is null)\n      from listed l", "and y.left_at is null), l.invite_code\n      from listed l"), [161], REPORTS],
    ["Find names a member as the leader", "off", (sql) => sql.replace("lm.user_id = l.leader_id and lm.left_at is null", "lm.user_id <> l.leader_id and lm.left_at is null"), [161], REPORTS],
    ["Find leaves out a group the person reported a post or a member in", "off", (sql) => sql.replace("                          where r.group_id = g.id and r.reporter_id = p_user\n                            and r.post_id is null and r.reported_user_id is null)\n", "                          where r.group_id = g.id and r.reporter_id = p_user)\n"), [162], REPORTS],
    ["Find leaves out every group once the person reported one", "off", (sql) => sql.replace("                          where r.group_id = g.id and r.reporter_id = p_user\n", "                          where r.reporter_id = p_user\n"), [162], REPORTS],
    ["Find lists a full group", "off", (sql) => sql.replace("     where l.current_members < 200\n", "     where l.current_members < 1000\n"), [162], REPORTS],
    ["Find lists a group the person was removed from", "off", (sql) => sql.replace("         and not exists (select 1 from public.reading_group_members x\n                          where x.group_id = g.id and x.user_id = p_user and x.removed_at is not null)\n", ""), [162], REPORTS],
    ["Find leaves out a group the person left", "off", (sql) => sql.replace("x.user_id = p_user and x.removed_at is not null)", "x.user_id = p_user and x.left_at is not null)"), [162], REPORTS],
    ["Find lists a blocked leader's group", "off", (sql) => sql.replace("         and not exists (select 1 from public.user_blocks b\n                          where (b.blocker_id = g.leader_id and b.blocked_id = p_user)\n                             or (b.blocker_id = p_user and b.blocked_id = g.leader_id))\n", ""), [162], REPORTS],
    ["Find minds a block only one way", "off", (sql) => sql.replace("\n                             or (b.blocker_id = p_user and b.blocked_id = g.leader_id))", ")"), [162], REPORTS],
    ["Find never marks the person's own group", "off", (sql) => sql.replace("exists (select 1 from public.reading_group_members y\n                    where y.group_id = l.id and y.user_id = p_user and y.left_at is null)", "false"), [162], REPORTS],
    ["Find marks a group the person left", "off", (sql) => sql.replace("where y.group_id = l.id and y.user_id = p_user and y.left_at is null)", "where y.group_id = l.id and y.user_id = p_user)"), [162], REPORTS],
    ["Find takes % and _ as wildcards", "off", (sql) => sql.replace("pattern := case when p_query is null then null\n", "pattern := case when p_query is null then null when true then '%' || p_query || '%'\n"), [163], REPORTS],
    ["Find minds case", "off", (sql) => sql.replace("g.name ilike pattern", "g.name like pattern"), [163], REPORTS],
    ["Find ignores the plan's order", "off", (sql) => sql.replace("\n         and (p_arrangement is null or p.arrangement = p_arrangement)", ""), [163], REPORTS],
    ["Find ignores the search", "off", (sql) => sql.replace("and (pattern is null or g.name ilike pattern", "and (true or g.name ilike pattern"), [163], REPORTS],
    ["Find puts the newest group first, whatever its posts", "off", (sql) => sql.replace("order by l.last_post_at desc nulls last, l.created_at desc, l.id", "order by l.created_at desc, l.id"), [163], REPORTS],
    ["Find puts a group with no post first", "off", (sql) => sql.replace("order by l.last_post_at desc nulls last,", "order by l.last_post_at desc nulls first,"), [163], REPORTS],
    ["Find puts the oldest of two quiet groups first", "off", (sql) => sql.replace("nulls last, l.created_at desc, l.id", "nulls last, l.created_at, l.id"), [163], REPORTS],
    ["Find answers every group at once", "off", (sql) => sql.replace("     limit 21;", "     limit 1000;"), [163], REPORTS],
    ["Find ignores the offset", "off", (sql) => sql.replace("     offset coalesce(p_offset, 0)\n", ""), [163], REPORTS],
    ["Find takes any order word", "off", (sql) => sql.replace("  if p_arrangement is not null and p_arrangement not in ('traditional', 'chronological', 'balanced') then\n    raise exception 'unknown order' using errcode = '22023';\n  end if;\n", ""), [163], REPORTS],
    ["Find takes a search of any length", "off", (sql) => sql.replace("  if p_query is not null and char_length(p_query) not between 2 and 40 then\n    raise exception 'a search is 2 to 40 characters' using errcode = '22023';\n  end if;\n", ""), [163], REPORTS],
    ["Find takes a negative offset", "off", (sql) => sql.replace("  if p_offset is not null and p_offset < 0 then\n    raise exception 'an offset is 0 or more' using errcode = '22023';\n  end if;\n", ""), [163], REPORTS],
    ["the app may open the door by itself", "off", (sql) => sql + "\ngrant execute on function public.reading_group_door(text, uuid) to authenticated;", [164], REPORTS],
    ["the app may find groups by itself", "off", (sql) => sql + "\ngrant execute on function public.find_reading_groups(text, text, text, integer) to authenticated;", [164], REPORTS],
    ["the app may ask to join by itself", "off", (sql) => sql + "\ngrant execute on function public.ask_reading_group(text, uuid, text, text) to authenticated;", [164], DISCOVER],
    ["visitors may answer a request", "off", (sql) => sql + "\ngrant execute on function public.answer_reading_group_request(text, uuid, uuid, boolean, text, date, uuid) to anon;", [164], DISCOVER],
    ["the app may set a listing by itself", "off", (sql) => sql + "\ngrant execute on function public.set_reading_group_listing(text, uuid, text, text, text) to authenticated;", [164], REPORTS],
    // The door's and Find's revokes are stated twice: where the functions are made (the discoverable groups migration) and where
    // they are replaced (the report migration; a replaced function keeps its privileges). Either one alone holds the rule, so
    // these two variants drop both.
    ["the door keeps its default grant to everyone", "off", dropLine("revoke all on function public.reading_group_door(text, uuid) from public, anon, authenticated;\n"), [164], REPORTS, { also: { [DISCOVER]: dropLine("revoke all on function public.reading_group_door(text, uuid) from public, anon, authenticated;\n") } }],
    ["ON: Find keeps the API roles' default grants", "on", dropLine("revoke all on function public.find_reading_groups(text, text, text, integer) from public, anon, authenticated;\n"), [164], REPORTS, { also: { [DISCOVER]: dropLine("revoke all on function public.find_reading_groups(text, text, text, integer) from public, anon, authenticated;\n") } }],
    ["ON: the last-post trigger keeps the API roles' default grants", "on", dropLine("revoke all on function public.reading_group_posts_last_post() from public, anon, authenticated;\n"), [164], DISCOVER],
    ["the ask runs as its owner", "off", (sql) => sql.replace("p_display_name text, p_picture_url text)\nreturns text\nlanguage plpgsql\nsecurity invoker", "p_display_name text, p_picture_url text)\nreturns text\nlanguage plpgsql\nsecurity definer"), [164], DISCOVER],
    ["the listing function without its empty search path", "off", (sql) => sql.replace("p_join_rule text, p_description text)\nreturns text\nlanguage plpgsql\nsecurity invoker\nset search_path = ''\n", "p_join_rule text, p_description text)\nreturns text\nlanguage plpgsql\nsecurity invoker\n"), [164], REPORTS],
    ["the last-post trigger runs as its owner", "off", (sql) => sql.replace("returns trigger\nlanguage plpgsql\nsecurity invoker", "returns trigger\nlanguage plpgsql\nsecurity definer"), [164], DISCOVER],
    ["join runs as its owner", "off", (sql) => sql.replace("p_display_name text, p_picture_url text, p_today date, p_journey uuid)\nreturns text\nlanguage plpgsql\nsecurity invoker", "p_display_name text, p_picture_url text, p_today date, p_journey uuid)\nreturns text\nlanguage plpgsql\nsecurity definer"), [137, 164], GROUP_DAYS],
    ["two waiting requests by one person in a group", "off", dropLine("create unique index if not exists reading_group_requests_waiting_key\n  on public.reading_group_requests (group_id, user_id)\n  where decided_at is null;\n"), [165], DISCOVER],
    ["one request per person and group, ever", "off", (sql) => sql.replace("  on public.reading_group_requests (group_id, user_id)\n  where decided_at is null;", "  on public.reading_group_requests (group_id, user_id);"), [165], DISCOVER],
    ["one waiting request per person, in every group", "off", (sql) => sql.replace("  on public.reading_group_requests (group_id, user_id)\n  where decided_at is null;", "  on public.reading_group_requests (user_id)\n  where decided_at is null;"), [165], DISCOVER],
    ["a request's name of any length", "off", (sql) => sql.replace("check (char_length(display_name) between 1 and 40)", "check (char_length(display_name) >= 0)"), [165], DISCOVER],
    ["a request's picture from anywhere", "off", (sql) => sql.replace("picture_url ~ '^https://img\\.clerk\\.com/[^[:space:]]+$'", "picture_url ~ '^http'"), [165], DISCOVER],
    ["an answer of any word", "off", (sql) => sql.replace("check (decision is null or decision in ('welcomed', 'declined', 'lapsed'))", "check (true)"), [165], DISCOVER],
    ["an answer without its time", "off", (sql) => sql.replace(",\n  constraint reading_group_requests_decided_check check ((decision is null) = (decided_at is null))", ""), [165], DISCOVER],
    ["requests stay when their account goes", "off", (sql) => sql.replace("  user_id      text        not null references public.users_profile (id) on delete cascade,", "  user_id      text        not null references public.users_profile (id),"), [165], DISCOVER],
    ["requests stay when their group goes", "off", (sql) => sql.replace("  group_id     uuid        not null references public.reading_groups (id) on delete cascade,", "  group_id     uuid        not null references public.reading_groups (id),"), [165], DISCOVER],
    // Prompt 50b: reports answered at once (report_in_group), checks 162 and 166 to 173.
    ["a fresh account's report counts", "off", (sql) => sql.replace("       and r.overturned_at is null\n       and u.created_at <= now() - interval '7 days';", "       and r.overturned_at is null;"), [166], REPORTS],
    ["one report hides a post", "off", (sql) => sql.replace("      if v_weighted >= 2 then\n        update public.reading_group_posts", "      if v_weighted >= 1 then\n        update public.reading_group_posts"), [166], REPORTS],
    ["a worried report counts against the person", "off", (sql) => sql.replace("       and r.reason <> 'worried'\n       and r.overturned_at is null", "       and r.overturned_at is null"), [167], REPORTS],
    ["a person may report a post twice", "off", (sql) => sql.replace(/create unique index if not exists reading_group_reports_post_key\s+on public\.reading_group_reports \(reporter_id, post_id\)\s+where post_id is not null;/, ""), [166, 171], REPORTS],
    ["the leader is removed like a member", "off", (sql) => sql.replace("        if p_reported = g.leader_id then\n          v_struck := p_reported;\n        elsif exists", "        if false then\n          v_struck := p_reported;\n        elsif exists"), [168], REPORTS],
    ["two reports delist a group", "off", (sql) => sql.replace("if v_weighted >= 3 and g.delisted_at is null then", "if v_weighted >= 2 and g.delisted_at is null then"), [169], REPORTS],
    ["a delisted group can be listed again", "off", (sql) => sql.replace("    if g.delisted_at is not null then return 'delisted'; end if;\n", ""), [169], REPORTS],
    ["a delisted group is still found", "off", (sql) => sql.replace("         and g.delisted_at is null\n", ""), [162, 169], REPORTS],
    ["the door opens a delisted group", "off", (sql) => sql.replace("  if g.visibility <> 'discoverable' or g.delisted_at is not null then return 'closed'; end if;", "  if g.visibility <> 'discoverable' then return 'closed'; end if;"), [169], REPORTS],
    ["Find lists a group the person reported", "off", (sql) => sql.replace("         and not exists (select 1 from public.reading_group_reports r\n                          where r.group_id = g.id and r.reporter_id = p_user\n                            and r.post_id is null and r.reported_user_id is null)\n", ""), [162], REPORTS],
    // The same group is guarded twice (the condition, and new voices: every reporter there has reported in it), so its
    // variant removes both.
    ["a second strike in the same group bars", "off", (sql) => sql.replace("        elsif prof.groups_upheld_group is distinct from p_group then", "        else").replace("          if v_new >= 2 then\n", "          if true then\n"), [170], REPORTS],
    ["no bar at the second strike", "off", (sql) => sql.replace("            perform public.bar_from_reading_groups(v_struck);\n", ""), [170], REPORTS],
    ["the same reporters bar someone in a second group", "off", (sql) => sql.replace("          if v_new >= 2 then\n", "          if true then\n"), [170], REPORTS],
    ["one new voice bars", "off", (sql) => sql.replace("          if v_new >= 2 then\n", "          if v_new >= 1 then\n"), [170], REPORTS],
    ["a reporter of the first group is a new voice", "off", (sql) => sql.replace("                              where e.group_id = prof.groups_upheld_group and e.reporter_id = r.reporter_id);", "                              where false);"), [170], REPORTS],
    ["a report's resolution without its time", "off", (sql) => sql.replace("  check ((resolution is null) = (resolved_at is null));", "  check (true);"), [171], REPORTS],
    ["the app may answer reports itself", "off", (sql) => sql + "\ngrant execute on function public.report_in_group(text, uuid, uuid, text, text) to authenticated;", [172], REPORTS],
    ["an overturned report still counts", "off", (sql) => sql.replace("       and r.overturned_at is null\n", ""), [173], REPORTS],
    ["a report overturned before it is answered", "off", (sql) => sql.replace("  check (overturned_at is null or resolved_at is not null);", "  check (true);"), [173], REPORTS],
    ["report_in_group keeps its default grant to everyone", "off", dropLine("revoke all on function public.report_in_group(text, uuid, uuid, text, text) from public, anon, authenticated;\n"), [172], REPORTS],
    ["ON: report_in_group keeps the API roles' default grants", "on", dropLine("revoke all on function public.report_in_group(text, uuid, uuid, text, text) from public, anon, authenticated;\n"), [172], REPORTS],
    // Prompt 43b: the Bible in four translations, checks 174 to 178.
    ["no check on the profile's Bible translation", "off", (sql) => sql.replace("    check (bible_translation in ('BSB', 'KJV', 'WEB', 'ASV'));", "    check (true);"), [175], BIBLE],
    ["no check on an entry's scripture translation", "off", (sql) => sql.replace("    check (scripture_translation in ('BSB', 'KJV', 'WEB', 'ASV'));", "    check (true);"), [175], BIBLE],
    ["no check on an affirmation's verse translation", "off", (sql) => sql.replace("    check (verse_translation in ('BSB', 'KJV', 'WEB', 'ASV'));", "    check (true);"), [175], BIBLE],
    ["a profile starts in the KJV", "off", (sql) => sql.replace("bible_translation text not null default 'BSB';", "bible_translation text not null default 'KJV';"), [176], BIBLE],
    ["the app's grants leave out the Bible translation", "off", (sql) => sql.replace(/, bible_translation\)/g, ")"), [174], BIBLE],
    ["the app may write an entry's scripture translation", "off", (sql) => sql + "\ngrant update (scripture_translation) on public.journal_entries to authenticated;", [177], BIBLE],
    ["the app may write an affirmation's verse translation", "off", (sql) => sql + "\ngrant update (verse_translation) on public.daily_affirmations to authenticated;", [177], BIBLE],
    ["the Bible's text bucket is public", "off", (sql) => sql.replace("values ('bible-text', 'bible-text', false,", "values ('bible-text', 'bible-text', true,").replace("      public = false,", "      public = true,"), [178], BIBLE],
    ["a storage policy lets the app read the Bible's text", "off", (sql) => sql + "\ncreate policy bible_text_read_any on storage.objects for select to authenticated using (bucket_id = 'bible-text');", [178], BIBLE],
    // Short plans and the plans saved for later (prompt 54, its own migration).
    ["the catalog lacks one short plan", "off", (sql) => sql.replace("  ('short-33', 'short', 'days', 8),\n", ""), [106], SHORT],
    ["a short plan may be any length", "off", (sql) => sql.replace("span = 'days' and total_days between 3 and 40", "span = 'days'"), [179], SHORT],
    ["a short plan may have a year's span", "off", (sql) => sql.replace("then span = 'days' and total_days between 3 and 40", "then total_days between 3 and 40"), [179], SHORT],
    ["a calendar plan may be any length", "off", (sql) => sql.replace("else span <> 'days' and total_days in (181, 365, 730, 1095, 1460) end", "else span <> 'days' end"), [179], SHORT],
    ["a calendar plan may have the span of days", "off", (sql) => sql.replace("else span <> 'days' and total_days in", "else total_days in"), [179], SHORT],
    ["a plan may have any arrangement", "off", (sql) => sql.replace("check (arrangement in ('traditional', 'chronological', 'balanced', 'short'));", "check (true);"), [179], SHORT],
    ["a plan may have any span", "off", (sql) => sql.replace("check (span in ('6_months', '1_year', '2_years', '3_years', '4_years', 'days'));", "check (true);"), [179], SHORT],
    ["a group may read a short plan (no trigger)", "off", dropLine(/create trigger reading_groups_plan_check\s+before insert or update of plan_id on public\.reading_groups\s+for each row execute function public\.reading_groups_plan_check\(\);/), [180], SHORT],
    ["a group may be moved to a short plan (the trigger asks at the insert alone)", "off", (sql) => sql.replace("before insert or update of plan_id on public.reading_groups", "before insert on public.reading_groups"), [180], SHORT],
    ["the trigger refuses an unknown plan as a short one", "off", (sql) => sql.replace("if exists (select 1 from public.reading_plans p where p.id = new.plan_id and p.arrangement = 'short') then", "if not exists (select 1 from public.reading_plans p where p.id = new.plan_id and p.arrangement <> 'short') then"), [180], SHORT],
    ["the trigger refuses every plan", "off", (sql) => sql.replace(" and p.arrangement = 'short') then", ") then"), [180], SHORT],
    ["a plan may be saved twice (no primary key)", "off", (sql) => sql.replace("  created_at timestamptz not null default now(),\n  primary key (user_id, plan_id)\n);\n\n-- 4.", "  created_at timestamptz not null default now()\n);\n\n-- 4."), [181], SHORT],
    ["one person saves a plan and nobody else can (the key is the plan alone)", "off", (sql) => sql.replace("  primary key (user_id, plan_id)\n);\n\n-- 4.", "  primary key (plan_id)\n);\n\n-- 4."), [181], SHORT],
    ["a plan the catalog lacks may be saved", "off", (sql) => sql.replace("  plan_id    text        not null references public.reading_plans (id),\n  created_at", "  plan_id    text        not null,\n  created_at"), [181], SHORT],
    ["a person sees everyone's saved plans", "off", (sql) => sql.replace("create policy plan_bookmarks_select_own on public.plan_bookmarks\n  for select to authenticated\n  using (user_id = (select public.requesting_user_id()));", "create policy plan_bookmarks_select_own on public.plan_bookmarks\n  for select to authenticated\n  using (true);"), [181, 183], SHORT],
    ["the delete policy on saved plans does not name the person", "off", (sql) => sql.replace("create policy plan_bookmarks_delete_own on public.plan_bookmarks\n  for delete to authenticated\n  using (user_id = (select public.requesting_user_id()));", "create policy plan_bookmarks_delete_own on public.plan_bookmarks\n  for delete to authenticated\n  using (true);"), [183], SHORT],
    ["the insert policy on saved plans does not name the person", "off", (sql) => sql.replace("create policy plan_bookmarks_insert_own on public.plan_bookmarks\n  for insert to authenticated\n  with check (user_id = (select public.requesting_user_id()));", "create policy plan_bookmarks_insert_own on public.plan_bookmarks\n  for insert to authenticated\n  with check (true);"), [183], SHORT],
    ["row level security off on the saved plans", "off", (sql) => sql.replace("alter table public.plan_bookmarks enable row level security;", "alter table public.plan_bookmarks disable row level security;"), [181, 183], SHORT],
    ["the app may name the person of a saved plan", "off", (sql) => sql.replace("grant insert (plan_id) on public.plan_bookmarks to authenticated;", "grant insert (user_id, plan_id) on public.plan_bookmarks to authenticated;"), [182], SHORT],
    ["the app may set the time of a saved plan", "off", (sql) => sql.replace("grant insert (plan_id) on public.plan_bookmarks to authenticated;", "grant insert (plan_id, created_at) on public.plan_bookmarks to authenticated;"), [182], SHORT],
    ["the app may change a saved plan", "off", (sql) => sql + "\ngrant update on public.plan_bookmarks to authenticated;", [182], SHORT],
    ["a visitor may read the saved plans", "off", (sql) => sql + "\ngrant select on public.plan_bookmarks to anon;", [182], SHORT],
    ["ON: the saved plans keep the API roles' default grants", "on", dropLine("revoke all on public.plan_bookmarks from public, anon, authenticated;"), [182], SHORT],
    ["the server may not read the saved plans", "off", dropLine("grant select, insert, update, delete on public.plan_bookmarks to service_role;"), [183], SHORT],
    ["saved plans do not go with the account (no cascade)", "off", (sql) => sql.replace("references public.users_profile (id) on delete cascade,", "references public.users_profile (id),"), [183], SHORT],
    // Highlights and saved verses (prompt 52, its own migration), checks 184 to 188.
    ["the update policy on marks has no with check", "off", (sql) => sql.replace(/(create policy bible_marks_update_own [^;]+?)\s+with check [^;]+;/, "$1;"), [188], MARKS],
    ["the insert policy on marks does not name the person", "off", (sql) => sql.replace(/(create policy bible_marks_insert_own [^;]+? with check )[^;]+;/, "$1(true);"), [187, 188], MARKS],
    ["a person sees everyone's marks", "off", (sql) => sql.replace(/(create policy bible_marks_select_own [^;]+? using )[^;]+;/, "$1(true);"), [186, 188], MARKS],
    ["the update policy on marks does not name the person", "off", (sql) => sql.replace(/(create policy bible_marks_update_own [^;]+? using )[^;]+;/, "$1(true) with check (true);"), [186, 188], MARKS],
    ["the delete policy on marks does not name the person", "off", (sql) => sql.replace(/(create policy bible_marks_delete_own [^;]+? using )[^;]+;/, "$1(true);"), [186, 188], MARKS],
    ["the update grant on marks without the key's columns", "off", (sql) => sql.replace("grant update (book, chapter, verse, color, saved_at) on public.bible_marks to authenticated;", "grant update (color, saved_at) on public.bible_marks to authenticated;"), [184, 188], MARKS],
    ["the update grant on marks without the color", "off", (sql) => sql.replace("grant update (book, chapter, verse, color, saved_at) on public.bible_marks to authenticated;", "grant update (book, chapter, verse, saved_at) on public.bible_marks to authenticated;"), [184, 188], MARKS],
    ["the app may name the person of a new mark", "off", (sql) => sql.replace("grant insert (book, chapter, verse, color, saved_at) on public.bible_marks to authenticated;", "grant insert (user_id, book, chapter, verse, color, saved_at) on public.bible_marks to authenticated;"), [187, 188], MARKS],
    ["the app may change whose a mark is", "off", (sql) => sql.replace("grant update (book, chapter, verse, color, saved_at) on public.bible_marks to authenticated;", "grant update (user_id, book, chapter, verse, color, saved_at) on public.bible_marks to authenticated;"), [187, 188], MARKS],
    ["a mark of any color", "off", (sql) => sql.replace("check (color in ('rose', 'gold', 'sage', 'lavender'))", "check (true)"), [185], MARKS],
    ["a mark in any book", "off", (sql) => sql.replace("check (book ~ '^[1-3A-Z][A-Z]{2}$')", "check (true)"), [185], MARKS],
    ["a mark in any chapter", "off", (sql) => sql.replace("check (chapter between 1 and 150)", "check (true)"), [185], MARKS],
    ["a mark on any verse", "off", (sql) => sql.replace("check (verse between 1 and 176)", "check (true)"), [185], MARKS],
    ["a mark with neither a color nor a save", "off", (sql) => sql.replace("check (color is not null or saved_at is not null)", "check (true)"), [185], MARKS],
    ["one mark for a whole chapter (the key without the verse)", "off", (sql) => sql.replace("primary key (user_id, book, chapter, verse),", "primary key (user_id, book, chapter),"), [184], MARKS],
    ["marks do not go with the account (no cascade)", "off", (sql) => sql.replace("references public.users_profile (id) on delete cascade,", "references public.users_profile (id),"), [188], MARKS],
    ["row level security off on the marks", "off", (sql) => sql.replace("alter table public.bible_marks enable row level security;", "alter table public.bible_marks disable row level security;"), [186, 188], MARKS],
    ["a visitor may read the marks", "off", (sql) => sql + "\ngrant select on public.bible_marks to anon;", [187, 188], MARKS],
    ["the server may not read the marks", "off", dropLine("grant select, insert, update, delete on public.bible_marks to service_role;"), [188], MARKS],
    ["ON: the marks keep the API roles' default grants", "on", dropLine("revoke all on public.bible_marks from public, anon, authenticated;"), [187, 188], MARKS],
    // A leader reads posts before the group does (prompt 50c, its own migration), checks 189 to 196.
    ["a group begins with posts waiting for its leader", "off", (sql) => sql.replace("approve_posts boolean not null default false;", "approve_posts boolean not null default true;"), [189], APPROVAL],
    ["a new leader keeps the switch", "off", (sql) => sql.replace("  new.approve_posts := false;\n", ""), [189], APPROVAL],
    ["any change of a group turns the switch off", "off", (sql) => sql.replace("  before update of leader_id on public.reading_groups\n  for each row when (old.leader_id is distinct from new.leader_id)\n", "  before update on public.reading_groups\n  for each row\n"), [189], APPROVAL],
    ["every member reads what waits", "off", (sql) => sql.replace("where g.id = group_id and g.leader_id = (select public.requesting_user_id()))\n        and not", "where g.id = group_id)\n        and not"), [190], APPROVAL],
    ["the writer does not see their own post wait", "off", (sql) => sql.replace("    user_id = (select public.requesting_user_id())\n    or (declined_at is null", "    (declined_at is null"), [190, 191], APPROVAL],
    ["a visitor may read what waits", "off", (sql) => sql + "\ngrant select on public.reading_group_waiting_posts to anon;", [190, 192], APPROVAL],
    ["row level security off on what waits", "off", (sql) => sql.replace("alter table public.reading_group_waiting_posts enable row level security;", "alter table public.reading_group_waiting_posts disable row level security;"), [190, 191, 192], APPROVAL],
    ["the leader goes on seeing what they declined", "off", (sql) => sql.replace("    or (declined_at is null\n        and created_at >", "    or (created_at >"), [191], APPROVAL],
    ["what waits never ends for the leader", "off", (sql) => sql.replace("        and created_at > now() - interval '7 days'\n", ""), [191], APPROVAL],
    ["what waits ends for the leader a day early", "off", (sql) => sql.replace("        and created_at > now() - interval '7 days'\n", "        and created_at > now() - interval '6 days'\n"), [191], APPROVAL],
    ["a block does not hide what waits", "off", (sql) => sql.replace("\n        and not private.blocked_either_way(user_id)", ""), [191], APPROVAL],
    ["a waiting post of any length", "off", (sql) => sql.replace("check (char_length(body) between 1 and 1000)", "check (true)"), [192], APPROVAL],
    ["a waiting post on any day", "off", (sql) => sql.replace("check (day between 1 and 1460)", "check (true)"), [192], APPROVAL],
    ["a reply to another day waits (no trigger)", "off", dropLine(/create trigger reading_group_waiting_posts_reply_check\s+before insert on public\.reading_group_waiting_posts\s+for each row execute function public\.reading_group_posts_reply_check\(\);/), [192], APPROVAL],
    ["the app writes what waits", "off", (sql) => sql + "\ngrant insert on public.reading_group_waiting_posts to authenticated;\ncreate policy waiting_insert_any on public.reading_group_waiting_posts for insert to authenticated with check (true);", [192], APPROVAL],
    ["the app deletes what waits", "off", (sql) => sql + "\ngrant delete on public.reading_group_waiting_posts to authenticated;", [192], APPROVAL],
    ["the app answers what waits", "off", (sql) => sql + "\ngrant execute on function public.answer_waiting_post(text, uuid, boolean) to authenticated;", [192], APPROVAL],
    ["ON: what waits keeps the API roles' default grants", "on", dropLine("revoke all on public.reading_group_waiting_posts from public, anon, authenticated;"), [192], APPROVAL],
    ["ON: anyone may answer what waits by default", "on", dropLine("revoke all on function public.answer_waiting_post(text, uuid, boolean) from public, anon, authenticated;"), [192], APPROVAL],
    ["the server may not write what waits", "off", dropLine("grant select, insert, update, delete on public.reading_group_waiting_posts to service_role;"), [193], APPROVAL],
    ["approved and still waiting", "off", (sql) => sql.replace("  delete from public.reading_group_waiting_posts where id = p_post;\n  return 'approved';", "  return 'approved';"), [193], APPROVAL],
    ["approved with the time it was written", "off", (sql) => sql.replace("(id, group_id, user_id, day, parent_id, body)\n    values (w.id, w.group_id, w.user_id, w.day, w.parent_id, w.body);", "(id, group_id, user_id, day, parent_id, body, created_at)\n    values (w.id, w.group_id, w.user_id, w.day, w.parent_id, w.body, w.created_at);"), [193], APPROVAL],
    ["approved under another id", "off", (sql) => sql.replace("    values (w.id, w.group_id,", "    values (gen_random_uuid(), w.group_id,"), [193], APPROVAL],
    ["a reply approved as a post of its own", "off", (sql) => sql.replace("w.day, w.parent_id, w.body);", "w.day, null, w.body);"), [193], APPROVAL],
    ["a declined post is approved later", "off", (sql) => sql.replace("  if not found or w.declined_at is not null or w.created_at", "  if not found or w.created_at"), [193], APPROVAL],
    ["anyone answers", "off", (sql) => sql.replace("where g.id = v_group and g.leader_id = p_leader for update;", "where g.id = v_group for update;"), [194], APPROVAL],
    ["answered after 7 days", "off", (sql) => sql.replace(" or w.created_at <= now() - interval '7 days'\n", "\n"), [194], APPROVAL],
    ["a leader answers a person they blocked", "off", (sql) => sql.replace("                 where (b.blocker_id = p_leader and b.blocked_id = w.user_id)\n                    or (", "                 where ("), [194], APPROVAL],
    ["a leader answers a person who blocked them", "off", (sql) => sql.replace("\n                    or (b.blocker_id = w.user_id and b.blocked_id = p_leader)", ""), [194], APPROVAL],
    ["a member who leaves leaves what waits behind", "off", (sql) => sql.replace("  delete from public.reading_group_waiting_posts where group_id = new.group_id and user_id = new.user_id;\n", ""), [195], APPROVAL],
    ["one who leaves takes everyone's", "off", (sql) => sql.replace("where group_id = new.group_id and user_id = new.user_id;", "where group_id = new.group_id;"), [195], APPROVAL],
    ["a deleted post leaves its replies waiting", "off", (sql) => sql.replace("parent_id   uuid        references public.reading_group_posts (id) on delete cascade,", "parent_id   uuid        references public.reading_group_posts (id) on delete set null,"), [195], APPROVAL],
    ["what waits does not go with the account (no cascade)", "off", (sql) => sql.replace("references public.users_profile (id) on delete cascade,", "references public.users_profile (id),"), [196], APPROVAL],
    ["what waits does not go with the group (no cascade)", "off", (sql) => sql.replace("references public.reading_groups (id) on delete cascade,", "references public.reading_groups (id),"), [196], APPROVAL],
    // Prompt 55: friends. A pair ordered by the database's own collation instead of by its bytes cannot be told here (this
    // database sorts by bytes); check 200 tells it on a hosted project.
    ["the app reads who is friends with whom", "off", (sql) => sql + "\ngrant select on public.friendships to authenticated;", [197], FRIENDS],
    ["row level security off on the requests of friends", "off", (sql) => sql.replace("alter table public.friend_requests enable row level security;", "alter table public.friend_requests disable row level security;"), [197], FRIENDS],
    ["a policy opens the names of friends", "off", (sql) => sql + "\ndrop policy if exists friend_profiles_any on public.friend_profiles;\ncreate policy friend_profiles_any on public.friend_profiles for select to authenticated using (true);", [197], FRIENDS],
    ["the app runs another person's Friends view", "off", (sql) => sql + "\ngrant execute on function public.friends_home(text) to authenticated;", [197], FRIENDS],
    ["ON: the tables of friends keep the API roles' default grants", "on", dropLine(/revoke all on public\.friend_profiles, public\.friendships, public\.friend_requests, public\.friend_reports\s+from public, anon, authenticated;/), [197], FRIENDS],
    // Two migrations revoke it (writing a function again keeps its grants), so both are broken.
    ["ON: anyone may ask a friend by default", "on", dropLine("revoke all on function public.ask_friend(text, text, text) from public, anon, authenticated;"), [197], FRIENDS, { also: { [LINKS]: dropLine("revoke all on function public.ask_friend(text, text, text) from public, anon, authenticated;") } }],
    ["ON: anyone may strike a person by default", "on", dropLine("revoke all on function public.strike_friend(text, text[]) from public, anon, authenticated;"), [197], FRIENDS],
    ["the server may not write friends", "off", dropLine(/grant select, insert, update, delete\s+on public\.friend_profiles, public\.friendships, public\.friend_requests, public\.friend_reports to service_role;/), [197, 199], FRIENDS],
    ["the app opens itself to new friends again", "off", (sql) => sql + "\ngrant update (friends_closed_at) on public.users_profile to authenticated;", [198], FRIENDS],
    ["a person with no name for friends asks", "off", (sql) => sql.replace("  if not exists (select 1 from public.friend_profiles f where f.user_id = p_user) then return 'no_profile'; end if;\n  if exists (select 1 from public.user_blocks b", "  if exists (select 1 from public.user_blocks b"), [199], LINKS],
    ["one's own code asks oneself", "off", (sql) => sql.replace("  if v_to = p_user then return 'self'; end if;\n", ""), [199, 204], LINKS],
    ["a yes leaves the request", "off", (sql) => sql.replace("  delete from public.friend_requests r\n   where (r.from_id = p_from and r.to_id = p_user) or (r.from_id = p_user and r.to_id = p_from);\n", ""), [200], FRIENDS],
    ["the one who says yes is kept as the one who asked", "off", (sql) => sql.replace("greatest(p_user collate \"C\", p_from collate \"C\"), p_from);", "greatest(p_user collate \"C\", p_from collate \"C\"), p_user);"), [200], FRIENDS],
    ["a yes that nobody asked for", "off", (sql) => sql.replace("                    and r.created_at > now() - interval '30 days') then\n    return 'gone';", "                    and r.created_at > now() - interval '30 days') then\n    null;"), [200, 202, 203], FRIENDS],
    ["two who ask each other wait for ever", "off", (sql) => sql.replace("                 where r.from_id = v_to and r.to_id = p_user and r.created_at > now() - interval '30 days') then", "                 where false) then"), [201, 202], LINKS],
    ["the second to ask is kept as the one who asked", "off", (sql) => sql.replace("greatest(p_user collate \"C\", v_to collate \"C\"), v_to);", "greatest(p_user collate \"C\", v_to collate \"C\"), p_user);"), [201, 202], LINKS],
    ["'Not now' is told: the request goes", "off", (sql) => sql.replace("    update public.friend_requests set passed_at = now() where from_id = p_from and to_id = p_user;", "    delete from public.friend_requests where from_id = p_from and to_id = p_user;"), [202], FRIENDS],
    ["'Not now' is told: the asker's list leaves it out", "off", (sql) => sql.replace("where r.from_id = p_user and r.created_at > now() - interval '30 days'), '[]'::jsonb))", "where r.from_id = p_user and r.passed_at is null and r.created_at > now() - interval '30 days'), '[]'::jsonb))"), [202], FRIENDS],
    ["'Not now' still shows the request", "off", (sql) => sql.replace("               where r.to_id = p_user and r.passed_at is null and r.created_at", "               where r.to_id = p_user and r.created_at"), [202], FRIENDS],
    ["'Not now' still counts it", "off", (sql) => sql.replace("                 where r.to_id = p_user and r.passed_at is null and r.created_at > now() - interval '30 days'),", "                 where r.to_id = p_user and r.created_at > now() - interval '30 days'),"), [202], FRIENDS],
    ["a yes after 'Not now' without a new ask", "off", (sql) => sql.replace("where r.from_id = p_from and r.to_id = p_user and r.passed_at is null\n", "where r.from_id = p_from and r.to_id = p_user\n"), [202], FRIENDS],
    ["a request shows for ever", "off", (sql) => sql.replace("r.passed_at is null and r.created_at > now() - interval '30 days'\n                 and exists", "r.passed_at is null\n                 and exists"), [203], FRIENDS],
    ["a request can be answered for ever", "off", (sql) => sql.replace("                  where r.from_id = p_from and r.to_id = p_user and r.passed_at is null\n                    and r.created_at > now() - interval '30 days') then", "                  where r.from_id = p_from and r.to_id = p_user and r.passed_at is null) then"), [203], FRIENDS],
    ["asking back makes friends for ever", "off", (sql) => sql.replace("where r.from_id = v_to and r.to_id = p_user and r.created_at > now() - interval '30 days') then", "where r.from_id = v_to and r.to_id = p_user) then"), [203], LINKS],
    ["a request that ended cannot be sent again", "off", (sql) => sql.replace("  delete from public.friend_requests r where r.from_id = p_user and r.created_at <= now() - interval '30 days';\n", ""), [203, 206], LINKS],
    ["a request ends a day early", "off", (sql) => sql.replaceAll("interval '30 days'", "interval '29 days'"), [203], FRIENDS],
    ["anyone is asked without a code", "off", (sql) => sql.replace("                     where a.user_id = p_user and a.left_at is null and b.user_id = v_to and b.left_at is null) then\n    return 'invalid';", "                     where a.user_id = p_user and a.left_at is null and b.user_id = v_to and b.left_at is null) then\n    null;"), [204], LINKS],
    ["a member who left the group is asked", "off", (sql) => sql.replace("b.user_id = v_to and b.left_at is null) then", "b.user_id = v_to) then"), [204], LINKS],
    ["a person who left the group asks", "off", (sql) => sql.replace("where a.user_id = p_user and a.left_at is null and b.user_id", "where a.user_id = p_user and b.user_id"), [204], LINKS],
    ["one who is not in Friends sees who waits", "off", (sql) => sql.replace("\n                 and exists (select 1 from public.friend_profiles f where f.user_id = p_user)", ""), [204], FRIENDS],
    ["one who is not in Friends says yes", "off", (sql) => sql.replace("  if not exists (select 1 from public.friend_profiles f where f.user_id = p_user) then return 'no_profile'; end if;\n  if public.friend_count(p_user) >= 150 or public.friend_count(p_from)", "  if public.friend_count(p_user) >= 150 or public.friend_count(p_from)"), [204], FRIENDS],
    ["a block leaves the friendship and the requests", "off", dropLine(/create trigger friend_block_ends\s+after insert on public\.user_blocks\s+for each row execute function public\.friend_block_ends\(\);/), [205, 207], FRIENDS],
    ["a block leaves the friendship", "off", (sql) => sql.replace("  delete from public.friendships f\n   where f.user_low = least(new.blocker_id", "  perform 1 from public.friendships f\n   where f.user_low = least(new.blocker_id"), [205, 207], FRIENDS],
    ["a block leaves the requests", "off", (sql) => sql.replace("  delete from public.friend_requests r\n   where (r.from_id = new.blocker_id", "  perform 1 from public.friend_requests r\n   where (r.from_id = new.blocker_id"), [205, 207], FRIENDS],
    ["a block ends only what the one who blocks asked", "off", (sql) => sql.replace("(r.from_id = new.blocker_id and r.to_id = new.blocked_id) or (r.from_id = new.blocked_id and r.to_id = new.blocker_id);", "(r.from_id = new.blocker_id and r.to_id = new.blocked_id);"), [205], FRIENDS],
    ["the person one blocked is asked", "off", (sql) => sql.replace("(b.blocker_id = p_user and b.blocked_id = v_to) or (b.blocker_id = v_to and b.blocked_id = p_user))\n     or exists", "(b.blocker_id = v_to and b.blocked_id = p_user))\n     or exists"), [205], LINKS],
    ["a person who blocked one is asked", "off", (sql) => sql.replace("(b.blocker_id = p_user and b.blocked_id = v_to) or (b.blocker_id = v_to and b.blocked_id = p_user))\n     or exists", "(b.blocker_id = p_user and b.blocked_id = v_to))\n     or exists"), [205], LINKS],
    ["any number of requests waits", "off", dropLine("  if (select count(*) from public.friend_requests r where r.from_id = p_user) >= 20 then return 'limit'; end if;\n"), [206], LINKS],
    ["any number of friends, asking", "off", dropLine("  if public.friend_count(p_user) >= 150 then return 'full'; end if;\n"), [206], LINKS],
    ["any number of friends, answering", "off", dropLine("  if public.friend_count(p_user) >= 150 or public.friend_count(p_from) >= 150 then return 'full'; end if;\n"), [206], FRIENDS],
    ["any number of friends for the one who asked", "off", (sql) => sql.replace("if public.friend_count(p_user) >= 150 or public.friend_count(p_from) >= 150 then", "if public.friend_count(p_user) >= 150 then"), [206], FRIENDS],
    ["any number of friends, asking back", "off", (sql) => sql.replace("    if public.friend_count(p_user) >= 150 or public.friend_count(v_to) >= 150 then return 'full'; end if;\n", ""), [206], LINKS],
    ["149 friends are the most", "off", (sql) => sql.replaceAll(">= 150", ">= 149"), [206], FRIENDS],
    ["a stranger reports", "off", (sql) => sql.replace("                      where r.from_id = p_reported and r.to_id = p_user) then\n    return 'invalid';", "                      where r.from_id = p_reported and r.to_id = p_user) then\n    null;"), [207], ASKED],
    ["a report leaves the friendship", "off", (sql) => sql.replace(/  insert into public\.user_blocks \(blocker_id, blocked_id, blocked_name\) values \(p_user, p_reported, v_name\)\n    on conflict \(blocker_id, blocked_id\) do nothing;\n/, ""), [207, 208], ASKED],
    ["one person's reports are kept twice", "off", dropLine("create unique index if not exists friend_reports_person_key\n  on public.friend_reports (reporter_id, reported_user_id) where request_id is null;\n"), [207, 214], ASKED],
    ["a new account's report counts", "off", (sql) => sql.replace(" and r.overturned_at is null\n     and u.created_at <= now() - interval '7 days';", " and r.overturned_at is null;"), [208], ASKED],
    ["one report closes", "off", (sql) => sql.replace("if coalesce(array_length(v_voices, 1), 0) >= 2 then", "if coalesce(array_length(v_voices, 1), 0) >= 1 then"), [207, 208], ASKED],
    ["closing leaves the requests waiting", "off", dropLine("    delete from public.friend_requests where from_id = p_person;\n"), [208], ASKED],
    ["a closed person asks", "off", (sql) => sql.replace("where u.id = p_user and u.friends_closed_at is not null) then", "where false) then"), [208], LINKS],
    ["a closed person cannot say yes by asking back", "off", (sql) => sql.replace("  -- A link nobody has accepted yet", "  if exists (select 1 from public.users_profile u where u.id = p_user and u.friends_closed_at is not null) then return 'closed'; end if;\n  -- A link nobody has accepted yet"), [208], LINKS],
    ["the third report bars", "off", dropLine("    if v_new < 2 then return 'noted'; end if;\n"), [209], ASKED],
    ["the people who closed it bar", "off", (sql) => sql.replace("                          and e.created_at <= prof.friends_closed_at);", "                          and false);"), [209], ASKED],
    ["nobody bars after closing", "off", (sql) => sql.replace("                          and e.created_at <= prof.friends_closed_at);", "                          );"), [209], ASKED],
    ["the people of a group's strike bar among friends", "off", dropLine("    if v_new < 2 then return 'closed'; end if;\n"), [210], ASKED],
    ["a strike in a group counts for nothing", "off", (sql) => sql.replace("    if prof.groups_upheld_at is null then return 'closed'; end if;", "    return 'closed';"), [210], ASKED],
    ["a bar leaves the person in Friends", "off", dropLine(/create trigger friend_bar_ends\s+after update of groups_barred_at on public\.users_profile\s+for each row when \(old\.groups_barred_at is null and new\.groups_barred_at is not null\)\s+execute function public\.friend_bar_ends\(\);/), [209, 211], FRIENDS],
    ["a bar leaves the requests to the person", "off", dropLine("  delete from public.friend_requests where to_id = new.id;\n"), [211], FRIENDS],
    ["any change of a profile takes the person out of Friends", "off", (sql) => sql.replace("  after update of groups_barred_at on public.users_profile\n  for each row when (old.groups_barred_at is null and new.groups_barred_at is not null)\n", "  after update on public.users_profile\n  for each row\n"), [211], FRIENDS],
    ["a barred person of the same group is asked", "off", (sql) => sql.replace("     or exists (select 1 from public.users_profile u where u.id = v_to and u.groups_barred_at is not null) then", "     then"), [211], LINKS],
    ["a report undone on appeal still counts", "off", (sql) => sql.replace("where r.reported_user_id = p_reported and r.request_id is null and r.overturned_at is null", "where r.reported_user_id = p_reported and r.request_id is null"), [212], ASKED],
    ["a name for friends does not go with the account (no cascade)", "off", (sql) => sql.replace("text        primary key references public.users_profile (id) on delete cascade,", "text        primary key references public.users_profile (id),"), [213], FRIENDS],
    ["reports about friends do not go with the account (no cascade)", "off", (sql) => sql.replace("  reported_user_id text        not null references public.users_profile (id) on delete cascade,\n  reason           text        not null,\n  created_at       timestamptz not null default now(),\n  resolution       text,", "  reported_user_id text        not null references public.users_profile (id),\n  reason           text        not null,\n  created_at       timestamptz not null default now(),\n  resolution       text,"), [213], FRIENDS],
    ["leaving keeps the friendships (no cascade)", "off", (sql) => sql.replace("  user_low   text        not null references public.friend_profiles (user_id) on delete cascade,", "  user_low   text        not null references public.friend_profiles (user_id),"), [213], FRIENDS],
    ["a name for friends of any length", "off", (sql) => sql.replace("constraint friend_profiles_name_check check (char_length(display_name) between 1 and 40)", "constraint friend_profiles_name_check check (true)"), [214], FRIENDS],
    ["a picture of friends from anywhere", "off", (sql) => sql.replace("    check (picture_url is null or picture_url ~ '^https://img\\.clerk\\.com/[^[:space:]]+$'),\n  constraint friend_profiles_code_key", "    check (true),\n  constraint friend_profiles_code_key"), [214], FRIENDS],
    ["a friend's code of any letters", "off", (sql) => sql.replace("constraint friend_profiles_code_check check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$')", "constraint friend_profiles_code_check check (true)"), [214], FRIENDS],
    ["two people with one code", "off", dropLine("  constraint friend_profiles_code_key unique (code),\n"), [214], FRIENDS],
    ["a pair in either order", "off", (sql) => sql.replace("constraint friendships_order_check check (user_low collate \"C\" < user_high collate \"C\")", "constraint friendships_order_check check (true)"), [214], FRIENDS],
    ["a friendship asked by a third person", "off", (sql) => sql.replace("constraint friendships_asked_check check (asked_by in (user_low, user_high))", "constraint friendships_asked_check check (true)"), [214], FRIENDS],
    ["a report among friends of a worry", "off", (sql) => sql.replace("check (reason in ('unkind', 'inappropriate', 'spam') or (reason = 'worried' and request_id is not null))", "check (true)"), [207, 214], ASKED],
    // Prompt 56: prayer requests. Prompt 55's variants of strike_friend, report_friend and the reports' rules are of this migration since.
    ["the app reads what friends ask prayer for", "off", (sql) => sql + "\ngrant select on public.prayer_requests to authenticated;", [215], ASKED],
    ["the app reads whom a request was shared with", "off", (sql) => sql + "\ngrant select (friend_id) on public.prayer_request_friends to authenticated;\ngrant select on public.prayer_request_friends to anon;", [215], ASKED],
    ["row level security off on who prayed", "off", (sql) => sql.replace("alter table public.prayer_responses enable row level security;", "alter table public.prayer_responses disable row level security;"), [215], ASKED],
    ["a policy opens the prayer requests", "off", (sql) => sql + "\ndrop policy if exists prayer_requests_any on public.prayer_requests;\ncreate policy prayer_requests_any on public.prayer_requests for select to authenticated using (true);", [215], ASKED],
    ["the app runs another person's prayers", "off", (sql) => sql + "\ngrant execute on function public.friend_prayers(text) to authenticated;", [215], ASKED],
    ["a visitor shares a request", "off", (sql) => sql.replace("revoke all on function public.share_prayer_request(text, uuid, text, text[]) from public, anon, authenticated;\n", ""), [215], ASKED],
    ["the server may not write prayer requests", "off", (sql) => sql.replace("grant select, insert, update, delete\n  on public.prayer_requests, public.prayer_request_friends, public.prayer_responses to service_role;", ""), [215, 216], ASKED],
    ["a request is written for a stranger who was chosen", "off", (sql) => sql.replace("  select array_agg(o.id) into v_friends\n", "  select coalesce(p_friends, array_agg(o.id)) into v_friends\n"), [216], ASKED],
    ["the choice of friends is ignored", "off", (sql) => sql.replace("   where p_friends is null or o.id = any (p_friends);", "   where true;"), [216], ASKED],
    ["a request sent twice is an error", "off", (sql) => sql.replace("  if exists (select 1 from public.prayer_requests r where r.id = p_request and r.user_id = p_user) then return 'already'; end if;\n", ""), [216], ASKED],
    ["another person's id answers already", "off", (sql) => sql.replace("where r.id = p_request and r.user_id = p_user) then return 'already'", "where r.id = p_request) then return 'already'"), [216], ASKED],
    ["a request with nobody to see it is kept", "off", (sql) => sql.replace("  if v_friends is null then return 'nobody'; end if;\n", ""), [216], ASKED],
    ["a request of nobody's", "off", (sql) => sql.replace("  if p_user is null or p_request is null or p_words is null then", "  if p_request is null or p_words is null then"), [216], ASKED],
    ["any number of requests a day", "off", (sql) => sql.replace("- interval '24 hours') >= 5 then", "- interval '24 hours') >= 5000 then"), [217], ASKED],
    ["four requests a day", "off", (sql) => sql.replace("- interval '24 hours') >= 5 then", "- interval '24 hours') >= 4 then"), [217], ASKED],
    ["five requests for ever", "off", (sql) => sql.replace("       where r.user_id = p_user and r.created_at > now() - interval '24 hours') >= 5", "       where r.user_id = p_user) >= 5"), [217], ASKED],
    ["everyone's requests count for one person", "off", (sql) => sql.replace("       where r.user_id = p_user and r.created_at > now() - interval '24 hours') >= 5", "       where r.created_at > now() - interval '24 hours') >= 5"), [217], ASKED],
    ["a request is seen after the friendship", "off", (sql) => sql.replace("      join public.friendships f on f.user_low = least(r.user_id", "      left join public.friendships f on f.user_low = least(r.user_id"), [218], ASKED],
    ["a friend who is gone still counts among those it is shared with", "off", (sql) => sql.replace("                   join public.friendships f on f.user_low = least(p_user collate \"C\", a.friend_id collate \"C\")\n                                            and f.user_high = greatest(p_user collate \"C\", a.friend_id collate \"C\")\n", ""), [218], ASKED],
    ["a friend who is gone is still named among those who prayed", "off", (sql) => sql.replace("                           join public.friendships f on f.user_low = least(p_user collate \"C\", y.user_id collate \"C\")\n                                                    and f.user_high = greatest(p_user collate \"C\", y.user_id collate \"C\")\n", ""), [218], ASKED],
    ["a friend who no longer sees a request is notified of it", "off", (sql) => sql.replace("where a.request_id = p_request and public.prayer_request_shown(a.friend_id, p_request)\n", "where a.request_id = p_request\n"), [218], ASKED],
    ["an answer is told to friends who did not pray", "off", (sql) => sql.replace("     and (not p_prayed or exists (select 1 from public.prayer_responses y\n                                   where y.request_id = p_request and y.user_id = a.friend_id))\n", ""), [218], ASKED],
    ["a request is seen for ever", "off", (sql) => sql.replace("       and (r.created_at > now() - interval '30 days'\n", "       and (true\n"), [219], ASKED],
    ["a request is seen for 29 days", "off", (sql) => sql.replace("       and (r.created_at > now() - interval '30 days'\n", "       and (r.created_at > now() - interval '29 days'\n"), [219], ASKED],
    ["the list stops a day sooner", "off", (sql) => sql.replace("                 and greatest(r.created_at, r.answered_at) > now() - interval '30 days'\n", "                 and greatest(r.created_at, r.answered_at) > now() - interval '29 days'\n"), [219], ASKED],
    ["its writer is told friends see it for ever", "off", (sql) => sql.replace("                     coalesce(r.created_at > now() - interval '30 days'\n", "                     coalesce(true\n"), [219], ASKED],
    ["a friend prays once for ever", "off", (sql) => sql.replace("  primary key (request_id, user_id, day)", "  primary key (request_id, user_id)"), [220], ASKED],
    ["a friend's day is kept twice", "off", (sql) => sql.replace(",\n  primary key (request_id, user_id, day)", ""), [220], ASKED],
    ["every friend's first prayer is told", "off", (sql) => sql.replace("                        and (y.user_id = p_user or y.prayed_at > now() - interval '1 hour')) into v_tell;", "                        and y.user_id = p_user) into v_tell;"), [220], ASKED],
    ["a friend's second day is told", "off", (sql) => sql.replace("                        and (y.user_id = p_user or y.prayed_at > now() - interval '1 hour')) into v_tell;", "                        and y.prayed_at > now() - interval '1 hour') into v_tell;"), [220], ASKED],
    ["the first prayer is told and no other ever", "off", (sql) => sql.replace("or y.prayed_at > now() - interval '1 hour')) into v_tell;", "or true)) into v_tell;"), [220], ASKED],
    ["anyone prays for any request", "off", (sql) => sql.replace("  if not public.prayer_request_shown(p_user, p_request) then return 'invalid'; end if;\n  if exists", "  if exists"), [220], ASKED],
    ["a friend who was not chosen prays", "off", (sql) => sql.replace("and a.friend_id = p_friend\n", "\n"), [220], ASKED],
    ["a prayer of no day", "off", (sql) => sql.replace("  if p_user is null or p_request is null or p_day is null then", "  if p_user is null or p_request is null then"), [220], ASKED],
    ["a friend reads who prayed", "off", (sql) => sql.replace("                     r.answered_at as \"answeredAt\", r.answer_line as \"answerLine\"\n                from public.prayer_request_friends a", "                     (select jsonb_agg(y.user_id) from public.prayer_responses y where y.request_id = r.id) as \"prayed\",\n                     r.answered_at as \"answeredAt\", r.answer_line as \"answerLine\"\n                from public.prayer_request_friends a"), [221], ASKED],
    ["another friend's prayer reads as one's own", "off", (sql) => sql.replace("                       where y.request_id = r.id and y.user_id = p_user) as \"prayedOn\"", "                       where y.request_id = r.id) as \"prayedOn\""), [221], ASKED],
    ["a friend's first day is shown, not the last", "off", (sql) => sql.replace("(select max(y.day) from", "(select min(y.day) from"), [221], ASKED],
    ["those who prayed first are named first", "off", (sql) => sql.replace("jsonb_agg(w.user_id order by w.at desc, w.user_id)", "jsonb_agg(w.user_id order by w.at, w.user_id)"), [220, 221], ASKED],
    ["a friend who prayed twice is named twice", "off", (sql) => sql.replace("                          group by y.user_id) w) p", "                          group by y.user_id, y.day) w) p"), [221], ASKED],
    ["the oldest asked of you comes first", "off", (sql) => sql.replaceAll("order by greatest(t.\"sharedAt\", t.\"answeredAt\") desc", "order by greatest(t.\"sharedAt\", t.\"answeredAt\")"), [221, 222], ASKED],
    ["one's own requests never end", "off", (sql) => sql.replace("               where r.user_id = p_user and r.hidden_at is null\n               order by greatest(r.created_at, r.answered_at) desc, r.id\n               limit 50) t)", "               where r.user_id = p_user and r.hidden_at is null\n               order by greatest(r.created_at, r.answered_at) desc, r.id) t)"), [221], ASKED],
    ["what is asked of you never ends", "off", (sql) => sql.replace("                 and public.prayer_request_shown(p_user, r.id)\n               order by greatest(r.created_at, r.answered_at) desc, r.id\n               limit 50) t)", "                 and public.prayer_request_shown(p_user, r.id)\n               order by greatest(r.created_at, r.answered_at) desc, r.id) t)"), [221], ASKED],
    ["an answered request takes prayers", "off", (sql) => sql.replace("where r.id = p_request and r.answered_at is not null) then\n    return 'answered';", "where false) then\n    return 'answered';"), [222], ASKED],
    ["the answer comes back to everyone who was asked", "off", (sql) => sql.replace("\n                and exists (select 1 from public.prayer_responses y where y.request_id = r.id and y.user_id = p_friend))))", ")))"), [222], ASKED],
    ["the answer goes with the 30 days of the request", "off", (sql) => sql.replace("\n            or (r.answered_at > now() - interval '30 days'\n                and exists (select 1 from public.prayer_responses y where y.request_id = r.id and y.user_id = p_friend))))", "))"), [222], ASKED],
    ["an answer is seen for ever", "off", (sql) => sql.replace("            or (r.answered_at > now() - interval '30 days'\n", "            or (r.answered_at is not null\n"), [222], ASKED],
    ["its writer is told friends see an answer nobody prayed for", "off", (sql) => sql.replace(" and p.ids is not null), false)", "), false)"), [222], ASKED],
    ["an answer does not bring one's own request up", "off", (sql) => sql.replace("jsonb_agg(to_jsonb(t) order by greatest(t.\"sharedAt\", t.\"answeredAt\") desc, t.\"requestId\")\n        from (select r.id as \"requestId\", r.words", "jsonb_agg(to_jsonb(t) order by t.\"sharedAt\" desc, t.\"requestId\")\n        from (select r.id as \"requestId\", r.words"), [222], ASKED],
    ["an answer does not bring a friend's request up", "off", (sql) => sql.replace("jsonb_agg(to_jsonb(t) order by greatest(t.\"sharedAt\", t.\"answeredAt\") desc, t.\"requestId\")\n        from (select r.id as \"requestId\", r.user_id", "jsonb_agg(to_jsonb(t) order by t.\"sharedAt\" desc, t.\"requestId\")\n        from (select r.id as \"requestId\", r.user_id"), [222], ASKED],
    ["a worry hides the request", "off", (sql) => sql.replace("where x.request_id = r.id and x.reporter_id = p_friend and x.reason <> 'worried')", "where x.request_id = r.id and x.reporter_id = p_friend)"), [223], ASKED],
    ["a worry counts against the request", "off", (sql) => sql.replace("     where x.request_id = p_request and x.reason <> 'worried' and x.overturned_at is null", "     where x.request_id = p_request and x.overturned_at is null"), [223], ASKED],
    ["a worry can never become a report", "off", (sql) => sql.replace("      where x.reason = 'worried' and excluded.reason <> 'worried'\n", "      where false\n"), [223], ASKED],
    ["a worry is answered as new each time", "off", (sql) => sql.replace("      where x.reason = 'worried' and excluded.reason <> 'worried'\n", ""), [223], ASKED],
    ["anyone reports any request", "off", (sql) => sql.replace("  if not public.prayer_request_shown(p_user, p_request) then return 'invalid'; end if;\n  insert", "  insert"), [223], ASKED],
    ["a report with no reason", "off", (sql) => sql.replace("  if p_user is null or p_request is null or p_reason is null then", "  if p_user is null or p_request is null then"), [223], ASKED],
    ["a request stays with the friend who reported it", "off", (sql) => sql.replace("       and not exists (select 1 from public.friend_reports x\n                        where x.request_id = r.id and x.reporter_id = p_friend and x.reason <> 'worried')\n", ""), [223, 224], ASKED],
    ["one report takes a request away", "off", (sql) => sql.replace("    if coalesce(array_length(v_voices, 1), 0) >= 2 then\n      update public.prayer_requests", "    if coalesce(array_length(v_voices, 1), 0) >= 1 then\n      update public.prayer_requests"), [223, 224], ASKED],
    ["what reports took away stays with its writer", "off", (sql) => sql.replace("where r.user_id = p_user and r.hidden_at is null\n", "where r.user_id = p_user\n"), [224], ASKED],
    ["what reports took away stays with friends", "off", (sql) => sql.replace("     where r.id = p_request and r.hidden_at is null\n", "     where r.id = p_request\n"), [224], ASKED],
    ["a new account's report takes a request away", "off", (sql) => sql.replace(" and x.overturned_at is null\n       and u.created_at <= now() - interval '7 days';", " and x.overturned_at is null;"), [224], ASKED],
    ["a report undone on appeal takes a request away", "off", (sql) => sql.replace(" and x.reason <> 'worried' and x.overturned_at is null\n", " and x.reason <> 'worried'\n"), [224], ASKED],
    ["a request taken away is no action against its writer", "off", (sql) => sql.replace("      v_said := public.strike_friend(v_writer, v_voices);\n", ""), [224, 225], ASKED],
    ["a bar is told as a request taken away", "off", (sql) => sql.replace("      if v_said <> 'barred' then v_said := 'removed'; end if;\n", "      v_said := 'removed';\n"), [225], ASKED],
    ["a worry makes an old voice", "off", (sql) => sql.replace("                          and e.reason <> 'worried'\n", ""), [225], ASKED],
    ["a report about a request counts about the person", "off", (sql) => sql.replace("where r.reported_user_id = p_reported and r.request_id is null and r.overturned_at is null", "where r.reported_user_id = p_reported and r.overturned_at is null"), [226], ASKED],
    ["a report about a request stands for one about the person", "off", (sql) => sql.replace(" on public.friend_reports (reporter_id, reported_user_id) where request_id is null;", " on public.friend_reports (reporter_id, reported_user_id);"), [226, 229], ASKED],
    ["the record goes with the request", "off", (sql) => sql.replace("add column if not exists request_id uuid;", "add column if not exists request_id uuid references public.prayer_requests (id) on delete cascade;"), [227], ASKED],
    ["a request does not go with Friends (no cascade)", "off", (sql) => sql.replace("  user_id     text        not null references public.friend_profiles (user_id) on delete cascade,\n  words", "  user_id     text        not null references public.friend_profiles (user_id),\n  words"), [228], ASKED],
    ["a friend who goes keeps their place in a request (no cascade)", "off", (sql) => sql.replace("  friend_id  text not null references public.friend_profiles (user_id) on delete cascade,", "  friend_id  text not null references public.friend_profiles (user_id),"), [228], ASKED],
    ["the prayers of a friend who goes stay (no cascade)", "off", (sql) => sql.replace("  user_id    text        not null references public.friend_profiles (user_id) on delete cascade,\n  day ", "  user_id    text        not null references public.friend_profiles (user_id),\n  day "), [228], ASKED],
    ["whom it was shared with outlives a request (no cascade)", "off", (sql) => sql.replace("  request_id uuid not null references public.prayer_requests (id) on delete cascade,\n  friend_id", "  request_id uuid not null references public.prayer_requests (id),\n  friend_id"), [227, 228], ASKED],
    ["the prayers outlive a request (no cascade)", "off", (sql) => sql.replace("  request_id uuid        not null references public.prayer_requests (id) on delete cascade,", "  request_id uuid        not null references public.prayer_requests (id),"), [228], ASKED],
    ["a request of any length", "off", (sql) => sql.replace("check (char_length(words) between 10 and 500)", "check (true)"), [229], ASKED],
    ["a line with no answer", "off", (sql) => sql.replace("check (answer_line is null or (answered_at is not null and char_length(answer_line) between 1 and 200))", "check (answer_line is null or char_length(answer_line) between 1 and 200)"), [229], ASKED],
    ["an answer's line of any length", "off", (sql) => sql.replace("check (answer_line is null or (answered_at is not null and char_length(answer_line) between 1 and 200))", "check (answer_line is null or answered_at is not null)"), [229], ASKED],
    ["one person reports a request twice", "off", (sql) => sql.replace("create unique index if not exists friend_reports_request_key\n  on public.friend_reports (request_id, reporter_id) where request_id is not null;\n", "create index if not exists friend_reports_request_key\n  on public.friend_reports (request_id, reporter_id) where request_id is not null;\n"), [223, 229], ASKED],
    ["a request taken away is no word of a report", "off", (sql) => sql.replace("check (resolution is null or resolution in ('noted', 'closed', 'barred', 'removed'))", "check (resolution is null or resolution in ('noted', 'closed', 'barred'))"), [224, 229], ASKED],
    ["ON: the tables of prayer requests keep the API roles' default grants", "on", dropLine("revoke all on public.prayer_requests, public.prayer_request_friends, public.prayer_responses from public, anon, authenticated;\n"), [215], ASKED],
    ["the app reads what friends share", "off", (sql) => sql + "\ngrant select on public.friend_shares to authenticated;", [230], SHARED],
    ["row level security off on the hearts", "off", (sql) => sql.replace("alter table public.friend_share_hearts enable row level security;", "alter table public.friend_share_hearts disable row level security;"), [230], SHARED],
    ["a policy opens what friends share", "off", (sql) => sql + "\ndrop policy if exists friend_shares_any on public.friend_shares;\ncreate policy friend_shares_any on public.friend_shares for select to authenticated using (true);", [230], SHARED],
    ["the app runs another person's feed", "off", (sql) => sql + "\ngrant execute on function public.friend_feed(text) to authenticated;", [230], SHARED],
    ["a visitor reads another person's bell", "off", (sql) => sql.replace("revoke all on function public.friend_inbox(text) from public, anon, authenticated;\n", ""), [230], SHARED],
    ["the server may not write what is shared", "off", (sql) => sql.replace("grant select, insert, update, delete on public.friend_shares, public.friend_share_hearts to service_role;\n", "grant select on public.friend_shares, public.friend_share_hearts to service_role;\n"), [231], SHARED],
    ["a share could hold words", "off", (sql) => sql.replace("  last_verse  integer,\n", "  last_verse  integer,\n  words       text,\n"), [231], SHARED],
    ["a share with nobody to see it is kept", "off", (sql) => sql.replace("  if not exists (select 1 from public.friendships f where p_user in (f.user_low, f.user_high)) then return 'nobody'; end if;\n", ""), [231], SHARED],
    ["everyone's shares are seen", "off", (sql) => sql.replace("                               where n.user_id in (select m.friend_id from mine m) and n.created_at", "                               where n.created_at"), [231], SHARED],
    ["a verse and a plan at once", "off", (sql) => sql.replace("num_nonnulls(p_book, p_plan) <> 1", "num_nonnulls(p_book, p_plan) = 0"), [231], SHARED],
    ["a share of nobody's", "off", (sql) => sql.replace("  if p_user is null or num_nonnulls(p_book, p_plan) <> 1 then", "  if num_nonnulls(p_book, p_plan) <> 1 then"), [231], SHARED],
    ["a plan nobody has", "off", (sql) => sql.replace("  plan_id     text        references public.reading_plans (id) on delete cascade,", "  plan_id     text,"), [231, 241], SHARED],
    ["the same verse twice", "off", (sql) => sql.replace("  if not found then\n    insert into public.friend_shares", "  if true then\n    insert into public.friend_shares"), [232], SHARED],
    ["the same verse again loses its hearts", "off", (sql) => sql.replace("  if not found then\n    insert into public.friend_shares", "  delete from public.friend_share_hearts h using public.friend_shares s where h.share_id = s.id and s.user_id = p_user and s.created_at = now();\n  if not exists (select 1 from public.friend_shares s where s.user_id = p_user and s.created_at = now()) then\n    insert into public.friend_shares"), [232], SHARED],
    ["the same verse again stays where it was", "off", (sql) => sql.replace("  update public.friend_shares s set created_at = now()\n", "  update public.friend_shares s set created_at = s.created_at\n"), [232], SHARED],
    ["a longer passage is taken for the same", "off", (sql) => sql.replace("     and s.last_verse is not distinct from p_last;", ";"), [232], SHARED],
    ["another person's share is taken for one's own", "off", (sql) => sql.replace("   where s.user_id = p_user and s.plan_id is not distinct from p_plan", "   where s.plan_id is not distinct from p_plan"), [232], SHARED],
    ["an ended share comes back with its old hearts", "off", (sql) => sql.replace("  delete from public.friend_shares s where s.user_id = p_user and s.created_at <= now() - interval '30 days';\n", ""), [232], SHARED],
    ["four at a time", "off", (sql) => sql.replace("order by n.created_at desc, n.id limit 3);", "order by n.created_at desc, n.id limit 4);"), [233], SHARED],
    ["two at a time", "off", (sql) => sql.replace("order by n.created_at desc, n.id limit 3);", "order by n.created_at desc, n.id limit 2);"), [233], SHARED],
    ["the newest leaves, not the oldest", "off", (sql) => sql.replace("order by n.created_at desc, n.id limit 3);", "order by n.created_at, n.id limit 3);"), [233], SHARED],
    ["one person's share pushes out another's", "off", (sql) => sql.replace("   where s.user_id = p_user\n     and s.id not in", "   where s.id not in"), [233], SHARED],
    ["a share is seen for ever", "off", (sql) => sql.replace("           where s.created_at > now() - interval '30 days'\n             and (s.user_id = p_user", "           where (s.user_id = p_user").replace("in (select m.friend_id from mine m) and n.created_at > now() - interval '30 days'\n", "in (select m.friend_id from mine m)\n"), [234], SHARED],
    ["a share is seen for 29 days", "off", (sql) => sql.replace("           where s.created_at > now() - interval '30 days'\n             and (s.user_id = p_user", "           where s.created_at > now() - interval '29 days'\n             and (s.user_id = p_user"), [234], SHARED],
    ["a heart after the 30 days", "off", (sql) => sql.replace("where s.id = p_share and s.created_at > now() - interval '30 days' for key share", "where s.id = p_share for key share"), [234], SHARED],
    ["what has ended stays when something else is shared", "off", (sql) => sql.replace("  delete from public.friend_shares s where s.user_id = p_user and s.created_at <= now() - interval '30 days';\n", ""), [234], SHARED],
    ["friends see each other's hearts", "off", (sql) => sql.replace("case when s.user_id = p_user then coalesce((", "case when true then coalesce(("), [235], SHARED],
    ["a friend's heart reads as everyone's", "off", (sql) => sql.replace("where h.share_id = s.id and h.user_id = p_user) as \"hearted\"", "where h.share_id = s.id) as \"hearted\""), [235], SHARED],
    ["a heart is kept twice", "off", (sql) => sql.replace(",\n  primary key (share_id, user_id)", ""), [235], SHARED],
    ["a second tap on a heart is an error", "off", (sql) => sql.replace("values (p_share, p_user) on conflict do nothing;", "values (p_share, p_user);"), [235], SHARED],
    ["taking a heart back takes everyone's", "off", (sql) => sql.replace("delete from public.friend_share_hearts where share_id = p_share and user_id = p_user;", "delete from public.friend_share_hearts where share_id = p_share;"), [235], SHARED],
    ["the first heart is named first", "off", (sql) => sql.replace("jsonb_agg(h.user_id order by h.created_at desc, h.user_id)", "jsonb_agg(h.user_id order by h.created_at, h.user_id)"), [235], SHARED],
    ["a stranger's heart", "off", (sql) => sql.replace("  if v_by is null or not exists (select 1 from public.friendships f\n                                  where f.user_low = least(v_by collate \"C\", p_user collate \"C\")\n                                    and f.user_high = greatest(v_by collate \"C\", p_user collate \"C\")) then", "  if v_by is null then"), [235, 236], SHARED],
    ["a heart with no answer", "off", (sql) => sql.replace("  if p_user is null or p_share is null or p_on is null then", "  if p_user is null or p_share is null then"), [235], SHARED],
    ["a former friend's heart is still named", "off", (sql) => sql.replace("where h.share_id = s.id and h.user_id in (select m.friend_id from mine m))", "where h.share_id = s.id)"), [236], SHARED],
    ["all of the friends' shares, however many", "off", (sql) => sql.replace("                               limit 20))) t", "                               ))) t"), [237], SHARED],
    ["one's own share is pushed out by the friends'", "off", (sql) => sql.replace("             and (s.user_id = p_user\n                  or s.id in (select n.id from public.friend_shares n\n                               where n.user_id in (select m.friend_id from mine m) and", "             and (s.id in (select n.id from public.friend_shares n\n                               where (n.user_id = p_user or n.user_id in (select m.friend_id from mine m)) and"), [237], SHARED],
    ["the oldest share comes first", "off", (sql) => sql.replace("order by t.\"sharedAt\" desc, t.\"shareId\")", "order by t.\"sharedAt\", t.\"shareId\")"), [232, 233, 237], SHARED],
    ["the oldest 20 of the friends'", "off", (sql) => sql.replace("                               order by n.created_at desc, n.id\n                               limit 20", "                               order by n.created_at, n.id\n                               limit 20"), [237], SHARED],
    ["both are told of the yes", "off", (sql) => sql.replace(" from mine m where m.asked_by = p_user", " from mine m"), [238], SHARED],
    ["the one who said yes is told of it", "off", (sql) => sql.replace("where m.asked_by = p_user", "where m.asked_by <> p_user"), [238], SHARED],
    ["\"Not now\" stays in the bell", "off", (sql) => sql.replace("     where r.passed_at is null\n", ""), [238], SHARED],
    ["an answered request still asks for prayer", "off", (sql) => sql.replace("     where a.friend_id = p_user and q.answered_at is null and public", "     where a.friend_id = p_user and public"), [238], SHARED],
    ["a reported request stays in the bell", "off", (sql) => sql.replace("     where a.friend_id = p_user and q.answered_at is null and public.prayer_request_shown(p_user, q.id)", "     where a.friend_id = p_user and q.answered_at is null"), [238], SHARED],
    ["an answer is told to someone who did not pray", "off", (sql) => sql.replace("      from public.prayer_responses y join public.prayer_requests q on q.id = y.request_id\n     where y.user_id = p_user and q.answered_at", "      from public.prayer_request_friends y join public.prayer_requests q on q.id = y.request_id\n     where y.friend_id = p_user and q.answered_at"), [238], SHARED],
    ["an answer's line outlives the friendship", "off", (sql) => sql.replace("     where y.user_id = p_user and q.answered_at is not null and public.prayer_request_shown(p_user, q.id)", "     where y.user_id = p_user and q.answered_at is not null"), [238], SHARED],
    ["a prayer for a request that was taken away", "off", (sql) => sql.replace("     where q.user_id = p_user and q.hidden_at is null and y.user_id", "     where q.user_id = p_user and y.user_id"), [238], SHARED],
    ["a former friend's prayer stays in the bell", "off", (sql) => sql.replace("     where q.user_id = p_user and q.hidden_at is null and y.user_id in (select m.friend_id from mine m)", "     where q.user_id = p_user and q.hidden_at is null"), [238], SHARED],
    ["a former friend's heart stays in the bell", "off", (sql) => sql.replace("s.created_at > now() - interval '30 days' and h.user_id in (select m.friend_id from mine m)),\n  lines", "s.created_at > now() - interval '30 days'),\n  lines"), [238], SHARED],
    ["a line for each prayer", "off", (sql) => sql.replace("     group by s.kind, s.who\n", "     group by s.kind, s.who, s.at\n"), [239], SHARED],
    ["the first time of a line, not the latest", "off", (sql) => sql.replace("select s.kind, s.who, max(s.at) as at from said s", "select s.kind, s.who, min(s.at) as at from said s").replace("     order by max(s.at) desc, s.kind", "     order by min(s.at) desc, s.kind"), [239], SHARED],
    ["the bell's oldest line comes first", "off", (sql) => sql.replace("order by l.at desc, l.kind", "order by l.at, l.kind"), [239], SHARED],
    ["the bell's lines never end", "off", (sql) => sql.replace("     where s.at > now() - interval '30 days'\n     group by", "     group by"), [239], SHARED],
    ["the bell's oldest 50", "off", (sql) => sql.replace("     order by max(s.at) desc, s.kind, s.who collate \"C\"\n     limit 50)", "     order by max(s.at), s.kind, s.who collate \"C\"\n     limit 50)"), [239], SHARED],
    ["any number of lines", "off", (sql) => sql.replace("     order by max(s.at) desc, s.kind, s.who collate \"C\"\n     limit 50)", "     )"), [239], SHARED],
    ["someone who is not in Friends learns who asked", "off", (sql) => sql.replace("      from public.friend_requests r join me on me.user_id = r.to_id\n     where r.passed_at is null", "      from public.friend_requests r\n     where r.to_id = p_user and r.passed_at is null"), [239], SHARED],
    ["everything of the past is new to someone already in Friends", "off", (sql) => sql.replace("add column if not exists inbox_seen_at timestamptz not null default now();", "add column if not exists inbox_seen_at timestamptz not null default '2000-01-01';"), [239], SHARED],
    ["a share does not go with Friends (no cascade)", "off", (sql) => sql.replace("  user_id     text        not null references public.friend_profiles (user_id) on delete cascade,\n  book", "  user_id     text        not null references public.friend_profiles (user_id),\n  book"), [240], SHARED],
    ["the hearts of a friend who goes stay (no cascade)", "off", (sql) => sql.replace("  user_id    text        not null references public.friend_profiles (user_id) on delete cascade,\n  created_at timestamptz not null default now(),\n  primary key (share_id", "  user_id    text        not null references public.friend_profiles (user_id),\n  created_at timestamptz not null default now(),\n  primary key (share_id"), [240], SHARED],
    ["the hearts outlive a share (no cascade)", "off", (sql) => sql.replace("  share_id   uuid        not null references public.friend_shares (id) on delete cascade,", "  share_id   uuid        not null references public.friend_shares (id),"), [240], SHARED],
    ["a passage may run backward", "off", (sql) => sql.replace("last_verse between first_verse and 176)", "last_verse between 1 and 176)"), [241], SHARED],
    ["any chapter and any book", "off", (sql) => sql.replace("       and book ~ '^[1-3A-Z][A-Z]{2}$' and chapter between 1 and 150\n", "\n"), [241], SHARED],
    ["half a place", "off", (sql) => sql.replace("(plan_id is null and num_nulls(book, chapter, first_verse, last_verse) = 0\n", "(plan_id is null\n"), [241], SHARED],
    ["a verse beside a plan", "off", (sql) => sql.replace("or (plan_id is not null and num_nonnulls(book, chapter, first_verse, last_verse) = 0))", "or plan_id is not null)"), [241], SHARED],
    ["ON: what friends share keeps the API roles' default grants", "on", dropLine("revoke all on public.friend_shares, public.friend_share_hearts from public, anon, authenticated;\n"), [230], SHARED],
    // Prompt 59.
    ["row level security off on the days", "off", (sql) => sql.replace("alter table public.bible_days enable row level security;", "alter table public.bible_days disable row level security;"), [244, 245, 246], DAYS],
    ["a person sees everyone's days", "off", (sql) => sql.replace(/(create policy bible_days_select_own [^;]+? using )[^;]+;/, "$1(true);"), [244, 246], DAYS],
    ["the insert policy on days does not name the person", "off", (sql) => sql.replace(/(create policy bible_days_insert_own [^;]+? with check )[^;]+;/, "$1(true);"), [246], DAYS],
    ["the app may say whose a day is", "off", (sql) => sql.replace("grant insert (day) on public.bible_days to authenticated;", "grant insert (user_id, day) on public.bible_days to authenticated;"), [245, 246], DAYS],
    ["any date is a day", "off", (sql) => sql.replace(",\n  constraint bible_days_day_check\n    check (day >= date '2026-12-01' and day <= (now() at time zone 'utc')::date + 1)", ""), [243], DAYS],
    ["the check of a day follows the request's own time zone", "off", (sql) => sql.replace("(now() at time zone 'utc')::date + 1", "current_date + 1"), [243], DAYS],
    ["a day may be two ahead", "off", (sql) => sql.replace("(now() at time zone 'utc')::date + 1", "(now() at time zone 'utc')::date + 2"), [243], DAYS],
    ["a phone ahead of UTC is refused", "off", (sql) => sql.replace("(now() at time zone 'utc')::date + 1", "(now() at time zone 'utc')::date"), [242, 243], DAYS],
    ["a day from before there were plans", "off", (sql) => sql.replace("date '2026-12-01'", "date '2026-11-01'"), [243], DAYS],
    ["a day is kept twice", "off", (sql) => sql.replace("  primary key (user_id, day),\n", ""), [242], DAYS],
    ["the app may change a day", "off", (sql) => sql.replace("grant insert (day) on public.bible_days to authenticated;", "grant insert (day), update (day) on public.bible_days to authenticated;"), [245, 246], DAYS],
    ["the app may delete a day", "off", (sql) => sql.replace("grant select on public.bible_days to authenticated;", "grant select, delete on public.bible_days to authenticated;"), [245, 246], DAYS],
    ["the days outlive the account (no cascade)", "off", (sql) => sql.replace("references public.users_profile (id) on delete cascade", "references public.users_profile (id)"), [246], DAYS],
    ["the time of a day is kept too", "off", (sql) => sql.replace("  day     date not null,\n", "  day     date not null,\n  created_at timestamptz not null default now(),\n"), [246], DAYS],
    ["the chapter that was read is kept too", "off", (sql) => sql.replace("  day     date not null,\n", "  day     date not null,\n  chapter text,\n"), [246], DAYS],
    ["a visitor may read the days", "off", (sql) => sql + "\ngrant select on public.bible_days to anon;", [245, 246], DAYS],
    ["the server may not read the days", "off", dropLine("grant select, insert, update, delete on public.bible_days to service_role;"), [246], DAYS],
    ["ON: the days keep the API roles' default grants", "on", dropLine("revoke all on public.bible_days from public, anon, authenticated;"), [245, 246], DAYS],
    // A short plan never counts among the three (2026-12-26, its own migration), checks 247 and 248, and 179 for the id that says so.
    ["a short plan is refused beside three whole-Bible plans", "off", (sql) => sql.replace("if new.finished_at is null and new.plan_id not like 'short-%'\n", "if new.finished_at is null\n"), [247], COUNTED],
    ["short plans use up the three", "off", (sql) => sql.replace("j.finished_at is null and j.plan_id not like 'short-%') >= 3", "j.finished_at is null) >= 3"), [247], COUNTED],
    ["a fourth whole-Bible plan starts", "off", (sql) => sql.replace("j.plan_id not like 'short-%') >= 3", "j.plan_id not like 'short-%') >= 4"), [110, 247], COUNTED],
    ["the limit looks the plan up in the catalog, which the app may not read", "off", (sql) => sql.replace("if new.finished_at is null and new.plan_id not like 'short-%'\n", "if new.finished_at is null and not exists (select 1 from public.reading_plans p where p.id = new.plan_id and p.arrangement = 'short')\n"), [109, 247], COUNTED],
    ["a group made counts short plans", "off", (sql) => sql.replace(/(create_reading_group[\s\S]*?r\.finished_at is null) and r\.plan_id not like 'short-%'\) >= 3/, "$1) >= 3"), [248], GROUP_DAYS],
    ["a group joined counts short plans", "off", (sql) => sql.replace(/(create or replace function public\.join_reading_group[\s\S]*?r\.finished_at is null) and r\.plan_id not like 'short-%'\) >= 3/, "$1) >= 3"), [248], GROUP_DAYS],
    ["a group is made past three whole-Bible plans", "off", (sql) => sql.replace("      return 'plan_limit';\n    end if;\n    g_plan := p_plan;", "      null;\n    end if;\n    g_plan := p_plan;"), [131, 248], GROUP_DAYS],
    ["a short plan may have any id", "off", (sql) => sql.replace("check ((arrangement = 'short') = (id like 'short-%'))", "check (true)"), [179], COUNTED],
    // 2026-12-30: a group's days count from its start (its own migration, which makes create_reading_group and join_reading_group
    // again, so the variants of both, above, break its copy). Checks 125, 131, 132, 133 and 249.
    ["no trigger gives a group journey its day one", "off", (sql) => sql.replace("create trigger reading_journeys_day_one\n  before insert on public.reading_journeys\n  for each row execute function public.reading_journeys_day_one();", ""), [131, 132, 249], GROUP_DAYS],
    ["the trigger keeps a day one it is given", "off", (sql) => sql.replace("    new.day_one := (select g.starts_on", "    new.day_one := coalesce(new.day_one, (select g.starts_on").replace("where g.id = new.group_id);", "where g.id = new.group_id));"), [249], GROUP_DAYS],
    ["a journey read alone gets a day one", "off", (sql) => sql.replace("begin\n  if new.group_id is not null then\n    new.day_one :=", "begin\n  new.day_one := new.starts_on;\n  if new.group_id is not null then\n    new.day_one :="), [249], GROUP_DAYS],
    ["the app may name a journey's day one", "off", (sql) => sql + "\ngrant insert (day_one) on public.reading_journeys to authenticated;", [249], GROUP_DAYS],
    ["the app may change a journey's day one", "off", (sql) => sql + "\ngrant update (day_one) on public.reading_journeys to authenticated;", [125], GROUP_DAYS],
    ["the day one's function is anyone's to call", "off", dropLine("revoke all on function public.reading_journeys_day_one() from public, anon, authenticated;\n"), [249], GROUP_DAYS],
    ["the day one's function without its empty search path", "off", (sql) => sql.replace("create or replace function public.reading_journeys_day_one()\nreturns trigger\nlanguage plpgsql\nset search_path = ''\n", "create or replace function public.reading_journeys_day_one()\nreturns trigger\nlanguage plpgsql\n"), [249], GROUP_DAYS],
    ["the day one's function runs as its owner", "off", (sql) => sql.replace("create or replace function public.reading_journeys_day_one()\nreturns trigger\nlanguage plpgsql\nset search_path = ''\n", "create or replace function public.reading_journeys_day_one()\nreturns trigger\nlanguage plpgsql\nsecurity definer\nset search_path = ''\n"), [249], GROUP_DAYS],
    // 2026-12-31: a link accepted once.
    ["the app reads the links of friends", "off", (sql) => sql + "\ngrant select on public.friend_links to authenticated;", [250], LINKS],
    ["row level security off on the links", "off", dropLine("alter table public.friend_links enable row level security;\n"), [250], LINKS],
    ["ON: anyone may make a link by default", "on", dropLine("revoke all on function public.make_friend_link(text, text) from public, anon, authenticated;"), [250], LINKS],
    ["a link is accepted again and again", "off", (sql) => sql.replace("where l.code = p_code and l.user_id = v_to and l.used_by is null and", "where l.code = p_code and l.user_id = v_to and"), [251], LINKS],
    ["accepting leaves the link unused", "off", dropLine("    update public.friend_links set used_by = p_user where code = p_code and user_id = v_to and used_by is null;\n"), [251], LINKS],
    ["a link is one more way to ask", "off", (sql) => sql.replace("  if exists (select 1 from public.friend_links l\n              where l.code", "  if exists (select 1 from public.friend_links l\n              where false and l.code"), [251], LINKS],
    ["accepting a link leaves the requests", "off", (sql) => sql.replace("    delete from public.friend_requests r\n     where (r.from_id = v_to and r.to_id = p_user) or (r.from_id = p_user and r.to_id = v_to);\n", ""), [251], LINKS],
    ["a link never ends", "off", (sql) => sql.replaceAll("l.created_at > now() - interval '30 days'", "true"), [252], LINKS],
    ["a closed person's links go on", "off", dropLine(/create trigger friend_links_close\s+after update of friends_closed_at on public\.users_profile\s+for each row when \(old\.friends_closed_at is null and new\.friends_closed_at is not null\)\s+execute function public\.friend_links_close\(\);/), [252], LINKS],
    ["closing takes the used links too", "off", (sql) => sql.replace("where user_id = new.id and used_by is null;", "where user_id = new.id;"), [252], LINKS],
    ["a closed person makes a link", "off", dropLine("  if v_closed is not null then return 'closed'; end if;\n"), [253], LINKS],
    ["any number of links in a day", "off", (sql) => sql.replace("interval '24 hours') >= 20 then", "interval '24 hours') >= 2000 then"), [253], LINKS],
    ["a link takes a person's own code", "off", dropLine("  if exists (select 1 from public.friend_profiles f where f.code = p_code) then return 'code_taken'; end if;\n"), [253], LINKS],
    ["links past their days stay", "off", dropLine("  delete from public.friend_links l where l.created_at <= now() - interval '30 days';\n"), [253], LINKS],
    ["a link's code of any letters", "off", (sql) => sql.replace("constraint friend_links_code_check check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$')", "constraint friend_links_code_check check (true)"), [253], LINKS],
    // Not a broken migration: the hosted project before the day's first Realtime connection. Nothing may fail, the checks that need
    // a message table say skipped, and a change is still saved (59).
    ["no message table today (nobody has connected yet)", "off", null, { skipped: [60, 61, 62], passed: [59, 63, 64] }, REALTIME, { stub: NO_MESSAGE_TABLE_TODAY }],
  ];
  // --only=<text> runs the variants whose label or migration name contains the text (a fix's quick re-run); the whole
  // list runs before a push.
  const only = option("--only", "");
  console.log(`\n===== broken variants (every one must be caught)${only ? ` whose label or migration contains "${only}"` : ""} =====`);
  // The first migration a variant changes: the database before it is where the variant starts.
  const firstOf = ([, , , , file = V1, options = {}]) => [file, ...Object.keys(options.also ?? {})].sort()[0];
  const chosen = variants
    .filter(([label, , , , file = V1]) => !only || label.includes(only) || file.includes(only))
    .sort((a, b) => a[1].localeCompare(b[1]) || firstOf(a).localeCompare(firstOf(b)));
  const mine = chosen.slice(Math.floor((chosen.length * (SHARD - 1)) / SHARDS), Math.floor((chosen.length * SHARD) / SHARDS));
  if (SHARDS > 1) console.log(`shard ${SHARD} of ${SHARDS}: ${mine.length} of ${chosen.length} variants`);
  for (const variant of mine) {
    const [label, modelId, transform, expected, file = V1, options = {}] = variant;
    const model = MODELS.find((item) => item.id === modelId);
    const original = read(`migrations/${file}`);
    // options.also: the same break in another migration too, for a rule that two migrations state (breaking one alone
    // breaks nothing: the other still holds it).
    const also = options.also ?? {};
    const alsoChangesNothing = Object.entries(also).some(([name, change]) => change(read(`migrations/${name}`)) === read(`migrations/${name}`));
    if (transform !== null && (transform(original) === original || alsoChangesNothing)) {
      console.log(`  ${label.padEnd(66)} RUNNER BUG: the variant changed nothing`);
      failures += 1;
      continue;
    }
    const db = await databaseBefore(model, options.stub ?? "", firstOf(variant));
    let outcome;
    try {
      await applyMigrations(db, { transforms: transform === null ? {} : { ...also, [file]: transform }, from: firstOf(variant) });
      const rows = await runSqlFile(db, "tests/rls_selftest.sql");
      const failed = rows.filter((row) => row.passed === false).map((row) => row.position);
      const skipped = rows.filter((row) => row.passed === null).map((row) => row.position);
      const skippedText = skipped.length > 0 ? `, skipped: [${skipped.join(", ")}]` : "";
      if (Array.isArray(expected)) {
        const caught = expected.every((position) => failed.includes(position));
        outcome = `${caught ? "CAUGHT" : "MISSED"}  failing: [${failed.join(", ")}]${skippedText}, expected at least [${expected.join(", ")}]`;
        if (!caught) failures += 1;
      } else {
        const passed = rows.filter((row) => row.passed === true).map((row) => row.position);
        const right =
          failed.length === 0 &&
          skipped.join() === expected.skipped.join() &&
          expected.passed.every((position) => passed.includes(position));
        outcome = `${right ? "AS EXPECTED" : "WRONG"}  failing: [${failed.join(", ")}]${skippedText}, expected none failing and [${expected.skipped.join(", ")}] skipped`;
        if (!right) failures += 1;
      }
    } catch (error) {
      outcome = `CAUGHT  (the SQL itself raised: ${String(error.message).split("\n")[0].slice(0, 90)})`;
    }
    console.log(`  ${label.padEnd(66)} ${outcome}`);
    await db.close();
  }
  // Prompt 48: the members already there must start with sharing off. A migration that adds the three switches on is caught by
  // section 2b's own check.
  if (SHARD === 1) {
    const label = "existing members start with sharing on";
    const broken = (sql) => sql.replace(/(share_finished_days|share_progress|welcome_encouragement) boolean not null default false/g, "$1 boolean not null default true");
    const original = read(`migrations/${SHARING}`);
    if (broken(original) === original) {
      console.log(`  ${label.padEnd(66)} RUNNER BUG: the variant changed nothing`);
      failures += 1;
    } else {
      const right = await membersBeforeSharing(broken);
      console.log(`  ${label.padEnd(66)} ${right ? "MISSED" : "CAUGHT"}  (section 2b's check)`);
      if (right) failures += 1;
    }
  }
}

// 2026-12-30: a migration that mishandles the journeys already there is caught by the check of the journeys made before it.
if (process.argv.includes("--negative") && SHARD === 1) {
  const earlier = [
    ["the journeys already read with a group get no day one", (sql) => sql.replace(/update public\.reading_journeys j\n  set day_one = g\.starts_on\n  from public\.reading_groups g\n  where [^;]+;\n/, "")],
    ["a journey that left its group counts from a day one", (sql) => sql.replace("-- 2. A journey inserted with a group", "update public.reading_journeys set day_one = make_date(year_one, 1, 1) where group_id is null and year_one is not null;\n\n-- 2. A journey inserted with a group")],
    ["every journey gets a day one", (sql) => sql.replace("  where j.group_id = g.id and j.day_one is distinct from g.starts_on;", "  where j.day_one is distinct from g.starts_on;")],
    ["a member's own start moves to the group's", (sql) => sql.replace("  set day_one = g.starts_on\n  from public.reading_groups g", "  set day_one = g.starts_on, starts_on = g.starts_on\n  from public.reading_groups g")],
    ["the ticks are counted from the group's start", (sql) => sql.replace("-- 2. A journey inserted with a group", "update public.reading_progress p set day = 1 from public.reading_journeys j where p.journey_id = j.id and j.group_id is not null;\n\n-- 2. A journey inserted with a group")],
    ["the posts are filed under the group's new days", (sql) => sql.replace("-- 2. A journey inserted with a group", "update public.reading_group_posts set day = 1;\n\n-- 2. A journey inserted with a group")],
  ];
  for (const [label, broken] of earlier) {
    const original = read(`migrations/${GROUP_DAYS}`);
    if (broken(original) === original) {
      console.log(`  ${label.padEnd(66)} RUNNER BUG: the variant changed nothing`);
      failures += 1;
      continue;
    }
    let right;
    try {
      right = await journeysBeforeGroupDays(broken);
    } catch {
      right = false;
    }
    console.log(`  ${label.padEnd(66)} ${right ? "MISSED" : "CAUGHT"}  (the check of the journeys made before group_days)`);
    if (right) failures += 1;
  }
}

// Prompt 50b: a migration that mishandles the reports already kept is caught by section 2c's own check.
if (process.argv.includes("--negative") && SHARD === 1) {
  const earlier = [
    ["the checks are added before old reports are answered", (sql) => {
      const backfill = sql.slice(sql.indexOf("update public.reading_group_reports\n   set resolution = 'noted'"), sql.indexOf("alter table public.reading_group_reports drop constraint if exists reading_group_reports_resolution_check;"));
      const checks = sql.slice(sql.indexOf("alter table public.reading_group_reports drop constraint if exists reading_group_reports_resolution_check;"), sql.indexOf("-- Keep the earliest report per reporter and target"));
      return sql.replace(backfill + checks, checks + backfill);
    }],
    ["old reports stay unanswered", (sql) => sql.replace("update public.reading_group_reports\n   set resolution = 'noted', resolved_at = coalesce(resolved_at, now())\n where resolution is null;\n", "")],
    ["an answered report loses its time", (sql) => sql.replace("set resolution = 'noted', resolved_at = coalesce(resolved_at, now())", "set resolution = 'noted', resolved_at = now()")],
    ["the latest report is kept, not the earliest", (sql) => sql.replace("and (o.created_at, o.id) < (r.created_at, r.id);", "and (o.created_at, o.id) > (r.created_at, r.id);")],
    ["duplicates are kept", (sql) => sql.replace(/delete from public\.reading_group_reports r\n using public\.reading_group_reports o\n[^;]+;\n/, "")],
    ["old reports are acted on", (sql) => sql.replace("set resolution = 'noted', resolved_at = coalesce(resolved_at, now())", "set resolution = 'post_removed', resolved_at = coalesce(resolved_at, now())")],
  ];
  for (const [label, broken] of earlier) {
    const original = read(`migrations/${REPORTS}`);
    if (broken(original) === original) {
      console.log(`  ${label.padEnd(66)} RUNNER BUG: the variant changed nothing`);
      failures += 1;
      continue;
    }
    const right = await reportsBeforeActions(broken);
    console.log(`  ${label.padEnd(66)} ${right ? "MISSED" : "CAUGHT"}  (section 2c's check)`);
    if (right) failures += 1;
  }
  // An appeals tool whose undo does not hold is caught by section 2d's own check.
  const appeals = [
    ["showing a post again leaves its reports counting", (text) => text.replace("update public.reading_group_reports set overturned_at = now()\n where post_id in (select id from shown) and overturned_at is null;", "select 1 from shown;")],
    ["letting a member back leaves the reports about them counting", (text) => text.replace("update public.reading_group_reports r set overturned_at = now()\n  from back\n where r.group_id = back.group_id and r.reported_user_id = back.user_id and r.overturned_at is null;", "select 1 from back;")],
    ["clearing a leader's reports leaves them counting", (text) => text.replace("update public.reading_group_reports set overturned_at = now()\n where group_id = '<group id>' and reported_user_id = '<user id>' and overturned_at is null;", "select 1 where '<group id>' <> '<user id>';")],
    ["finding a group again leaves its reports counting", (text) => text.replace("update public.reading_group_reports set overturned_at = now()\n where group_id in (select id from found_again) and post_id is null and reported_user_id is null and overturned_at is null;", "select 1 from found_again;")],
    ["lifting a bar keeps the groups it closed", (text) => text.replace("   where m.user_id = lifted.id and m.removed_at = lifted.groups_barred_at\n", "   where false\n")],
    ["lifting a bar lets a member back where reports removed them", (text) => text.replace("\n     and not exists (\n       select 1 from public.reading_group_reports r\n        where r.group_id = m.group_id and r.reported_user_id = m.user_id\n          and r.resolution = 'member_removed' and r.overturned_at is null)", "")],
  ];
  appeals.push(["letting a person add friends again leaves the reports about them counting", (text) => text.replace("update public.friend_reports set overturned_at = now()\n where reported_user_id in (select id from open_again) and overturned_at is null;", "select 1 from open_again;")]);
  appeals.push(["showing a request again leaves its reports counting", (text) => text.replace("update public.friend_reports set overturned_at = now()\n where request_id in (select id from shown) and overturned_at is null;", "select 1 from shown;")]);
  appeals.push(["the list does not say what a request said", (text) => text.replace("left join public.prayer_requests p on p.id = r.request_id\n", "left join public.prayer_requests p on false\n")]);
  for (const [label, broken] of appeals) {
    const original = read("moderation.sql");
    if (broken(original) === original) {
      console.log(`  ${label.padEnd(66)} RUNNER BUG: the variant changed nothing`);
      failures += 1;
      continue;
    }
    const right = (await appealsTool(broken)) === true;
    console.log(`  ${label.padEnd(66)} ${right ? "MISSED" : "CAUGHT"}  (section 2d's check)`);
    if (right) failures += 1;
  }
}

console.log(failures === 0 ? "\nALL GOOD" : `\n${failures} PROBLEM(S)`);
process.exit(failures === 0 ? 0 : 1);
