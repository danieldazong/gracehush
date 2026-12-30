import { useUser } from "@clerk/expo";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { GROUP_FIND_SEARCH_DELAY_MS, GROUP_REFRESH_MS, GROUP_SEARCH_MIN_LENGTH } from "@/constants/app";
import { copy } from "@/constants/copy";
import {
  countGroupDayPosts,
  countMyGroupPosts,
  findGroups,
  loadThread,
  loadWaiting,
  openGroup,
  readMyGroups,
  refreshGroupStatus,
  refreshMyGroups,
  subscribeGroups,
  type GroupOpenState,
  type MyGroup,
} from "@/data/groupRepository";
import { selectDiscoverableOpen, selectGroupsOpen, useGroupStore } from "@/store/groupStore";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import type { FoundGroup, GroupFindArrangement, GroupThreadPost, GroupWaitingPost } from "@/types";

// Reading groups' hooks (prompt 47). Whether groups show at all is the server's switch, asked at most once a day; the person's
// groups come from the phone's database (their names sealed) and are asked of the server on focus, at most once a minute; an
// open group and its day's thread come from the server, held in memory for the session (data/groupRepository.ts).

// Whether anything of groups shows (Decision 16): only once the server has said they are open. A screen that shows groups asks
// the switch when it takes focus, and again when the internet comes back; the repository asks at most once a day.
export function useGroupsOpen(): boolean {
  const open = useGroupStore(selectGroupsOpen);
  const canSend = useOfflineStore(selectCanSend);
  useFocusEffect(
    useCallback(() => {
      if (canSend) void refreshGroupStatus();
    }, [canSend]),
  );
  return open;
}

// Whether groups anyone can find show (prompt 50, Decision 1): only once the server has said both switches are on, asked as
// useGroupsOpen asks. While it is false nothing of finding, asking, listing or a group's requests shows.
export function useDiscoverableOpen(): boolean {
  const open = useGroupStore(selectDiscoverableOpen);
  const canSend = useOfflineStore(selectCanSend);
  useFocusEffect(
    useCallback(() => {
      if (canSend) void refreshGroupStatus();
    }, [canSend]),
  );
  return open;
}

// The name a person appears as in groups until they change it (Decision 6): their first name and the initial of their last
// name, from their account ("Dana R."), or the first name alone. Without a first name the field starts empty and waits for one.
export function useDefaultGroupName(): string {
  const { user } = useUser();
  const first = user?.firstName?.trim() ?? "";
  const last = user?.lastName?.trim() ?? "";
  if (first === "") return "";
  return last === "" ? first : `${first} ${last.charAt(0).toUpperCase()}.`;
}

const NO_GROUPS: ReadonlyMap<string, MyGroup> = new Map();

// The person's groups on this phone, by id ("With {group name}", offline too). Read on focus and whenever the repository says
// they changed; the server's list is asked on focus while groups are open.
export function useMyGroups(): ReadonlyMap<string, MyGroup> {
  const dbReady = useOfflineStore((state) => state.dbReady);
  const open = useGroupStore(selectGroupsOpen);
  const [groups, setGroups] = useState<ReadonlyMap<string, MyGroup>>(NO_GROUPS);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (!dbReady) return;
    const list = await readMyGroups();
    if (mounted.current) setGroups(new Map(list.map((group) => [group.id, group])));
  }, [dbReady]);

  useEffect(() => subscribeGroups(() => void load()), [load]);
  useFocusEffect(
    useCallback(() => {
      void load();
      if (open) void refreshMyGroups();
    }, [load, open]),
  );
  return groups;
}

// "Thoughts shared" on a group journey's finish (Decision 21): the person's own posts in the group, read once the card shows
// while groups are open; null while unknown or offline (the card shows the chapters then).
export function useGroupThoughts(groupId: string | null): number | null {
  const open = useGroupStore(selectGroupsOpen);
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (!open || groupId === null) return;
    let live = true;
    void countMyGroupPosts(groupId).then((answer) => {
      if (live) setCount(answer);
    });
    return () => {
      live = false;
    };
  }, [open, groupId]);
  return count;
}

// How many comments a day of a group has, for the day's own page ("Comments · 3", 2026-12-30): asked each time the page comes to
// the front, and again when a comment made from this phone has been shared or deleted while it is there (its check takes some seconds,
// and its writer may be back in the reading by then). Null with no group, offline and until the server answers.
export function useDayComments(groupId: string | null, day: number): number | null {
  const [counted, setCounted] = useState<{ key: string; count: number } | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (groupId === null) return;
      let live = true;
      const ask = () =>
        void countGroupDayPosts(groupId, day).then((count) => {
          if (live && count !== null) setCounted({ key: `${groupId}:${day}`, count });
        });
      ask();
      const stop = subscribeGroups(ask);
      return () => {
        live = false;
        stop();
      };
    }, [groupId, day]),
  );
  return counted !== null && counted.key === `${groupId}:${day}` ? counted.count : null;
}

export type GroupSpaceState = { kind: "loading" } | GroupOpenState;

// An open group (its name, plan, start, leader, code and members): asked on focus and again when the internet comes back; this
// session's copy while offline. `reload` after a change made from the screen.
export function useGroupSpace(groupId: string): { state: GroupSpaceState; reload: () => Promise<void> } {
  const canSend = useOfflineStore(selectCanSend);
  const [state, setState] = useState<GroupSpaceState>({ kind: "loading" });
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    const next = await openGroup(groupId);
    if (mounted.current) setState(next);
  }, [groupId]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  // Asked again when the internet comes back.
  const wasOnline = useRef(canSend);
  useEffect(() => {
    if (canSend && !wasOnline.current) void reload();
    wasOnline.current = canSend;
  }, [canSend, reload]);
  return { state, reload };
}

// Whether the app is in front: a thread and the posts that wait are read again only then.
function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) => setActive(status === "active"));
    return () => subscription.remove();
  }, []);
  return active;
}

export type GroupWaitingState = {
  // The posts that wait for the group's leader, the oldest first, and one's own that were not shared (prompt 50c).
  posts: GroupWaitingPost[];
  refresh: () => Promise<void>;
  // A change shown at once (a post that waits now, one answered or deleted), before the next refresh.
  update: (change: (posts: GroupWaitingPost[]) => GroupWaitingPost[]) => void;
};

const NO_WAITING: GroupWaitingPost[] = [];

// The posts that wait in an open group (prompt 50c): read when the group opens, so the leader's number shows on every part of it,
// again when its leader or its switch changes (`version`; null until the group is open), and every 30 seconds with the thread while
// the Discussion is shown. The repository asks the server only while there can be some.
export function useWaitingPosts(groupId: string, version: string | null, shown: boolean): GroupWaitingState {
  const appActive = useAppActive();
  const [state, setState] = useState<{ groupId: string; posts: GroupWaitingPost[] }>({ groupId, posts: NO_WAITING });
  const refresh = useCallback(async () => {
    const posts = await loadWaiting(groupId);
    setState({ groupId, posts });
  }, [groupId]);
  useFocusEffect(
    useCallback(() => {
      if (!appActive || version === null) return undefined;
      void refresh();
      if (!shown) return undefined;
      const timer = setInterval(() => void refresh(), GROUP_REFRESH_MS);
      return () => clearInterval(timer);
    }, [appActive, version, shown, refresh]),
  );
  const update = useCallback((change: (posts: GroupWaitingPost[]) => GroupWaitingPost[]) => {
    setState((current) => ({ ...current, posts: change(current.posts) }));
  }, []);
  return { posts: state.groupId === groupId ? state.posts : NO_WAITING, refresh, update };
}

export type GroupThreadState = {
  // The day's posts, oldest first, with their replies among them; null while the first answer is awaited or when the thread
  // cannot be had (offline, never loaded in this session).
  posts: GroupThreadPost[] | null;
  loading: boolean;
  refresh: () => Promise<void>;
  // A change shown at once (a heart, a post sent, a post deleted), before the next refresh.
  update: (change: (posts: GroupThreadPost[]) => GroupThreadPost[]) => void;
};

// One day's thread (Decision 15): read when it opens, on pull, and every 30 seconds while it is in front (the screen focused, the
// app active and the Discussion shown). An answer for another day than the one now shown is dropped.
export function useGroupThread(groupId: string, day: number | null, shown: boolean): GroupThreadState {
  const appActive = useAppActive();
  const key = day === null ? null : `${groupId}:${day}`;
  // The thread shown, by its group and day: a new day starts empty, so one day's posts never show under another's heading, and
  // an answer for a day no longer shown is dropped.
  const [thread, setThread] = useState<{ key: string | null; posts: GroupThreadPost[] | null; loading: boolean }>({
    key,
    posts: null,
    loading: true,
  });
  if (thread.key !== key) setThread({ key, posts: null, loading: true });

  const refresh = useCallback(async () => {
    if (day === null) return;
    const asked = `${groupId}:${day}`;
    const answer = await loadThread(groupId, day);
    setThread((current) => (current.key === asked ? { key: asked, posts: answer, loading: false } : current));
  }, [groupId, day]);

  // While the screen is focused: read now, then every 30 seconds while the app is active and the Discussion shown, and at once when a
  // comment made from this phone was shared or deleted (one still being checked when its writer came back to the page).
  useFocusEffect(
    useCallback(() => {
      if (!appActive || !shown || day === null) return;
      void refresh();
      const timer = setInterval(() => void refresh(), GROUP_REFRESH_MS);
      const stop = subscribeGroups(() => void refresh());
      return () => {
        clearInterval(timer);
        stop();
      };
    }, [appActive, shown, day, refresh]),
  );

  const update = useCallback((change: (shownPosts: GroupThreadPost[]) => GroupThreadPost[]) => {
    setThread((current) => ({ ...current, posts: change(current.posts ?? []) }));
  }, []);

  return { posts: thread.posts, loading: thread.loading, refresh, update };
}

export type FoundGroupsState =
  | { kind: "loading" }
  | { kind: "ready"; groups: FoundGroup[]; more: boolean; loadingMore: boolean; moreError: string | null }
  // Nothing to show: its line, and whether trying again could change it (offline, a failure; not the switch or a bar).
  | { kind: "error"; message: string; retry: boolean };

// What a search asks: the trimmed words from two characters on; fewer asks for every group.
const searchOf = (query: string): string => {
  const words = query.trim();
  return words.length >= GROUP_SEARCH_MIN_LENGTH ? words : "";
};

// The answers that trying again will not change: the second switch, a bar.
const FINAL_CODES = new Set(["GROUPS_OFF", "BARRED"]);

// Find a group (prompt 50, Decision 6): the discoverable groups, 20 at a time ("Show more"), the most recent post first, by order
// and by part of the name (searched on the server once the typing has paused). Online only: the list lives in this hook's state
// and is gone with the screen, never written anywhere. An answer for another search or order than the one shown is dropped;
// asked again when the internet comes back.
export function useFoundGroups(
  query: string,
  arrangement: GroupFindArrangement | null,
): { state: FoundGroupsState; showMore: () => void; retry: () => void } {
  const canSend = useOfflineStore(selectCanSend);
  const [applied, setApplied] = useState(() => searchOf(query));
  useEffect(() => {
    const words = searchOf(query);
    if (words === applied) return undefined;
    const timer = setTimeout(() => setApplied(words), GROUP_FIND_SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query, applied]);

  // The list shown, by its order and search: a new one starts on the skeleton.
  const key = `${arrangement ?? "all"}:${applied}`;
  const [list, setList] = useState<{ key: string; state: FoundGroupsState }>({ key, state: { kind: "loading" } });
  if (list.key !== key) setList({ key, state: { kind: "loading" } });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    void findGroups({ arrangement, query: applied, offset: 0 }).then((outcome) => {
      if (!live) return;
      const state: FoundGroupsState =
        outcome.kind === "ok"
          ? { kind: "ready", groups: outcome.data.groups, more: outcome.data.more, loadingMore: false, moreError: null }
          : outcome.kind === "error"
            ? { kind: "error", message: outcome.message, retry: outcome.code === "NETWORK" || !FINAL_CODES.has(outcome.code) }
            : { kind: "error", message: copy.groups.find.failed, retry: true };
      setList((current) => (current.key === key ? { key, state } : current));
    });
    return () => {
      live = false;
    };
  }, [key, arrangement, applied, attempt]);

  const retry = useCallback(() => {
    setList((current) => ({ key: current.key, state: { kind: "loading" } }));
    setAttempt((count) => count + 1);
  }, []);

  // Asked again when the internet comes back, while nothing could be shown.
  const wasOnline = useRef(canSend);
  const waiting = list.state.kind === "error" && list.state.retry;
  useEffect(() => {
    if (canSend && !wasOnline.current && waiting) retry();
    wasOnline.current = canSend;
  }, [canSend, waiting, retry]);

  const showMore = useCallback(() => {
    const shown = list.state;
    if (shown.kind !== "ready" || !shown.more || shown.loadingMore) return;
    const asked = list.key;
    setList({ key: asked, state: { ...shown, loadingMore: true, moreError: null } });
    void findGroups({ arrangement, query: applied, offset: shown.groups.length }).then((outcome) => {
      setList((current) => {
        if (current.key !== asked || current.state.kind !== "ready") return current;
        if (outcome.kind !== "ok") {
          const moreError = outcome.kind === "error" ? outcome.message : copy.groups.find.failed;
          return { key: asked, state: { ...current.state, loadingMore: false, moreError } };
        }
        // A group that moved up meanwhile (a new post) is not shown twice.
        const known = new Set(current.state.groups.map((group) => group.groupId));
        const groups = [...current.state.groups, ...outcome.data.groups.filter((group) => !known.has(group.groupId))];
        return { key: asked, state: { kind: "ready", groups, more: outcome.data.more, loadingMore: false, moreError: null } };
      });
    });
  }, [list, arrangement, applied]);

  return { state: list.state, showMore, retry };
}
