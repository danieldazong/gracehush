import { Directory, File, Paths } from "expo-file-system";

import { readGuidedPrayer } from "@/api/journalApi";
import { PRAYER_AUDIO_FOLDER } from "@/constants/audio";
import type { VersePlace } from "@/constants/verseOfDay";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import { useReadingPlayerStore } from "@/store/readingPlayerStore";
import type { GuidedPrayerResponse } from "@/types";
import { prayerKey, readPrayer } from "@/utils/guidedPrayer";

// Whether the day's verse has a guided prayer, and its words (prompt 58, Decision 13). The words are looked for in memory, then in the copy
// this phone kept, and only then asked of the server, once. A prayer is kept in both until another day's comes, so it opens offline; that
// there is none is kept in memory alone, so a prayer uploaded today shows the next time the app starts; and no answer keeps nothing, so it
// is asked again. The prayer's sound lives in the same folder (services/readingPlayer.ts). What the words say is the same for everyone, and
// nothing here logs or counts.

// A passage and its prayer; null once the server has said that it has none.
let known: { key: string; words: GuidedPrayerResponse | null } | null = null;
// The question on its way, one at a time.
let asking: { key: string; answer: Promise<void> } | null = null;
// Bumped when everything is let go of: an answer that belongs to the time before is dropped.
let generation = 0;
const listeners = new Set<() => void>();

const WORDS = ".json";
const QUIET = "quiet-";

export function prayerFolder(): Directory {
  return new Directory(Paths.cache, PRAYER_AUDIO_FOLDER);
}

// The names of the prayer's files. The words and our own parts are the passage's; a part also names the version of the words it says, the
// verse the translation it is in, and a silence its length alone: it is the same on every day.
export const wordsFile = (key: string): string => `${key}${WORDS}`;
export const partFile = (key: string, version: string, part: number): string => `${key}-${version}-${part}.wav`;
export const versePartFile = (key: string, translation: string): string => `${translation}-${key}.wav`;
export const quietFile = (ms: number): string => `${QUIET}${ms}.wav`;
const isOf = (name: string, key: string): boolean => name.startsWith(`${key}-`) || name === wordsFile(key) || name.endsWith(`-${key}.wav`);

function remember(key: string, words: GuidedPrayerResponse | null): void {
  known = { key, words };
  for (const listener of [...listeners]) listener();
}

// Another day's words and parts go, but for a prayer that is still playing (one that runs over midnight). Never throws.
function keepOnly(key: string): void {
  const playing = useReadingPlayerStore.getState().prayer;
  try {
    const folder = prayerFolder();
    if (!folder.exists) return;
    for (const item of folder.list()) {
      const stays = item.name.startsWith(QUIET) || isOf(item.name, key) || (playing !== null && isOf(item.name, playing));
      if (item instanceof File && !stays) item.delete();
    }
  } catch {
    // Left for the next clean-up.
  }
}

async function readKept(key: string): Promise<GuidedPrayerResponse | null> {
  try {
    const file = new File(prayerFolder(), wordsFile(key));
    return file.exists ? readPrayer(JSON.parse(await file.text())) : null;
  } catch {
    // Unreadable: asked for again.
    return null;
  }
}

async function keep(key: string, words: GuidedPrayerResponse): Promise<void> {
  try {
    prayerFolder().create({ intermediates: true, idempotent: true });
    await new File(prayerFolder(), wordsFile(key)).write(JSON.stringify(words));
  } catch {
    // Not kept: it is in memory for as long as the app runs.
  }
}

// The words, every part and every silence. Never throws.
function clearFolder(): void {
  try {
    const folder = prayerFolder();
    if (folder.exists) folder.delete();
  } catch {
    // Left for the system's own cache clean-up.
  }
}

// What the server says of a passage. No prayer, the prayers switched off, and a function from before them (which refuses the question) are all
// "none"; anything else is no answer.
async function ask(place: VersePlace, key: string): Promise<void> {
  const asked = generation;
  const { book, chapter, first, last } = place;
  const result = await readGuidedPrayer({ guidedPrayer: { book, chapter, first, last } });
  if (asked !== generation) return;
  if (!result.ok) {
    if (result.code !== "NOT_FOUND" && result.code !== "AUDIO_OFF" && result.code !== "INVALID_REQUEST") return;
    keepOnly(key);
    remember(key, null);
    return;
  }
  keepOnly(key);
  remember(key, result.data);
  await keep(key, result.data);
  // Let go of while the copy was being written: the copy goes too.
  if (asked !== generation) clearFolder();
}

async function look(place: VersePlace, key: string): Promise<void> {
  const asked = generation;
  const kept = await readKept(key);
  if (asked !== generation) return;
  if (kept !== null) remember(key, kept);
  else if (selectCanSend(useOfflineStore.getState())) await ask(place, key);
}

// Looks for a passage's prayer, unless this session knows already. Safe to call as often as the home is looked at: a second call waits for the
// first. It answers nothing: what became known is read with knownPrayer.
export async function lookForPrayer(place: VersePlace): Promise<void> {
  const key = prayerKey(place);
  if (known?.key === key) return;
  if (asking?.key !== key) {
    const answer = look(place, key).finally(() => {
      if (asking?.answer === answer) asking = null;
    });
    asking = { key, answer };
  }
  await asking.answer;
}

// The words of a passage's prayer while one is known, else null.
export const knownPrayer = (place: VersePlace): GuidedPrayerResponse | null => (known?.key === prayerKey(place) ? known.words : null);

export function subscribeGuidedPrayer(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Lets go of the words and every part: a prayer the server has corrected, taken away or switched off (so the next look asks anew), and at
// sign-out. Never throws.
export function forgetGuidedPrayer(): void {
  generation += 1;
  known = null;
  asking = null;
  clearFolder();
  for (const listener of [...listeners]) listener();
}
