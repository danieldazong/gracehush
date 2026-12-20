import { Linking } from "react-native";

import { navigationRef } from "@/navigation/navigationRef";
import { useGroupStore } from "@/store/groupStore";
import { inviteCodeFromUrl } from "@/utils/groupCode";

// A reading group's invitation link (prompt 47): https://gracehush.com/join/{code} opens GraceHush (a universal link). The link
// that opened the app is read at launch, and later ones while it is open. Its code waits in memory (the group store, never
// written to the phone) until the person is signed in and the signed-in screens are up, then the join screen opens with it; a
// link for anything else is left alone. Nothing is logged or tracked about a link.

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
  const code = inviteCodeFromUrl(url);
  if (code === null) return;
  useGroupStore.getState().setPendingCode(code);
  openPendingInvite();
}

// Also called by the NavigationContainer when it is ready and when its state changes (the signed-in screens mounting).
export function openPendingInvite(): void {
  const code = useGroupStore.getState().pendingCode;
  if (code === null || !navigationRef.isReady()) return;
  if (!navigationRef.getRootState()?.routeNames.includes("ReadingGroupJoin")) return;
  useGroupStore.getState().setPendingCode(null);
  navigationRef.navigate("ReadingGroupJoin", { code });
}
