import { createAudioPlayer, type AudioPlayer, type AudioStatus } from "expo-audio";
import { AppState } from "react-native";

import { sampleDevotional } from "@/constants/sounds";
import { setSessionMode } from "@/services/audioSession";
import { getScholarListenState, subscribeScholarListen } from "@/services/scholarPlayer";
import { usePlayerStore } from "@/store/playerStore";

// The Welcome step's 20-second sample (2026-11-01, round 8): a bundled excerpt of a devotional the app's own voice read for
// a made-up prayer, so a person hears what they will get before they sign in. Since step 39 it also plays the eight voice
// previews of Scholar's live talk (each voice saying the opening line), one at a time: a new sound stops the one playing.
// One shot: it plays to its end or is stopped, and the player is then let go of, so it holds no file and no media session.
// It never touches the lock screen or the ambient bed, and it stops when the app leaves the foreground.
//
// Since prompt 51 it also plays a file on the phone, known by a key: the verse of the day read aloud (services/verseAudio.ts),
// which can be paused part-way. And a sample stops when a devotional starts to play or Scholar's Listen starts: two voices never
// speak at once (the readings and a live talk stop it themselves). Since prompt 59 a file can say what to do when it was heard to its own
// end (`onEnd`): never when it is stopped, paused, cut by another sound or fails.

export type SampleFile = { key: string; uri: string; onEnd?: () => void };
// How a sample is known: a bundled sound's require() number, or a file's key.
type SampleId = number | string;

let player: AudioPlayer | null = null;
let subscription: { remove: () => void } | null = null;
let playing = false;
// What is playing, or null.
let current: SampleId | null = null;
// What was paused part-way, or null: its player is kept, so playing it again goes on from there.
let paused: SampleId | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of [...listeners]) listener();
}

function setPlaying(next: boolean, sound: SampleId | null) {
  if (playing === next && current === sound) return;
  playing = next;
  current = sound;
  notify();
}

// Lets go of the player. Never throws.
function release() {
  const old = player;
  const oldSubscription = subscription;
  player = null;
  subscription = null;
  paused = null;
  try {
    oldSubscription?.remove();
  } catch {
    // Already removed.
  }
  if (old === null) return;
  try {
    old.pause();
  } catch {
    // Nothing to pause.
  }
  try {
    old.release();
  } catch {
    // Already released.
  }
}

function onStatus(status: AudioStatus, onEnd: (() => void) | undefined) {
  if (!status.error && !status.didJustFinish) return;
  stopSample();
  if (!status.error) onEnd?.();
}

export function isSamplePlaying(): boolean {
  return playing;
}

// Which sample is playing, or null: the voice rows read it to show which Preview is on, and the verse of the day's card to show
// Pause.
export function getPlayingSample(): SampleId | null {
  return playing ? current : null;
}

export function subscribeSample(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Plays a bundled sound (the Welcome's sample unless another is given) or a file, from its start, or from where it was paused. A
// second call for the sound that is playing does nothing; a call for another sound stops the first. stopSample() ends it early.
export async function playSample(sound: number | SampleFile = sampleDevotional): Promise<void> {
  const id = typeof sound === "number" ? sound : sound.key;
  if (playing && current === id) return;
  const kept = paused === id ? player : null;
  if (kept === null) release();
  paused = null;
  setPlaying(true, id);
  // The playback mode, so the silent switch does not mute it, as for a devotional; a mode that cannot be set is not fatal.
  await setSessionMode("playback");
  // Stopped, or replaced by another sound, while the mode was being set.
  if (!playing || current !== id) return;
  try {
    if (kept !== null && kept === player) {
      kept.play();
      return;
    }
    release();
    const created = createAudioPlayer(typeof sound === "number" ? sound : { uri: sound.uri }, {
      // The sample never holds the session on its own: when it ends, the sound goes back to the other apps.
      keepAudioSessionActive: false,
    });
    player = created;
    subscription = created.addListener("playbackStatusUpdate", (status) => {
      if (player === created) onStatus(status, typeof sound === "number" ? undefined : sound.onEnd);
    });
    created.play();
  } catch {
    // Only that it failed: a native error can carry more than that.
    if (__DEV__) console.warn("[sample] the sample could not be played");
    stopSample();
  }
}

// Pauses what is playing, to go on from there when it is played again. A sound still being opened is stopped.
export function pauseSample(): void {
  if (!playing) return;
  if (player === null) return stopSample();
  try {
    player.pause();
  } catch {
    return stopSample();
  }
  paused = current;
  setPlaying(false, null);
}

export function stopSample(): void {
  release();
  setPlaying(false, null);
}

// Another voice starts: the sample gives way. Only the start counts, so a preview heard beside a devotional that was already
// playing is not cut by the devotional's next report.
usePlayerStore.subscribe((state, before) => {
  if (state.status === "playing" && before.status !== "playing") stopSample();
});
subscribeScholarListen(() => {
  if (getScholarListenState().phase === "preparing") stopSample();
});

// Away from the foreground the sample stops: it belongs to a screen, not to the lock screen.
AppState.addEventListener("change", (state) => {
  if (state !== "active") stopSample();
});
