import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { PLAYBACK_RATES } from "@/constants/app";
import type { PlaybackRate } from "@/types";

import { safeStorage } from "./safeStorage";

// What the reading player shows (prompt 46): the day being listened to, the reading heard and where it is, as
// services/readingPlayer.ts writes it. Or the guided prayer (prompt 58): then `prayer` names it, `position` is the moment heard, and
// there is no plan and no day, so no plan's screen takes it for its own. Only the speed is kept on the phone; the rest is the session's. No words: a reading's
// label ("Genesis 24") and a plan's name, as the checklist shows them.
//
//   idle         nothing is loaded
//   loading      a part is on its way ("Preparing the audio…")
//   playing      the voice is heard, or about to be (isBuffering while the next part is fetched)
//   paused       the person, or another sound, paused it
//   offline      a part could not be had because the phone has no connection
//   unavailable  the server's switch is off ("Listening isn’t available right now.")
//   failed       a part could not be had or played ("We couldn’t play this reading." with "Try again")
//   done         the day's last reading played to its end ("Day complete")
export type ReadingPlayerStatus =
  | "idle"
  | "loading"
  | "playing"
  | "paused"
  | "offline"
  | "unavailable"
  | "failed"
  | "done";

export type ReadingPlayerState = {
  // The guided prayer that is loaded, by its passage's key ("PSA-46-10-10"), or null.
  prayer: string | null;
  // The day's plan and the journey it is read in, which a plan not started yet does not have.
  planId: string | null;
  journeyId: string | null;
  day: number | null;
  planName: string;
  // The reading heard: its position in the day and its label, and its place in the listening order.
  position: number | null;
  label: string;
  readingIndex: number;
  readingCount: number;
  // The part of the reading that plays, and how many it has once known.
  part: number;
  parts: number | null;
  // How much of the reading has been heard, and the reading's length once known or estimated.
  positionMs: number;
  durationMs: number | null;
  status: ReadingPlayerStatus;
  isBuffering: boolean;
  rate: PlaybackRate;
  setRate: (rate: PlaybackRate) => void;
};

export const READING_PLAYER_IDLE = {
  prayer: null,
  planId: null,
  journeyId: null,
  day: null,
  planName: "",
  position: null,
  label: "",
  readingIndex: 0,
  readingCount: 0,
  part: 1,
  parts: null,
  positionMs: 0,
  durationMs: null,
  status: "idle",
  isBuffering: false,
} as const satisfies Omit<ReadingPlayerState, "rate" | "setRate">;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isRate = (value: unknown): value is PlaybackRate => PLAYBACK_RATES.some((rate) => rate === value);

export const useReadingPlayerStore = create<ReadingPlayerState>()(
  persist(
    (set) => ({
      ...READING_PLAYER_IDLE,
      rate: 1,
      setRate: (rate) => set(isRate(rate) ? { rate } : {}),
    }),
    {
      name: "gracehush.reading-player",
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({ rate: state.rate }),
      // A damaged save is read as the default speed.
      merge: (persisted, current) => ({
        ...current,
        rate: isRecord(persisted) && isRate(persisted.rate) ? persisted.rate : 1,
      }),
    },
  ),
);
