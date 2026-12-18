import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { READING_REMINDER_DEFAULT } from "@/constants/app";

import { safeStorage } from "./safeStorage";

// The reading plans' settings on this phone (prompt 45): which plan the person opened last (it leads the Bible tab's hero, Today's
// card and the reminder), and the daily reminder's switch and time. Ids and a time of day, no words. The plans themselves live in
// the database (db/readingDb.ts). What a person reads is theirs, so it goes at sign-out (signOutCleanup), as the Bible's last
// chapter does.
type ReadingState = {
  leadJourneyId: string | null;
  reminderOn: boolean;
  // "HH:mm" on the phone's clock.
  reminderTime: string;
  setLead: (journeyId: string | null) => void;
  setReminderOn: (on: boolean) => void;
  setReminderTime: (time: string) => void;
  forget: () => void;
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const useReadingStore = create<ReadingState>()(
  persist(
    (set) => ({
      leadJourneyId: null,
      reminderOn: false,
      reminderTime: READING_REMINDER_DEFAULT,
      setLead: (leadJourneyId) => set((state) => (state.leadJourneyId === leadJourneyId ? state : { leadJourneyId })),
      setReminderOn: (reminderOn) => set({ reminderOn }),
      setReminderTime: (reminderTime) => set(TIME.test(reminderTime) ? { reminderTime } : {}),
      forget: () => set({ leadJourneyId: null, reminderOn: false, reminderTime: READING_REMINDER_DEFAULT }),
    }),
    {
      name: "gracehush.reading",
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({
        leadJourneyId: state.leadJourneyId,
        reminderOn: state.reminderOn,
        reminderTime: state.reminderTime,
      }),
      // A damaged save is read as the defaults, field by field.
      merge: (persisted, current) => {
        const saved = isRecord(persisted) ? persisted : {};
        return {
          ...current,
          leadJourneyId: typeof saved.leadJourneyId === "string" ? saved.leadJourneyId : null,
          reminderOn: saved.reminderOn === true,
          reminderTime: typeof saved.reminderTime === "string" && TIME.test(saved.reminderTime)
            ? saved.reminderTime
            : READING_REMINDER_DEFAULT,
        };
      },
    },
  ),
);
