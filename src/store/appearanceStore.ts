import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { safeStorage } from "./safeStorage";

// What the person chose in Appearance: the light theme, the dark one, or whichever the phone itself is set to.
export type Appearance = "light" | "dark" | "system";
// The theme the app draws now.
export type Scheme = "light" | "dark";

// The app's theme (2027-01-01, the lead): the whole app light or dark, chosen in Profile and in the Bible's settings. `appearance`
// is the choice, kept on the phone; `scheme` is what is drawn now (the choice, or under "system" the phone's own setting), worked
// out by services/appearance.ts and never saved. It is how the phone shows the app and says nothing about the person, so it is
// kept on the phone alone and stays at sign-out, like the reader's settings.
type AppearanceState = {
  appearance: Appearance;
  scheme: Scheme;
  setAppearance: (appearance: Appearance) => void;
  setScheme: (scheme: Scheme) => void;
};

export const APPEARANCES: readonly Appearance[] = ["light", "dark", "system"];

const isAppearance = (value: unknown): value is Appearance => APPEARANCES.some((one) => one === value);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const useAppearanceStore = create<AppearanceState>()(
  persist(
    (set) => ({
      appearance: "light",
      scheme: "light",
      setAppearance: (appearance) => set({ appearance }),
      setScheme: (scheme) => set({ scheme }),
    }),
    {
      name: "gracehush.appearance",
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: ({ appearance }) => ({ appearance }),
      // A damaged save leaves the app light, as it was before there was a choice.
      merge: (persisted, current) => ({
        ...current,
        appearance: isRecord(persisted) && isAppearance(persisted.appearance) ? persisted.appearance : current.appearance,
      }),
    },
  ),
);
