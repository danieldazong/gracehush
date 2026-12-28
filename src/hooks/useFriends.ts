import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useSyncExternalStore } from "react";
import { AppState } from "react-native";

import { readFriends, refreshFriends, refreshFriendStatus, subscribeFriends, type FriendsSeen } from "@/data/friendRepository";
import { selectFriendsOpen, useFriendStore } from "@/store/friendStore";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";

// Whether anything of Friends shows (prompt 55): only once the server has said it is open. Asked when the screen takes focus, and
// again when the internet comes back; the repository asks at most once a day.
export function useFriendsOpen(): boolean {
  const open = useFriendStore(selectFriendsOpen);
  const canSend = useOfflineStore(selectCanSend);
  useFocusEffect(
    useCallback(() => {
      if (canSend) void refreshFriendStatus();
    }, [canSend]),
  );
  return open;
}

// The person's friends, their requests and the people in their groups, as this session has read them.
export function useFriends(): FriendsSeen {
  return useSyncExternalStore(subscribeFriends, readFriends);
}

// Whether the Plans tab has a "Friends" chip: only while Friends is open. When the tab takes focus, and when the app returns to the
// front with it open, the friends are read again, at most once a minute: for someone in Friends whichever chip shows, for the count on
// it, and for anyone else while theirs does (`showing`).
export function useFriendsChip(showing: boolean): boolean {
  const open = useFriendsOpen();
  const joined = useFriendStore((state) => state.joined);
  const canSend = useOfflineStore(selectCanSend);
  const reads = canSend && open && (joined || showing);
  useFocusEffect(
    useCallback(() => {
      if (!reads) return undefined;
      void refreshFriends();
      const appState = AppState.addEventListener("change", (status) => {
        if (status === "active") void refreshFriends();
      });
      return () => appState.remove();
    }, [reads]),
  );
  return open;
}
