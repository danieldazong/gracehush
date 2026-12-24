-- 2026-12-24 (prompt 52, release 1.6): highlights and saved verses.
--
-- In the Bible tab a person highlights a verse in one of four colors, or saves it. Both live here, one row a verse:
--   bible_marks   new: a person's book, chapter and verse, its color (or none) and when they saved it (or null). A row is there
--                 only while the verse has one of the two. Verses saved together carry the same moment, which is how the list
--                 shows them as one passage. No words of scripture are here, and no date of a highlight.
-- A mark belongs to a place, not to a translation: it shows in all four.
--
-- The app reads and writes its own rows under row level security and never names whose they are (user_id is the token's).
-- It writes a verse's whole state with an upsert on the primary key, and PostgREST then sets every column it was sent, the
-- key's too: that is why the update is granted on the place as well as on the color and the save. Without it every such write
-- would be refused (42501), a verse's first one too. Taking the last of the two off deletes the row. Deleting a profile deletes
-- the marks (cascade); the export lists them by their place.
--
-- It is safe to run again, and it deletes no data. Run it after 20261223180000_short_plans.sql and before export-data and
-- delete-account are deployed: both read the table.

create table if not exists public.bible_marks (
  user_id  text        not null default public.requesting_user_id()
                       references public.users_profile (id) on delete cascade,
  book     text        not null,
  chapter  integer     not null,
  verse    integer     not null,
  color    text,
  saved_at timestamptz,
  primary key (user_id, book, chapter, verse),
  constraint bible_marks_book_check check (book ~ '^[1-3A-Z][A-Z]{2}$'),
  constraint bible_marks_chapter_check check (chapter between 1 and 150),
  constraint bible_marks_verse_check check (verse between 1 and 176),
  constraint bible_marks_color_check check (color in ('rose', 'gold', 'sage', 'lavender')),
  constraint bible_marks_not_empty_check check (color is not null or saved_at is not null)
);

-- Who may do what. Auto-expose is off, so every grant is explicit.
alter table public.bible_marks enable row level security;

revoke all on public.bible_marks from public, anon, authenticated;
grant select, delete on public.bible_marks to authenticated;
grant insert (book, chapter, verse, color, saved_at) on public.bible_marks to authenticated;
grant update (book, chapter, verse, color, saved_at) on public.bible_marks to authenticated;
grant select, insert, update, delete on public.bible_marks to service_role;

drop policy if exists bible_marks_select_own on public.bible_marks;
create policy bible_marks_select_own on public.bible_marks
  for select to authenticated
  using (user_id = (select public.requesting_user_id()));

drop policy if exists bible_marks_insert_own on public.bible_marks;
create policy bible_marks_insert_own on public.bible_marks
  for insert to authenticated
  with check (user_id = (select public.requesting_user_id()));

drop policy if exists bible_marks_update_own on public.bible_marks;
create policy bible_marks_update_own on public.bible_marks
  for update to authenticated
  using (user_id = (select public.requesting_user_id()))
  with check (user_id = (select public.requesting_user_id()));

drop policy if exists bible_marks_delete_own on public.bible_marks;
create policy bible_marks_delete_own on public.bible_marks
  for delete to authenticated
  using (user_id = (select public.requesting_user_id()));

notify pgrst, 'reload schema';
