import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { copy } from "@/constants/copy";
import { getPlayingSample, pauseSample, subscribeSample } from "@/services/samplePlayer";
import { playVerse, stopVerse, verseKey, type VerseToHear } from "@/services/verseAudio";

const { verseOfDay: words } = copy.bible;
const NOTICE_MS = 2500;

export type VerseListening = "idle" | "loading" | "playing";

// Listen on the verse of the day's card (prompt 51): play, a spinner while the file comes, and pause while it plays, from what the
// sample player says is playing. When it cannot be heard, a short line says so (`notice`, for the screen's Toast). The voice
// belongs to the screen: it stops when the screen loses focus, and a file that comes after that does not play.
export function useVerseListen(verse: VerseToHear | null) {
  const sample = useSyncExternalStore(subscribeSample, getPlayingSample);
  const [loading, setLoading] = useState(false);
  // The words stay while the toast fades.
  const [notice, setNotice] = useState({ message: "", visible: false });

  useFocusEffect(useCallback(() => stopVerse, []));

  useEffect(() => {
    if (!notice.visible) return undefined;
    const timer = setTimeout(() => setNotice((shown) => ({ ...shown, visible: false })), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const playing = verse !== null && sample === verseKey(verse);
  const listening: VerseListening = playing ? "playing" : loading ? "loading" : "idle";

  async function toggle() {
    if (verse === null || listening === "loading") return;
    if (playing) {
      pauseSample();
      return;
    }
    setLoading(true);
    const failure = await playVerse(verse);
    setLoading(false);
    if (failure !== null) {
      setNotice({ message: failure === "offline" ? words.audioOffline : words.audioUnavailable, visible: true });
    }
  }

  return { listening, notice, toggle: () => void toggle() };
}
