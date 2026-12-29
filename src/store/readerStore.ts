import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import {
  AMBIENT_SOUNDS,
  READER_LINE_SPACINGS,
  READER_MUSIC_DEFAULT,
  READER_TEXT_SIZE_DEFAULT,
  READER_TEXT_SIZES,
} from "@/constants/app";
import type { AmbientSound } from "@/types";

import { safeStorage } from "./safeStorage";

export type ReaderTheme = "light" | "dark";
export type ReaderSpacing = keyof typeof READER_LINE_SPACINGS;

// How the Bible's page looks on this phone (2026-12-28, the lead): light or dark, the size of its text, the room between its
// lines, and whether Jesus' words are red; and, since 2026-12-29, the music under the voice when the Bible is read aloud (a
// reflection's three sounds, or none). The reader's settings sheet sets them (components/bible/ReaderSettings.tsx); a chapter and a
// reading plan's day follow the look, and the reading player the music (services/readingPlayer.ts). Nothing of what a person reads,
// and nothing about the person: it is how the phone shows and reads a page, so it is kept on the phone alone and stays at sign-out.
type ReaderState = {
  theme: ReaderTheme;
  textSize: number;
  spacing: ReaderSpacing;
  wordsOfJesus: boolean;
  music: AmbientSound;
  setTheme: (theme: ReaderTheme) => void;
  // One size smaller (-1) or larger (1); at an end of the sizes nothing changes.
  stepTextSize: (by: -1 | 1) => void;
  setSpacing: (spacing: ReaderSpacing) => void;
  setWordsOfJesus: (on: boolean) => void;
  setMusic: (music: AmbientSound) => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isSize = (value: unknown): value is number => READER_TEXT_SIZES.some((size) => size === value);
const isSpacing = (value: unknown): value is ReaderSpacing => typeof value === "string" && Object.hasOwn(READER_LINE_SPACINGS, value);
const isMusic = (value: unknown): value is AmbientSound => AMBIENT_SOUNDS.some((sound) => sound === value);

export const useReaderStore = create<ReaderState>()(
  persist(
    (set) => ({
      theme: "light",
      textSize: READER_TEXT_SIZE_DEFAULT,
      spacing: "normal",
      wordsOfJesus: false,
      music: READER_MUSIC_DEFAULT,
      setTheme: (theme) => set({ theme }),
      stepTextSize: (by) =>
        set((state) => {
          const next = READER_TEXT_SIZES[READER_TEXT_SIZES.findIndex((size) => size === state.textSize) + by];
          return next === undefined ? state : { textSize: next };
        }),
      setSpacing: (spacing) => set({ spacing }),
      setWordsOfJesus: (wordsOfJesus) => set({ wordsOfJesus }),
      setMusic: (music) => set({ music }),
    }),
    {
      name: "gracehush.reader",
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: ({ theme, textSize, spacing, wordsOfJesus, music }) => ({ theme, textSize, spacing, wordsOfJesus, music }),
      // A damaged save changes nothing it cannot read: each setting it does not know keeps what the page had before. A save from
      // before there was music has the music every reader starts with.
      merge: (persisted, current) => {
        const saved = isRecord(persisted) ? persisted : {};
        return {
          ...current,
          theme: saved.theme === "dark" ? "dark" : "light",
          textSize: isSize(saved.textSize) ? saved.textSize : current.textSize,
          spacing: isSpacing(saved.spacing) ? saved.spacing : current.spacing,
          wordsOfJesus: saved.wordsOfJesus === true,
          music: isMusic(saved.music) ? saved.music : current.music,
        };
      },
    },
  ),
);
