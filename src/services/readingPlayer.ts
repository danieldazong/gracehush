import { type AudioPlaylist, type AudioPlaylistStatus, createAudioPlaylist } from "expo-audio";
import { Directory, File, Paths } from "expo-file-system";
import { AppState } from "react-native";

import { readBibleAudio } from "@/api/journalApi";
import {
  MIN_READING_PART_BYTES,
  PLAYER_UPDATE_MS,
  READING_AUDIO_FOLDER,
  READING_DOWNLOAD_RETRY_MS,
  READING_MUSIC_VOLUME,
  READING_RESUME_LEAD_MS,
} from "@/constants/audio";
import { BIBLE_TRANSLATIONS } from "@/constants/app";
import { copy } from "@/constants/copy";
import { playerSceneSquares } from "@/constants/images";
import { planById } from "@/constants/readingPlans";
import { markBibleDay } from "@/data/bibleDaysRepository";
import { bibleTranslationToRead } from "@/data/bibleRepository";
import { getKnownAmbient, getKnownBibleTranslation } from "@/data/journalRepository";
import { readTicks, setReadingRead } from "@/data/readingRepository";
import {
  isPreviewing,
  previewAmbient,
  setAmbientBed,
  setAmbientRemoteHandler,
  stopAmbientOfOthers,
  stopPreview,
  subscribePreview,
} from "@/services/ambientPlayer";
import { track } from "@/services/analytics";
import { planEventProps } from "@/services/analyticsPolicy";
import { setSessionMode } from "@/services/audioSession";
import { forgetGuidedPrayer, partFile as prayerPartFile, prayerFolder, quietFile, versePartFile } from "@/services/guidedPrayer";
import {
  activatePrayerLockScreen,
  activateReadingLockScreen,
  clearLockScreen,
  ownsLockScreen,
  updateReadingLockScreen,
} from "@/services/lockScreen";
import { getScholarListenState, stopScholarAudio, subscribeScholarListen } from "@/services/scholarPlayer";
import { isSamplePlaying, stopSample, subscribeSample } from "@/services/samplePlayer";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import { usePlayerStore } from "@/store/playerStore";
import { useReaderStore } from "@/store/readerStore";
import { READING_PLAYER_IDLE, type ReadingPlayerState, useReadingPlayerStore } from "@/store/readingPlayerStore";
import type { AmbientSound, BibleTranslation, PlaybackRate, ReadBibleAudioRequest } from "@/types";
import { closingMoment, nextMoment, prayerKey, type PrayerToPlay, previousMoment, quietWav } from "@/utils/guidedPrayer";
import {
  type DayToPlay,
  emptyReadingAudio,
  isLastPart,
  type ListenFrom,
  listeningOrder,
  nextPartToQueue,
  partAt,
  partFileName,
  type QueuedPart,
  type ReadingAudio,
  readingAfter,
  readingLengthMs,
  timeHeardMs,
} from "@/utils/readingAudio";
import { BIBLE_LISTEN, listenBook } from "@/utils/bibleListen";
import { dayOfYear } from "@/utils/verseOfDay";

// Listen to the day's readings (prompt 46): one expo-audio playlist that plays a plan's day as the checklist shows it, reading
// by reading from the first not yet read, each in the parts read-bible-audio cut it into. A part is asked for by its place in
// the plan (never by a range), downloaded to Paths.cache/reading/ (a .part file moved into place when whole) and added to the
// playlist; one part is kept queued ahead of the sound, and the next reading's first part is fetched when the current
// reading's last part is queued, so the voice does not stop between readings. A reading whose last part played to its end is
// ticked through the repository (setReadingRead), as a tap on its tick would be; a reading skipped or stopped is not. When
// the day's last reading ends the day is complete and the player stops. The files of a day stay until another day plays, and
// all of them go at sign-out (clearReadingAudio). Only one sound at a time: starting the readings quiets what quietBeforeTalk
// quiets, and the readings pause when a devotional plays, when Scholar's Listen, a recording, a live talk, an ambient preview
// or a sample starts. The playlist takes the lock screen while it plays (the reading's label and "GraceHush • {plan}"), and a
// devotional that plays again takes it back (store/playerStore.ts). Nothing here logs: a plan, a day and a reading are a
// person's own. Since prompt 43b a listen is read in the person's translation: the setting goes with every part request, and the
// parts are named and their answers kept by the translation the server served (the BSB while its switch is off). The voice is
// always Google's: the narrators' recordings are gone.
//
// Since 2026-12-28 it also reads the Bible itself, from the Bible tab (utils/bibleListen.ts): a "day" whose readings are the open chapter
// and the ones after it, asked for by book and chapter. It ticks nothing and sends no event; a chapter heard to its end is a day with the
// Bible, as any reading is.
//
// Since prompt 58 it also plays the guided prayer of the day (startPrayer), so a prayer and a day's readings can never sound together and
// everything that quiets the readings quiets a prayer. Its moments are what a day's readings are: one after the other, each a single
// part, the silences among them (files of zeros written here once, so they keep their length when the phone is locked). What differs is
// small: the whole prayer is queued as it arrives, it always plays at 1x (a faster one would shorten the silences), it ticks nothing, the
// person's own ambient sound plays under it, and every listen online begins with the server's word on it, so a prayer that was corrected,
// taken away or switched off is never played from the phone.
//
// Since 2026-12-29 (the lead) the Bible read aloud has music under the voice too, a day's readings and a chapter alike: the sound chosen
// in the reader's settings, Gentle Piano until the person chooses another or none, at the level a new reflection has (the bed, at the
// end of this file).
//
// The same day a listen learned to begin part-way (startReadings' `from`): when the person's translation changes while a chapter or a
// day is heard, the new one goes on from the verse the old one was at, in the part of its sound that holds that verse and a little
// before it. Which part that is, the caller tells from the words (utils/readingParts.ts); the parts before it are never asked for.
// That part is brought to the phone first (bringPart), while the old voice reads on: the change is then no silence.

// What the server said of a part, or what the phone knows of one it holds while offline (parts null: the count is unknown
// until the server says).
type PartAnswer = { parts: number | null; durationMs: number | null; readingMs: number | null };
// Why a part could not be had: no connection, the server's switch off, no such part, or anything else.
type PartFailure = "NETWORK" | "AUDIO_OFF" | "NOT_FOUND" | "UNKNOWN";
// A part on the phone, with the translation it is in.
type PartReady = { ok: true; uri: string; answer: PartAnswer; translation: BibleTranslation };
type PartOutcome = PartReady | { ok: false; code: PartFailure };

// A plan's day, or a guided prayer. A prayer's "readings" are its moments, by their place in it.
type Listen = DayToPlay | PrayerToPlay;
const isPrayer = (input: Listen): input is PrayerToPlay => "prayer" in input;

// Where a listen's parts come from: what is listened to, the translation asked for (the setting when the listen began) and the one a part
// is looked for in on the phone (that setting while the server offers it, else the BSB).
type PartSource = { input: Listen; asked: BibleTranslation; keptIn: BibleTranslation };

type Session = PartSource & {
  // The positions in the order they are heard.
  order: number[];
  labels: Map<number, string>;
  audio: Map<number, ReadingAudio>;
  // The parts in the playlist, in its order.
  tracks: QueuedPart[];
  // The track indexes whose end has been counted.
  finished: Set<number>;
  // The positions read when the listen began, or ticked by it. Of a prayer: its closing, once it has been heard to its end.
  read: Set<number>;
  // The analytics event was sent (once, when the voice first starts).
  announced: boolean;
  // Where the listen begins, until its first part is in the playlist.
  from: ListenFrom | null;
};

const PART_SUFFIX = ".part";

let session: Session | null = null;
let playlist: AudioPlaylist | null = null;
let subscriptions: { remove: () => void }[] = [];
// Bumped by every start and stop: a part, a report or a request that belongs to an older listen is dropped.
let generation = 0;
// The person wants sound. It can be true while the first part is still on its way.
let wantsPlaying = false;
// play() was called on the playlist and nothing paused it since: a report that says "not playing" is something else
// pausing it (a call, the lock screen, a headset) only while this is true.
let playRequested = false;
// The track a move the app asked for lands on (next, previous, a seek into another part, the part a dry queue waited for):
// the track change that reports it is not a part played to its end. Remembered by its index, so a move that reports nothing
// (the playlist was on that track already) cannot make the next change of its own look asked for.
let skipTarget: number | null = null;
// The playlist ran dry (its last part ended while more was still on its way): the next part added starts by itself.
let dry = false;
// The track the playlist is on, from its own reports.
let currentTrack = 0;
// Bumped by every move to another reading: of two taps in a row, only the last one's part is added and moved to.
let moveSeq = 0;
// The bed under the voice is on (the end of this file), and the sound last asked for under this listen.
let bedOn = false;
let bedSound: AmbientSound = "off";
// One filler at a time keeps one part ahead; an ask while it runs makes it look again when it is done.
let filling = false;
let fillAgain = false;
// The requests on their way, one per part.
const fetching = new Map<string, Promise<PartOutcome>>();
// What the server said of each part this phone has had, with the file it is in: a part asked for twice (fetched ahead, then
// queued; or played again) is one request. Cleared with the files.
const answers = new Map<string, PartReady>();

const readingFolder = (): Directory => new Directory(Paths.cache, READING_AUDIO_FOLDER);
const folderOf = (input: Listen): Directory => (isPrayer(input) ? prayerFolder() : readingFolder());

function deleteQuietly(file: File): void {
  try {
    if (file.exists) file.delete();
  } catch {
    // Left for the next clean-up.
  }
}

function patch(update: Partial<ReadingPlayerState>): void {
  const state = useReadingPlayerStore.getState();
  const changed = (Object.keys(update) as (keyof ReadingPlayerState)[]).some((key) => state[key] !== update[key]);
  if (changed) useReadingPlayerStore.setState(update);
}

function lockScreenWords(label: string, planName: string): { title: string; subtitle: string } {
  return { title: label, subtitle: copy.reading.listen.lockScreen(planName) };
}

// Lets go of the playlist and everything that belongs to it. Never throws.
function release(): void {
  const old = playlist;
  const oldSubscriptions = subscriptions;
  playlist = null;
  subscriptions = [];
  playRequested = false;
  skipTarget = null;
  dry = false;
  currentTrack = 0;
  fillAgain = false;
  for (const subscription of oldSubscriptions) {
    try {
      subscription.remove();
    } catch {
      // Already removed.
    }
  }
  if (old === null) return;
  clearLockScreen(old);
  try {
    old.pause();
  } catch {
    // Nothing to pause.
  }
  try {
    old.destroy();
  } catch {
    // Already released.
  }
}

// What quietBeforeTalk quiets: two voices never speak at once. A bed that a devotional left, and a preview, stop at once; the bed this
// player's own voice has is kept, so it plays on while another reading takes over (begin) and, after a pause, goes on from where it was.
function quietOthers(): void {
  usePlayerStore.getState().pause();
  stopAmbientOfOthers("reading");
  stopPreview();
  stopScholarAudio();
  stopSample();
}

// ---- the parts on the phone

// In a part's key, where a day's part has its plan's id.
const PRAYER = "prayer";

function partKey(translation: BibleTranslation, input: Listen, part: QueuedPart): string {
  if (isPrayer(input)) return `${translation}:${PRAYER}:${prayerKey(input.prayer)}:${input.version}:${part.position}`;
  return `${translation}:${input.planId}:${input.day}:${part.position}:${part.part}`;
}

function partFile(translation: BibleTranslation, input: Listen, part: QueuedPart): File {
  const inFolder = (name: string) => new File(folderOf(input), name);
  if (!isPrayer(input)) return inFolder(partFileName(translation, input.planId, input.day, part.position, part.part));
  const moment = input.moments[part.position];
  const key = prayerKey(input.prayer);
  if (moment.kind === "quiet") return inFolder(quietFile(moment.ms));
  return inFolder(moment.kind === "verse" ? versePartFile(key, translation) : prayerPartFile(key, input.version, moment.part));
}

// A part already on the phone, whole, in the translation it is looked for in.
function keptFile(source: PartSource, part: QueuedPart): File | null {
  const file = partFile(source.keptIn, source.input, part);
  try {
    return file.exists && file.size >= MIN_READING_PART_BYTES ? file : null;
  } catch {
    // Unreadable: downloaded again.
    return null;
  }
}

// What the phone knows of a kept part the server has not described: nothing but the file. A reading's count is unknown until the server
// says; a prayer's moment is one part whatever anyone says, or the queue would ask for its next part, get the same file, and never end.
const keptAnswer = (input: Listen): PartAnswer => ({ parts: isPrayer(input) ? 1 : null, durationMs: null, readingMs: null });

// The folder holds one day's parts, in any translation. When another day starts, the parts of the day before go, and so does
// what the server said of them. The day is told from the files' own names ("{translation}-{plan}-{day}-{position}-{part}.wav"),
// so the parts a person downloaded before closing the app are still theirs to hear offline when they open it again; a file named
// any other way (a part kept before 1.6) goes. Never throws.
function keepOnlyDay(input: DayToPlay): void {
  for (const key of [...answers.keys()]) {
    const [, planId, day] = key.split(":");
    if (planId !== input.planId || day !== String(input.day)) answers.delete(key);
  }
  const prefix = `${input.planId}-${input.day}-`;
  const ofThisDay = (name: string) =>
    BIBLE_TRANSLATIONS.some((translation) => name.startsWith(`${translation}-${prefix}`));
  try {
    const dir = readingFolder();
    if (!dir.exists) return;
    for (const item of dir.list()) {
      if (item instanceof File && !ofThisDay(item.name)) deleteQuietly(item);
    }
  } catch {
    // Left for the next clean-up.
  }
}

// What the server said of an earlier listen to a prayer is forgotten as the next one starts, so its first part is always asked about: a
// prayer corrected or taken away since is known before a word of it is heard. (Which files stay is services/guidedPrayer.ts's.)
function forgetPrayerAnswers(): void {
  for (const key of [...answers.keys()]) if (key.split(":")[1] === PRAYER) answers.delete(key);
}

// A silence of a prayer: a file of zeros, written once and kept, so it plays, stops for a call and goes on as any part does.
async function quietPart(source: PartSource, file: File, ms: number): Promise<PartOutcome> {
  try {
    if (!file.exists) {
      folderOf(source.input).create({ intermediates: true, idempotent: true });
      await file.write(quietWav(ms));
    }
  } catch {
    return { ok: false, code: "UNKNOWN" };
  }
  return { ok: true, uri: file.uri, answer: { parts: 1, durationMs: ms, readingMs: ms }, translation: source.keptIn };
}

async function download(url: string, target: File, input: Listen): Promise<boolean> {
  const folder = folderOf(input);
  const part = new File(folder, `${target.name}${PART_SUFFIX}`);
  try {
    folder.create({ intermediates: true, idempotent: true });
    // The download goes to a file of its own and is moved into place when it is whole: a half-written part must never look
    // like a finished one.
    await File.downloadFileAsync(url, part, { idempotent: true });
    if (!part.exists || part.size < MIN_READING_PART_BYTES) {
      deleteQuietly(part);
      return false;
    }
    await part.move(target, { overwrite: true });
    return true;
  } catch {
    deleteQuietly(part);
    return false;
  }
}

// A download that failed is tried once more after a short wait, while the phone is still online: a dropped connection (the
// owner's Wi-Fi lost one in the prompt 46 walk-through) must not end the listen.
async function downloadAgain(url: string, target: File, input: Listen): Promise<boolean> {
  await new Promise<void>((resolve) => setTimeout(resolve, READING_DOWNLOAD_RETRY_MS));
  if (!selectCanSend(useOfflineStore.getState())) return false;
  return download(url, target, input);
}

// A call that got no answer (a dropped connection) is made once more after the same short wait, while the phone is still
// online, when nothing kept can play meanwhile (a kept part plays at once, as below); the first answer stands when the phone
// is offline by then. 2026-12-17, the walk-through: one call in a listen lost its connection.
async function askAgain(ask: ReadBibleAudioRequest, first: Awaited<ReturnType<typeof readBibleAudio>>): Promise<Awaited<ReturnType<typeof readBibleAudio>>> {
  await new Promise<void>((resolve) => setTimeout(resolve, READING_DOWNLOAD_RETRY_MS));
  if (!selectCanSend(useOfflineStore.getState())) return first;
  return readBibleAudio(ask);
}

// How the server is asked for a part. A silence has none: it is this phone's own.
function askFor({ input, asked }: PartSource, { position, part }: QueuedPart): ReadBibleAudioRequest | null {
  if (!isPrayer(input)) {
    // The Bible itself is asked for by a whole chapter's book and number; a plan's day by its place in the plan.
    const book = input.planId === BIBLE_LISTEN ? listenBook(input.day) : null;
    if (book !== null) return { chapter: { book, chapter: position }, part, translation: asked };
    return { planId: input.planId, day: input.day, position, part, translation: asked };
  }
  const moment = input.moments[position];
  if (moment.kind === "quiet") return null;
  return { guidedPrayer: input.prayer, version: input.version, part: moment.part, translation: asked };
}

// The server's word on a part, and the file: the one already here when the server names it, else downloaded now, named by the
// translation the server served. Offline, or when the server cannot say, a part this phone holds plays anyway, with its count
// unknown until the server says.
async function readPart(source: PartSource, ask: ReadBibleAudioRequest, part: QueuedPart, kept: File | null): Promise<PartOutcome> {
  const { input } = source;
  const keptReady = (file: File): PartReady => ({ ok: true, uri: file.uri, answer: keptAnswer(input), translation: source.keptIn });
  if (!selectCanSend(useOfflineStore.getState())) {
    return kept === null ? { ok: false, code: "NETWORK" } : keptReady(kept);
  }
  let result = await readBibleAudio(ask);
  if (!result.ok && result.code === "NETWORK" && kept === null) result = await askAgain(ask, result);
  if (!result.ok) {
    // A prayer that is gone or switched off is not played from the phone either.
    const refused = result.code === "NOT_FOUND" || (isPrayer(input) && result.code === "AUDIO_OFF");
    if (kept !== null && !refused) return keptReady(kept);
    const code = result.code === "AUDIO_OFF" || result.code === "NETWORK" || result.code === "NOT_FOUND" ? result.code : "UNKNOWN";
    return { ok: false, code };
  }
  const { data } = result;
  // Of a prayer the server counts the spoken parts; here each moment is one part of its own.
  const parts = isPrayer(input) ? 1 : data.parts;
  const answer: PartAnswer = { parts, durationMs: data.durationMs, readingMs: data.readingMs };
  const target = partFile(data.translation, input, part);
  const ready: PartReady = { ok: true, uri: target.uri, answer, translation: data.translation };
  if (kept !== null && kept.uri === target.uri) return ready;
  if (!(await download(data.url, target, input)) && !(await downloadAgain(data.url, target, input))) {
    return { ok: false, code: selectCanSend(useOfflineStore.getState()) ? "UNKNOWN" : "NETWORK" };
  }
  return ready;
}

async function fetchPart(source: PartSource, part: QueuedPart, key: string): Promise<PartOutcome> {
  const ask = askFor(source, part);
  const moment = isPrayer(source.input) ? source.input.moments[part.position] : null;
  if (moment?.kind === "quiet") return quietPart(source, partFile(source.keptIn, source.input, part), moment.ms);
  if (ask === null) return { ok: false, code: "UNKNOWN" };
  const kept = keptFile(source, part);
  const known = answers.get(key);
  if (known !== undefined && kept !== null && known.uri === kept.uri) return known;
  answers.delete(key);
  const outcome = await readPart(source, ask, part, kept);
  // Only the server's word is kept, under the translation it served: a part played with its count unknown is asked about when
  // the connection returns.
  if (outcome.ok && outcome.answer.parts !== null) answers.set(partKey(outcome.translation, source.input, part), outcome);
  return outcome;
}

// One part as a file on the phone, with what is known of it. A second ask for the same part waits for the first.
function ensurePart(source: PartSource, part: QueuedPart): Promise<PartOutcome> {
  const key = partKey(source.keptIn, source.input, part);
  const running = fetching.get(key);
  if (running !== undefined) return running;
  const promise = fetchPart(source, part, key).finally(() => {
    if (fetching.get(key) === promise) fetching.delete(key);
  });
  fetching.set(key, promise);
  return promise;
}

// ---- the queue

function audioOf(current: Session, position: number): ReadingAudio {
  let audio = current.audio.get(position);
  if (audio === undefined) {
    audio = emptyReadingAudio();
    current.audio.set(position, audio);
  }
  return audio;
}

function learn(current: Session, part: QueuedPart, answer: PartAnswer): void {
  const audio = audioOf(current, part.position);
  if (answer.parts !== null) audio.parts = answer.parts;
  if (answer.durationMs !== null) audio.durations.set(part.part, answer.durationMs);
  if (answer.readingMs !== null) audio.estimateMs = answer.readingMs;
}

function statusFor(code: PartFailure): ReadingPlayerState["status"] {
  if (code === "NETWORK") return "offline";
  if (code === "AUDIO_OFF") return "unavailable";
  return "failed";
}

// A part could not be had. While another part still plays nothing is said: the part is asked for once more when the sound
// runs out (the connection may be back by then), and the word comes only when that ask fails too.
function fail(code: PartFailure): void {
  const { status } = useReadingPlayerStore.getState();
  if (status === "playing" && !dry) return;
  wantsPlaying = false;
  playRequested = false;
  // A prayer the server no longer has in these words, or has switched off: the phone lets go of the words and the parts, and "Try again"
  // asks for the words anew (hooks/useGuidedPrayer.ts).
  const gone = session !== null && isPrayer(session.input) && (code === "NOT_FOUND" || code === "AUDIO_OFF");
  patch({ status: gone ? "unavailable" : statusFor(code), isBuffering: false });
  if (gone) forgetGuidedPrayer();
}

// What the screens show of the track the playlist is on.
function show(index: number): void {
  const current = session;
  if (current === null) return;
  const queued = current.tracks[index];
  if (queued === undefined) return;
  const audio = audioOf(current, queued.position);
  const changed = useReadingPlayerStore.getState().position !== queued.position;
  patch({
    position: queued.position,
    label: current.labels.get(queued.position) ?? "",
    readingIndex: Math.max(0, current.order.indexOf(queued.position)),
    part: queued.part,
    parts: audio.parts,
    durationMs: readingLengthMs(audio),
    ...(changed ? { positionMs: 0 } : {}),
  });
  if (changed && playlist !== null && !isPrayer(current.input)) {
    updateReadingLockScreen(playlist, lockScreenWords(current.labels.get(queued.position) ?? "", current.input.planName));
  }
}

function ticksOfDay(ticks: readonly { day: number; position: number }[], day: number): Set<number> {
  return new Set(ticks.filter((tick) => tick.day === day).map((tick) => tick.position));
}

// A reading played to its end: ticked on the phone through the repository, as a tap on its tick would be, unless the plan is
// finished, not started yet, or the phone has it read already (by a tap during the listen, or before). When the phone then holds every reading
// of the day, the day is complete: one event, with nothing in it. When the tick finished the plan (prompt 49), one more after
// it, with the plan's order and pace alone, or that it was a short one (planEventProps). Heard to its end, a reading makes this a day with
// the Bible (prompt 59), also when it was read before or its plan is finished.
function tick(current: Session, position: number): void {
  const { input } = current;
  if (isPrayer(input)) {
    if (position === closingMoment(input.moments)) finishPrayer(current, position);
    return;
  }
  void markBibleDay();
  const { journeyId } = input;
  if (journeyId === null || input.finished || current.read.has(position)) return;
  current.read.add(position);
  void tickOnPhone(input, journeyId, position);
}

// A guided prayer prayed: its closing played to its own end, once a listen. The one place that knows it: this is a day with the Bible
// (prompt 59), because the prayer reads the verse. The event says that one was prayed, and nothing more.
function finishPrayer(current: Session, closing: number): void {
  if (current.read.has(closing)) return;
  current.read.add(closing);
  void markBibleDay();
  track("guided_prayer_finished", {});
}

async function tickOnPhone(input: DayToPlay, journeyId: string, position: number): Promise<void> {
  try {
    const before = ticksOfDay(await readTicks(journeyId), input.day);
    if (before.has(position)) return;
    const finishedPlan = await setReadingRead(journeyId, input.day, position, true);
    const after = ticksOfDay(await readTicks(journeyId), input.day);
    if (input.readings.every((reading) => after.has(reading.position))) track("reading_day_completed", {});
    const plan = finishedPlan ? planById(input.planId) : null;
    if (plan !== null) track("reading_plan_finished", planEventProps(plan));
  } catch {
    // The phone could not take the tick: the reading stays as the checklist shows it.
  }
}

// A track played to its end (never one skipped): when it is the last part of its reading, the reading is read.
function finishTrack(current: Session, index: number): void {
  if (current.finished.has(index)) return;
  const queued = current.tracks[index];
  if (queued === undefined) return;
  current.finished.add(index);
  if (isLastPart(queued, current.audio)) tick(current, queued.position);
}

// Starts the playlist on the track it is on. Never throws.
function startSound(): void {
  const current = playlist;
  if (current === null) return;
  try {
    // A prayer keeps its own pace: a faster one would shorten the silences.
    current.playbackRate = session !== null && isPrayer(session.input) ? 1 : useReadingPlayerStore.getState().rate;
    playRequested = true;
    current.play();
  } catch {
    fail("UNKNOWN");
  }
}

// Adds one part to the queue when the sound is within one part of its end: the next part of the reading heard, else the
// first part of the next reading in the order. True when a part was added, or the queue changed meanwhile, so the filler
// looks again.
async function fillOnce(gen: number): Promise<boolean> {
  const current = session;
  if (current === null || playlist === null || gen !== generation) return false;
  // Of a day's readings one part ahead; of a prayer all of it, as it arrives: whoever hears it first today has each part made while the one
  // before it plays.
  if (!isPrayer(current.input) && current.tracks.length > currentTrack + 1) return false;
  const next = nextPartToQueue(current.order, current.tracks, current.audio);
  if (next === null) return false;
  const outcome = await ensurePart(current, next);
  if (gen !== generation || session !== current || playlist === null) return false;
  // The queue may have moved while the part was on its way (a tap on Next or Previous): the part is added only while it is
  // still the one that comes next, so a part of the reading left never lands after a part of the reading moved to.
  const expected = nextPartToQueue(current.order, current.tracks, current.audio);
  if (expected === null || expected.position !== next.position || expected.part !== next.part) return true;
  if (!outcome.ok) {
    if (outcome.code === "NOT_FOUND" && next.part > 1) {
      // No such part: the reading ended with the one before (its count was not known, its first part having come from the
      // phone while offline). If that part has played to its end, the reading is read.
      audioOf(current, next.position).parts = next.part - 1;
      const last = current.tracks.length - 1;
      if (current.finished.has(last) && current.tracks[last]?.position === next.position) tick(current, next.position);
      return true;
    }
    fail(outcome.code);
    return false;
  }
  learn(current, next, outcome.answer);
  current.tracks.push(next);
  const index = current.tracks.length - 1;
  try {
    playlist.add({ uri: outcome.uri });
  } catch {
    current.tracks.pop();
    fail("UNKNOWN");
    return false;
  }
  if (index === 0 || dry) {
    // The first part, or the part a dry queue waited for: the sound moves to it (on iOS the playlist is on it already).
    dry = false;
    currentTrack = index;
    if (index > 0) {
      skipTarget = index;
      try {
        playlist.skipTo(index);
      } catch {
        skipTarget = null;
      }
    }
    show(index);
    const { from } = current;
    current.from = null;
    const partMs = outcome.answer.durationMs;
    if (index === 0 && from !== null && from.position === next.position && from.part === next.part && partMs !== null) {
      // Told where to begin: a little before the place, before a sound is heard, and the clock counts what the parts before it take. A
      // part whose length the server has not said (one kept on the phone, offline) is played from its start.
      const audio = audioOf(current, next.position);
      audio.beforeMs = Math.round(from.before * partMs);
      const offsetMs = Math.max(0, Math.round(from.at * partMs) - READING_RESUME_LEAD_MS);
      patch({ positionMs: timeHeardMs(audio, next.part, offsetMs), durationMs: readingLengthMs(audio) });
      if (offsetMs > 0) {
        const list = playlist;
        await list.seekTo(offsetMs / 1000).catch(() => undefined);
        if (gen !== generation || session !== current || playlist !== list) return false;
      }
    }
    if (wantsPlaying) {
      patch({ status: "playing", isBuffering: true });
      startSound();
    }
  } else {
    show(currentTrack);
  }
  if (isLastPart(next, current.audio)) {
    // The next reading's first part is fetched now, so the voice does not stop between readings.
    const after = readingAfter(current.order, next.position);
    if (after !== null) void ensurePart(current, after);
  }
  return true;
}

// Keeps one part queued ahead of the sound. One filler runs at a time; an ask while it runs makes it look again.
function requestFill(): void {
  if (filling) {
    fillAgain = true;
    return;
  }
  filling = true;
  const gen = generation;
  void (async () => {
    try {
      let again = true;
      while (again && gen === generation) {
        fillAgain = false;
        again = (await fillOnce(gen)) || fillAgain;
      }
    } finally {
      filling = false;
      // Asked again for a newer listen while this one was running: that listen's filler starts now.
      if (fillAgain && gen !== generation) {
        fillAgain = false;
        requestFill();
      }
    }
  })();
}

// ---- what the playlist reports

function onStatus(status: AudioPlaylistStatus): void {
  const current = session;
  if (current === null) return;
  if (status.currentIndex !== currentTrack && current.tracks[status.currentIndex] !== undefined) {
    currentTrack = status.currentIndex;
    show(currentTrack);
  }
  const queued = current.tracks[currentTrack];
  if (queued === undefined) return;
  const audio = audioOf(current, queued.position);
  // A part played with no answer (offline) is measured by the player; the others came with their length.
  if (status.duration > 0 && !audio.durations.has(queued.part)) {
    audio.durations.set(queued.part, Math.round(status.duration * 1000));
  }
  if (status.didJustFinish) {
    // Only the queue's last track reports its end this way (an earlier one is reported by the change to the next track).
    finishTrack(current, currentTrack);
    const more = nextPartToQueue(current.order, current.tracks, current.audio);
    if (more === null) {
      wantsPlaying = false;
      playRequested = false;
      patch({
        status: "done",
        isBuffering: false,
        positionMs: readingLengthMs(audio) ?? timeHeardMs(audio, queued.part, status.duration * 1000),
      });
      return;
    }
    // A part that could not be had while this one played is asked for again here. The silence until it comes is the
    // queue running dry, not something else pausing the voice: the stopped playlist's reports must not read as a pause
    // (playRequested is set again when the part plays).
    dry = true;
    playRequested = false;
    if (wantsPlaying) patch({ status: "loading", isBuffering: true });
    requestFill();
    return;
  }
  const update: Partial<ReadingPlayerState> = {
    positionMs: timeHeardMs(audio, queued.part, status.currentTime * 1000),
    durationMs: readingLengthMs(audio),
  };
  if (status.playing) {
    // Sound is coming out, whoever asked for it: the lock screen and a headset can start it too.
    wantsPlaying = true;
    playRequested = true;
    update.status = "playing";
    update.isBuffering = status.isBuffering;
    if (!current.announced) {
      current.announced = true;
      if (isPrayer(current.input)) track("guided_prayer_started", {});
      // No event says that anyone listens to the Bible itself, as none says what anyone reads there.
      else if (current.input.planId !== BIBLE_LISTEN) track("reading_listen_started", { voice: "google" });
    }
  } else if (wantsPlaying && (status.isBuffering || !status.isLoaded)) {
    update.status = "playing";
    update.isBuffering = true;
  } else if (playRequested && status.isLoaded) {
    // Asked to play, and now neither playing nor waiting: something else paused it.
    wantsPlaying = false;
    playRequested = false;
    update.status = "paused";
    update.isBuffering = false;
  }
  patch(update);
}

function onTrackChanged(change: { previousIndex: number; currentIndex: number }): void {
  const current = session;
  if (current === null) return;
  const asked = skipTarget !== null && change.currentIndex === skipTarget;
  skipTarget = null;
  if (!asked && change.previousIndex !== change.currentIndex) finishTrack(current, change.previousIndex);
  if (current.tracks[change.currentIndex] !== undefined) {
    currentTrack = change.currentIndex;
    show(currentTrack);
  }
  requestFill();
}

// ---- the controls

const isUnderWay = (status: ReadingPlayerState["status"]) => status === "playing" || status === "paused" || status === "loading";

// Listens to a day from the first reading not yet read. The same day already loaded plays on; another day, or the same day
// after it finished or failed, starts afresh. The files of another day go first. `from` (2026-12-29) says where to begin in its
// place: one of the day's readings and a place in its sound, in the translation named. The readings before that one are not this
// listen's, the ones after it that would be heard anyway follow, and the listen always starts afresh, also over the same day.
export async function startReadings(input: DayToPlay, from?: ListenFrom): Promise<void> {
  if (input.readings.length === 0) return;
  const begun = from !== undefined && input.readings.some((reading) => reading.position === from.position) ? from : null;
  const now = session?.input;
  const sameDay =
    now !== undefined &&
    !isPrayer(now) &&
    now.planId === input.planId &&
    now.journeyId === input.journeyId &&
    now.day === input.day;
  if (begun === null && sameDay && isUnderWay(useReadingPlayerStore.getState().status)) {
    playReadings();
    return;
  }
  const order = listeningOrder(input.readings);
  await begin(
    input,
    begun === null ? order : [begun.position, ...order.filter((position) => position > begun.position)],
    new Map(input.readings.map((reading) => [reading.position, reading.label])),
    new Set(input.readings.filter((reading) => reading.read).map((reading) => reading.position)),
    begun,
  );
}

// A plan started while one of its days is heard (2026-12-26): the listen goes on as that journey's, so a reading that ends from here
// on is ticked. What was heard before the plan began is not.
export function hearAsJourney(planId: string, journeyId: string): void {
  const current = session;
  if (current === null || isPrayer(current.input) || current.input.planId !== planId || current.input.journeyId !== null) return;
  current.input = { ...current.input, journeyId };
  patch({ journeyId });
}

// Prays the guided prayer of the day from its opening (prompt 58). The same prayer already under way plays on.
export async function startPrayer(input: PrayerToPlay): Promise<void> {
  const now = session?.input;
  const same = now !== undefined && isPrayer(now) && prayerKey(now.prayer) === prayerKey(input.prayer) && now.version === input.version;
  if (same && isUnderWay(useReadingPlayerStore.getState().status)) {
    playReadings();
    return;
  }
  await begin(input, input.moments.map((_, index) => index), new Map(), new Set(), null);
}

// The lock screen's card for what is loaded: the reading heard, or the prayer, which stays one card from its first word to its last. It says
// the verse's reference, and never the date or a word of the prayer.
function takeLockScreen(list: AudioPlaylist, { input, labels }: Session, position: number): void {
  if (!isPrayer(input)) {
    activateReadingLockScreen(list, lockScreenWords(labels.get(position) ?? "", input.planName));
    return;
  }
  const words = { title: copy.bible.prayer.title, subtitle: copy.nowPlaying.subtitle(input.reference) };
  activatePrayerLockScreen(list, words, dayOfYear(input.date) % playerSceneSquares.length);
}

async function begin(
  input: Listen,
  order: number[],
  labels: Map<number, string>,
  read: Set<number>,
  from: ListenFrom | null,
): Promise<void> {
  generation += 1;
  const gen = generation;
  release();
  // The music plays on only while one reading takes over from another that is being heard (a page turned in the Bible, another day):
  // every other listen begins in silence, and a prayer's sound is never a reading's.
  if (session === null || isPrayer(session.input) || isPrayer(input)) bedOn = false;
  if (isPrayer(input)) forgetPrayerAnswers();
  else keepOnlyDay(input);
  const asked = from?.translation ?? getKnownBibleTranslation();
  session = {
    input,
    asked,
    keptIn: bibleTranslationToRead(asked),
    order,
    labels,
    audio: new Map(),
    tracks: [],
    finished: new Set(),
    read,
    announced: false,
    from,
  };
  // The reading it begins in begins at the part that holds the place: the queue asks for that part first (nextPartToQueue).
  if (from !== null) audioOf(session, from.position).first = from.part;
  // Begun in silence, it is loaded at its place and waits for the person: nothing else is quieted for it.
  wantsPlaying = from === null || !from.paused;
  const first = order[0] ?? 0;
  patch({
    ...READING_PLAYER_IDLE,
    ...(isPrayer(input)
      ? { prayer: prayerKey(input.prayer) }
      : { planId: input.planId, journeyId: input.journeyId, day: input.day, planName: input.planName }),
    position: first,
    label: session.labels.get(first) ?? "",
    readingIndex: 0,
    readingCount: order.length,
    status: wantsPlaying ? "loading" : "paused",
    isBuffering: wantsPlaying,
  });
  if (wantsPlaying) quietOthers();
  await setSessionMode("playback");
  if (gen !== generation) return;
  try {
    playlist = createAudioPlaylist({ updateInterval: PLAYER_UPDATE_MS, loop: "none" });
  } catch {
    fail("UNKNOWN");
    return;
  }
  const created = playlist;
  subscriptions = [
    created.addListener("playlistStatusUpdate", (status) => {
      if (playlist === created && gen === generation) onStatus(status);
    }),
    created.addListener("trackChanged", (change) => {
      if (playlist === created && gen === generation) onTrackChanged(change);
    }),
  ];
  takeLockScreen(created, session, first);
  requestFill();
}

export function playReadings(): void {
  const current = session;
  if (current === null) return;
  const { status } = useReadingPlayerStore.getState();
  if (status === "playing") return;
  if (status === "done") {
    const { input } = current;
    if (isPrayer(input)) void startPrayer(input);
    else void startReadings({ ...input, readings: input.readings.map((reading) => ({ ...reading, read: false })) });
    return;
  }
  wantsPlaying = true;
  quietOthers();
  retakeLockScreen(current);
  if (status === "offline" || status === "failed" || status === "unavailable") {
    // Asked again: the part that could not be had is asked for again.
    patch({ status: "loading", isBuffering: true });
    requestFill();
    return;
  }
  if (current.tracks.length === 0 || dry) {
    patch({ status: "loading", isBuffering: true });
    return;
  }
  patch({ status: "playing", isBuffering: true });
  void setSessionMode("playback").then(() => {
    if (session === current && wantsPlaying) startSound();
  });
}

// Back from a pause during which a devotional took the lock screen (the owner's walk-through, 2026-12-17): the card is the
// readings' again as they play, with the reading heard, as the devotional takes it back in the other direction.
function retakeLockScreen(current: Session): void {
  const list = playlist;
  if (list === null || ownsLockScreen(list)) return;
  const queued = current.tracks[currentTrack];
  takeLockScreen(list, current, queued?.position ?? current.order[0] ?? 0);
}

// "Try again" on a part that could not be had: the same ask again.
export function retryReadings(): void {
  playReadings();
}

export function pauseReadings(): void {
  if (session === null) return;
  wantsPlaying = false;
  playRequested = false;
  const { status } = useReadingPlayerStore.getState();
  try {
    playlist?.pause();
  } catch {
    // Nothing to pause.
  }
  if (status === "playing" || status === "loading") patch({ status: "paused", isBuffering: false });
}

export function toggleReadings(): void {
  if (useReadingPlayerStore.getState().status === "playing") pauseReadings();
  else playReadings();
}

// Moves to a reading's first part: the one queued, or one fetched now and added. Everything queued after it leaves, so the
// sound goes on from there in the day's order.
async function jumpToReading(position: number): Promise<void> {
  const current = session;
  const list = playlist;
  if (current === null || list === null) return;
  const gen = generation;
  const move = ++moveSeq;
  // The reading's first part: part 1, or for a reading begun part-way the part it began at.
  const start = { position, part: audioOf(current, position).first };
  let index = current.tracks.findIndex((queued) => queued.position === position && queued.part === start.part);
  if (index === -1) {
    // Not here yet: the sound waits while the part is fetched. The pause is the app's own, so the report of it is not read as
    // something else pausing the voice (playRequested is set again when the part plays).
    playRequested = false;
    try {
      list.pause();
    } catch {
      // Nothing to pause.
    }
    patch({
      status: wantsPlaying ? "loading" : "paused",
      isBuffering: wantsPlaying,
      position,
      label: current.labels.get(position) ?? "",
      readingIndex: Math.max(0, current.order.indexOf(position)),
      part: start.part,
      parts: null,
      positionMs: 0,
      durationMs: null,
    });
    const outcome = await ensurePart(current, start);
    // A later move, or a stop, won: this one is over.
    if (gen !== generation || session !== current || playlist !== list || move !== moveSeq) return;
    if (!outcome.ok) {
      fail(outcome.code);
      return;
    }
    learn(current, start, outcome.answer);
    current.tracks.push(start);
    index = current.tracks.length - 1;
    try {
      list.add({ uri: outcome.uri });
    } catch {
      current.tracks.pop();
      fail("UNKNOWN");
      return;
    }
  }
  dry = false;
  if (index !== currentTrack) {
    skipTarget = index;
    try {
      list.skipTo(index);
    } catch {
      skipTarget = null;
    }
  } else {
    void list.seekTo(0).catch(() => undefined);
  }
  currentTrack = index;
  // What was queued after this part is not what follows it now: it leaves, and the queue fills again in order.
  for (let j = current.tracks.length - 1; j > index; j -= 1) {
    try {
      list.remove(j);
    } catch {
      // Already gone.
    }
    current.tracks.pop();
    current.finished.delete(j);
  }
  show(index);
  // The reading's start: for one begun part-way, what the parts before it take.
  patch({ positionMs: timeHeardMs(audioOf(current, position), start.part, 0) });
  if (wantsPlaying) {
    patch({ status: "playing", isBuffering: true });
    startSound();
  }
  requestFill();
}

// In a prayer: on to the next moment the screen shows, a silence too, or back to the last words spoken before this one.
function moveInPrayer(step: typeof nextMoment): void {
  const current = session;
  if (current === null || !isPrayer(current.input)) return;
  const to = step(current.input.moments, useReadingPlayerStore.getState().position ?? 0);
  if (to !== null) void jumpToReading(to);
}
export const nextInPrayer = (): void => moveInPrayer(nextMoment);
export const previousInPrayer = (): void => moveInPrayer(previousMoment);

export function nextReading(): void {
  const current = session;
  if (current === null) return;
  const index = current.order.indexOf(useReadingPlayerStore.getState().position ?? -1);
  const next = current.order[index + 1];
  if (next !== undefined) void jumpToReading(next);
}

export function previousReading(): void {
  const current = session;
  if (current === null) return;
  const index = current.order.indexOf(useReadingPlayerStore.getState().position ?? -1);
  const previous = current.order[index - 1];
  if (previous !== undefined) void jumpToReading(previous);
}

// Moves within the reading, among the parts on the phone: a moment past them lands at the end of the last one.
export function seekReadingTo(ms: number): void {
  const current = session;
  const list = playlist;
  if (current === null || list === null || !Number.isFinite(ms)) return;
  const queued = current.tracks[currentTrack];
  if (queued === undefined) return;
  const audio = audioOf(current, queued.position);
  const available = current.tracks.filter((item) => item.position === queued.position).length;
  const target = partAt(audio, Math.max(0, ms), available);
  const index = current.tracks.findIndex((item) => item.position === queued.position && item.part === target.part);
  if (index === -1) return;
  patch({ positionMs: timeHeardMs(audio, target.part, target.offsetMs) });
  if (index !== currentTrack) {
    skipTarget = index;
    try {
      list.skipTo(index);
    } catch {
      skipTarget = null;
      return;
    }
    currentTrack = index;
    show(index);
    if (wantsPlaying) startSound();
  }
  void list.seekTo(target.offsetMs / 1000).catch(() => undefined);
}

// Where the voice is, for whoever must tell the verse from the words (hooks/useListenCarry.ts): the reading, the part of it that
// plays, and how far the sound is into that part, from 0 to 1. Null when no reading is loaded, or the part's length is not known yet.
export function listenPoint(): { position: number; part: number; at: number } | null {
  const current = session;
  const list = playlist;
  if (current === null || list === null || isPrayer(current.input)) return null;
  const queued = current.tracks[currentTrack];
  if (queued === undefined) return null;
  try {
    const { currentTime, duration } = list.currentStatus;
    if (!(duration > 0)) return null;
    return { position: queued.position, part: queued.part, at: Math.min(1, Math.max(0, currentTime / duration)) };
  } catch {
    return null;
  }
}

// The translation the listen loaded reads in (the one its parts are looked for in), for whoever must tell whether a page's words are
// the voice's (hooks/useListenCarry.ts). Null when no reading is loaded.
export function listenTranslation(): BibleTranslation | null {
  return session === null || isPrayer(session.input) ? null : session.keptIn;
}

// One part of a listen brought to this phone ahead of the listen that begins with it (startReadings' `from`). Another translation's
// sound takes seconds to come, more the first time anyone asks for it: brought first, the voice heard reads on meanwhile, and the
// listen that begins then finds its part here. Nothing of the listen loaded is touched. True when the part is on the phone.
export async function bringPart(input: DayToPlay, translation: BibleTranslation, part: QueuedPart): Promise<boolean> {
  const outcome = await ensurePart({ input, asked: translation, keptIn: bibleTranslationToRead(translation) }, part);
  return outcome.ok;
}

// The speed, kept on the phone; the voice keeps its pitch.
export function setReadingRate(rate: PlaybackRate): void {
  useReadingPlayerStore.getState().setRate(rate);
  try {
    if (playlist !== null && session !== null && !isPrayer(session.input)) playlist.playbackRate = rate;
  } catch {
    // Applied at the next play.
  }
}

// Stops and lets go of everything but the files: another day, or sign-out.
export function stopReadings(): void {
  generation += 1;
  wantsPlaying = false;
  fetching.clear();
  release();
  session = null;
  patch({ ...READING_PLAYER_IDLE });
}

// Sign-out: the voice stops and every part on the phone goes. Never throws.
export async function clearReadingAudio(): Promise<void> {
  stopReadings();
  answers.clear();
  try {
    const dir = readingFolder();
    if (dir.exists) dir.delete();
  } catch {
    // Left for the next clean-up, or for the system's own cache clean-up.
  }
}

// ---- one sound at a time: the readings pause when another sound starts (only while they want to play, so a devotional's
// every report does not pause them again).

usePlayerStore.subscribe((state) => {
  if (state.status === "playing" && wantsPlaying) pauseReadings();
});
subscribeScholarListen(() => {
  if (wantsPlaying && getScholarListenState().phase !== "idle") pauseReadings();
});
subscribePreview(() => {
  if (wantsPlaying && isPreviewing()) pauseReadings();
});
subscribeSample(() => {
  if (wantsPlaying && isSamplePlaying()) pauseReadings();
});

// Back in the foreground: the lock screen, a headset or a call may have moved the playlist while JS was asleep, and no report
// is sent for what happened then.
AppState.addEventListener("change", (state) => {
  if (state !== "active" || playlist === null) return;
  try {
    onStatus(playlist.currentStatus);
  } catch {
    // Released.
  }
});

// ---- the bed under the voice: a sound mixed on the phone by services/ambientPlayer.ts, from the first word heard until the listen is
// paused, over or left. It stays through a prayer's silences and its verse, the wait for a part that is late and the change from one
// reading to the next. Under a guided prayer (prompt 58) it is the person's own ambient sound, Profile's. Under the Bible read aloud, a
// day's readings and a chapter (2026-12-29, the lead), it is the reader's music (store/readerStore.ts), at the level a new reflection has.

function tuneBed({ prayer, planId, status, isBuffering }: ReadingPlayerState): void {
  if ((prayer === null && planId === null) || status === "idle" || status === "done") {
    bedOn = false;
    bedSound = "off";
    setAmbientBed("reading", { sound: "off", volume: 0, on: false });
    return;
  }
  if (status === "playing" && !isBuffering) bedOn = true;
  else if (status !== "playing" && status !== "loading") bedOn = false;
  const { ambientSound, ambientVolume } = getKnownAmbient();
  const wanted = prayer !== null ? ambientSound : useReaderStore.getState().music;
  // None, chosen while the voice is silent, waits for the voice: until then the bed's player stays as it is. It keeps the iPhone's audio
  // session while a listen is paused: let go of then, the session would end, the lock screen's card would go and another app's sound
  // could start. Under the voice the playlist holds the session, so there it goes at once.
  bedSound = wanted === "off" && !bedOn ? bedSound : wanted;
  setAmbientBed("reading", { sound: bedSound, volume: prayer !== null ? ambientVolume : READING_MUSIC_VOLUME, on: bedOn });
}
useReadingPlayerStore.subscribe(tuneBed);
// A sound chosen in the reader's settings is the bed's at once.
useReaderStore.subscribe((now, before) => {
  if (now.music !== before.music) tuneBed(useReadingPlayerStore.getState());
});
// A stop or a start that reached the bed instead of the voice (a call, and its end) is the listen's, and so is a preview of a sound that
// wants the bed's player while the voice is heard: the voice pauses for it.
setAmbientRemoteHandler("reading", (command) => {
  if (command === "pause") pauseReadings();
  else playReadings();
});

// ---- the reader's settings (2026-12-29): a sound chosen there while nothing is read aloud is heard for a few seconds, as Profile's
// preview is, so nobody chooses among sounds they cannot hear. While a listen is loaded there is none: the bed itself follows the choice,
// under the voice at once, or when the voice is next heard.

// Bumped by every ask and by the settings' closing: a preview whose turn came after a later one is dropped.
let previewAsk = 0;

export function previewReadingMusic(sound: AmbientSound): void {
  previewAsk += 1;
  const ask = previewAsk;
  const { status } = useReadingPlayerStore.getState();
  if (status !== "idle" && status !== "done") return;
  if (sound === "off") {
    stopPreview();
    return;
  }
  // The playback mode first, as for every sound of the app's own, so the silent switch does not mute it.
  void setSessionMode("playback").then(() => {
    if (ask === previewAsk) previewAmbient(sound, READING_MUSIC_VOLUME);
  });
}

// The settings closed: what was heard of a preview ends.
export function stopReadingMusicPreview(): void {
  previewAsk += 1;
  stopPreview();
}
