import { Linking } from "react-native";

import { navigationRef } from "@/navigation/navigationRef";
import { useFriendStore } from "@/store/friendStore";
import { useGroupStore } from "@/store/groupStore";
import { friendCodeFromUrl, inviteCodeFromUrl } from "@/utils/groupCode";

// A reading group's invitation link (prompt 47): https://gracehush.com/join/{code} opens GraceHush (a universal link). The link
// that opened the app is read at launch, and later ones while it is open. Its code waits in memory (the group store, never
// written to the phone) until the person is signed in and the signed-in screens are up, then the join screen opens with it; a
// link for anything else is left alone. Nothing is logged or tracked about a link. A friend's link (prompt 55),
// https://gracehush.com/friend/{code}, does the same: its code waits in the friend store and opens the invitation. On an iPhone that
// opened the website's page for the link in place of the app, the page's "Open the app" brings the same code (utils/groupCode.ts).

// Once, when the app starts (App.tsx).
export function startGroupLinks(): () => void {
  const subscription = Linking.addEventListener("url", ({ url }) => receive(url));
  Linking.getInitialURL()
    .then((url) => {
      if (url) receive(url);
    })
    .catch(() => {
      // No link opened the app.
    });
  return () => subscription.remove();
}

function receive(url: string): void {
  const groupCode = inviteCodeFromUrl(url);
  const friendCode = friendCodeFromUrl(url);
  if (groupCode !== null) useGroupStore.getState().setPendingCode(groupCode);
  else if (friendCode !== null) useFriendStore.getState().setPendingCode(friendCode);
  else return;
  openPendingInvite();
}

// Also called by the NavigationContainer when it is ready and when its state changes (the signed-in screens mounting).
export function openPendingInvite(): void {
  const groupCode = useGroupStore.getState().pendingCode;
  const friendCode = useFriendStore.getState().pendingCode;
  if ((groupCode === null && friendCode === null) || !navigationRef.isReady()) return;
  if (!navigationRef.getRootState()?.routeNames.includes("ReadingGroupJoin")) return;
  if (groupCode !== null) {
    useGroupStore.getState().setPendingCode(null);
    navigationRef.navigate("ReadingGroupJoin", { code: groupCode });
  }
  if (friendCode !== null) {
    useFriendStore.getState().setPendingCode(null);
    navigationRef.navigate("FriendInvite", { code: friendCode });
  }
}
