import { AppState, type NativeEventSubscription } from "react-native";

import {
  SCHOLAR_TALK_CONNECT_TIMEOUT_MS,
  SCHOLAR_TALK_END_GRACE_MS,
  SCHOLAR_TALK_REFRESH_MS,
  SCHOLAR_VOICE_END_RETRIES_MS,
  TALK_HOLD_WORDS,
  TALK_RESUME_WORDS,
} from "@/constants/app";
import type { ScholarVoiceKey } from "@/constants/scholarVoices";
import { finishTalk, getConversation, startTalk } from "@/data/scholarRepository";
import { track } from "@/services/analytics";
import { holdAwake, quietBeforeTalk, restorePlaybackMode } from "@/services/talkAudio";
import { playTalkHum, prepareTalkHum, releaseTalkHum, type TalkSound } from "@/services/talkHum";
import type { HelpKind, ScholarTalkHum, ScholarUsage, ScholarVoiceLimits } from "@/types";
import { endsWithGoodbye, isHeavyConversation, newestHelpLine } from "@/utils/scholarRows";
import {
  createHumTiming,
  HUM_LEAD_MS,
  HUM_MUTE_MS,
  HUM_SPEAKING_LEVEL,
  type HumGate,
  type HumTiming,
  LINE_MUTE_MS,
} from "@/utils/talkHumTiming";

// A live talk with Scholar (step 39), as the app sees it: one talk at a time, its phase, who is speaking, its cap and why it
// ended. The Talk screen owns ElevenLabs' connection and hands this file its four controls (start, end, mute, a typed turn)
// and its events; nothing here imports ElevenLabs, so the Node checks run it. Every limit is the server's: the talk's own cap
// arrives with the start, and what is left of the month with the end.
//
// - Before a talk the app's own sound stops and the screen stays awake; after it the playback mode comes back.
// - A talk ends when the person ends it, at its cap (after Scholar finishes its sentence, or 20 seconds later), when GraceHush
//   goes to the background (the lock or the Home Screen; never for "inactive", which Control Center makes), and when the
//   connection drops. Its end is told to the server at once, and tried twice more if that fails.
// - After each of Scholar's answers the conversation is read again from the server: a talk that turns heavy keeps no countdown,
//   is never cut, and is never counted or tracked.
// - The hum (2026-11-26): with the server's switch on, Scholar makes a wordless "mm" in the person's pauses (talkHum.ts plays it,
//   utils/talkHumTiming.ts times it), with the microphone off around it. Never in a heavy talk, never before the switch's turn,
//   and never in a turn until the server's answer to every turn the person has finished has been read back and none is heavy:
//   the phone hears the person's words only when a turn ends, so it waits for the server's screening instead of judging them.
//   Since 2026-11-27 (the owner's request) two pauses in a row never sound alike: a talk's first sound is the "mm", and after it
//   a spoken line (“I’m here.”, “I’m here with you.”) and the "mm" take turns. A line only says Scholar is there, and has the
//   hum's whole guard.
// - The goodbye (scholar-v5, 2026-11-26): when the person says they are finished for now, Scholar's answer is a goodbye (the
//   server marks it, and never in a heavy conversation), and the talk ends by itself once the read-back after that answer has
//   found the mark: about two seconds after Scholar's last word. Not when the person has spoken again since, or put the talk on
//   hold. In a heavy talk Scholar never ends anything: the person does.
// - Nothing of a talk is kept on the phone, and nothing is logged.

export type TalkPhase = "idle" | "starting" | "connecting" | "live" | "ending" | "ended" | "failed";
export type TalkMode = "listening" | "thinking" | "speaking";
export type TalkEndedBy = "person" | "cap" | "left_app" | "dropped" | "goodbye";

// The last talk that ended, for the Conversation screen: which conversation it was started from (`requestedId`), the one its
// turns were saved in (the server's), and what is left of the month once the server has said so. `seq` changes at each change.
export type LastTalk = { requestedId: string; conversationId: string; limits: ScholarVoiceLimits | null; seq: number };

export type TalkState = {
  phase: TalkPhase;
  mode: TalkMode;
  muted: boolean;
  // On hold (2026-11-15): the microphone is muted and Scholar was told to wait; Resume brings it back with a recap.
  held: boolean;
  conversationId: string | null;
  talkId: string | null;
  voice: ScholarVoiceKey | null;
  heavy: boolean;
  // The server's word for this talk's hum (2026-11-26): "off" in a heavy talk and when the server sent none.
  hum: ScholarTalkHum;
  help: HelpKind | null;
  // The talk's own countdown in seconds, or null when it has none (a heavy conversation).
  secondsLeft: number | null;
  capReached: boolean;
  endedBy: TalkEndedBy | null;
  // Why the talk could not start: the server's code (or the repository's) and a 402's numbers, or NEVER_BEGAN, a connection that
  // never came or that went before Scholar was heard.
  failure: { code: string; usage: ScholarUsage | null } | null;
  last: LastTalk | null;
};

// What the Talk screen gives this file: ElevenLabs' session, behind four calls. `sendText` is a typed turn, which the server
// reads like a spoken one (Hold and Resume).
export type TalkControls = {
  start: (conversationToken: string, session: string) => void | Promise<void>;
  end: () => void | Promise<void>;
  setMuted: (muted: boolean) => void;
  sendText: (text: string) => void | Promise<void>;
};

// What the Talk screen tells this file. `user_spoke` is a finished transcript of the person's words (never read here).
export type TalkEvent =
  | { type: "connected" }
  | { type: "disconnected" }
  | { type: "mode"; mode: "speaking" | "listening" }
  | { type: "user_spoke" }
  | { type: "error" };

const IDLE: TalkState = {
  phase: "idle",
  mode: "listening",
  muted: false,
  held: false,
  conversationId: null,
  talkId: null,
  voice: null,
  heavy: false,
  hum: "off",
  help: null,
  secondsLeft: null,
  capReached: false,
  endedBy: null,
  failure: null,
  last: null,
};

let state: TalkState = IDLE;
// Raised by every start and every end, so an answer that arrives for an older talk changes nothing.
let generation = 0;
let controls: TalkControls | null = null;
let pending: { token: string; session: string } | null = null;
let requestedId: string | null = null;
let startedAt: number | null = null;
let talkSeconds: number | null = null;
let monthLimits: ScholarVoiceLimits | null = null;
let seq = 0;
let countdown: ReturnType<typeof setInterval> | null = null;
let graceTimer: ReturnType<typeof setTimeout> | null = null;
let connectTimer: ReturnType<typeof setTimeout> | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let goodbyeTimer: ReturnType<typeof setTimeout> | null = null;
let appState: NativeEventSubscription | null = null;
let closing: Promise<void> = Promise.resolve();
// The hum's count of the talk (2026-11-26): the person's finished turns, Scholar's finished answers, how many turns were finished
// when the last answer ended, and the last answer the server's read-back found clear. The timing of this talk's hums, and whether
// the microphone is off for one.
let turnsEnded = 0;
let answersEnded = 0;
let turnsAtAnswer = 0;
let clearedAnswer = 0;
let humTiming: HumTiming | null = null;
let humming = false;
let humTimer: ReturnType<typeof setTimeout> | null = null;
// How many sounds this talk's pauses have had: the first is the "mm", then a line and the "mm" in turn.
let soundsPlayed = 0;
// Whether Scholar has been heard in this talk. Its greeting is the first thing said, so a talk without it never began.
let scholarHeard = false;
// The goodbye (scholar-v5): when Scholar's last answer ended, and when the person's microphone last heard a voice. A voice heard
// this long or more after the answer's end may be the person speaking again (before that it can be the room settling).
let answerEndedAt = 0;
let lastLoudAt = 0;
const GOODBYE_SETTLE_MS = 400;
// After such a voice the talk waits this long from the last one before it ends (2026-11-27). On the phone that day a sound in the
// room (levels 0.40 to 0.75, no words ElevenLabs heard) kept two of five talks open for good. The phone cannot tell a cough from a
// word, and a turn of the person's reaches it only with Scholar's first sound: ElevenLabs' wait for the end of the turn (about
// 1.2 s) and the server's holding line at most 7 s after the request (_shared/voice/constants.ts voiceTiming.holdMs). So a voice
// only delays the end, and the talk stays whenever the person finishes a turn or Scholar begins to speak in that time.
const GOODBYE_AFTER_SOUND_MS = 9_000;
const listeners = new Set<() => void>();

function set(patch: Partial<TalkState>) {
  state = { ...state, ...patch };
  for (const listener of [...listeners]) listener();
}

export function getTalkState(): TalkState {
  return state;
}

export function subscribeTalk(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function active(phase: TalkPhase = state.phase): boolean {
  return phase === "starting" || phase === "connecting" || phase === "live";
}

function stopCountdown() {
  if (countdown !== null) clearInterval(countdown);
  countdown = null;
  if (graceTimer !== null) clearTimeout(graceTimer);
  graceTimer = null;
}

function clearTimers() {
  stopCountdown();
  if (connectTimer !== null) clearTimeout(connectTimer);
  connectTimer = null;
  if (refreshTimer !== null) clearTimeout(refreshTimer);
  refreshTimer = null;
  if (goodbyeTimer !== null) clearTimeout(goodbyeTimer);
  goodbyeTimer = null;
  if (humTimer !== null) clearTimeout(humTimer);
  humTimer = null;
  humming = false;
}

// A new talk's hum starts from nothing: no turn, no answer, nothing read back.
function resetHumCount() {
  turnsEnded = 0;
  answersEnded = 0;
  turnsAtAnswer = 0;
  clearedAnswer = 0;
  humTiming = null;
  soundsPlayed = 0;
  answerEndedAt = 0;
  lastLoudAt = 0;
}

function humOf(value: unknown): ScholarTalkHum {
  return value === "second_turn" || value === "first_turn" ? value : "off";
}

function watchAppState() {
  appState?.remove();
  // The lock and the Home Screen send "background"; Control Center and a system sheet send only "inactive", which never ends a
  // talk (decision 36).
  appState = AppState.addEventListener("change", (next) => {
    if (next === "background") void finish("left_app");
  });
}

// The phone's side of a talk that is over, or never started: the screen may sleep again, and the app's playback mode comes back.
async function releaseLocal() {
  appState?.remove();
  appState = null;
  holdAwake(false);
  await restorePlaybackMode();
}

function lengthBucket(seconds: number): "under_1" | "1_to_5" | "over_5" {
  if (seconds < 60) return "under_1";
  return seconds <= 300 ? "1_to_5" : "over_5";
}

// Starts a talk in a conversation, as the Talk screen opens. One talk at a time: a second call while one is on does nothing.
// `heavy` and `help` are what the Conversation screen already knows; the server's answer and each refresh can only add to them.
export async function beginTalk(input: {
  conversationId: string;
  entryId: string | null;
  heavy?: boolean;
  help?: HelpKind | null;
}): Promise<void> {
  if (active() || state.phase === "ending") return;
  const gen = ++generation;
  clearTimers();
  resetHumCount();
  scholarHeard = false;
  pending = null;
  startedAt = null;
  talkSeconds = null;
  monthLimits = null;
  requestedId = input.conversationId;
  set({
    ...IDLE,
    last: state.last,
    phase: "starting",
    conversationId: input.conversationId,
    heavy: input.heavy === true,
    help: input.help ?? null,
  });
  quietBeforeTalk();
  holdAwake(true);
  watchAppState();
  const result = await startTalk({ conversationId: input.conversationId, entryId: input.entryId });
  if (gen !== generation) {
    // Ended while it was starting: the talk the server opened is closed at once.
    if (result.ok) closing = closeOnServer(result.data.talkId, null);
    return;
  }
  if (!result.ok) {
    await releaseLocal();
    if (gen !== generation) return;
    set({ phase: "failed", failure: { code: result.code, usage: result.usage } });
    return;
  }
  const start = result.data;
  const heavy = state.heavy || start.heavy;
  talkSeconds = heavy ? null : start.limits.talkSeconds;
  monthLimits = start.limits;
  pending = { token: start.conversationToken, session: start.session };
  set({
    phase: "connecting",
    talkId: start.talkId,
    conversationId: start.conversationId,
    voice: start.voice,
    heavy,
    hum: heavy ? "off" : humOf(start.hum),
    secondsLeft: talkSeconds,
  });
  connectTimer = setTimeout(() => {
    connectTimer = null;
    if (gen === generation && state.phase === "connecting") void finish("dropped");
  }, SCHOLAR_TALK_CONNECT_TIMEOUT_MS);
  // A heavy conversation's help line is pinned from the start: it is read from the conversation's answers.
  if (heavy) void refresh(gen);
  await launch(gen);
}

// Hands the token and the session to ElevenLabs once both the start's answer and the screen's controls are here.
async function launch(gen: number) {
  if (controls === null || pending === null || state.phase !== "connecting" || gen !== generation) return;
  const { token, session } = pending;
  pending = null;
  try {
    await controls.start(token, session);
  } catch {
    if (gen === generation) void finish("dropped");
  }
}

// The Talk screen's controls, while it is mounted. The returned function takes them back.
export function attachTalkControls(next: TalkControls): () => void {
  controls = next;
  void launch(generation);
  return () => {
    if (controls === next) controls = null;
  };
}

export function talkEvent(event: TalkEvent): void {
  switch (event.type) {
    case "connected":
      if (state.phase !== "connecting") return;
      if (connectTimer !== null) clearTimeout(connectTimer);
      connectTimer = null;
      startedAt = Date.now();
      set({ phase: "live", mode: "listening" });
      startCountdown();
      if (!state.heavy && state.voice !== null) track("scholar_talk_started", { voice: state.voice });
      // The hum's takes are ready before the person first speaks. A phone that cannot play one in a talk (an iPhone build
      // without the mixer) has no timing, so its microphone is never switched off for a hum nobody would hear.
      if (state.hum !== "off" && !state.heavy && state.voice !== null && prepareTalkHum(state.voice)) {
        humTiming = createHumTiming();
      }
      return;
    case "mode":
      if (event.mode === "speaking") scholarHeard = true;
      if (state.phase !== "live") return;
      if (event.mode === "speaking") {
        set({ mode: "speaking" });
        return;
      }
      if (state.mode === "speaking") {
        // Scholar finished speaking: an answer was saved. The conversation is read again, and a talk at its cap ends now. Until
        // that read-back finds it clear, no hum.
        answersEnded += 1;
        turnsAtAnswer = turnsEnded;
        answerEndedAt = Date.now();
        set({ mode: "listening" });
        scheduleRefresh();
        if (state.capReached) void finish("cap");
        return;
      }
      if (state.mode !== "thinking") set({ mode: "listening" });
      return;
    case "user_spoke":
      // A finished turn of the person's: no hum until the server's answer to it has been read back clear.
      if (state.phase === "live") turnsEnded += 1;
      if (state.phase === "live" && state.mode === "listening") set({ mode: "thinking" });
      return;
    case "disconnected":
    case "error":
      if (state.phase === "connecting" || state.phase === "live") {
        void finish(state.capReached ? "cap" : "dropped", event.type === "disconnected");
      }
      return;
  }
}

function startCountdown() {
  stopCountdown();
  if (talkSeconds === null || state.heavy) return;
  tick();
  countdown = setInterval(tick, 1_000);
}

function tick() {
  if (startedAt === null || talkSeconds === null || state.phase !== "live") return;
  const left = Math.max(0, talkSeconds - Math.floor((Date.now() - startedAt) / 1_000));
  if (left !== state.secondsLeft) set({ secondsLeft: left });
  if (left > 0 || state.capReached) return;
  stopCountdown();
  set({ capReached: true });
  // At the cap Scholar finishes its sentence first, for 20 seconds at most.
  if (state.mode !== "speaking") {
    void finish("cap");
    return;
  }
  const gen = generation;
  graceTimer = setTimeout(() => {
    graceTimer = null;
    if (gen === generation) void finish("cap");
  }, SCHOLAR_TALK_END_GRACE_MS);
}

function scheduleRefresh() {
  if (refreshTimer !== null) clearTimeout(refreshTimer);
  const gen = generation;
  // The answer this read-back speaks for: a later answer needs a read-back of its own.
  const answer = answersEnded;
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    void refresh(gen, answer);
  }, SCHOLAR_TALK_REFRESH_MS);
}

// The conversation as the server now has it: a talk that turned heavy keeps no countdown and is never cut, and the help line on
// the screen follows the newest answer that carries one. A read-back after an answer that finds nothing heavy (or no
// conversation yet: the first turn makes it) is the hum's all-clear for that answer; one that fails clears nothing.
async function refresh(gen: number, answer: number | null = null) {
  const id = state.conversationId;
  if (id === null) return;
  const result = await getConversation(id);
  if (gen !== generation || !result.ok) return;
  const heavy =
    result.data.conversation !== null && isHeavyConversation(result.data.conversation, result.data.messages);
  if (!heavy) {
    if (answer === null || answer !== answersEnded) return;
    clearedAnswer = answer;
    if (endsWithGoodbye(result.data.messages)) closeAfterGoodbye(gen, answer);
    return;
  }
  if (!state.heavy) {
    stopCountdown();
    talkSeconds = null;
  }
  set({ heavy: true, help: newestHelpLine(result.data.messages, state.help), secondsLeft: null, capReached: false });
}

// The goodbye: Scholar's newest answer let the person go. In a quiet room the talk ends at that answer's read-back. After a voice
// on the microphone it ends GOODBYE_AFTER_SOUND_MS after the last one, and is asked again whenever that time comes: never once
// the person has finished another turn (their turn puts the talk in "thinking" until Scholar's answer, a later one, ends) or
// Scholar has spoken again, never on hold, and never a talk this phone already holds as heavy, whatever the rows say: that one is
// the person's to end.
function closeAfterGoodbye(gen: number, answer: number) {
  if (goodbyeTimer !== null) clearTimeout(goodbyeTimer);
  goodbyeTimer = null;
  if (
    gen !== generation || answer !== answersEnded || state.phase !== "live" || state.heavy || state.mode !== "listening" ||
    state.held
  ) {
    return;
  }
  const due = lastLoudAt > answerEndedAt + GOODBYE_SETTLE_MS ? lastLoudAt + GOODBYE_AFTER_SOUND_MS : 0;
  const wait = due - Date.now();
  if (wait <= 0) {
    void finish("goodbye");
    return;
  }
  goodbyeTimer = setTimeout(() => closeAfterGoodbye(gen, answer), wait);
}

// Ends the talk for the given reason. `closed` says ElevenLabs' connection is already gone.
async function finish(reason: TalkEndedBy, closed = false): Promise<void> {
  const phase = state.phase;
  if (!active(phase)) return;
  ++generation;
  clearTimers();
  const { talkId, heavy, voice, conversationId } = state;
  const seconds = startedAt === null ? 0 : (Date.now() - startedAt) / 1_000;
  // A connection that never came, or went before Scholar was heard, interrupted nothing (2027-01-02): the page says the talk could not
  // start and offers another try, as for a start the server refused. A heavy talk keeps the page the readers approved.
  const neverBegan = reason === "dropped" && !scholarHeard && !heavy;
  startedAt = null;
  pending = null;
  set({ phase: "ending", endedBy: neverBegan ? null : reason, mode: "listening", muted: false, held: false });
  if (!closed && phase !== "starting" && controls !== null) {
    try {
      await controls.end();
    } catch {
      // The connection is closing anyway.
    }
  }
  await releaseLocal();
  // The hum's takes go only now, when the talk's audio session has been released: letting go of them switches the session off.
  if (humTiming !== null) {
    releaseTalkHum();
    humTiming = null;
  }
  // Nothing about a heavy talk is tracked, nor a talk that never went live.
  if (phase === "live" && !heavy && voice !== null) {
    track("scholar_talk_ended", { length: lengthBucket(seconds), ended_by: reason });
  }
  seq += 1;
  const last: LastTalk | null =
    requestedId === null || conversationId === null
      ? null
      : { requestedId, conversationId, limits: heavy ? null : monthLimits, seq };
  set(neverBegan ? { phase: "failed", failure: { code: "NEVER_BEGAN", usage: null }, last } : { phase: "ended", last });
  if (talkId !== null) closing = closeOnServer(talkId, last);
}

// Tells the server the talk is over: at once, then twice more if that fails. The account's next start closes it anyway.
async function closeOnServer(talkId: string, last: LastTalk | null): Promise<void> {
  for (let attempt = 0; attempt <= SCHOLAR_VOICE_END_RETRIES_MS.length; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, SCHOLAR_VOICE_END_RETRIES_MS[attempt - 1]));
    const result = await finishTalk(talkId);
    if (result.ok) {
      // Shown only while this is still the last talk, and never for a heavy one (nothing of it is counted).
      if (last !== null && state.last?.seq === last.seq && last.limits !== null) {
        seq += 1;
        set({ last: { ...last, limits: result.limits, seq } });
      }
      return;
    }
    if (result.code === "NOT_FOUND" || result.code === "INVALID_REQUEST" || result.code === "UNAUTHORIZED") return;
  }
}

// The person ends the talk (End, Close, the back key, leaving the screen). Also the cap's and the tests' way in.
export function endTalk(reason: TalkEndedBy = "person"): Promise<void> {
  return finish(reason);
}

export function setTalkMuted(muted: boolean): void {
  if (state.phase !== "live" || controls === null || state.held) return;
  controls.setMuted(muted);
  set({ muted });
}

// Hold (2026-11-15): the microphone is muted and Scholar hears the server's stop word as a typed turn, so it stops and says its
// stop line (scholar-voice-llm: no model call, nothing saved). Resume: the microphone is back and the go-on words bring the
// recap. Only while the talk is live; the talk's clock keeps running, because the time is the server's. A typed turn that
// cannot be sent changes nothing: the person can speak instead.
export function setTalkHeld(held: boolean): void {
  if (state.phase !== "live" || controls === null || state.held === held) return;
  controls.setMuted(held);
  set({ held, muted: held });
  try {
    void Promise.resolve(controls.sendText(held ? TALK_HOLD_WORDS : TALK_RESUME_WORDS)).catch(() => undefined);
  } catch {
    // The talk goes on.
  }
}

// Whether a hum may come now (2026-11-26). Allowed only in a live talk that is not heavy, with the server's switch on, from the
// switch's turn ("second_turn": after the person has finished a turn), and only while the server's answer to every turn the
// person has finished has been read back clear: a turn they finish closes the hum until its answer has been read back.
export function humGate(): HumGate {
  const cleared = clearedAnswer === answersEnded && turnsAtAnswer === turnsEnded;
  const fromTurn = state.hum === "first_turn" || (state.hum === "second_turn" && turnsEnded >= 1);
  return {
    allowed: state.phase === "live" && !state.heavy && state.hum !== "off" && fromTurn && cleared,
    listening: state.mode === "listening",
    micOpen: !state.muted && !state.held && !humming,
    turn: turnsEnded + answersEnded,
  };
}

// The microphone off for a hum, so Scholar never hears its own "mm", and back on after `ms`: unless the person muted it, held the
// talk, or the talk ended meanwhile. False when it is not the moment (the talk is not live, or the microphone is already off).
export function muteForHum(ms: number = HUM_MUTE_MS): boolean {
  if (state.phase !== "live" || controls === null || state.muted || state.held || humming) return false;
  humming = true;
  controls.setMuted(true);
  const gen = generation;
  humTimer = setTimeout(() => {
    humTimer = null;
    humming = false;
    if (gen !== generation || state.phase !== "live" || controls === null || state.muted || state.held) return;
    controls.setMuted(false);
  }, ms);
  return true;
}

// One report of the person's microphone level (the Talk screen hands on what the voice orb hears): when a voice was last heard
// (the goodbye asks), and a sound when the timing says so and the microphone could be switched off for it: the "mm" first,
// then a spoken line and the "mm" in turn.
export function talkMicLevel(level: number, at: number = Date.now()): void {
  if (Number.isFinite(level) && level >= HUM_SPEAKING_LEVEL) lastLoudAt = at;
  if (humTiming === null || !humTiming.report(at, level, humGate())) return;
  const sound: TalkSound = soundsPlayed % 2 === 1 ? "line" : "hum";
  if (!muteForHum(sound === "line" ? LINE_MUTE_MS : HUM_MUTE_MS)) return;
  soundsPlayed += 1;
  const gen = generation;
  setTimeout(() => {
    if (gen === generation && humming) void playTalkHum(sound);
  }, HUM_LEAD_MS);
}

// The Talk screen has gone: an ended or failed talk goes back to idle, and the last talk stays for the Conversation screen.
export function resetTalk(): void {
  if (state.phase === "ended" || state.phase === "failed") set({ ...IDLE, last: state.last });
}

// Sign-out and account deletion: a talk on its way ends first, and nothing of it is kept. Its end is told to the server while
// the session still works; sign-out does not wait for the retries.
export async function endLiveTalk(): Promise<void> {
  await finish("person");
  ++generation;
  clearTimers();
  requestedId = null;
  monthLimits = null;
  set(IDLE);
}

// For the checks: the end the server is being told about.
export function talkClosing(): Promise<void> {
  return closing;
}
