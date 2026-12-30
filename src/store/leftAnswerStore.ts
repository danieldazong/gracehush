import { create } from "zustand";

import type { GroupThreadPost, HelpKind } from "@/types";

// What the server answered about words a person sent to a group or to friends after they had left the page they wrote them on
// (2026-12-30): the check takes some seconds, and nobody is held on a page for it. In memory only and never written to the phone,
// because it holds the person's own words; gone at sign-out (forgetGroupMemory).
//   posts   a comment that was not shared: its words wait for that day's writing box, with the line that says why, or with none after a
//           heavy moment, whose private sheet has said it.
//   heavy   the private sheet of a heavy moment, for its page (HeavyMomentScreen): the help line, what it says first, the words for
//           "Keep it in my journal", and the comment they were, or null for a name.
export type LeftPost = { groupId: string; day: number; words: string; replyTo: GroupThreadPost | null; line: string | null };
export type LeftHeavy = { helpKind: HelpKind; line: string; words: string; post: LeftPost | null };

type LeftAnswerState = {
  posts: readonly LeftPost[];
  heavy: LeftHeavy | null;
  // One comment a day of a group: a later one takes the place of the one before.
  leavePost: (post: LeftPost) => void;
  dropPost: (post: LeftPost) => void;
  setHeavy: (heavy: LeftHeavy | null) => void;
  forget: () => void;
};

export const useLeftAnswerStore = create<LeftAnswerState>()((set) => ({
  posts: [],
  heavy: null,
  leavePost: (post) =>
    set((state) => ({
      posts: [...state.posts.filter((kept) => kept.groupId !== post.groupId || kept.day !== post.day), post],
    })),
  dropPost: (post) => set((state) => ({ posts: state.posts.filter((kept) => kept !== post) })),
  setHeavy: (heavy) => set({ heavy }),
  forget: () => set({ posts: [], heavy: null }),
}));
