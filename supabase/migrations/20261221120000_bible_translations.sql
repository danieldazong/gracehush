-- Prompt 43b (release 1.6): the Bible in GraceHush's own hands, in four public-domain translations: the Berean Standard
-- Bible (BSB, the default), the King James Version (KJV), the World English Bible (WEB) and the American Standard Version
-- (ASV). Nothing reads an outside Bible service at run time any more.
--
--   bible-text                              the text: 264 files, one per book per translation, named {code}-{BOOK}.json
--                                           (KJV-JHN.json), each the book's chapters as read-bible answers them. The text is
--                                           public and never changes, and no file names a person. The bucket is private and
--                                           has no storage policy: only the server (the service role) reads it. The largest
--                                           book is 369 KB; the limit is 1 MiB (1,048,576 bytes), and only JSON is accepted.
--   users_profile.bible_translation         the translation the person chose in the Bible tab. The app writes it like
--                                           ambient_sound, so the app's insert and update grants are written out again
--                                           with it added.
--   journal_entries.scripture_translation   the translation a reflection's passage and an affirmation's verse were made in.
--   daily_affirmations.verse_translation    The server alone writes them (no grant), once: a setting changed later changes
--                                           nothing already made. Every row made before this step is the BSB, the default.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bible-text', 'bible-text', false, 1048576, array['application/json'])
on conflict (id) do update
  set name = excluded.name,
      public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

alter table public.users_profile
  add column if not exists bible_translation text not null default 'BSB';

alter table public.users_profile
  drop constraint if exists users_profile_bible_translation_check,
  add constraint users_profile_bible_translation_check
    check (bible_translation in ('BSB', 'KJV', 'WEB', 'ASV'));

alter table public.journal_entries
  add column if not exists scripture_translation text not null default 'BSB';

alter table public.journal_entries
  drop constraint if exists journal_entries_scripture_translation_check,
  add constraint journal_entries_scripture_translation_check
    check (scripture_translation in ('BSB', 'KJV', 'WEB', 'ASV'));

alter table public.daily_affirmations
  add column if not exists verse_translation text not null default 'BSB';

alter table public.daily_affirmations
  drop constraint if exists daily_affirmations_verse_translation_check,
  add constraint daily_affirmations_verse_translation_check
    check (verse_translation in ('BSB', 'KJV', 'WEB', 'ASV'));

-- The app's settings, as in supabase/migrations/20261022120100_gracehush_v1_schema.sql, with the translation added. The two
-- server columns get no grant: the app reads them with the rest of its own rows (its table-wide select) and never writes them.
grant insert (id, reminder_morning, reminder_afternoon, reminder_evening, timezone,
              affirmations_enabled, ambient_sound, ambient_volume, bible_translation)
  on public.users_profile to authenticated;
grant update (reminder_morning, reminder_afternoon, reminder_evening, timezone,
              affirmations_enabled, ambient_sound, ambient_volume, bible_translation)
  on public.users_profile to authenticated;

notify pgrst, 'reload schema';
