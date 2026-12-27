import type { SupabaseClient } from "@supabase/supabase-js";

import { AppError } from "../_shared/errors.ts";
import type { LimitProfile } from "../_shared/limits/weekly.ts";
import { CLAIM_LEASE_MS } from "./constants.ts";
import { isBibleTranslation } from "../_shared/bible/translations.ts";
import type {
  AffirmationVerse,
  BibleTranslation,
  HelpKind,
  InputType,
  ProcessEntryRequest,
  TimeSlot,
} from "./contracts.ts";

// Every database call of the function lives here. The service-role client bypasses row level security, so each query
// on a user's table filters by the verified user id, with no exceptions.

export type EntryRow = {
  id: string;
  user_id: string;
  client_entry_id: string | null;
  created_at: string;
  updated_at: string;
  input_type: string;
  transcript: string | null;
  audio_path: string | null;
  processing_status: string;
  error_code: string | null;
  // A heavy moment (gen-v2.4): the crisis screening or the model found a risk to the person. Since 2026-11-08 such an entry is
  // a whole reflection too; one saved before that keeps only the person's words (no devotional, passage or affirmations).
  is_crisis: boolean;
  // 2026-11-11: the help line a heavy moment shows (helpKind.ts), one of four words; null on every other entry, and on a heavy
  // moment saved before the column existed (the app shows the 988 line for it). Optional: a row made by a test may not name it.
  help_line?: string | null;
  dominant_emotion: string | null;
  scripture_reference: string | null;
  scripture_text: string | null;
  scripture_verified: boolean;
  // Prompt 43b: the translation the passage is in (the BSB for every reflection before 1.6, and for every heavy moment). The
  // server alone writes it. Optional: a row made by a test may not name it, and reads as the BSB.
  scripture_translation?: string | null;
  devotional_title: string | null;
  // Step 36: one sentence the model wrote from the entry, the Reflection screen's first line. Null for a reflection made before
  // the column existed, and for a heavy moment saved before 2026-11-08.
  validation_line: string | null;
  devotional_script: string | null;
  closing_prayer: string | null;
  devotional_audio_path: string | null;
  devotional_duration_ms: number | null;
  is_active_prayer: boolean;
  is_answered: boolean;
  answered_at: string | null;
  answered_notes: string | null;
  prayer_title: string | null;
  prayer_category: string | null;
  prayer_summary: string | null;
  // Prompt 42: when a prayer of the person's own was saved; null on every entry that was never one. Optional: a row made by a
  // test may not name it.
  prayed_at?: string | null;
};

// A request that carries words or a recording: an entry or a prayer, not "Reflect on this" (prompt 42).
export type InputRequest = Extract<ProcessEntryRequest, { inputType: InputType }>;

export type AffirmationRow = {
  id: string;
  user_id: string;
  entry_id: string;
  // Null since 2026-11-09 for an affirmation added beyond the first three (add-affirmation): only three carry a slot.
  time_slot: string | null;
  // The order of the cards, 1 to 10 (2026-11-09). Optional: a row made by a test, or read before the migration, may not name it.
  position?: number | null;
  headline: string;
  affirmation_text: string;
  is_favorite: boolean;
  // gen-v2.5 (step 37): the verse the affirmation carries, both or neither. Optional: a row saved before the migration, or
  // made by a test, may not name them.
  verse_reference?: string | null;
  verse_text?: string | null;
  // Prompt 43b: the translation the verse is in (the BSB before 1.6). Optional, and read as the BSB, like the entry's.
  verse_translation?: string | null;
};

// An affirmation as it is saved: the reply's, with the verse verses.ts read from the Bible, or none.
export type SavedAffirmation = { slot: TimeSlot; headline: string; text: string; verse?: AffirmationVerse | null };

// What a database failure may tell the log: the operation and Postgres' own error code, never its message.
export function dbFailure(operation: string, error: { code?: string } | null): AppError {
  return new AppError("INTERNAL", `db:${operation}:${error?.code || "error"}`);
}

export async function ensureProfile(admin: SupabaseClient, userId: string): Promise<void> {
  // The profile row is what every entry belongs to. Insert it only when it is missing; never touch the plan or the
  // reminder times of a row that exists.
  const { error } = await admin.from("users_profile").upsert({ id: userId }, {
    onConflict: "id",
    ignoreDuplicates: true,
  });
  if (error) throw dbFailure("profile", error);
}

// The person's plan and time zone, for the free tier's check (step 22). A plan the table does not know reads as free (its
// check constraint keeps it to three values, so this only guards against a future one), and the time zone is passed on as
// it is: weekWindow reads one that Intl does not know as UTC, and says so.
// The plan and the time zone for the free tier's check, and (step 30) when a paid plan ends, which the expiry guard reads.
// Prompt 43b: the person's Bible translation, the truth for what the server makes for them (a reflection's passage and verses,
// Scholar's cards), read in the same query; one the table does not know reads as the BSB.
export type StoredProfile = LimitProfile & { expiresAt: string | null; bibleTranslation: BibleTranslation };

export async function readProfile(admin: SupabaseClient, userId: string): Promise<StoredProfile> {
  const { data, error } = await admin.from("users_profile").select(
    "subscription_tier, timezone, subscription_expires_at, bible_translation",
  )
    .eq("id", userId).maybeSingle();
  if (error || data === null) throw dbFailure("profile_read", error);
  const row = data as {
    subscription_tier: string | null;
    timezone: string | null;
    subscription_expires_at?: string | null;
    bible_translation?: string | null;
  };
  const tier = row.subscription_tier === "trial" || row.subscription_tier === "pro" ? row.subscription_tier : "free";
  return {
    tier,
    timezone: row.timezone ?? "UTC",
    expiresAt: row.subscription_expires_at ?? null,
    bibleTranslation: isBibleTranslation(row.bible_translation) ? row.bible_translation : "BSB",
  };
}

export async function findEntry(
  admin: SupabaseClient,
  userId: string,
  clientEntryId: string,
): Promise<EntryRow | null> {
  const { data, error } = await admin.from("journal_entries").select("*")
    .eq("user_id", userId).eq("client_entry_id", clientEntryId).maybeSingle();
  if (error) throw dbFailure("find", error);
  return data as EntryRow | null;
}

// How many entries this user started since `sinceIso`, not counting `excludeId` (the entry being retried). A saved prayer is
// not one (prompt 42): a long prayer list never blocks a reflection. A reflection made from a prayer is, from the moment it is
// claimed (claimReflect moves its created_at then).
export async function countRecentEntries(
  admin: SupabaseClient,
  userId: string,
  sinceIso: string,
  excludeId: string | null,
): Promise<number> {
  let query = admin.from("journal_entries").select("id", { count: "exact", head: true })
    .eq("user_id", userId).gte("created_at", sinceIso).neq("processing_status", "prayer");
  if (excludeId) query = query.neq("id", excludeId);
  const { count, error } = await query;
  if (error) throw dbFailure("count", error);
  return count ?? 0;
}

export type ClaimDecision =
  | { kind: "ready" }
  | { kind: "busy" }
  // `fromStatus` is the status the row must still have when it is claimed; `staleBefore` only for a lapsed claim.
  | { kind: "reclaim"; fromStatus: string; staleBefore: string | null };

// What to do with a row that already exists for this clientEntryId.
export function decideClaim(
  existing: Pick<EntryRow, "processing_status" | "updated_at">,
  nowMs: number,
): ClaimDecision {
  if (existing.processing_status === "ready") return { kind: "ready" };
  if (existing.processing_status === "processing") {
    const age = nowMs - Date.parse(existing.updated_at);
    // A claim that is still fresh belongs to a request that is running. An unreadable date counts as stale.
    if (Number.isFinite(age) && age < CLAIM_LEASE_MS) return { kind: "busy" };
    return { kind: "reclaim", fromStatus: "processing", staleBefore: new Date(nowMs - CLAIM_LEASE_MS).toISOString() };
  }
  // failed, and the client-only statuses a server never writes: claim it again.
  return { kind: "reclaim", fromStatus: existing.processing_status, staleBefore: null };
}

export type ClaimResult =
  | { kind: "claimed"; row: EntryRow }
  | { kind: "ready"; row: EntryRow }
  | { kind: "busy" };

function sameKind(existing: EntryRow, inputType: InputType): void {
  // One clientEntryId is one reflection. Reusing it for the other kind of input is a client bug.
  if (existing.input_type !== inputType) throw new AppError("INVALID_REQUEST", "input_type_changed");
}

// Takes the right to process one entry. Exactly one of two requests that arrive together gets "claimed": the other
// one sees the fresh claim and gets "busy".
export async function claimEntry(
  admin: SupabaseClient,
  userId: string,
  request: InputRequest,
  existing: EntryRow | null,
  nowMs: number,
): Promise<ClaimResult> {
  let row = existing;

  if (row === null) {
    // INSERT ... ON CONFLICT (user_id, client_entry_id) DO NOTHING: nothing comes back when the row already exists.
    const { data, error } = await admin.from("journal_entries").upsert({
      user_id: userId,
      client_entry_id: request.clientEntryId,
      input_type: request.inputType,
      transcript: request.inputType === "text" ? request.text : null,
      audio_path: request.inputType === "audio" ? request.audioPath : null,
      processing_status: "processing",
    }, { onConflict: "user_id,client_entry_id", ignoreDuplicates: true }).select();
    if (error) throw dbFailure("claim", error);
    const inserted = data as EntryRow[];
    if (inserted.length === 1) return { kind: "claimed", row: inserted[0] };
    // Another request inserted it a moment ago.
    row = await findEntry(admin, userId, request.clientEntryId);
    if (row === null) throw new AppError("INTERNAL", "db:claim:vanished");
  }

  sameKind(row, request.inputType);
  const decision = decideClaim(row, nowMs);
  if (decision.kind === "ready") return { kind: "ready", row };
  if (decision.kind === "busy") return { kind: "busy" };

  // Compare-and-set: the update only matches while the row is still in the state we decided on, so of two requests
  // that both saw "failed" exactly one wins.
  let query = admin.from("journal_entries")
    .update({ processing_status: "processing", error_code: null })
    .eq("id", row.id).eq("user_id", userId).eq("processing_status", decision.fromStatus);
  if (decision.staleBefore) query = query.lt("updated_at", decision.staleBefore);
  const { data, error } = await query.select();
  if (error) throw dbFailure("reclaim", error);
  const won = data as EntryRow[];
  return won.length === 1 ? { kind: "claimed", row: won[0] } : { kind: "busy" };
}

// ---- Prompt 42: a prayer of the person's own -------------------------------------------------------------------------------

export type PrayerClaim =
  | { kind: "claimed"; row: EntryRow; edit: boolean }
  | { kind: "ready"; row: EntryRow }
  | { kind: "busy" };

// Takes the right to save one prayer. A new one is inserted with its day and its name, and with no words: the words are
// written only once the screening has answered (savePrayer), so a prayer is never saved unscreened. Prompt 44: one from the
// Prayers tab is tracked at once (a request by the person's choice); one from Today is not, until the server's one question has
// been asked of its screened words (handler.ts, request.ts). A saved prayer (an edit, or
// the same prayer sent again) is taken by compare-and-set from 'prayer', and its words and name stay as they were until the
// screening has answered (`edit`). A prayer that has its reflection (ready) is answered as it is, and a row that was never a
// prayer (a reflection's client id) is refused. A failed new prayer, or a claim that lapsed, is taken again like an entry's.
export async function claimPrayer(
  admin: SupabaseClient,
  userId: string,
  request: InputRequest,
  existing: EntryRow | null,
  nowMs: number,
): Promise<PrayerClaim> {
  let row = existing;
  if (row === null) {
    // INSERT ... ON CONFLICT (user_id, client_entry_id) DO NOTHING, as claimEntry does.
    const { data, error } = await admin.from("journal_entries").upsert({
      user_id: userId,
      client_entry_id: request.clientEntryId,
      input_type: request.inputType,
      transcript: null,
      audio_path: request.inputType === "audio" ? request.audioPath : null,
      processing_status: "processing",
      prayed_at: new Date(nowMs).toISOString(),
      is_active_prayer: request.origin !== "today",
      prayer_title: request.name ?? null,
    }, { onConflict: "user_id,client_entry_id", ignoreDuplicates: true }).select();
    if (error) throw dbFailure("claim_prayer", error);
    const inserted = data as EntryRow[];
    if (inserted.length === 1) return { kind: "claimed", row: inserted[0], edit: false };
    row = await findEntry(admin, userId, request.clientEntryId);
    if (row === null) throw new AppError("INTERNAL", "db:claim_prayer:vanished");
  }

  // One client id is one prayer: a reflection's is never made a prayer.
  if (!row.prayed_at) throw new AppError("INVALID_REQUEST", "not_a_prayer");
  if (row.processing_status === "ready") return { kind: "ready", row };
  const edit = row.processing_status === "prayer";
  let fromStatus = row.processing_status;
  let staleBefore: string | null = null;
  if (!edit) {
    const decision = decideClaim(row, nowMs);
    if (decision.kind === "ready") return { kind: "ready", row };
    if (decision.kind === "busy") return { kind: "busy" };
    fromStatus = decision.fromStatus;
    staleBefore = decision.staleBefore;
  }
  let query = admin.from("journal_entries")
    .update({ processing_status: "processing", error_code: null })
    .eq("id", row.id).eq("user_id", userId).eq("processing_status", fromStatus);
  if (staleBefore) query = query.lt("updated_at", staleBefore);
  const { data, error } = await query.select();
  if (error) throw dbFailure("reclaim_prayer", error);
  const won = data as EntryRow[];
  return won.length === 1 ? { kind: "claimed", row: won[0], edit } : { kind: "busy" };
}

// A clear entry is saved: its words and its name, status 'prayer', and nothing else is made. The table's prayer_row_shape holds
// it to its day, its words and no devotional. Prompt 44: `tracked` is whether it is a prayer request, once known for a new entry
// (the Prayers tab's choice, or the server's answer for Today's); null keeps the row's own (an edit). Only the row this request
// claimed changes.
export async function savePrayer(
  admin: SupabaseClient,
  userId: string,
  entryId: string,
  words: string,
  name: string | null,
  tracked: boolean | null,
): Promise<EntryRow> {
  const { data, error } = await admin.from("journal_entries").update({
    transcript: words,
    prayer_title: name,
    processing_status: "prayer",
    is_crisis: false,
    help_line: null,
    error_code: null,
    ...(tracked === null ? {} : { is_active_prayer: tracked }),
  }).eq("id", entryId).eq("user_id", userId).eq("processing_status", "processing").select();
  if (error) throw dbFailure("save_prayer", error);
  const rows = data as EntryRow[];
  if (rows.length !== 1) throw new AppError("INTERNAL", "db:save_prayer:no_row");
  return rows[0];
}

// A heavy prayer's flag and help line, saved right after the screening and before its reflection is written (Decision 10), so
// that New Prayer, watching its entry for three seconds, can land on the Reflection screen. Since 2026-12-27 every heavy moment's
// (handler.ts markAtOnce), so the phone shows the help line while the reflection is being written. Only the claimed row changes, and
// only while it is being written: a finished one keeps the line it was saved with.
export async function markHeavy(
  admin: SupabaseClient,
  userId: string,
  entryId: string,
  helpLine: HelpKind,
): Promise<void> {
  const { error } = await admin.from("journal_entries").update({ is_crisis: true, help_line: helpLine })
    .eq("id", entryId).eq("user_id", userId).eq("processing_status", "processing");
  if (error) throw dbFailure("mark_heavy", error);
}

// A saved prayer whose request failed (an edit, or "Reflect on this") goes back to what it was: 'prayer', with its words, its
// name and its created_at as they were, and clear (a saved prayer is never a heavy moment: a heavy one is a whole reflection).
// Never throws: the error being handled is the one that matters, and the claim lapses after CLAIM_LEASE_MS.
export async function restorePrayer(
  admin: SupabaseClient,
  userId: string,
  entryId: string,
  createdAt: string,
): Promise<void> {
  try {
    await admin.from("journal_entries").update({
      processing_status: "prayer",
      created_at: createdAt,
      is_crisis: false,
      help_line: null,
      error_code: null,
    }).eq("id", entryId).eq("user_id", userId).eq("processing_status", "processing");
  } catch {
    // Nothing more can be done.
  }
}

export type ReflectClaim = { kind: "claimed"; row: EntryRow } | { kind: "busy" };

// "Reflect on this" takes a saved prayer for its reflection, by compare-and-set from 'prayer' (or from a claim of its own that
// lapsed), and moves its created_at to now: the week's limit, the streak, the week dots and Today count a reflection when it is
// made, and a reflection in flight is counted as one from the start (checkDevotionalLimit). prayed_at keeps the prayer's day.
export async function claimReflect(
  admin: SupabaseClient,
  userId: string,
  existing: EntryRow,
  nowMs: number,
): Promise<ReflectClaim> {
  let staleBefore: string | null = null;
  if (existing.processing_status === "processing") {
    const decision = decideClaim(existing, nowMs);
    if (decision.kind !== "reclaim") return { kind: "busy" };
    staleBefore = decision.staleBefore;
  }
  let query = admin.from("journal_entries")
    .update({ processing_status: "processing", created_at: new Date(nowMs).toISOString(), error_code: null })
    .eq("id", existing.id).eq("user_id", userId).eq("processing_status", existing.processing_status);
  if (staleBefore) query = query.lt("updated_at", staleBefore);
  const { data, error } = await query.select();
  if (error) throw dbFailure("claim_reflect", error);
  const won = data as EntryRow[];
  return won.length === 1 ? { kind: "claimed", row: won[0] } : { kind: "busy" };
}

// How many prayers this person saved in [startIso, endIso) (the daily ceiling, on their own clock), not counting `excludeId`
// (the prayer being saved). Read through the partial index on (user_id, prayed_at).
export async function countPrayersBetween(
  admin: SupabaseClient,
  userId: string,
  startIso: string,
  endIso: string,
  excludeId: string,
): Promise<number> {
  const { count, error } = await admin.from("journal_entries").select("id", { count: "exact", head: true })
    .eq("user_id", userId).gte("prayed_at", startIso).lt("prayed_at", endIso).neq("id", excludeId);
  if (error) throw dbFailure("count_prayers", error);
  return count ?? 0;
}

// A recording that the free limit holds back keeps the words the screening heard (step 22), so that sending it again after
// an upgrade screens those words as written text and neither downloads nor transcribes the recording a second time. Only
// an entry that is still being processed is changed.
export async function saveTranscript(
  admin: SupabaseClient,
  userId: string,
  entryId: string,
  words: string,
): Promise<void> {
  const { error } = await admin.from("journal_entries").update({ transcript: words })
    .eq("id", entryId).eq("user_id", userId).eq("processing_status", "processing");
  if (error) throw dbFailure("save_transcript", error);
}

// What the reflection is told about the person's earlier reflections (step 32), so that titles, first words and passages stop
// repeating: only what the model wrote and the passage's reference. Never a transcript or any other words of theirs. Since
// step 36 prompt.ts sends only the devotional's first word, the title's main words and the reference, never a sentence.
export const RECENT_REFLECTION_COLUMNS = "devotional_title, devotional_script, scripture_reference";

// How many earlier reflections the model is told about (step 36, decision 7; three before).
export const RECENT_REFLECTIONS = 10;

export type RecentReflectionRow = {
  devotional_title: string | null;
  devotional_script: string | null;
  scripture_reference: string | null;
};

// Up to ten of this user's finished reflections (ready, with a devotional, a heavy moment's included) made before this entry,
// newest first. The caller treats a failure as "none": a reflection is never lost to it.
export async function listRecentReflections(
  admin: SupabaseClient,
  userId: string,
  entryId: string,
  beforeIso: string,
): Promise<RecentReflectionRow[]> {
  const { data, error } = await admin.from("journal_entries").select(RECENT_REFLECTION_COLUMNS)
    .eq("user_id", userId).eq("processing_status", "ready")
    .not("devotional_script", "is", null).neq("id", entryId).lt("created_at", beforeIso)
    .order("created_at", { ascending: false }).limit(RECENT_REFLECTIONS);
  if (error) throw dbFailure("recent", error);
  // Only the three columns, whatever comes back.
  return (data as RecentReflectionRow[]).map((row) => ({
    devotional_title: row.devotional_title,
    devotional_script: row.devotional_script,
    scripture_reference: row.scripture_reference,
  }));
}

// gen-v2.5 (step 37): the person's newest affirmations, ten reflections' worth, made before this entry's (a retried entry's own
// rows left out), newest first: a new reflection's headlines and verses must not repeat them. Two columns only, filtered by the
// verified user like every query. It does not wait for the recent reflections' read: it runs beside it.
export const RECENT_AFFIRMATIONS = 30;

export type RecentAffirmationRow = { headline: string; verse_reference: string | null };

export async function listRecentAffirmations(
  admin: SupabaseClient,
  userId: string,
  entryId: string,
): Promise<RecentAffirmationRow[]> {
  const { data, error } = await admin.from("daily_affirmations").select("headline, verse_reference")
    .eq("user_id", userId).neq("entry_id", entryId)
    .order("created_at", { ascending: false }).limit(RECENT_AFFIRMATIONS);
  if (error) throw dbFailure("recent_affirmations", error);
  return (data as RecentAffirmationRow[]).map((row) => ({
    headline: typeof row.headline === "string" ? row.headline : "",
    verse_reference: typeof row.verse_reference === "string" ? row.verse_reference : null,
  }));
}

// Marks a claimed entry failed. The person's text or recording stays saved. Never throws: the error being handled is
// the one that matters.
export async function failEntry(
  admin: SupabaseClient,
  userId: string,
  entryId: string,
  code: string,
): Promise<void> {
  try {
    await admin.from("journal_entries").update({ processing_status: "failed", error_code: code })
      .eq("id", entryId).eq("user_id", userId);
  } catch {
    // Nothing more can be done; the claim lapses after CLAIM_LEASE_MS and the entry can be retried.
  }
}

export async function listAffirmations(
  admin: SupabaseClient,
  userId: string,
  entryId: string,
): Promise<AffirmationRow[]> {
  const { data, error } = await admin.from("daily_affirmations").select("*")
    .eq("user_id", userId).eq("entry_id", entryId)
    // In the order of the cards (2026-11-09).
    .order("position", { ascending: true });
  if (error) throw dbFailure("affirmations_read", error);
  return data as AffirmationRow[];
}

async function replaceAffirmations(
  admin: SupabaseClient,
  userId: string,
  entryId: string,
  affirmations: readonly SavedAffirmation[],
): Promise<void> {
  // A retried entry may have rows from an earlier run: start from none, so there are exactly three.
  const removed = await admin.from("daily_affirmations").delete().eq("entry_id", entryId).eq("user_id", userId);
  if (removed.error) throw dbFailure("affirmations_delete", removed.error);
  if (affirmations.length === 0) return;
  // scheduled_for and is_delivered stay unset: the phone schedules the affirmation notifications itself (step 28), so the
  // two columns are unused.
  const inserted = await admin.from("daily_affirmations").insert(affirmations.map((item, index) => ({
    user_id: userId,
    entry_id: entryId,
    time_slot: item.slot,
    // The order of the cards (2026-11-09): morning, afternoon, evening, then whatever add-affirmation adds.
    position: index + 1,
    headline: item.headline,
    affirmation_text: item.text,
    verse_reference: item.verse?.reference ?? null,
    verse_text: item.verse?.text ?? null,
    // Prompt 43b: an affirmation with no verse keeps the column's default.
    verse_translation: item.verse?.translation ?? "BSB",
  })));
  if (inserted.error) throw dbFailure("affirmations_insert", inserted.error);
}

export type ReadyFields = {
  transcript: string | null;
  dominant_emotion: string;
  devotional_title: string;
  // The model's own line, or the devotional's first sentence when the line could not be got right, or null (output.ts).
  validation_line: string | null;
  devotional_script: string;
  closing_prayer: string;
  // The passage as scripture.ts resolved it: a verified reference with its exact text, an unverified reference with no
  // text, or nothing at all. The table's scripture_verified_check refuses a verified flag without both.
  scripture_reference: string | null;
  scripture_text: string | null;
  scripture_verified: boolean;
  // Prompt 43b: the translation the passage is shown in, the person's or the BSB for a heavy moment (also with no passage: the
  // affirmations added later read their verses in it).
  scripture_translation: BibleTranslation;
  // The prayer columns the save writes. One left out keeps the row's own (prompt 42: a reflection made from a prayer keeps its
  // tracking and its name).
  is_active_prayer?: boolean;
  prayer_title?: string | null;
  prayer_category?: string | null;
  prayer_summary?: string | null;
};

// The last write of a good run is the status change: until it lands the entry is still "processing", so an entry is
// never "ready" without its affirmations. `heavy` (gen-v2.4) saves a heavy moment: is_crisis is set, and the entry is never
// counted by the free tier's limit (checkDevotionalLimit skips is_crisis rows) and never marked a prayer by the server.
// `helpLine` (2026-11-11) is the help line a heavy moment shows, one word (helpKind.ts); it is saved only with a heavy moment,
// which the table's help_line_crisis rule also holds, and a heavy moment with none named shows the 988 line.
export async function saveReadyEntry(
  admin: SupabaseClient,
  userId: string,
  entryId: string,
  fields: ReadyFields,
  affirmations: readonly SavedAffirmation[],
  heavy = false,
  helpLine: HelpKind | null = null,
): Promise<EntryRow> {
  await replaceAffirmations(admin, userId, entryId, affirmations);
  const { data, error } = await admin.from("journal_entries").update({
    ...fields,
    is_crisis: heavy,
    help_line: heavy ? helpLine ?? "crisis" : null,
    // A reflection is saved without its audio. Speech is a later, best-effort step (speech.ts) that adds the path and the
    // length once the file is stored, so nothing about it can lose or fail a reflection.
    devotional_audio_path: null,
    devotional_duration_ms: null,
    processing_status: "ready",
    error_code: null,
  }).eq("id", entryId).eq("user_id", userId).select();
  if (error) throw dbFailure("save_ready", error);
  const rows = data as EntryRow[];
  if (rows.length !== 1) throw new AppError("INTERNAL", "db:save_ready:no_row");
  return rows[0];
}

// A reflection that is ready, has its devotional and still has no audio: the one kind of finished entry that speech can
// still be added to (step 22). A heavy moment is read aloud like any other since gen-v2.4; one saved before that has no
// devotional, so it never is.
export function needsSpeech(
  row: Pick<EntryRow, "processing_status" | "devotional_script" | "devotional_audio_path">,
): boolean {
  return row.processing_status === "ready" && !!row.devotional_script && !row.devotional_audio_path;
}

// Stores where the audio is and how long it is. The update only matches a ready reflection that has its devotional and still
// has no audio, so of
// two requests that add it at the same moment exactly one changes the row; the other gets null and reads the entry again
// (and the file it uploaded replaced the first one's at the same path, which is harmless). A failure that went before is
// cleared: error_code goes back to null.
export async function saveAudio(
  admin: SupabaseClient,
  userId: string,
  entryId: string,
  path: string,
  durationMs: number | null,
): Promise<EntryRow | null> {
  const { data, error } = await admin.from("journal_entries").update({
    devotional_audio_path: path,
    devotional_duration_ms: durationMs,
    error_code: null,
  }).eq("id", entryId).eq("user_id", userId).eq("processing_status", "ready")
    .not("devotional_script", "is", null).is("devotional_audio_path", null).select();
  if (error) throw dbFailure("save_audio", error);
  const rows = data as EntryRow[];
  return rows.length === 1 ? rows[0] : null;
}

// Speech failed (Google or storage said no): the reflection stays ready as text and says so, so that the app can tell "no
// audio yet" from "no audio". Guarded like saveAudio, so it never marks an unfinished entry, one with no devotional (a heavy
// moment saved before 2026-11-08) or one that got its audio from another request. Never throws, and returns the row as it
// now stands, or null when nothing was marked.
export async function markSpeechFailed(
  admin: SupabaseClient,
  userId: string,
  entryId: string,
): Promise<EntryRow | null> {
  try {
    const { data, error } = await admin.from("journal_entries").update({ error_code: "TTS_FAILED" })
      .eq("id", entryId).eq("user_id", userId).eq("processing_status", "ready")
      .not("devotional_script", "is", null).is("devotional_audio_path", null).select();
    if (error) return null;
    const rows = data as EntryRow[];
    return rows.length === 1 ? rows[0] : null;
  } catch {
    // The reflection is already saved; there is nothing more to do.
    return null;
  }
}
