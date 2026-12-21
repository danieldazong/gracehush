import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { safeStorage } from "./safeStorage";

// Reading groups on this phone (prompt 47): the server's switch as it last answered (the status action, asked once a day; until
// the first answer nothing of groups shows), and an invitation code from a link that waits, in memory only, until the person is
// signed in and the join screen opens. Prompt 48: whether the notification question waits for the group's screen (after a
// create or a join on a phone that never answered it), in memory only, and whether this phone sent its push token for the
// account (services/pushRegistration.ts: a flag, never the token), kept so a later session can take the token back. Prompt 50:
// the second switch, whether groups anyone can find are open (`discoverable`), kept and cleared with the first; while it is not
// true nothing of finding, requests or listings shows. Flags, a time and a code: no names and no words. The groups themselves
// live in the database (db/groupDb.ts) and, for what others wrote, in memory (data/groupRepository.ts). Both go at sign-out
// (signOutCleanup).
type GroupState = {
  enabled: boolean | null;
  discoverable: boolean | null;
  checkedAt: number | null;
  pendingCode: string | null;
  askNotifications: boolean;
  pushSent: boolean;
  // The status answer gives both switches. An answer to one of prompt 47's actions gives only the first: closed takes the second
  // with it (it stands behind the first), open leaves the second as it was.
  setStatus: (enabled: boolean, at: number, discoverable?: boolean) => void;
  // An answer to one of prompt 50's actions: GROUPS_OFF closes only the second switch, any other answer says both are open.
  setDiscoverable: (discoverable: boolean) => void;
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
      discoverable: null,
      checkedAt: null,
      pendingCode: null,
      askNotifications: false,
      pushSent: false,
      setStatus: (enabled, checkedAt, discoverable) =>
        set((state) => ({
          enabled,
          checkedAt,
          discoverable: discoverable ?? (enabled ? state.discoverable : false),
        })),
      setDiscoverable: (discoverable) => set(discoverable ? { enabled: true, discoverable } : { discoverable }),
      setPendingCode: (pendingCode) => set({ pendingCode }),
      setAskNotifications: (askNotifications) => set({ askNotifications }),
      setPushSent: (pushSent) => set({ pushSent }),
      forget: () =>
        set({
          enabled: null,
          discoverable: null,
          checkedAt: null,
          pendingCode: null,
          askNotifications: false,
          pushSent: false,
        }),
    }),
    {
      name: "gracehush.groups",
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      // The waiting code and the waiting question are never written to the phone.
      partialize: (state) => ({
        enabled: state.enabled,
        discoverable: state.discoverable,
        checkedAt: state.checkedAt,
        pushSent: state.pushSent,
      }),
      // A copy written before prompt 50 has no second switch: it is not known until the next status answer.
      merge: (persisted, current) => {
        if (!isRecord(persisted)) return current;
        const enabled = typeof persisted.enabled === "boolean" ? persisted.enabled : null;
        const discoverable = typeof persisted.discoverable === "boolean" ? persisted.discoverable : null;
        const checkedAt = typeof persisted.checkedAt === "number" ? persisted.checkedAt : null;
        const pushSent = persisted.pushSent === true;
        return { ...current, enabled, discoverable, checkedAt, pushSent };
      },
    },
  ),
);

// Whether anything of groups shows: only after the server has said they are open.
export const selectGroupsOpen = (state: GroupState): boolean => state.enabled === true;

// Whether groups anyone can find show (prompt 50): only after the server has said both switches are on.
export const selectDiscoverableOpen = (state: GroupState): boolean =>
  state.enabled === true && state.discoverable === true;
