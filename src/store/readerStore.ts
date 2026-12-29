import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { READER_LINE_SPACINGS, READER_TEXT_SIZE_DEFAULT, READER_TEXT_SIZES } from "@/constants/app";

import { safeStorage } from "./safeStorage";

export type ReaderTheme = "light" | "dark";
export type ReaderSpacing = keyof typeof READER_LINE_SPACINGS;

// How the Bible's page looks on this phone (2026-12-28, the lead): light or dark, the size of its text, the room between its
// lines, and whether Jesus' words are red. The reader's settings sheet sets them (components/bible/ReaderSettings.tsx), and a
// chapter and a reading plan's day follow them. Nothing of what a person reads, and nothing about the person: it is how the
// phone shows a page, so it is kept on the phone alone and stays at sign-out.
type ReaderState = {
  theme: ReaderTheme;
  textSize: number;
  spacing: ReaderSpacing;
  wordsOfJesus: boolean;
  setTheme: (theme: ReaderTheme) => void;
  // One size smaller (-1) or larger (1); at an end of the sizes nothing changes.
  stepTextSize: (by: -1 | 1) => void;
  setSpacing: (spacing: ReaderSpacing) => void;
  setWordsOfJesus: (on: boolean) => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isSize = (value: unknown): value is number => READER_TEXT_SIZES.some((size) => size === value);
const isSpacing = (value: unknown): value is ReaderSpacing => typeof value === "string" && Object.hasOwn(READER_LINE_SPACINGS, value);

export const useReaderStore = create<ReaderState>()(
  persist(
    (set) => ({
      theme: "light",
      textSize: READER_TEXT_SIZE_DEFAULT,
      spacing: "normal",
      wordsOfJesus: false,
      setTheme: (theme) => set({ theme }),
      stepTextSize: (by) =>
        set((state) => {
          const next = READER_TEXT_SIZES[READER_TEXT_SIZES.findIndex((size) => size === state.textSize) + by];
          return next === undefined ? state : { textSize: next };
        }),
      setSpacing: (spacing) => set({ spacing }),
      setWordsOfJesus: (wordsOfJesus) => set({ wordsOfJesus }),
    }),
    {
      name: "gracehush.reader",
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: ({ theme, textSize, spacing, wordsOfJesus }) => ({ theme, textSize, spacing, wordsOfJesus }),
      // A damaged save changes nothing it cannot read: each setting it does not know keeps what the page had before.
      merge: (persisted, current) => {
        const saved = isRecord(persisted) ? persisted : {};
        return {
          ...current,
          theme: saved.theme === "dark" ? "dark" : "light",
          textSize: isSize(saved.textSize) ? saved.textSize : current.textSize,
          spacing: isSpacing(saved.spacing) ? saved.spacing : current.spacing,
          wordsOfJesus: saved.wordsOfJesus === true,
        };
      },
    },
  ),
);
