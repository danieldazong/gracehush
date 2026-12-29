import { PLAYBACK_RATES } from "@/constants/app";
import type { BibleTranslation, PlaybackRate, ReadingTick } from "@/types";

// The pure parts of listening to a plan's day (prompt 46; services/readingPlayer.ts drives the sound). What is played is the
// day's checklist: its readings in order, from the first not yet read, each in the parts the server cut it into. Nothing here
// touches a player, a file or the network, so supabase/tests/reading-plans/listen.cjs can prove every rule without a device.

// One reading of the day as the player needs it: its position (the tick's), its label ("Genesis 24", the lock screen's title)
// and whether it is read already.
export type ReadingToPlay = { position: number; label: string; read: boolean };

// A day to listen to, as the hero of My plans or a day's screen hands it over.
export type DayToPlay = {
  // Null while the plan is not started: its days are read and heard first (2026-12-26), and nothing is ticked.
  journeyId: string | null;
  planId: string;
  // "Traditional order · 1 year": the lock screen's second line.
  // What the lock screen says of the plan: its name, or a short plan's day alone (planOnLockScreen).
  planName: string;
  day: number;
  // A finished plan takes no tick and no completion.
  finished: boolean;
  readings: ReadingToPlay[];
};

// What is known of a reading's sound: how many parts (once the first part's answer came), each known part's length (the
// server's, or the player's for a part played with no answer, offline) and the server's estimate of the whole reading. A reading
// begun part-way (2026-12-29: a new translation goes on from the verse the one before was at) has the part it begins at as its
// `first`, and `beforeMs`, what the parts before that one take, by their words; any other begins at part 1 with nothing before it.
export type ReadingAudio = {
  parts: number | null;
  durations: Map<number, number>;
  estimateMs: number | null;
  first: number;
  beforeMs: number;
};

// Where a listen begins when not at its first reading's first word: the reading, the part of it that holds the verse, how far into
// that part the verse's words begin (0 to 1) and how long the parts before it are against that part (utils/readingParts.ts), the
// translation it is read in, and whether it is loaded there in silence until the person plays it.
export type ListenFrom = {
  position: number;
  part: number;
  at: number;
  before: number;
  translation: BibleTranslation;
  paused: boolean;
};

// A part in the playlist: which reading and which of its parts.
export type QueuedPart = { position: number; part: number };

export function emptyReadingAudio(): ReadingAudio {
  return { parts: null, durations: new Map(), estimateMs: null, first: 1, beforeMs: 0 };
}

// The day's readings as the hero hands them over: each with whether its tick is there.
export function readingsWithTicks(
  readings: readonly { label: string }[],
  ticks: readonly ReadingTick[],
  day: number,
): ReadingToPlay[] {
  const ticked = new Set(ticks.filter((tick) => tick.day === day).map((tick) => tick.position));
  return readings.map((reading, position) => ({ position, label: reading.label, read: ticked.has(position) }));
}

// The order the day is heard in: the readings not yet read, in the day's order (a later one ticked by hand is passed over),
// and the whole day when every reading is read already.
export function listeningOrder(readings: readonly ReadingToPlay[]): number[] {
  const unread = readings.filter((reading) => !reading.read);
  return (unread.length === 0 ? readings : unread).map((reading) => reading.position);
}

// The part to queue after the ones queued, keeping one ahead of the sound: the next part of the same reading while it has
// one, else the first part of the next reading in the order, and null at the day's end. A reading whose count is not known
// yet (its first part came from the phone while offline) is asked for its next part, and the server says when there is none.
export function nextPartToQueue(
  order: readonly number[],
  queued: readonly QueuedPart[],
  audio: ReadonlyMap<number, ReadingAudio>,
): QueuedPart | null {
  const last = queued[queued.length - 1];
  if (last === undefined) return order.length === 0 ? null : { position: order[0], part: audio.get(order[0])?.first ?? 1 };
  const parts = audio.get(last.position)?.parts ?? null;
  if (parts === null || last.part < parts) return { position: last.position, part: last.part + 1 };
  return readingAfter(order, last.position);
}

// The first part of the reading after `position` in the order, or null at the day's end.
export function readingAfter(order: readonly number[], position: number): QueuedPart | null {
  const index = order.indexOf(position);
  return index >= 0 && index + 1 < order.length ? { position: order[index + 1], part: 1 } : null;
}

// Whether the queued part is the last of its reading, as far as is known.
export function isLastPart(queued: QueuedPart, audio: ReadonlyMap<number, ReadingAudio>): boolean {
  const parts = audio.get(queued.position)?.parts ?? null;
  return parts !== null && queued.part >= parts;
}

// The reading's length as the scrubber shows it: the sum of its parts once every one is known (from the part it begins at, with
// what the parts before that take), else the server's estimate, never less than what is known already; null while nothing is known.
export function readingLengthMs(audio: ReadingAudio): number | null {
  let known = audio.beforeMs;
  for (const duration of audio.durations.values()) known += duration;
  if (audio.parts !== null && audio.durations.size >= audio.parts - (audio.first - 1)) return known;
  if (audio.estimateMs === null) return audio.durations.size > 0 ? known : null;
  return Math.max(audio.estimateMs, known);
}

// How much of the reading has been heard: the parts before the one playing, plus the position in it.
export function timeHeardMs(audio: ReadingAudio, part: number, positionInPartMs: number): number {
  let before = audio.beforeMs;
  for (const [number, duration] of audio.durations) if (number < part) before += duration;
  return before + Math.max(0, positionInPartMs);
}

// Where a moment of the reading falls among the parts on the phone (`available` of them, from the one the reading begins at): the
// part and the offset in it. A moment past them lands at the end of the last one, so a seek never asks for a part that is not here
// yet, and one before them at the first one's start.
export function partAt(audio: ReadingAudio, ms: number, available: number): { part: number; offsetMs: number } {
  let start = audio.beforeMs;
  const last = audio.first + Math.max(1, available) - 1;
  for (let part = audio.first; part <= last; part += 1) {
    const duration = audio.durations.get(part) ?? 0;
    if (ms < start + duration || part === last) {
      return { part, offsetMs: Math.min(Math.max(0, ms - start), Math.max(0, duration)) };
    }
    start += duration;
  }
  return { part: audio.first, offsetMs: 0 };
}

// The next speed in the cycle: 0.8, 1, 1.2, then 0.8 again.
export function nextRate(rate: PlaybackRate): PlaybackRate {
  const index = PLAYBACK_RATES.indexOf(rate);
  return PLAYBACK_RATES[(index + 1) % PLAYBACK_RATES.length] ?? 1;
}

// The file a part is kept in on the phone: the translation it is read in (prompt 43b: the one the server served), the plan, the
// day, the reading and the part. The plan's id is one of the catalog's (letters, digits and dashes) and the translation one of
// the four codes, so the name is safe. Every part is the voice's WAV (the narrators' MP3 recordings went in prompt 43b).
export function partFileName(
  translation: BibleTranslation,
  planId: string,
  day: number,
  position: number,
  part: number,
): string {
  return `${translation}-${planId}-${day}-${position}-${part}.wav`;
}
