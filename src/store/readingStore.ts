import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { READING_CLOSED_FINISHES_KEPT, READING_REMINDER_DEFAULT } from "@/constants/app";

import { safeStorage } from "./safeStorage";

// The Plans tab's chips (2026-12-28): the plans the person follows, the ones there are, the finished ones, and Friends while it is open.
export type PlansChip = "mine" | "find" | "completed" | "friends";

// The reading plans' settings on this phone (prompt 45): which plan the person opened last (it leads My plans, Today's card and the
// reminder), the daily reminder's switch and time, and (prompt 49) the finished journeys whose celebration was closed on Today. Ids
// and a time of day, no words. In memory alone: which of the Plans tab's chips shows (it opens on My plans), so that a screen or a
// notification can lead to one. The plans themselves live in the database (db/readingDb.ts). What a person reads is theirs, so it
// goes at sign-out (signOutCleanup), as the Bible's last chapter does.
type ReadingState = {
  plansChip: PlansChip;
  leadJourneyId: string | null;
  reminderOn: boolean;
  // "HH:mm" on the phone's clock.
  reminderTime: string;
  // The journeys whose finish card was closed on Today, the latest READING_CLOSED_FINISHES_KEPT: it never comes back there.
  closedFinishes: string[];
  setPlansChip: (chip: PlansChip) => void;
  setLead: (journeyId: string | null) => void;
  setReminderOn: (on: boolean) => void;
  setReminderTime: (time: string) => void;
  closeFinish: (journeyId: string) => void;
  forget: () => void;
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const useReadingStore = create<ReadingState>()(
  persist(
    (set) => ({
      plansChip: "mine",
      leadJourneyId: null,
      reminderOn: false,
      reminderTime: READING_REMINDER_DEFAULT,
      closedFinishes: [],
      setPlansChip: (plansChip) => set({ plansChip }),
      setLead: (leadJourneyId) => set((state) => (state.leadJourneyId === leadJourneyId ? state : { leadJourneyId })),
      setReminderOn: (reminderOn) => set({ reminderOn }),
      setReminderTime: (reminderTime) => set(TIME.test(reminderTime) ? { reminderTime } : {}),
      closeFinish: (journeyId) =>
        set((state) =>
          state.closedFinishes.includes(journeyId)
            ? state
            : { closedFinishes: [...state.closedFinishes, journeyId].slice(-READING_CLOSED_FINISHES_KEPT) },
        ),
      forget: () =>
        set({
          plansChip: "mine",
          leadJourneyId: null,
          reminderOn: false,
          reminderTime: READING_REMINDER_DEFAULT,
          closedFinishes: [],
        }),
    }),
    {
      name: "gracehush.reading",
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({
        leadJourneyId: state.leadJourneyId,
        reminderOn: state.reminderOn,
        reminderTime: state.reminderTime,
        closedFinishes: state.closedFinishes,
      }),
      // A damaged save is read as the defaults, field by field: of the closed finishes, the ids alone, the latest kept.
      merge: (persisted, current) => {
        const saved = isRecord(persisted) ? persisted : {};
        return {
          ...current,
          leadJourneyId: typeof saved.leadJourneyId === "string" ? saved.leadJourneyId : null,
          reminderOn: saved.reminderOn === true,
          reminderTime: typeof saved.reminderTime === "string" && TIME.test(saved.reminderTime)
            ? saved.reminderTime
            : READING_REMINDER_DEFAULT,
          closedFinishes: Array.isArray(saved.closedFinishes)
            ? saved.closedFinishes
                .filter((id): id is string => typeof id === "string")
                .slice(-READING_CLOSED_FINISHES_KEPT)
            : [],
        };
      },
    },
  ),
);
