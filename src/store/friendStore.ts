import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { safeStorage } from "./safeStorage";

// Friends on this phone (prompt 55). Kept: whether the server says Friends is open, whether the person is in it, and when that was
// asked (at most once a day). Two flags and a time: no name, no code and no count. In memory only: which of the Bible tab's two
// chips is chosen (it opens on "For you"), how many people wait for the person's answer, a friend's code from a link that waits for
// the signed-in screens, and whether the notification question waits for the Friends view. Who the friends are is never here
// (data/friendRepository.ts holds them for the session). Everything goes at sign-out.
export type BibleChip = "forYou" | "friends";

type FriendState = {
  enabled: boolean | null;
  joined: boolean;
  checkedAt: number | null;
  chip: BibleChip;
  waiting: number;
  pendingCode: string | null;
  askNotifications: boolean;
  setStatus: (status: { enabled: boolean; joined: boolean; waiting: number }, at: number) => void;
  // An answer that says only that Friends is open.
  setOpen: () => void;
  setPlace: (place: { joined: boolean; waiting: number }) => void;
  setChip: (chip: BibleChip) => void;
  setPendingCode: (code: string | null) => void;
  setAskNotifications: (ask: boolean) => void;
  forget: () => void;
};

const NOTHING = {
  enabled: null,
  joined: false,
  checkedAt: null,
  chip: "forYou",
  waiting: 0,
  pendingCode: null,
  askNotifications: false,
} satisfies Partial<FriendState>;

export const useFriendStore = create<FriendState>()(
  persist(
    (set) => ({
      ...NOTHING,
      setStatus: ({ enabled, joined, waiting }, checkedAt) => set({ enabled, joined, waiting, checkedAt }),
      setOpen: () => set({ enabled: true }),
      setPlace: ({ joined, waiting }) => set({ joined, waiting }),
      setChip: (chip) => set({ chip }),
      setPendingCode: (pendingCode) => set({ pendingCode }),
      setAskNotifications: (askNotifications) => set({ askNotifications }),
      forget: () => set(NOTHING),
    }),
    {
      name: "gracehush.friends",
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({ enabled: state.enabled, joined: state.joined, checkedAt: state.checkedAt }),
    },
  ),
);

// Whether anything of Friends shows: only after the server has said it is open.
export const selectFriendsOpen = (state: FriendState): boolean => state.enabled === true;
