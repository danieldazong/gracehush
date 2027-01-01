-- Gracehush preflight (step 18). READ-ONLY: it changes nothing, so it is always safe to run.
--
-- Run it in the SQL editor of the Gracehush project BEFORE applying supabase/migrations/20261022120100_gracehush_v1_schema.sql
-- (to see what is there), and again AFTER (to see what the migration did). The expected answers are in prompts/18.

select position, item, found
from (
  values
    (1, 'Postgres version', current_setting('server_version')),
    (2, 'table users_profile',
        case when to_regclass('public.users_profile') is null then 'MISSING' else 'exists' end),
    (3, 'users_profile columns',
        coalesce((select string_agg(column_name, ', ' order by ordinal_position)
                  from information_schema.columns
                  where table_schema = 'public' and table_name = 'users_profile'), 'none')),
    (4, 'users_profile row level security',
        case (select relrowsecurity from pg_class where oid = to_regclass('public.users_profile'))
          when true then 'on' when false then 'OFF' else 'n/a' end),
    (5, 'function requesting_user_id()',
        case when to_regprocedure('public.requesting_user_id()') is null then 'MISSING' else 'exists' end),
    (6, 'table journal_entries',
        case when to_regclass('public.journal_entries') is null then 'absent' else 'exists' end),
    (7, 'table daily_affirmations',
        case when to_regclass('public.daily_affirmations') is null then 'absent' else 'exists' end),
    (8, 'signed-out visitors (anon) can touch',
        coalesce(nullif((select string_agg(t.name, ', ' order by t.name)
                         from (values ('users_profile'), ('journal_entries'), ('daily_affirmations')) as t (name)
                         where to_regclass('public.' || t.name) is not null
                           and has_table_privilege('anon', 'public.' || t.name,
                                                   'select, insert, update, delete')), ''), 'nothing')),
    (9, 'policies on the public tables',
        coalesce((select string_agg(tablename || '.' || policyname, ', ' order by tablename, policyname)
                  from pg_policies where schemaname = 'public'), 'none')),
    (10, 'policies on storage.objects',
        coalesce((select string_agg(policyname || ' (' || cmd || ')', ', ' order by policyname)
                  from pg_policies where schemaname = 'storage' and tablename = 'objects'), 'none')),
    (11, 'bucket journal_media',
        coalesce((select case when public then 'PUBLIC' else 'private' end
                         || ', ' || coalesce((file_size_limit / 1048576)::text || ' MB', 'no size limit')
                         || ', ' || coalesce(array_to_string(allowed_mime_types, ' '), 'any file type')
                  from storage.buckets where id = 'journal_media'), 'absent')),
    (12, 'record of deleted devotionals (step 29b)',
        case
          when to_regclass('public.deleted_devotionals') is null then 'absent'
          else 'exists, row level security '
               || case when (select relrowsecurity from pg_class where oid = to_regclass('public.deleted_devotionals'))
                       then 'on' else 'OFF' end
               || ', the app roles can touch: '
               || coalesce(nullif((select string_agg(r.name, ', ' order by r.name)
                                   from (values ('anon'), ('authenticated')) as r (name)
                                   where has_table_privilege(r.name, 'public.deleted_devotionals',
                                                             'select, insert, update, delete')), ''), 'nothing')
        end),
    (13, 'subscription columns (step 30)',
        coalesce((select string_agg(column_name, ', ' order by column_name)
                  from information_schema.columns
                  where table_schema = 'public' and table_name = 'users_profile'
                    and column_name in ('subscription_expires_at', 'subscription_synced_at')), 'absent')),
    (14, 'bucket exports (step 31)',
        coalesce((select case when public then 'PUBLIC' else 'private' end
                         || ', ' || coalesce((file_size_limit / 1048576)::text || ' MB', 'no size limit')
                         || ', ' || coalesce(array_to_string(allowed_mime_types, ' '), 'any file type')
                  from storage.buckets where id = 'exports'), 'absent')),
    (15, 'Realtime messages and the run of reflection days (step 33)',
        'triggers: '
        || coalesce(nullif((select string_agg(t.tgname::text, ', ' order by t.tgname)
                            from pg_trigger t
                            where t.tgname in ('journal_entries_broadcast', 'daily_affirmations_broadcast')
                              and t.tgrelid in (to_regclass('public.journal_entries')::oid,
                                                to_regclass('public.daily_affirmations')::oid)), ''), 'none')
        || '; policy: '
        || case when exists (select 1 from pg_policies
                             where schemaname = 'realtime' and tablename = 'messages'
                               and policyname = 'user_broadcast_select_own') then 'exists' else 'absent' end
        || '; streak function: '
        || case when to_regprocedure('public.reflection_streak_days(text)') is null then 'absent' else 'exists' end),
    (16, 'the validation line (step 36)',
        case
          when not exists (select 1 from information_schema.columns
                            where table_schema = 'public' and table_name = 'journal_entries'
                              and column_name = 'validation_line') then 'absent'
          else 'exists; checks: '
               || coalesce(nullif((select string_agg(c.conname::text, ', ' order by c.conname)
                                   from pg_constraint c
                                   where c.conrelid = to_regclass('public.journal_entries')
                                     and c.conname in ('validation_line_length', 'validation_line_crisis')), ''), 'none')
        end),
    (17, 'heavy moments (2026-11-08): the old crisis rules still in place',
        coalesce(nullif(concat_ws(', ',
          (select string_agg(c.conname::text, ', ' order by c.conname)
             from pg_constraint c
            where c.conrelid = to_regclass('public.journal_entries')
              and c.conname in ('journal_entries_crisis_check', 'crisis_not_prayer', 'validation_line_crisis')),
          (select string_agg(t.tgname::text, ', ')
             from pg_trigger t
            where t.tgname = 'daily_affirmations_no_crisis' and t.tgrelid = to_regclass('public.daily_affirmations')::oid),
          (select 'the run of reflection days skips crisis entries'
             from pg_proc p
            where p.oid = to_regprocedure('public.reflection_streak_days(text)') and p.prosrc like '%is_crisis%')), ''),
          'none')),
    (18, 'affirmation verses (step 37)',
        case
          when (select count(*) from information_schema.columns
                 where table_schema = 'public' and table_name = 'daily_affirmations'
                   and column_name in ('verse_reference', 'verse_text')) < 2 then 'absent'
          else 'exists; checks: '
               || coalesce(nullif((select string_agg(c.conname::text, ', ' order by c.conname)
                                   from pg_constraint c
                                   where c.conrelid = to_regclass('public.daily_affirmations')
                                     and c.conname in ('affirmation_verse_pair', 'affirmation_verse_length')), ''), 'none')
        end),
    (19, 'more affirmations (2026-11-09)',
        case
          when not exists (select 1 from information_schema.columns
                            where table_schema = 'public' and table_name = 'daily_affirmations'
                              and column_name = 'position') then 'absent'
          else 'exists; time_slot '
               || case (select is_nullable from information_schema.columns
                         where table_schema = 'public' and table_name = 'daily_affirmations' and column_name = 'time_slot')
                    when 'YES' then 'optional' else 'REQUIRED' end
               || '; trigger: '
               || case when exists (select 1 from pg_trigger t
                                    where t.tgname = 'daily_affirmations_position'
                                      and t.tgrelid = to_regclass('public.daily_affirmations')::oid) then 'exists' else 'absent' end
               || '; feature_affirmation: '
               || case when to_regprocedure('public.feature_affirmation(uuid, uuid, text)') is null then 'absent' else 'exists' end
        end),
    (20, 'Scholar conversations (step 38)',
        case
          when to_regclass('public.scholar_conversations') is null then 'absent'
          else 'exists; tables: '
               || ((to_regclass('public.scholar_conversations') is not null)::int
                   + (to_regclass('public.scholar_messages') is not null)::int
                   + (to_regclass('public.scholar_usage') is not null)::int
                   + (to_regclass('public.scholar_safety_daily') is not null)::int)::text
               || ' of 4; counters: '
               || case when to_regprocedure('public.bump_scholar_usage(text, date, integer, integer)') is not null
                        and to_regprocedure('public.bump_scholar_safety(date, text)') is not null
                       then 'exist' else 'MISSING' end
        end),
    (21, 'help lines and Scholar''s closing time (2026-11-11)',
        case
          when not exists (select 1 from information_schema.columns
                            where table_schema = 'public' and table_name = 'journal_entries'
                              and column_name = 'help_line') then 'absent'
          else 'exists; checks: '
               || coalesce(nullif((select string_agg(c.conname::text, ', ' order by c.conname)
                                   from pg_constraint c
                                   where c.conrelid = to_regclass('public.journal_entries')
                                     and c.conname in ('help_line_kind', 'help_line_crisis')), ''), 'none')
               || '; scholar_closed_at: '
               || case when exists (select 1 from information_schema.columns
                                    where table_schema = 'public' and table_name = 'users_profile'
                                      and column_name = 'scholar_closed_at') then 'exists' else 'absent' end
        end),
    (22, 'record of live talks (step 39)',
        case
          when to_regclass('public.scholar_voice_sessions') is null then 'absent'
          else 'exists, row level security '
               || case when (select relrowsecurity from pg_class where oid = to_regclass('public.scholar_voice_sessions'))
                       then 'on' else 'OFF' end
               || ', the app roles can touch: '
               || coalesce(nullif((select string_agg(r.name, ', ' order by r.name)
                                   from (values ('anon'), ('authenticated')) as r (name)
                                   where has_table_privilege(r.name, 'public.scholar_voice_sessions',
                                                             'select, insert, update, delete')), ''), 'nothing')
        end),
    (23, 'Scholar credits (2026-11-18)',
        case
          when to_regclass('public.scholar_credits') is null then 'absent'
          else 'exists, row level security '
               || case when (select relrowsecurity from pg_class where oid = to_regclass('public.scholar_credits'))
                       then 'on' else 'OFF' end
               || ', the app may read: '
               || coalesce(nullif((select string_agg(r.name, ', ' order by r.name)
                                   from (values ('anon'), ('authenticated')) as r (name)
                                   where has_table_privilege(r.name, 'public.scholar_credits', 'select')), ''), 'nothing')
               || ', write: '
               || coalesce(nullif((select string_agg(r.name, ', ' order by r.name)
                                   from (values ('anon'), ('authenticated')) as r (name)
                                   where has_table_privilege(r.name, 'public.scholar_credits', 'insert, update, delete')),
                                  ''), 'nothing')
        end),
    (24, 'Scholar free conversation (2026-11-20)',
        case
          when to_regclass('public.scholar_free_use') is null then 'absent'
          else 'exists, row level security '
               || case when (select relrowsecurity from pg_class where oid = to_regclass('public.scholar_free_use'))
                       then 'on' else 'OFF' end
               || ', the app may read: '
               || coalesce(nullif((select string_agg(r.name, ', ' order by r.name)
                                   from (values ('anon'), ('authenticated')) as r (name)
                                   where has_table_privilege(r.name, 'public.scholar_free_use', 'select')), ''), 'nothing')
               || ', write: '
               || coalesce(nullif((select string_agg(r.name, ', ' order by r.name)
                                   from (values ('anon'), ('authenticated')) as r (name)
                                   where has_table_privilege(r.name, 'public.scholar_free_use', 'insert, update, delete')),
                                  ''), 'nothing')
        end),
    (25, 'Reading plans (prompt 45)',
        case
          when to_regclass('public.reading_journeys') is null then 'absent'
          else 'exists, row level security '
               || case when (select relrowsecurity from pg_class where oid = to_regclass('public.reading_journeys'))
                       then 'on' else 'OFF' end
               || ', the app may read: '
               || coalesce(nullif((select string_agg(r.name, ', ' order by r.name)
                                   from (values ('anon'), ('authenticated')) as r (name)
                                   where has_table_privilege(r.name, 'public.reading_journeys', 'select')), ''), 'nothing')
               -- Read through query_to_xml, so the table's name is resolved only when this branch runs: a plain subquery
               -- would make the whole preflight fail to parse on a database that has no reading tables yet.
               || ', plans in the catalog: '
               || coalesce((xpath('/row/c/text()',
                                  query_to_xml('select count(*) as c from public.reading_plans', false, true, '')))[1]::text,
                           '0')
               || ', bucket reading-plans: '
               || coalesce((select case when public then 'PUBLIC' else 'private' end from storage.buckets
                             where id = 'reading-plans'), 'absent')
        end),
    (26, 'Spoken readings (prompt 46)',
        coalesce((select 'bucket bible-audio: ' || case when public then 'PUBLIC' else 'private' end
                         || ', limit ' || coalesce(file_size_limit::text, 'none') || ' bytes'
                         || ', types ' || coalesce(array_to_string(allowed_mime_types, ' '), 'any')
                         || ', storage policies naming it: '
                         || (select count(*) from pg_policies
                              where schemaname = 'storage' and tablename = 'objects'
                                and (coalesce(qual, '') like '%bible-audio%' or coalesce(with_check, '') like '%bible-audio%'))::text
                  from storage.buckets where id = 'bible-audio'),
                 'bucket bible-audio: absent')),
    -- Only catalog functions and privilege checks read the new tables, so this row parses on a database without them.
    (27, 'Reading groups (prompt 47)',
        case
          when to_regclass('public.reading_groups') is null then 'absent'
          else 'row level security on '
               || (select count(*) from pg_class c
                    where c.relrowsecurity
                      and c.oid in (to_regclass('public.reading_groups'), to_regclass('public.reading_group_members'),
                                    to_regclass('public.reading_group_posts'), to_regclass('public.reading_group_hearts'),
                                    to_regclass('public.reading_group_reports'), to_regclass('public.user_blocks')))::text
               || ' of 6 tables, the app may read: '
               || coalesce(nullif((select string_agg(t.name, ', ' order by t.name)
                                   from (values ('reading_groups'), ('reading_group_members'), ('reading_group_posts'),
                                                ('reading_group_hearts'), ('reading_group_reports'), ('user_blocks')) as t (name)
                                   where to_regclass('public.' || t.name) is not null
                                     and has_any_column_privilege('authenticated', 'public.' || t.name, 'select')), ''),
                           'nothing')
               || ', visitors may touch: '
               || coalesce(nullif((select string_agg(t.name, ', ' order by t.name)
                                   from (values ('reading_groups'), ('reading_group_members'), ('reading_group_posts'),
                                                ('reading_group_hearts'), ('reading_group_reports'), ('user_blocks')) as t (name)
                                   where to_regclass('public.' || t.name) is not null
                                     and has_any_column_privilege('anon', 'public.' || t.name, 'select, insert, update')),
                                  ''), 'nothing')
               || ', private checks run as their owner: '
               || (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'private' and p.prosecdef)::text
               || ', journeys gained: '
               || coalesce((select string_agg(column_name, ', ' order by column_name) from information_schema.columns
                             where table_schema = 'public' and table_name = 'reading_journeys'
                               and column_name in ('group_id', 'year_one')), 'nothing')
        end),
    -- Prompt 48: the same, for sharing, encouragement and push tokens (catalog functions only, so it parses without them).
    (28, 'Group sharing and push (prompt 48)',
        case
          when to_regclass('public.push_tokens') is null then 'absent'
          else 'row level security on '
               || (select count(*) from pg_class c
                    where c.relrowsecurity
                      and c.oid in (to_regclass('public.group_encouragements'), to_regclass('public.push_tokens')))::text
               || ' of 2 tables, the app may read push tokens: '
               || case when has_any_column_privilege('authenticated', 'public.push_tokens', 'select') then 'yes' else 'no' end
               || ', the app may read a member''s switches: '
               || case when has_column_privilege('authenticated', 'public.reading_group_members', 'notifications_on', 'select')
                         or has_column_privilege('authenticated', 'public.reading_group_members', 'share_progress', 'select')
                       then 'yes' else 'no' end
               || ', members gained: '
               || coalesce((select string_agg(column_name, ', ' order by column_name) from information_schema.columns
                             where table_schema = 'public' and table_name = 'reading_group_members'
                               and column_name in ('share_finished_days', 'share_progress', 'welcome_encouragement',
                                                   'notifications_on', 'finished_on', 'days_read')), 'nothing')
        end),
    -- Prompt 50: groups anyone can find. The requests to join are the server's alone, and only the server runs the five
    -- functions (catalog functions only, so it parses without them; a missing function is not counted).
    (29, 'Groups anyone can find (prompt 50)',
        case
          when to_regclass('public.reading_group_requests') is null then 'absent'
          else 'requests: row level security '
               || case (select relrowsecurity from pg_class where oid = to_regclass('public.reading_group_requests'))
                    when true then 'on' else 'OFF' end
               || ', the app may touch them: '
               || case when has_any_column_privilege('authenticated', 'public.reading_group_requests', 'select, insert, update')
                         or has_table_privilege('authenticated', 'public.reading_group_requests', 'delete')
                       then 'YES' else 'no' end
               || ', visitors may touch them: '
               || case when has_any_column_privilege('anon', 'public.reading_group_requests', 'select, insert, update')
                         or has_table_privilege('anon', 'public.reading_group_requests', 'delete')
                       then 'YES' else 'no' end
               || ', groups gained: '
               || coalesce((select string_agg(column_name, ', ' order by column_name) from information_schema.columns
                             where table_schema = 'public' and table_name = 'reading_groups'
                               and column_name in ('visibility', 'join_rule', 'description', 'last_post_at')), 'nothing')
               || ', profiles gained: '
               || coalesce((select string_agg(column_name, ', ' order by column_name) from information_schema.columns
                             where table_schema = 'public' and table_name = 'users_profile'
                               and column_name = 'groups_upheld_at'), 'nothing')
               || ', functions only the server runs: '
               || (select count(*)
                     from (values ('public.reading_group_door(text, uuid)'),
                                  ('public.find_reading_groups(text, text, text, integer)'),
                                  ('public.ask_reading_group(text, uuid, text, text)'),
                                  ('public.answer_reading_group_request(text, uuid, uuid, boolean, text, date, uuid)'),
                                  ('public.set_reading_group_listing(text, uuid, text, text, text)')) as f (signature)
                    where to_regprocedure(f.signature) is not null
                      and not has_function_privilege('authenticated', to_regprocedure(f.signature), 'execute')
                      and not has_function_privilege('anon', to_regprocedure(f.signature), 'execute')
                      and has_function_privilege('service_role', to_regprocedure(f.signature), 'execute'))::text
               || ' of 5'
        end),
    -- Prompt 50b: reports answered at once. The resolution, the delisting, the strike's group, the three keys (one report per
    -- reporter and target; the open-report key gone) and the one function only the server runs. Catalog reads only.
    (30, 'Reports answered at once (prompt 50b)',
        case
          when not exists (select 1 from information_schema.columns
                            where table_schema = 'public' and table_name = 'reading_group_reports' and column_name = 'resolution')
            then 'absent'
          else 'reports gained: '
               || coalesce((select string_agg(column_name, ', ' order by column_name desc) from information_schema.columns
                             where table_schema = 'public' and table_name = 'reading_group_reports'
                               and column_name in ('resolution', 'overturned_at')), 'nothing')
               || ', groups gained: '
               || coalesce((select string_agg(column_name, ', ') from information_schema.columns
                             where table_schema = 'public' and table_name = 'reading_groups'
                               and column_name = 'delisted_at'), 'nothing')
               || ', profiles gained: '
               || coalesce((select string_agg(column_name, ', ') from information_schema.columns
                             where table_schema = 'public' and table_name = 'users_profile'
                               and column_name = 'groups_upheld_group'), 'nothing')
               || ', one report per reporter and target: '
               || (select count(*) from pg_indexes
                    where schemaname = 'public' and tablename = 'reading_group_reports'
                      and indexname in ('reading_group_reports_post_key', 'reading_group_reports_member_key',
                                        'reading_group_reports_group_key'))::text
               || ' of 3 keys, the open-report key: '
               || case when exists (select 1 from pg_indexes
                                     where schemaname = 'public' and indexname = 'reading_group_reports_group_open_key')
                       then 'STILL THERE' else 'gone' end
               || ', report_in_group only the server runs: '
               || case when to_regprocedure('public.report_in_group(text, uuid, uuid, text, text)') is null then 'MISSING'
                       when not has_function_privilege('authenticated',
                                                       to_regprocedure('public.report_in_group(text, uuid, uuid, text, text)'),
                                                       'execute')
                        and not has_function_privilege('anon',
                                                       to_regprocedure('public.report_in_group(text, uuid, uuid, text, text)'),
                                                       'execute')
                        and has_function_privilege('service_role',
                                                   to_regprocedure('public.report_in_group(text, uuid, uuid, text, text)'),
                                                   'execute')
                       then 'yes' else 'NO' end
        end),
    -- Prompt 52: the app itself reads and writes a person's marks, so the row names the columns it may insert and update: the
    -- place, the color and the save, never user_id. Catalog reads only, so it parses on a database without the table.
    (31, 'highlights and saved verses (prompt 52)',
        case
          when to_regclass('public.bible_marks') is null then 'absent'
          else 'exists, row level security '
               || case when (select relrowsecurity from pg_class where oid = to_regclass('public.bible_marks'))
                       then 'on' else 'OFF' end
               || ', policies: '
               || (select count(*) from pg_policies where schemaname = 'public' and tablename = 'bible_marks')::text
               || ' of 4, the app may read and delete: '
               || case when has_table_privilege('authenticated', 'public.bible_marks', 'select')
                        and has_table_privilege('authenticated', 'public.bible_marks', 'delete')
                       then 'yes' else 'NO' end
               || ', insert: '
               || coalesce((select string_agg(a.attname::text, ' ' order by a.attnum) from pg_attribute a
                             where a.attrelid = to_regclass('public.bible_marks') and a.attnum > 0 and not a.attisdropped
                               and has_column_privilege('authenticated', a.attrelid, a.attnum, 'insert')), 'NOTHING')
               || ', update: '
               || coalesce((select string_agg(a.attname::text, ' ' order by a.attnum) from pg_attribute a
                             where a.attrelid = to_regclass('public.bible_marks') and a.attnum > 0 and not a.attisdropped
                               and has_column_privilege('authenticated', a.attrelid, a.attnum, 'update')), 'NOTHING')
               || ', visitors may touch it: '
               || case when has_any_column_privilege('anon', 'public.bible_marks', 'select, insert, update')
                         or has_table_privilege('anon', 'public.bible_marks', 'delete')
                       then 'YES' else 'no' end
               || ', the server may read and delete: '
               || case when has_table_privilege('service_role', 'public.bible_marks', 'select')
                        and has_table_privilege('service_role', 'public.bible_marks', 'delete')
                       then 'yes' else 'NO' end
        end),
    -- Prompt 50c: the app reads what waits (its writer's own, and the leader's) and writes nothing; only the server answers.
    (32, 'posts that wait for a leader (prompt 50c)',
        case
          when to_regclass('public.reading_group_waiting_posts') is null then 'absent'
          else 'exists, row level security '
               || case when (select relrowsecurity from pg_class where oid = to_regclass('public.reading_group_waiting_posts'))
                       then 'on' else 'OFF' end
               || ', policies: '
               || (select count(*) from pg_policies
                    where schemaname = 'public' and tablename = 'reading_group_waiting_posts')::text
               || ' of 1, the app may read: '
               || case when has_table_privilege('authenticated', 'public.reading_group_waiting_posts', 'select')
                       then 'yes' else 'NO' end
               || ', the app may write: '
               || case when has_any_column_privilege('authenticated', 'public.reading_group_waiting_posts', 'insert, update')
                         or has_table_privilege('authenticated', 'public.reading_group_waiting_posts', 'delete')
                       then 'YES' else 'no' end
               || ', visitors may touch it: '
               || case when has_any_column_privilege('anon', 'public.reading_group_waiting_posts', 'select, insert, update')
                         or has_table_privilege('anon', 'public.reading_group_waiting_posts', 'delete')
                       then 'YES' else 'no' end
               || ', the switch on a group: '
               || case when exists (select 1 from information_schema.columns
                                     where table_schema = 'public' and table_name = 'reading_groups'
                                       and column_name = 'approve_posts') then 'there' else 'MISSING' end
               || ', only the server answers: '
               || case when has_function_privilege('service_role',
                                                   to_regprocedure('public.answer_waiting_post(text, uuid, boolean)'), 'execute')
                        and not has_function_privilege('authenticated',
                                                       to_regprocedure('public.answer_waiting_post(text, uuid, boolean)'), 'execute')
                        and not has_function_privilege('anon',
                                                       to_regprocedure('public.answer_waiting_post(text, uuid, boolean)'), 'execute')
                       then 'yes' else 'NO' end
        end),
    -- Prompt 55: friends are the server's alone, so the app and visitors hold nothing on any of the four tables.
    (33, 'friends (prompt 55)',
        case
          when to_regclass('public.friend_profiles') is null then 'absent'
          else 'tables: '
               || (select count(*) from pg_class
                    where oid in (to_regclass('public.friend_profiles'), to_regclass('public.friendships'),
                                  to_regclass('public.friend_requests'), to_regclass('public.friend_reports')))::text
               || ' of 4, row level security on: '
               || (select count(*) filter (where relrowsecurity) from pg_class
                    where oid in (to_regclass('public.friend_profiles'), to_regclass('public.friendships'),
                                  to_regclass('public.friend_requests'), to_regclass('public.friend_reports')))::text
               || ' of 4, policies: '
               || (select count(*) from pg_policies
                    where schemaname = 'public'
                      and tablename in ('friend_profiles', 'friendships', 'friend_requests', 'friend_reports'))::text
               || ', the app or a visitor may touch them: '
               || case when exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) x
                                     where c.oid in (to_regclass('public.friend_profiles'), to_regclass('public.friendships'),
                                                     to_regclass('public.friend_requests'), to_regclass('public.friend_reports'))
                                       and x.grantee::regrole::text in ('-', 'anon', 'authenticated'))
                       then 'YES' else 'no' end
               || ', only the server runs their functions: '
               || (select count(*) from pg_proc p
                    where p.pronamespace = 'public'::regnamespace
                      and p.proname in ('lock_friend_pair', 'friend_count', 'ask_friend', 'answer_friend_request', 'strike_friend',
                                        'report_friend', 'friends_home')
                      and has_function_privilege('service_role', p.oid, 'execute')
                      and not has_function_privilege('authenticated', p.oid, 'execute')
                      and not has_function_privilege('anon', p.oid, 'execute'))::text
               || ' of 7, triggers: '
               || (select count(*) from pg_trigger where tgname in ('friend_block_ends', 'friend_bar_ends') and not tgisinternal)::text
               || ' of 2, closed to new friends: '
               || case when exists (select 1 from information_schema.columns
                                     where table_schema = 'public' and table_name = 'users_profile'
                                       and column_name = 'friends_closed_at') then 'there' else 'MISSING' end
        end),
    -- Prompt 56: prayer requests are the server's alone, as friends are.
    (34, 'prayer requests (prompt 56)',
        case
          when to_regclass('public.prayer_requests') is null then 'absent'
          else 'tables: '
               || (select count(*) from pg_class
                    where oid in (to_regclass('public.prayer_requests'), to_regclass('public.prayer_request_friends'),
                                  to_regclass('public.prayer_responses')))::text
               || ' of 3, row level security on: '
               || (select count(*) filter (where relrowsecurity) from pg_class
                    where oid in (to_regclass('public.prayer_requests'), to_regclass('public.prayer_request_friends'),
                                  to_regclass('public.prayer_responses')))::text
               || ' of 3, policies: '
               || (select count(*) from pg_policies
                    where schemaname = 'public'
                      and tablename in ('prayer_requests', 'prayer_request_friends', 'prayer_responses'))::text
               || ', the app or a visitor may touch them: '
               || case when exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) x
                                     where c.oid in (to_regclass('public.prayer_requests'), to_regclass('public.prayer_request_friends'),
                                                     to_regclass('public.prayer_responses'))
                                       and x.grantee::regrole::text in ('-', 'anon', 'authenticated'))
                       then 'YES' else 'no' end
               || ', only the server runs their functions: '
               || (select count(*) from pg_proc p
                    where p.pronamespace = 'public'::regnamespace
                      and p.proname in ('prayer_request_shown', 'prayer_request_audience', 'share_prayer_request', 'pray_for_request',
                                        'report_prayer_request', 'friend_prayers')
                      and has_function_privilege('service_role', p.oid, 'execute')
                      and not has_function_privilege('authenticated', p.oid, 'execute')
                      and not has_function_privilege('anon', p.oid, 'execute'))::text
               || ' of 6, a report about a request: '
               || case when exists (select 1 from information_schema.columns
                                     where table_schema = 'public' and table_name = 'friend_reports'
                                       and column_name = 'request_id') then 'there' else 'MISSING' end
        end),
    -- Prompt 57: what friends share is the server's alone, as friends are.
    (35, 'what friends share (prompt 57)',
        case
          when to_regclass('public.friend_shares') is null then 'absent'
          else 'tables: '
               || (select count(*) from pg_class
                    where oid in (to_regclass('public.friend_shares'), to_regclass('public.friend_share_hearts')))::text
               || ' of 2, row level security on: '
               || (select count(*) filter (where relrowsecurity) from pg_class
                    where oid in (to_regclass('public.friend_shares'), to_regclass('public.friend_share_hearts')))::text
               || ' of 2, policies: '
               || (select count(*) from pg_policies
                    where schemaname = 'public' and tablename in ('friend_shares', 'friend_share_hearts'))::text
               || ', the app or a visitor may touch them: '
               || case when exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) x
                                     where c.oid in (to_regclass('public.friend_shares'), to_regclass('public.friend_share_hearts'))
                                       and x.grantee::regrole::text in ('-', 'anon', 'authenticated'))
                       then 'YES' else 'no' end
               || ', only the server runs their functions: '
               || (select count(*) from pg_proc p
                    where p.pronamespace = 'public'::regnamespace
                      and p.proname in ('share_with_friends', 'heart_share', 'friend_feed', 'friend_inbox')
                      and has_function_privilege('service_role', p.oid, 'execute')
                      and not has_function_privilege('authenticated', p.oid, 'execute')
                      and not has_function_privilege('anon', p.oid, 'execute'))::text
               || ' of 4, when the bell was last seen: '
               || case when exists (select 1 from information_schema.columns
                                     where table_schema = 'public' and table_name = 'friend_profiles'
                                       and column_name = 'inbox_seen_at') then 'there' else 'MISSING' end
        end),
    -- Prompt 59: the app reads a person's own days and adds the date alone; it changes and deletes none. Catalog reads only.
    (36, 'days with the Bible (prompt 59)',
        case
          when to_regclass('public.bible_days') is null then 'absent'
          else 'exists, row level security '
               || case when (select relrowsecurity from pg_class where oid = to_regclass('public.bible_days'))
                       then 'on' else 'OFF' end
               || ', policies: '
               || (select count(*) from pg_policies where schemaname = 'public' and tablename = 'bible_days')::text
               || ' of 2, columns: '
               || (select string_agg(a.attname::text, ' ' order by a.attnum) from pg_attribute a
                    where a.attrelid = to_regclass('public.bible_days') and a.attnum > 0 and not a.attisdropped)
               || ', the app may read: '
               || case when has_table_privilege('authenticated', 'public.bible_days', 'select') then 'yes' else 'NO' end
               || ', insert: '
               || coalesce((select string_agg(a.attname::text, ' ' order by a.attnum) from pg_attribute a
                             where a.attrelid = to_regclass('public.bible_days') and a.attnum > 0 and not a.attisdropped
                               and has_column_privilege('authenticated', a.attrelid, a.attnum, 'insert')), 'NOTHING')
               || ', change or delete: '
               || case when has_any_column_privilege('authenticated', 'public.bible_days', 'update')
                         or has_table_privilege('authenticated', 'public.bible_days', 'delete')
                       then 'YES' else 'no' end
               || ', visitors may touch it: '
               || case when has_any_column_privilege('anon', 'public.bible_days', 'select, insert, update')
                         or has_table_privilege('anon', 'public.bible_days', 'delete')
                       then 'YES' else 'no' end
               || ', the server may read and delete: '
               || case when has_table_privilege('service_role', 'public.bible_days', 'select')
                        and has_table_privilege('service_role', 'public.bible_days', 'delete')
                       then 'yes' else 'NO' end
        end),
    -- 2026-12-31: a link accepted once, the server's alone. Catalog reads only.
    (37, 'links to friends (2026-12-31)',
        case
          when to_regclass('public.friend_links') is null then 'absent'
          else 'exists, row level security '
               || case when (select relrowsecurity from pg_class where oid = to_regclass('public.friend_links'))
                       then 'on' else 'OFF' end
               || ', the app or a visitor may touch it: '
               || case when exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) x
                                     where c.oid = to_regclass('public.friend_links')
                                       and x.grantee::regrole::text in ('-', 'anon', 'authenticated'))
                       then 'YES' else 'no' end
               || ', only the server makes one: '
               || case when exists (select 1 from pg_proc p
                                     where p.pronamespace = 'public'::regnamespace and p.proname = 'make_friend_link'
                                       and has_function_privilege('service_role', p.oid, 'execute')
                                       and not has_function_privilege('authenticated', p.oid, 'execute')
                                       and not has_function_privilege('anon', p.oid, 'execute')) then 'yes' else 'NO' end
               || ', closing a person ends their links: '
               || case when exists (select 1 from pg_trigger t where t.tgrelid = to_regclass('public.users_profile')
                                       and t.tgname = 'friend_links_close') then 'yes' else 'NO' end
        end)
) as checks (position, item, found)
order by position;
