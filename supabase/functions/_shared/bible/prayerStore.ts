import { createAdmin } from "../admin.ts";
import { AppError } from "../errors.ts";
import { PLANS_BUCKET } from "../plans/load.ts";
import { type GuidedPrayer, parseGuidedPrayer, prayerFileName } from "./guidedPrayer.ts";
import type { VersePlace } from "./verseOfDay.ts";

// A guided prayer's words (prompt 58), read from the private reading-plans bucket with the service role: one file a passage in
// guided-prayers/, checked by guidedPrayer.ts before a word of it is shown or spoken. The app has no way into the bucket.
//
// An instance keeps a prayer five minutes and no longer, so a line that turns out wrong can be corrected or taken away the same day, and
// it reads the file again at once when a phone asks with another version than the one it holds: one of the two is behind. A file that is
// not there is never remembered, so a prayer uploaded now is served at the next ask.

export const PRAYERS_FOLDER = "guided-prayers";

// Shortened by the tests.
export const prayerTiming = { keptMs: 300_000, retryDelayMs: 300 };

export type StoredPrayer = { prayer: GuidedPrayer; version: string };
export type PrayerCache = Map<string, StoredPrayer & { readAt: number }>;
export const makePrayerCache = (): PrayerCache => new Map();

type StorageFailure = { message?: unknown; statusCode?: unknown };

// Storage answers a file that is not there as an error: 404, or a message that says so.
const isMissing = ({ message, statusCode }: StorageFailure): boolean =>
  String(statusCode) === "404" || (typeof message === "string" && /not.?found/i.test(message));

// The file's bytes; null for one that is not there; undefined when the bucket could not be read.
async function downloadOnce(path: string): Promise<Uint8Array | null | undefined> {
  try {
    const { data, error } = await createAdmin().storage.from(PLANS_BUCKET).download(path);
    if (error !== null) return isMissing(error as StorageFailure) ? null : undefined;
    return new Uint8Array(await data.arrayBuffer());
  } catch {
    return undefined;
  }
}

async function download(path: string): Promise<Uint8Array> {
  let bytes = await downloadOnce(path);
  if (bytes === undefined) {
    await new Promise((resolve) => setTimeout(resolve, prayerTiming.retryDelayMs));
    bytes = await downloadOnce(path);
  }
  if (bytes === undefined) throw new AppError("INTERNAL", "storage:prayer");
  if (bytes === null) throw new AppError("NOT_FOUND", "no_prayer");
  return bytes;
}

// The first 16 hex characters of SHA-256 over the file, as a reading plan's version.
async function versionOf(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(digest).slice(0, 8), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function readJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

// The prayer for a passage of the calendar, with its version. `asked`: the version a phone shows, or null when it asks for the words. The
// caller's `timing.dbMs` gains the time the bucket took, whether or not the read succeeded.
export async function readGuidedPrayer(
  place: VersePlace,
  asked: string | null,
  cache: PrayerCache,
  timing: { dbMs: number },
): Promise<StoredPrayer> {
  const name = prayerFileName(place);
  const kept = cache.get(name);
  if (
    kept !== undefined && Date.now() - kept.readAt < prayerTiming.keptMs && (asked === null || asked === kept.version)
  ) {
    return kept;
  }
  cache.delete(name);
  const started = Date.now();
  const bytes = await download(`${PRAYERS_FOLDER}/${name}`).finally(() => {
    timing.dbMs += Date.now() - started;
  });
  const prayer = parseGuidedPrayer(readJson(bytes), place);
  if (prayer === null) throw new AppError("NOT_FOUND", "prayer_invalid");
  const stored = { prayer, version: await versionOf(bytes) };
  cache.set(name, { ...stored, readAt: Date.now() });
  return stored;
}
