import { Directory, File, Paths } from "expo-file-system";
import { AppState } from "react-native";

import { readBibleAudio } from "@/api/journalApi";
import { MIN_READING_PART_BYTES, VERSE_AUDIO_FOLDER } from "@/constants/audio";
import type { VersePlace } from "@/constants/verseOfDay";
import { markBibleDay } from "@/data/bibleDaysRepository";
import { stopAmbient, stopPreview } from "@/services/ambientPlayer";
import { pauseReadings } from "@/services/readingPlayer";
import { playSample, stopSample } from "@/services/samplePlayer";
import { stopScholarAudio } from "@/services/scholarPlayer";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import { usePlayerStore } from "@/store/playerStore";
import type { BibleTranslation } from "@/types";

// The verse of the day read aloud (prompt 51). The server has the devotional's voice read it once and everyone shares the file
// (read-bible-audio); the phone asks for it by its place and the translation the card shows, never by a date, and keeps that one
// file in Paths.cache/verse/, so a second listen makes no request. It plays as a sample does (services/samplePlayer.ts): it
// belongs to the Bible home, with no lock screen, and stops when the home loses focus, when the app leaves the front and when
// another voice starts. Heard to its end it makes this a day with the Bible (prompt 59: the date, never that it was the verse). Nothing
// here logs: what a person listens to is theirs.

export type VerseToHear = { place: VersePlace; translation: BibleTranslation };
// Why it cannot be heard: no connection, or anything else (the server's switch is off, its calendar does not have the passage,
// the voice or the file failed).
export type VerseFailure = "offline" | "unavailable";

const EXTENSION = ".wav";

// Bumped by every play, every stop and every time the app leaves the front: a file that arrives after the person has gone does not
// start to play.
let generation = 0;

// The verse's name, for its file and for the sample player: "KJV-JHN-3-16-16".
export function verseKey({ place, translation }: VerseToHear): string {
  return [translation, place.book, place.chapter, place.first, place.last].join("-");
}

function folder(): Directory {
  return new Directory(Paths.cache, VERSE_AUDIO_FOLDER);
}

function isWhole(file: File): boolean {
  try {
    return file.exists && file.size >= MIN_READING_PART_BYTES;
  } catch {
    // Unreadable: asked for again.
    return false;
  }
}

// What the readings quiet (services/readingPlayer.ts), and the readings: two voices never speak at once.
function quietOthers(): void {
  usePlayerStore.getState().pause();
  pauseReadings();
  stopAmbient();
  stopPreview();
  stopScholarAudio();
}

// Downloads the verse as the folder's only file: yesterday's, and another translation's, go first. It is moved into place when it
// is whole, so a half-written file never looks like a finished one.
async function download(url: string, target: File): Promise<boolean> {
  try {
    const dir = folder();
    if (dir.exists) dir.delete();
    dir.create({ intermediates: true, idempotent: true });
    const part = new File(dir, `${target.name}.part`);
    await File.downloadFileAsync(url, part, { idempotent: true });
    if (!isWhole(part)) return false;
    await part.move(target, { overwrite: true });
    return true;
  } catch {
    return false;
  }
}

// The verse on the phone: the kept file, else the server's, named by the translation it was read in.
async function verseFile(verse: VerseToHear): Promise<File | VerseFailure> {
  const kept = new File(folder(), verseKey(verse) + EXTENSION);
  if (isWhole(kept)) return kept;
  if (!selectCanSend(useOfflineStore.getState())) return "offline";
  const result = await readBibleAudio({ verseOfDay: verse.place, translation: verse.translation });
  if (!result.ok) return result.code === "NETWORK" ? "offline" : "unavailable";
  const file = new File(folder(), verseKey({ ...verse, translation: result.data.translation }) + EXTENSION);
  if (await download(result.data.url, file)) return file;
  return selectCanSend(useOfflineStore.getState()) ? "unavailable" : "offline";
}

// Plays the verse, from its start or from where it was paused. Answers why it could not be heard, or null when it plays, or when
// it was stopped before its file came.
export async function playVerse(verse: VerseToHear): Promise<VerseFailure | null> {
  generation += 1;
  const asked = generation;
  const file = await verseFile(verse);
  if (asked !== generation) return null;
  if (typeof file === "string") return file;
  quietOthers();
  await playSample({ key: verseKey(verse), uri: file.uri, onEnd: () => void markBibleDay() });
  return null;
}

export function stopVerse(): void {
  generation += 1;
  stopSample();
}

// Away from the front the sample player stops what plays; a verse still on its way is let go of here.
AppState.addEventListener("change", (state) => {
  if (state !== "active") generation += 1;
});

// Sign-out: the voice stops and the file goes. Never throws.
export function clearVerseAudio(): void {
  stopVerse();
  try {
    const dir = folder();
    if (dir.exists) dir.delete();
  } catch {
    // Left for the system's own cache clean-up.
  }
}
