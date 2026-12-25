import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { HelpKind } from "@/types";

import { safeStorage } from "./safeStorage";

// Friends on this phone (prompt 55). Kept: whether the server says Friends is open, whether the person is in it, and when that was
// asked (at most once a day). Two flags and a time: no name, no code and no count. In memory only: which of the Bible tab's two
// chips is chosen (it opens on "For you"), how many people wait for the person's answer, a friend's code from a link that waits for
// the signed-in screens, whether the notification question waits for the Friends view, and (prompt 56) whether a prayer request is on
// its way. Who the friends are is never here (data/friendRepository.ts holds them for the session). Everything goes at sign-out.
export type BibleChip = "forYou" | "friends";

// What a prayer request was answered when its screen had been left before the answer came (prompt 56): the Friends view says it, so a
// heavy moment is always met and nobody believes something was shared that was not. In memory only.
export type LeftShare = { kind: "heavy"; helpKind: HelpKind; words: string } | { kind: "notice"; message: string };

type FriendState = {
  enabled: boolean | null;
  joined: boolean;
  checkedAt: number | null;
  chip: BibleChip;
  waiting: number;
  pendingCode: string | null;
  askNotifications: boolean;
  // A prayer request is being checked and shared: the button that sent it waits, and so does the way back to its screen.
  sharing: boolean;
  leftShare: LeftShare | null;
  setStatus: (status: { enabled: boolean; joined: boolean; waiting: number }, at: number) => void;
  // An answer that says only that Friends is open.
  setOpen: () => void;
  setPlace: (place: { joined: boolean; waiting: number }) => void;
  setChip: (chip: BibleChip) => void;
  setPendingCode: (code: string | null) => void;
  setAskNotifications: (ask: boolean) => void;
  setSharing: (sharing: boolean) => void;
  setLeftShare: (share: LeftShare | null) => void;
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
  sharing: false,
  leftShare: null,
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
      setSharing: (sharing) => set({ sharing }),
      setLeftShare: (leftShare) => set({ leftShare }),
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
