import type { VersePlace } from "@/constants/verseOfDay";
import type { GuidedPrayerMoment, GuidedPrayerResponse } from "@/types";

// The pure parts of the guided prayer of the day (prompt 58; services/guidedPrayer.ts keeps its words and services/readingPlayer.ts plays
// it). A prayer is a list of moments: words, the verse, and the silences between them, which are as real as the words: each is a sound
// file of its own. Nothing here touches a player, a file or the network, so supabase/tests/guided-prayer can prove it without a device.

// A prayer as the player takes it: its passage, the day it was opened on (which picture the lock screen has), its reference ("Psalm 46:10"),
// and its words with the version they are of.
export type PrayerToPlay = {
  prayer: VersePlace;
  date: string;
  reference: string;
  version: string;
  moments: readonly GuidedPrayerMoment[];
};

// The passage's name, for the phone's files and the player's store: "PSA-46-10-10".
export const prayerKey = ({ book, chapter, first, last }: VersePlace): string => [book, chapter, first, last].join("-");

// A silence shorter than this is a breath between two parts: the screen draws nothing for it, and "next" passes over it.
const QUIET_SHOWN_FROM_MS = 5_000;
export const isShown = (moment: GuidedPrayerMoment): boolean => moment.kind !== "quiet" || moment.ms >= QUIET_SHOWN_FROM_MS;

const findFrom = (moments: readonly GuidedPrayerMoment[], from: number, step: 1 | -1, wanted: (moment: GuidedPrayerMoment) => boolean) => {
  for (let index = from + step; index >= 0 && index < moments.length; index += step) if (wanted(moments[index])) return index;
  return null;
};

// Where "next" goes: the next moment the screen shows, a silence too; null at the closing prayer.
export const nextMoment = (moments: readonly GuidedPrayerMoment[], at: number): number | null => findFrom(moments, at, 1, isShown);
// Where "previous" goes: the last words, or the verse, spoken before this moment; null at the opening.
export const previousMoment = (moments: readonly GuidedPrayerMoment[], at: number): number | null =>
  findFrom(moments, at, -1, (moment) => moment.kind !== "quiet");
// The closing prayer: the last words of all. Heard to its end, the prayer was prayed.
export const closingMoment = (moments: readonly GuidedPrayerMoment[]): number | null =>
  findFrom(moments, moments.length, -1, (moment) => moment.kind !== "quiet");

// A silence as a sound file in the voice's own format (24 kHz, 16-bit, one channel): a 44-byte header, then zeros. Played as any part is, it
// keeps its full length when the phone is locked, and stops for a call and goes on.
const SAMPLE_RATE = 24_000;
const SAMPLE_BYTES = 2;
const HEADER_BYTES = 44;
export function quietWav(ms: number): Uint8Array {
  const dataBytes = Math.round((ms * SAMPLE_RATE) / 1_000) * SAMPLE_BYTES;
  const bytes = new Uint8Array(HEADER_BYTES + dataBytes);
  const view = new DataView(bytes.buffer);
  const letters = (at: number, word: string) => {
    for (let index = 0; index < word.length; index += 1) view.setUint8(at + index, word.charCodeAt(index));
  };
  letters(0, "RIFF");
  view.setUint32(4, HEADER_BYTES - 8 + dataBytes, true);
  letters(8, "WAVEfmt ");
  view.setUint32(16, 16, true); // the length of what follows, up to "data"
  view.setUint16(20, 1, true); // plain samples
  view.setUint16(22, 1, true); // one channel
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * SAMPLE_BYTES, true);
  view.setUint16(32, SAMPLE_BYTES, true);
  view.setUint16(34, SAMPLE_BYTES * 8, true);
  letters(36, "data");
  view.setUint32(40, dataBytes, true);
  return bytes;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const LONGEST_QUIET_MS = 60_000;

function isMoment(value: unknown): value is GuidedPrayerMoment {
  if (!isRecord(value)) return false;
  const { kind, part, text, ms } = value;
  if (kind === "quiet") return typeof ms === "number" && ms > 0 && ms <= LONGEST_QUIET_MS;
  const isPart = typeof part === "number" && Number.isInteger(part) && part >= 1;
  return isPart && (kind === "verse" || (kind === "words" && typeof text === "string" && text !== ""));
}

// A prayer's words as they should be, or null: the server's answer and the copy the phone kept go through the same check. The version is
// part of a file's name, so it is held to its own letters.
export function readPrayer(value: unknown): GuidedPrayerResponse | null {
  if (!isRecord(value)) return null;
  const { version, moments } = value;
  if (typeof version !== "string" || !/^[0-9a-f]{16}$/.test(version) || !Array.isArray(moments)) return null;
  if (!moments.every(isMoment) || closingMoment(moments) === null) return null;
  return { version, moments };
}
