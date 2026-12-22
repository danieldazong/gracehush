import { BIBLE_TRANSLATIONS } from "../_shared/bible/translations.ts";
import { HELP_KINDS } from "../_shared/safety/helpKind.ts";
import { PRAYER_CATEGORIES, TIME_SLOTS } from "./constants.ts";
import type {
  Affirmation,
  BibleTranslation,
  Devotional,
  HelpKind,
  InputType,
  JournalEntry,
  Prayer,
  PrayerCategory,
  ProcessEntryResponse,
  ProcessingStatus,
  Scripture,
  StoredErrorCode,
  TimeSlot,
} from "./contracts.ts";
import type { AffirmationRow, EntryRow } from "./lifecycle.ts";

// Builds the response from the saved row. It must give exactly what the app's toJournalEntry and toAffirmation
// (src/data/mappers.ts) give for the same row: step 25 shows this entry without reading it back. The two are compared
// on shared fixtures (fixtures/ here, supabase/tests/process-entry/parity.cjs in the app).

const INPUT_TYPES: readonly InputType[] = ["text", "audio"];
const STATUSES: readonly ProcessingStatus[] = ["pending", "uploading", "processing", "ready", "failed", "prayer"];
const ERROR_CODES: readonly StoredErrorCode[] = [
  "INVALID_REQUEST",
  "UNAUTHORIZED",
  "LIMIT_REACHED",
  "METHOD_NOT_ALLOWED",
  "ALREADY_PROCESSING",
  "PAYLOAD_TOO_LARGE",
  "TOO_SHORT",
  "AUDIO_NOT_FOUND",
  "NO_SPEECH",
  "RATE_LIMITED",
  "INTERNAL",
  "AI_UNAVAILABLE",
  "TTS_FAILED",
];

// The allowed value equal to `value`, else null: an unknown string never reaches the app.
function pick<T extends string>(allowed: readonly T[], value: string | null | undefined): T | null {
  return allowed.find((item) => item === value) ?? null;
}

export function toScripture(row: EntryRow): Scripture | null {
  if (!row.scripture_reference) return null;
  const verified = row.scripture_verified === true;
  return {
    reference: row.scripture_reference,
    // Unverified scripture has no text, so a screen cannot show it by accident.
    text: verified ? (row.scripture_text ?? null) : null,
    // Prompt 43b: the translation it was made in; a row from before 1.6 (or one that names none) is the BSB.
    translation: pick<BibleTranslation>(BIBLE_TRANSLATIONS, row.scripture_translation) ?? "BSB",
    verified,
  };
}

function toDevotional(row: EntryRow): Devotional | null {
  if (!row.devotional_script) return null;
  return {
    title: row.devotional_title || "",
    validation: row.validation_line ?? null,
    script: row.devotional_script,
    closingPrayer: row.closing_prayer ?? null,
    audioPath: row.devotional_audio_path || null,
    durationMs: row.devotional_duration_ms ?? null,
  };
}

// A prayer (prompt 42) is a tracked or answered entry that is ready, a saved prayer ('prayer'), or a prayer whose reflection is
// being written (processing, with its day). Anything else that is unfinished is never one. Its date is the day it was saved, or
// the entry's created_at for a reflection tracked before 1.1. The app's toPrayer (src/data/mappers.ts) is the same rule.
function isPrayerRow(row: EntryRow, status: ProcessingStatus): boolean {
  return status === "ready" || status === "prayer" || (status === "processing" && !!row.prayed_at);
}

function toPrayer(row: EntryRow, status: ProcessingStatus): Prayer | null {
  const isAnswered = row.is_answered === true;
  if (!isPrayerRow(row, status) || !(row.is_active_prayer === true || isAnswered)) return null;
  return {
    id: row.id,
    title: row.prayer_title ?? "",
    category: pick<PrayerCategory>(PRAYER_CATEGORIES, row.prayer_category),
    summary: row.prayer_summary ?? "",
    scriptureReference: row.scripture_reference ?? null,
    createdAt: row.prayed_at ?? row.created_at,
    isAnswered,
    answeredAt: isAnswered ? (row.answered_at ?? null) : null,
    answeredNote: isAnswered ? (row.answered_notes ?? null) : null,
  };
}

// A row's position (2026-11-09), or its slot's order for a row read before the column existed, or 1.
function affirmationPosition(value: unknown, slot: TimeSlot | null): number {
  if (typeof value === "number" && Number.isInteger(value) && value >= 1) return value;
  return slot === null ? 1 : TIME_SLOTS.indexOf(slot) + 1;
}

export function toAffirmation(row: AffirmationRow): Affirmation {
  const slot = pick<TimeSlot>(TIME_SLOTS, row.time_slot);
  return {
    id: row.id,
    entryId: row.entry_id,
    // Null (2026-11-09) for an affirmation beyond the first three: it carries no lock-screen slot.
    slot,
    position: affirmationPosition(row.position, slot),
    headline: row.headline,
    text: row.affirmation_text,
    isFavorite: row.is_favorite === true,
    // gen-v2.5 (step 37): both or neither (the table's affirmation_verse_pair rule); a row without them has no verse.
    // Prompt 43b: with the translation it was made in (the BSB before 1.6).
    verse: row.verse_reference && row.verse_text
      ? {
        reference: row.verse_reference,
        text: row.verse_text,
        translation: pick<BibleTranslation>(BIBLE_TRANSLATIONS, row.verse_translation) ?? "BSB",
      }
      : null,
  };
}

// gen-v2.4: a heavy moment (is_crisis) is a whole reflection like any other, so it is mapped like one. One saved before
// 2026-11-08 has no emotion, devotional, passage or affirmations in its row, so those come out empty from the row alone.
export function toResponse(row: EntryRow, affirmations: AffirmationRow[]): ProcessEntryResponse {
  const status = pick(STATUSES, row.processing_status) ?? "ready";
  const finished = status === "ready";
  const entry: JournalEntry = {
    id: row.id,
    clientEntryId: row.client_entry_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
    prayedAt: row.prayed_at ?? null,
    // Prompt 44: an entry of the person's own keeps its name whether or not it is on Prayers.
    name: row.prayed_at ? row.prayer_title ?? null : null,
    inputType: pick(INPUT_TYPES, row.input_type) ?? "text",
    transcript: row.transcript ?? null,
    dominantEmotion: finished ? (row.dominant_emotion ?? null) : null,
    status,
    isCrisis: row.is_crisis === true,
    // 2026-11-11: the help line a heavy moment shows. One saved before the column existed shows the 988 line.
    helpLine: row.is_crisis === true ? (pick<HelpKind>(HELP_KINDS, row.help_line) ?? "crisis") : null,
    scripture: finished ? toScripture(row) : null,
    devotional: finished ? toDevotional(row) : null,
    prayer: toPrayer(row, status),
    failureCode: pick(ERROR_CODES, row.error_code),
    isLocalOnly: status === "pending" || status === "uploading",
  };
  // In the order of the cards (2026-11-09): the three slotted ones first, then what add-affirmation added.
  return {
    entry,
    affirmations: affirmations.map(toAffirmation).sort((a, b) => a.position - b.position),
  };
}
