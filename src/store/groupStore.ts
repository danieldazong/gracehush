import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { safeStorage } from "./safeStorage";

// Reading groups on this phone (prompt 47): the server's switch as it last answered (the status action, asked once a day; until
// the first answer nothing of groups shows), and an invitation code from a link that waits, in memory only, until the person is
// signed in and the join screen opens. Prompt 48: whether the notification question waits for the group's screen (after a
// create or a join on a phone that never answered it), in memory only, and whether this phone sent its push token for the
// account (services/pushRegistration.ts: a flag, never the token), kept so a later session can take the token back. Flags, a time
// and a code: no names and no words. The groups themselves live in the
// database (db/groupDb.ts) and, for what others wrote, in memory (data/groupRepository.ts). Both go at sign-out
// (signOutCleanup).
type GroupState = {
  enabled: boolean | null;
  checkedAt: number | null;
  pendingCode: string | null;
  askNotifications: boolean;
  pushSent: boolean;
  setStatus: (enabled: boolean, at: number) => void;
  setPendingCode: (code: string | null) => void;
  setAskNotifications: (ask: boolean) => void;
  setPushSent: (sent: boolean) => void;
  forget: () => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const useGroupStore = create<GroupState>()(
  persist(
    (set) => ({
      enabled: null,
      checkedAt: null,
      pendingCode: null,
      askNotifications: false,
      pushSent: false,
      setStatus: (enabled, checkedAt) => set({ enabled, checkedAt }),
      setPendingCode: (pendingCode) => set({ pendingCode }),
      setAskNotifications: (askNotifications) => set({ askNotifications }),
      setPushSent: (pushSent) => set({ pushSent }),
      forget: () => set({ enabled: null, checkedAt: null, pendingCode: null, askNotifications: false, pushSent: false }),
    }),
    {
      name: "gracehush.groups",
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      // The waiting code and the waiting question are never written to the phone.
      partialize: (state) => ({ enabled: state.enabled, checkedAt: state.checkedAt, pushSent: state.pushSent }),
      merge: (persisted, current) => {
        if (!isRecord(persisted)) return current;
        const enabled = typeof persisted.enabled === "boolean" ? persisted.enabled : null;
        const checkedAt = typeof persisted.checkedAt === "number" ? persisted.checkedAt : null;
        const pushSent = persisted.pushSent === true;
        return { ...current, enabled, checkedAt, pushSent };
      },
    },
  ),
);

// Whether anything of groups shows: only after the server has said they are open.
export const selectGroupsOpen = (state: GroupState): boolean => state.enabled === true;
