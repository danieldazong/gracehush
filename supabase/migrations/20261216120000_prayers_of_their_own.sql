-- 2026-12-16 (prompt 42, release 1.1): a prayer of the person's own.
--
-- A prayer saved in New Prayer stays a row of journal_entries, like a reflection, so offline saving, sync, export and delete keep
-- working with no data to move. Two additive changes:
--
--   processing_status 'prayer'  a saved prayer: the person's words and no reflection. Only process-entry writes it, after the
--                               screening called the words clear.
--   prayed_at                   when the prayer was saved. "Reflect on this" makes the reflection on the same row and moves its
--                               created_at to that moment (the weekly limit, the streak, the week dots and Today's order all
--                               count by created_at), while prayed_at keeps the prayer's day. Null on every row that was never a
--                               prayer.
--
-- prayer_row_shape: a row whose status is 'prayer' has prayed_at and words, holds no devotional, and is tracked or answered. It
-- lives only on the Prayers list, so it is never "removed from Prayers": the app's untrack of such a row fails here.
--
-- The partial index serves the daily ceiling of new prayers (the rows with prayed_at in a day of the person's clock).
--
-- Nothing is backfilled and nothing is deleted. Grants, row level security, the Realtime trigger and reflection_streak_days do
-- not change: the app still cannot insert, and its column-level update grant names only the five prayer columns, so it can never
-- write prayed_at, the status, the words or the name.

alter table public.journal_entries add column if not exists prayed_at timestamptz;

alter table public.journal_entries drop constraint if exists journal_entries_status_check;
alter table public.journal_entries add constraint journal_entries_status_check
  check (processing_status in ('pending', 'uploading', 'processing', 'ready', 'failed', 'prayer'));

alter table public.journal_entries drop constraint if exists prayer_row_shape;
alter table public.journal_entries add constraint prayer_row_shape
  check (processing_status <> 'prayer' or (
    prayed_at is not null and transcript is not null and devotional_script is null
    and (is_active_prayer or is_answered)));

create index if not exists journal_entries_user_prayed_idx
  on public.journal_entries (user_id, prayed_at) where prayed_at is not null;

notify pgrst, 'reload schema';
