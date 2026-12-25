import { Asset } from "expo-asset";
import type { AudioLockScreenOptions, AudioMetadata, AudioPlayer } from "expo-audio";

import { SKIP_MS } from "@/constants/app";
import { playerSceneSquares, readingLockScreenPicture } from "@/constants/images";
import { getPlayerSceneForHour } from "@/data/selectors";
import type { PlaybackTrack } from "@/types";

// What the lock screen, Control Center, CarPlay, a headset and the Android notification show and can do while a devotional
// is loaded (step 26) or a day's readings play (prompt 46). Only the title and the second line ever go on it: never the
// words, the emotion or the date. Nothing here throws or logs: a lock screen that cannot be set up leaves the sound playable
// in the app.
type LockScreenTrack = Pick<PlaybackTrack, "title" | "subtitle" | "scenes">;

// Whatever can hold the lock screen: expo-audio's player (the devotional) or its playlist (the readings). Only one is active
// at a time, and the system shows the one that asked last; `owner` remembers which, so a devotional that plays again after
// the readings took the card can take it back (store/playerStore.ts), and the readings can tell when the card is theirs.
export type LockScreenHost = Pick<AudioPlayer, "setActiveForLockScreen" | "updateLockScreenMetadata" | "clearLockScreenControls">;

// The two skip buttons jump as far as the buttons in the app. Android draws a numbered icon for 5, 10, 15 and 30 seconds.
const OPTIONS: AudioLockScreenOptions = {
  showSeekForward: true,
  showSeekBackward: true,
  seekForwardIntervalSeconds: SKIP_MS / 1000,
  seekBackwardIntervalSeconds: SKIP_MS / 1000,
};

let owner: LockScreenHost | null = null;

// The artwork is a file address: expo-audio hands it to the system, which loads it itself. It is the painted scene that
// interprets the reflection best (the first of the track's scenes, the one Now Playing opens on; since 2026-11-20, the
// scene of the hour before that), in its square crop, and it stays for that devotional: only the card in the app drifts. Each scene's bundled picture is turned into a local file once (in
// development Metro serves it, in a build it is already on the phone) and kept for the next devotional that shows it. A
// failure is not kept, so the next devotional tries again. The readings' picture, the reading plans' hero in its square crop,
// is looked up the same way, under its own key.
const artworkUrls = new Map<number, string>();

async function resolveArtwork(module: number): Promise<string | null> {
  try {
    const asset = Asset.fromModule(module);
    await asset.downloadAsync();
    const url = asset.localUri ?? null;
    if (url !== null) artworkUrls.set(module, url);
    return url;
  } catch {
    return null;
  }
}

function metadata(track: Pick<LockScreenTrack, "title" | "subtitle">, artwork: string | null): AudioMetadata {
  return artwork === null
    ? { title: track.title, artist: track.subtitle }
    : { title: track.title, artist: track.subtitle, artworkUrl: artwork };
}

// Puts the host on the lock screen with its words and, once it is ready, its picture. The controls appear at once; the artwork
// is added when it is ready, because the first lookup of a picture can take a moment and must not hold the controls back.
function activate(host: LockScreenHost, words: Pick<LockScreenTrack, "title" | "subtitle">, picture: number | null): void {
  const known = picture === null ? null : (artworkUrls.get(picture) ?? null);
  try {
    host.setActiveForLockScreen(true, metadata(words, known), OPTIONS);
  } catch {
    return;
  }
  owner = host;
  if (picture === null || known !== null) return;
  void resolveArtwork(picture).then((artwork) => {
    if (artwork === null || owner !== host) return;
    try {
      // Has no effect when the host is not the active one any more (another devotional, or sign-out).
      host.updateLockScreenMetadata(metadata(words, artwork));
    } catch {
      // The host was released while the picture was loading.
    }
  });
}

// Puts the devotional's player on the lock screen.
export function activateLockScreen(player: LockScreenHost, track: LockScreenTrack): void {
  const scene = track.scenes[0] ?? getPlayerSceneForHour(new Date().getHours());
  activate(player, track, playerSceneSquares[scene] ?? null);
}

// Puts the readings' playlist on the lock screen (prompt 46): the reading's label and "GraceHush • {plan}", with the reading
// plans' hero in its square crop.
export function activateReadingLockScreen(playlist: LockScreenHost, words: { title: string; subtitle: string }): void {
  activate(playlist, words, readingLockScreenPicture);
}

// Puts a guided prayer's playlist on the lock screen (prompt 58): "Guided prayer" and "GraceHush • {reference}", with one of the painted
// scenes in its square crop.
export function activatePrayerLockScreen(playlist: LockScreenHost, words: { title: string; subtitle: string }, scene: number): void {
  activate(playlist, words, playerSceneSquares[scene] ?? null);
}

// The next reading: the same card, new words (the picture stays).
export function updateReadingLockScreen(playlist: LockScreenHost, words: { title: string; subtitle: string }): void {
  if (owner !== playlist) return;
  const artwork = artworkUrls.get(readingLockScreenPicture) ?? null;
  try {
    playlist.updateLockScreenMetadata(metadata(words, artwork));
  } catch {
    // Released.
  }
}

// Whether the lock screen is this host's: the last one that took it and has not cleared it.
export function ownsLockScreen(host: LockScreenHost): boolean {
  return owner === host;
}

export function clearLockScreen(host: LockScreenHost): void {
  if (owner === host) owner = null;
  try {
    host.clearLockScreenControls();
  } catch {
    // Already released.
  }
}
