import { useUser } from "@clerk/expo";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { GROUP_REFRESH_MS } from "@/constants/app";
import {
  countMyGroupPosts,
  loadThread,
  openGroup,
  readMyGroups,
  refreshGroupStatus,
  refreshMyGroups,
  subscribeGroups,
  type GroupOpenState,
  type MyGroup,
} from "@/data/groupRepository";
import { selectGroupsOpen, useGroupStore } from "@/store/groupStore";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import type { GroupThreadPost } from "@/types";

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
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const key = day === null ? null : `${groupId}:${day}`;
  // The thread shown, by its group and day: a new day starts empty, so one day's posts never show under another's heading, and
  // an answer for a day no longer shown is dropped.
  const [thread, setThread] = useState<{ key: string | null; posts: GroupThreadPost[] | null; loading: boolean }>({
    key,
    posts: null,
    loading: true,
  });
  if (thread.key !== key) setThread({ key, posts: null, loading: true });

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) => setAppActive(status === "active"));
    return () => subscription.remove();
  }, []);

  const refresh = useCallback(async () => {
    if (day === null) return;
    const asked = `${groupId}:${day}`;
    const answer = await loadThread(groupId, day);
    setThread((current) => (current.key === asked ? { key: asked, posts: answer, loading: false } : current));
  }, [groupId, day]);

  // While the screen is focused: read now, then every 30 seconds while the app is active and the Discussion shown.
  useFocusEffect(
    useCallback(() => {
      if (!appActive || !shown || day === null) return;
      void refresh();
      const timer = setInterval(() => void refresh(), GROUP_REFRESH_MS);
      return () => clearInterval(timer);
    }, [appActive, shown, day, refresh]),
  );

  const update = useCallback((change: (shownPosts: GroupThreadPost[]) => GroupThreadPost[]) => {
    setThread((current) => ({ ...current, posts: change(current.posts ?? []) }));
  }, []);

  return { posts: thread.posts, loading: thread.loading, refresh, update };
}
