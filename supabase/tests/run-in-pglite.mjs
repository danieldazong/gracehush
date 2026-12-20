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
//   add --negative to also run deliberately broken variants and prove that the tests catch them.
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

const supabaseDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => fs.readFileSync(path.join(supabaseDir, relative), "utf8");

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

// The baseline migration is supabase/schema.sql under a short header: if one changes, the other must change with it.
const lf = (text) => text.replace(/\r\n/g, "\n");
if (!lf(read(`migrations/${BASELINE}`)).endsWith(lf(read("schema.sql")))) {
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
async function applyMigrations(db, { transforms = {}, twice = false } = {}) {
  for (const name of migrations) {
    const transform = transforms[name];
    const sql = transform ? transform(read(`migrations/${name}`)) : read(`migrations/${name}`);
    await db.exec(sql);
    if (twice) await db.exec(sql);
  }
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
for (const model of MODELS) {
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
            (select count(*) from public.reading_groups)::int as reading_groups,
            (select count(*) from public.reading_group_members)::int as reading_group_members,
            (select count(*) from public.reading_group_posts)::int as reading_group_posts,
            (select count(*) from public.reading_group_hearts)::int as reading_group_hearts,
            (select count(*) from public.reading_group_reports)::int as reading_group_reports,
            (select count(*) from public.user_blocks)::int as user_blocks,
            (select count(*) from public.group_encouragements)::int as group_encouragements,
            (select count(*) from public.push_tokens)::int as push_tokens`,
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
{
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
{
  const right = await membersBeforeSharing();
  console.log(`a member from before group_sharing starts with sharing off and notifications on, a later one with all on: ${right ? "PASS" : "FAIL"}`);
  if (!right) failures += 1;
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
    ["the app may record a block", "off", (sql) => sql + "\ngrant insert on public.user_blocks to authenticated;\ncreate policy user_blocks_insert_own on public.user_blocks for insert to authenticated with check (blocker_id = (select public.requesting_user_id()));", [127, 136], GROUPS],
    ["the app may take back anyone's block", "off", (sql) => sql.replace("create policy user_blocks_delete_own on public.user_blocks\n  for delete to authenticated\n  using (blocker_id = (select public.requesting_user_id()));", "create policy user_blocks_delete_own on public.user_blocks\n  for delete to authenticated\n  using (true);"), [127, 136], GROUPS],
    ["visitors may use the private checks", "off", (sql) => sql.replace("revoke all on schema private from public, anon;", "grant usage on schema private to anon;").replace("revoke all on function private.is_group_member(uuid) from public, anon;", "grant execute on function private.is_group_member(uuid) to anon;"), [128, 137], GROUPS],
    ["the private checks in the public schema", "off", (sql) => sql.replace("create schema if not exists private;\nrevoke all on schema private from public, anon;\ngrant usage on schema private to authenticated, service_role;\n", "").replaceAll("private.", "public."), [128, 137], GROUPS],
    ["a private check runs as the caller", "off", (sql) => sql.replace("create or replace function private.blocked_either_way(p_other text)\nreturns boolean\nlanguage sql\nstable\nsecurity definer", "create or replace function private.blocked_either_way(p_other text)\nreturns boolean\nlanguage sql\nstable\nsecurity invoker"), [119, 137], GROUPS],
    ["a private check without its empty search path", "off", (sql) => sql.replace("create or replace function private.reported_by_me(p_post uuid)\nreturns boolean\nlanguage sql\nstable\nsecurity definer\nset search_path = ''\n", "create or replace function private.reported_by_me(p_post uuid)\nreturns boolean\nlanguage sql\nstable\nsecurity definer\n"), [137], GROUPS],
    ["the app may create a group by itself", "off", (sql) => sql + "\ngrant execute on function public.create_reading_group(text, uuid, text, text, text, text, uuid, text, date) to authenticated;", [129], GROUPS],
    ["the app may join a group by itself", "off", (sql) => sql + "\ngrant execute on function public.join_reading_group(text, uuid, text, text, date, uuid) to authenticated;", [129], GROUPS],
    ["the app may remove a member by itself", "off", (sql) => sql + "\ngrant execute on function public.leave_reading_group(text, uuid, boolean, boolean) to authenticated;", [129], GROUPS],
    ["visitors may bar a person", "off", (sql) => sql + "\ngrant execute on function public.bar_from_reading_groups(text) to anon;", [129], GROUPS],
    ["no rule for replies (no trigger)", "off", (sql) => sql.replace("create trigger reading_group_posts_reply_check\n  before insert or update of parent_id, group_id, day on public.reading_group_posts\n  for each row execute function public.reading_group_posts_reply_check();", ""), [130], GROUPS],
    ["a reply to a reply", "off", (sql) => sql.replace("and p.day = new.day and p.parent_id is null) then", "and p.day = new.day) then"), [130], GROUPS],
    ["a reply on another day", "off", (sql) => sql.replace("and p.group_id = new.group_id and p.day = new.day and", "and p.group_id = new.group_id and"), [130], GROUPS],
    ["a reply in another group", "off", (sql) => sql.replace("where p.id = new.parent_id and p.group_id = new.group_id and", "where p.id = new.parent_id and"), [130], GROUPS],
    ["replies outlive their post", "off", (sql) => sql.replace("  parent_id  uuid        references public.reading_group_posts (id) on delete cascade,", "  parent_id  uuid        references public.reading_group_posts (id),"), [130], GROUPS],
    ["create takes a plan the person already follows", "off", (sql) => sql.replace("    if exists (select 1 from public.reading_journeys r\n               where r.user_id = p_user and r.plan_id = p_plan and r.finished_at is null) then\n      return 'plan_running';\n    end if;\n", ""), [131], GROUPS],
    ["create takes a code already in use", "off", (sql) => sql.replace("  if exists (select 1 from public.reading_groups g where g.invite_code = p_code) then\n    return 'code_taken';\n  end if;\n", ""), [131], GROUPS],
    ["create moves a journey from its group", "off", (sql) => sql.replace("    if j.group_id is not null then return 'journey_grouped'; end if;\n", ""), [131], GROUPS],
    ["create starts the group on a journey's own start when it kept another year one", "off", (sql) => sql.replace("    g_start := case when j.year_one is null or j.year_one = extract(year from j.starts_on)::integer\n                    then j.starts_on else make_date(j.year_one, 1, 1) end;", "    g_start := j.starts_on;"), [131], GROUPS],
    ["the 51st member joins", "off", (sql) => sql.replace("where r.group_id = p_group and r.left_at is null) >= 50 then", "where r.group_id = p_group and r.left_at is null) >= 51 then"), [132], GROUPS],
    ["a removed member joins again", "off", (sql) => sql.replace("  if found and m.removed_at is not null then return 'removed'; end if;\n", ""), [132], GROUPS],
    ["a joined journey's year one from the day of joining", "off", (sql) => sql.replace("values (p_journey, p_user, g.plan_id, greatest(g.starts_on, p_today), p_group, g_year);", "values (p_journey, p_user, g.plan_id, greatest(g.starts_on, p_today), p_group, extract(year from p_today)::integer);"), [132], GROUPS],
    ["a join before the group's start starts that day", "off", (sql) => sql.replace("greatest(g.starts_on, p_today)", "p_today"), [132], GROUPS],
    ["a journey on another day than the group is linked", "off", (sql) => sql.replace("    if (coalesce(j.year_one, extract(year from j.starts_on)::integer) - g_year) % years <> 0 then\n      return 'other_year';\n    end if;\n", ""), [132], GROUPS],
    ["a journey that reads with another group is taken", "off", (sql) => sql.replace("    if j.group_id is not null then return 'other_group'; end if;\n", ""), [132], GROUPS],
    ["a join past three running plans (the function's own answer)", "off", (sql) => sql.replace("      return 'plan_limit';\n    end if;\n    insert into public.reading_journeys (id, user_id, plan_id, starts_on, group_id, year_one)\n      values (p_journey, p_user, g.plan_id", "      null;\n    end if;\n    insert into public.reading_journeys (id, user_id, plan_id, starts_on, group_id, year_one)\n      values (p_journey, p_user, g.plan_id"), [132], GROUPS],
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
    ["a report of a post and a member at once", "off", (sql) => sql.replace("check (num_nonnulls(post_id, reported_user_id) = 1)", "check (num_nonnulls(post_id, reported_user_id) >= 0)"), [138], GROUPS],
    ["ON: the group tables keep the API roles' default grants", "on", dropLine("revoke all on public.reading_groups, public.reading_group_members, public.reading_group_posts, public.reading_group_hearts,\n  public.reading_group_reports, public.user_blocks from public, anon, authenticated;"), [123, 128], GROUPS],
    ["ON: the group functions keep the API roles' default grants", "on", dropLine("revoke all on function public.create_reading_group(text, uuid, text, text, text, text, uuid, text, date)\n  from public, anon, authenticated;"), [129], GROUPS],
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
    // Not a broken migration: the hosted project before the day's first Realtime connection. Nothing may fail, the checks that need
    // a message table say skipped, and a change is still saved (59).
    ["no message table today (nobody has connected yet)", "off", null, { skipped: [60, 61, 62], passed: [59, 63, 64] }, REALTIME, { stub: NO_MESSAGE_TABLE_TODAY }],
  ];
  console.log("\n===== broken variants (every one must be caught) =====");
  for (const [label, modelId, transform, expected, file = V1, options = {}] of variants) {
    const model = MODELS.find((item) => item.id === modelId);
    const original = read(`migrations/${file}`);
    if (transform !== null && transform(original) === original) {
      console.log(`  ${label.padEnd(66)} RUNNER BUG: the variant changed nothing`);
      failures += 1;
      continue;
    }
    const db = await freshDatabase(model, options.stub);
    let outcome;
    try {
      await applyMigrations(db, { transforms: transform === null ? {} : { [file]: transform } });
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
  {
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

console.log(failures === 0 ? "\nALL GOOD" : `\n${failures} PROBLEM(S)`);
process.exit(failures === 0 ? 0 : 1);
