import { MAX_AFFIRMATIONS } from "@/constants/app";
import { buildAffirmations, EXTRA_AFFIRMATIONS } from "@/data/mock/affirmations";
import {
  ANXIOUS_ENTRY_ID,
  buildEntries,
  buildOfflineEntries,
} from "@/data/mock/entries";
import { getMockScenario, type MockScenario } from "@/data/mock/scenario";
import { buildProfile } from "@/data/mock/users";
import type { ProcessEntryRequest } from "@/types";
import type { DailyAffirmationRow, JournalEntryRow, UserProfileRow } from "@/types/database";

// Only code inside src/data/ imports this. Steps 10 (a successful submit adds an entry), 14 (Mark
// Answered), 15 (updateProfile) and 16 (the purchase mock changes the tier) mutate it, so changes show
// across screens for the rest of the session.
interface MockDb {
  profile: UserProfileRow;
  entries: JournalEntryRow[];
  affirmations: DailyAffirmationRow[];
}

export function buildFixtures(now: Date, scenario: MockScenario = getMockScenario()): MockDb {
  const profile = buildProfile(now);
  if (scenario === "empty") return { profile, entries: [], affirmations: [] };
  const entries = buildEntries(now);
  if (scenario === "offline") entries.push(...buildOfflineEntries(now));
  return { profile, entries, affirmations: buildAffirmations(entries) };
}

let mockDb: MockDb | null = null;
let builtFor: MockScenario | null = null;

// Built on first use, never at import time, and rebuilt when the scenario changes.
export function getMockDb(): MockDb {
  const scenario = getMockScenario();
  if (mockDb === null || builtFor !== scenario) {
    mockDb = buildFixtures(new Date(), scenario);
    builtFor = scenario;
  }
  return mockDb;
}

// The mock data's stand-in for the server (data source "mock"): the server creates the entry. Here the finished anxious fixture
// is cloned under a new id, so Journal and Reflection have something to show after a submit. A heavy moment ("crisis") is a whole
// reflection since 2026-11-08, so it is the same clone, marked as one (the words-only CRISIS_ENTRY_ID fixture stands for one saved
// before then). Like the server it is idempotent on client_entry_id: a retried submit never adds a second row.
// What the mock data is sent: words or a recording (never "Reflect on this", which it does not make).
type MockRequest = Extract<ProcessEntryRequest, { inputType: "text" | "audio" }>;

export function addMockEntry(kind: "ready" | "crisis", req: MockRequest): string {
  const db = getMockDb();
  const existing = db.entries.find((row) => row.client_entry_id === req.clientEntryId);
  if (existing) return existing.id;

  const now = new Date();
  const created = now.toISOString();
  const fixtures = buildEntries(now);
  const template = fixtures.find((row) => row.id === ANXIOUS_ENTRY_ID);
  if (!template) {
    throw new Error(`The mock fixtures have no ${ANXIOUS_ENTRY_ID} entry to clone`);
  }

  const id = `entry-new-${req.clientEntryId}`;
  db.entries.push({
    ...template,
    id,
    created_at: created,
    updated_at: created,
    client_entry_id: req.clientEntryId,
    is_crisis: kind === "crisis",
    input_type: req.inputType,
    // What was written becomes the transcript, so Journal quotes it. It lives only in this in-memory mock.
    transcript: req.inputType === "text" ? req.text : template.transcript,
    // A clone is not a tracked prayer, so the Prayers counts do not change.
    is_active_prayer: false,
    prayer_title: null,
    prayer_category: null,
    prayer_summary: null,
    is_answered: false,
    answered_at: null,
    answered_notes: null,
  });
  // The newest finished entry owns the affirmations Journal shows, so it gets the three rows too, a heavy moment's included.
  db.affirmations.push(
    ...buildAffirmations(fixtures).map((row) => ({
      ...row,
      id: `affirmation-${id}-${row.time_slot}`,
      entry_id: id,
      created_at: created,
    })),
  );
  return id;
}

// A prayer of the person's own (prompt 42), saved as it is: its words (a recording's are the template's), its name, its day,
// tracked, and nothing made from it.
export function addMockPrayer(req: MockRequest, name: string | null): string {
  const db = getMockDb();
  const existing = db.entries.find((row) => row.client_entry_id === req.clientEntryId);
  if (existing) return existing.id;
  const now = new Date();
  const created = now.toISOString();
  const template = buildEntries(now).find((row) => row.id === ANXIOUS_ENTRY_ID);
  if (!template) {
    throw new Error(`The mock fixtures have no ${ANXIOUS_ENTRY_ID} entry to clone`);
  }
  const id = `entry-new-${req.clientEntryId}`;
  db.entries.push({
    ...template,
    id,
    created_at: created,
    updated_at: created,
    prayed_at: created,
    client_entry_id: req.clientEntryId,
    input_type: req.inputType,
    transcript: req.inputType === "text" ? req.text : template.transcript,
    processing_status: "prayer",
    is_crisis: false,
    help_line: null,
    dominant_emotion: null,
    scripture_reference: null,
    scripture_text: null,
    scripture_verified: false,
    devotional_title: null,
    validation_line: null,
    devotional_script: null,
    closing_prayer: null,
    devotional_audio_path: null,
    devotional_duration_ms: null,
    is_active_prayer: true,
    prayer_title: name,
    prayer_category: null,
    prayer_summary: null,
    is_answered: false,
    answered_at: null,
    answered_notes: null,
  });
  return id;
}

// The mock data's delete (data source "mock", step 29b): the entry and its affirmations go.
export function removeMockEntry(id: string): void {
  const db = getMockDb();
  db.entries.splice(0, db.entries.length, ...db.entries.filter((row) => row.id !== id));
  db.affirmations.splice(0, db.affirmations.length, ...db.affirmations.filter((row) => row.entry_id !== id));
}

// The mock data's add-affirmation (data source "mock", 2026-11-09): one more row at the next position, with no lock-screen slot,
// from EXTRA_AFFIRMATIONS in order. False once the entry has MAX_AFFIRMATIONS, or when there is no such entry.
export function addMockAffirmation(entryId: string): boolean {
  const db = getMockDb();
  const entry = db.entries.find((row) => row.id === entryId);
  if (entry === undefined) return false;
  const existing = db.affirmations.filter((row) => row.entry_id === entryId);
  if (existing.length >= MAX_AFFIRMATIONS) return false;
  const position = Math.max(existing.length, ...existing.map((row) => row.position)) + 1;
  const extra = EXTRA_AFFIRMATIONS[(position - 4 + EXTRA_AFFIRMATIONS.length) % EXTRA_AFFIRMATIONS.length];
  if (extra === undefined) return false;
  db.affirmations.push({
    id: `affirmation-${entryId}-${position}`,
    user_id: entry.user_id,
    entry_id: entryId,
    time_slot: null,
    position,
    headline: extra.headline,
    affirmation_text: extra.text,
    is_delivered: false,
    created_at: new Date().toISOString(),
    is_favorite: false,
    scheduled_for: null,
    verse_reference: extra.verse.reference,
    verse_text: extra.verse.text,
    verse_translation: "BSB",
  });
  return true;
}