import { requireOptionalNativeModule } from "expo";
import { Asset } from "expo-asset";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { Platform } from "react-native";

import type { ScholarVoiceKey } from "@/constants/scholarVoices";
import { scholarHums, scholarLines } from "@/constants/sounds";

// Scholar's wordless "mm" in a live talk (2026-11-26): the three takes of the talk's voice, loaded when the talk goes live with the
// hum on, played one at a time, and let go of only after the talk has ended. The talk service decides when (scholarTalk.ts with
// utils/talkHumTiming.ts) and mutes the microphone around each take.
//
// On an iPhone the takes are mixed into the call's own playout by the app's native mixer (modules/talk-hum), the channel Scholar's
// voice comes through. While a call runs, an iPhone turns every other sound the app plays down by 20 dB and more whenever a voice
// was heard a moment ago, so a take from an ordinary player is never heard in the pause it is made for (measured on the phone,
// 2026-11-26: no setting of the call lifts it). A build without the mixer has no hum: prepareTalkHum answers false, and the talk
// service then makes no timing and never switches the microphone off for one.
//
// Elsewhere the takes are expo-audio players. The talk's audio session is LiveKit's (voiceSession.ts). So this file never sets a
// session mode: audioSession.ts's modes would switch the talk's microphone off. And its players keep the session on when a take
// ends: without that, expo-audio switches the session off 100 ms after each take, in the middle of the talk. Letting go of them
// makes expo-audio switch it off once, which is why that happens only after the talk, when its own release has already done so.
// Nothing here is logged but a development line.
//
// Since 2026-11-27 a talk's pauses have two kinds of sound: the wordless "mm" (three takes) and a spoken line that only says
// Scholar is there (two: “I’m here.” and “I’m here with you.”). They are loaded together, the hums first, so a take's place
// says what it is; the talk service says which kind comes (the "mm" first, then the two kinds in turn).

// A take's volume against its file (each hum is levelled to -18 dBFS, each line sits 4 dB under the voice's own level); tuned
// on the phone.
export const HUM_VOLUME = 1;

export type TalkSound = "hum" | "line";

type Mixer = {
  // Loads the takes from files on the phone and joins the call's playout; resolves with how many it loaded.
  prepare: (uris: string[]) => Promise<number>;
  // Starts one take from its beginning; false when there is no such take or the call's playout has not run yet.
  play: (take: number, gain: number) => boolean;
  release: () => void;
};
const mixer = Platform.OS === "ios" ? requireOptionalNativeModule<Mixer>("TalkHumMixer") : null;

let players: AudioPlayer[] = [];
// How many hums and lines are ready (the hums are takes 0 to hums - 1, the lines follow), and which load they belong to: a load
// that finishes after its talk was let go of is dropped.
let hums = 0;
let lines = 0;
let load = 0;
let loadedVoice: ScholarVoiceKey | null = null;
let lastTake = -1;
let lastLine = -1;

async function loadMixer(voice: ScholarVoiceKey, mine: number): Promise<void> {
  if (mixer === null) return;
  try {
    const sources = [...scholarHums[voice], ...scholarLines[voice]];
    const assets = await Promise.all(sources.map((sound) => Asset.fromModule(sound).downloadAsync()));
    const uris = assets.map((asset) => asset.localUri).filter((uri): uri is string => typeof uri === "string");
    if (mine !== load) return;
    // Every take or none: a take's place in the list says whether it is a hum or a line.
    if (uris.length !== sources.length) return;
    const count = await mixer.prepare(uris);
    if (mine !== load) {
      // Let go of meanwhile, and no later talk has asked for its own takes: the mixer leaves the playout again.
      if (loadedVoice === null) mixer.release();
      return;
    }
    // A take the mixer could not read would move the others' places: then this talk has no sound at all.
    if (count !== sources.length) {
      mixer.release();
      return;
    }
    hums = scholarHums[voice].length;
    lines = scholarLines[voice].length;
  } catch {
    if (__DEV__) console.warn("[hum] the takes could not be loaded");
  }
}

// Loads the voice's three hums and two lines, once per talk. False when this phone has no way to play one in a talk.
export function prepareTalkHum(voice: ScholarVoiceKey): boolean {
  if (Platform.OS === "ios") {
    if (mixer === null) return false;
    if (loadedVoice === voice) return true;
    releaseTalkHum();
    loadedVoice = voice;
    void loadMixer(voice, load);
    return true;
  }
  if (loadedVoice === voice && players.length > 0) return true;
  releaseTalkHum();
  try {
    players = [...scholarHums[voice], ...scholarLines[voice]].map((sound) => {
      const player = createAudioPlayer(sound, { keepAudioSessionActive: true });
      player.volume = HUM_VOLUME;
      return player;
    });
    hums = scholarHums[voice].length;
    lines = scholarLines[voice].length;
    loadedVoice = voice;
    return true;
  } catch {
    if (__DEV__) console.warn("[hum] the takes could not be loaded");
    releaseTalkHum();
    return false;
  }
}

// Plays one sound from its start: a hum, never the same take twice in a row, or a line, the two in turn. False when there is
// nothing to play.
export async function playTalkHum(sound: TalkSound = "hum"): Promise<boolean> {
  if (hums === 0) return false;
  let take: number;
  if (sound === "line" && lines > 0) {
    lastLine = (lastLine + 1) % lines;
    take = hums + lastLine;
  } else {
    take = Math.floor(Math.random() * hums);
    if (hums > 1 && take === lastTake) take = (take + 1) % hums;
    lastTake = take;
  }
  try {
    if (mixer !== null) return mixer.play(take, HUM_VOLUME);
    const player = players[take];
    await player.seekTo(0);
    player.play();
    return true;
  } catch {
    if (__DEV__) console.warn("[hum] a take could not be played");
    return false;
  }
}

// Lets go of the takes, after the talk has ended. Never throws.
export function releaseTalkHum(): void {
  const old = players;
  players = [];
  load += 1;
  loadedVoice = null;
  lastTake = -1;
  lastLine = -1;
  if (mixer !== null && hums > 0) {
    try {
      mixer.release();
    } catch {
      // Already let go of.
    }
  }
  hums = 0;
  lines = 0;
  for (const player of old) {
    try {
      player.pause();
    } catch {
      // Nothing to pause.
    }
    try {
      player.release();
    } catch {
      // Already let go of.
    }
  }
}
