import { registerPush } from "@/api/journalApi";
import { PUSH_SIGN_OUT_LIMIT_MS } from "@/constants/app";
import { isDatabaseOpen } from "@/db/database";
import * as groupDb from "@/db/groupDb";
import { setGroupTapLookup } from "@/services/notificationRouting";
import {
  addPushTokenChangeListener,
  canUsePush,
  getNotificationPermission,
  getPushToken,
  requestNotificationPermission,
} from "@/services/notifications";
import { useFriendStore } from "@/store/friendStore";
import { useGroupStore } from "@/store/groupStore";

// The phone's push token for the notifications of the reading groups (prompt 48, Decision 10) and of Friends (prompt 55). A token is
// asked for and sent to register-push only while the account is in at least one reading group or in Friends, and notifications are
// allowed: after a create or a join, after the first name for friends, once a session when the account's groups or its place in
// Friends are read (a sign-in or an app start), and when Apple gives the phone a new one. When it is in neither, the token this
// phone sent goes.
// A failure waits for the next of those moments. At sign-out the token goes first, while the session still works, within
// PUSH_SIGN_OUT_LIMIT_MS; offline it stays until it moves to the next account that registers this phone, or Expo reports it gone.
// An iPhone build only (canUsePush: never Android, never Expo Go). The token lives in memory alone and is never logged; the phone
// keeps only a flag that it sent one (groupStore's pushSent), so a later session can take it back.

let live = false;
// The token this phone sent for the account in this session, and whether the once-a-session registration is done.
let sent: string | null = null;
let registeredThisSession = false;
// One registration at a time.
let running: Promise<void> | null = null;

const inFriends = (): boolean => useFriendStore.getState().joined;

async function inAGroup(): Promise<boolean> {
  try {
    return (await groupDb.listGroups()).length > 0;
  } catch {
    return false;
  }
}

// Sends the phone's token, when notifications are allowed and a token can be had.
function register(): Promise<void> {
  if (running !== null) return running;
  running = (async () => {
    if ((await getNotificationPermission()) !== "granted") return;
    const token = await getPushToken();
    if (token === null || !live) return;
    const result = await registerPush({ token, platform: "ios" });
    if (!result.ok || !live) return;
    sent = token;
    registeredThisSession = true;
    useGroupStore.getState().setPushSent(true);
  })().finally(() => {
    running = null;
  });
  return running;
}

// Takes back the token this phone sent: the one of this session, or, after a restart, the phone's own token once more.
async function remove(): Promise<void> {
  if (running !== null) await running;
  const token = sent ?? (useGroupStore.getState().pushSent ? await getPushToken() : null);
  if (token === null) return;
  const result = await registerPush({ token, remove: true });
  if (!result.ok) return;
  sent = null;
  registeredThisSession = false;
  useGroupStore.getState().setPushSent(false);
}

// Once a session, when the account's database is open (services/SupabaseAuthBridge): a new token from Apple is sent again while
// the account is in a group or in Friends, and a tapped group notification opens its group only when the group is one of this
// account's.
export function startPushRegistration(): () => void {
  live = true;
  setGroupTapLookup(async (groupId) => (await groupDb.listGroups()).some((group) => group.id === groupId));
  const stopListening = addPushTokenChangeListener(() => {
    void inAGroup().then((member) => ((member || inFriends()) && live ? register() : undefined));
  });
  return () => {
    stopListening();
    setGroupTapLookup(null);
    live = false;
    sent = null;
    registeredThisSession = false;
  };
}

// After a group was created or joined (data/groupRepository.ts), or the person has their first name for friends
// (data/friendRepository.ts): on a phone that never answered the notification question, the group's screen or the Friends view asks
// it (Decision 9; `ask` leaves the word there); where notifications are allowed, the token is sent, unless this session sent it
// already (the server keeps it for the account); a "no" is respected.
export async function pushAfterJoin(ask: () => void): Promise<void> {
  if (!canUsePush() || !live) return;
  const permission = await getNotificationPermission();
  if (permission === "undetermined") ask();
  else if (permission === "granted" && !registeredThisSession) await register();
}

// The question's "Allow notifications": the system's own question, then the token when the answer is yes. The system asks once, so
// the question goes from the group's screen and from the Friends view alike.
export async function allowPushNotifications(): Promise<void> {
  useGroupStore.getState().setAskNotifications(false);
  useFriendStore.getState().setAskNotifications(false);
  if ((await requestNotificationPermission()) === "granted" && live) await register();
}

// The token is sent once a session while the account is in a group or in Friends, and taken back when it is in neither.
function follow(wanted: boolean): void {
  if (!wanted) void remove();
  else if (!registeredThisSession) void register();
}

// The account's groups were read from the server (refreshMyGroups).
export function pushGroupsRead(count: number): void {
  if (live) follow(count > 0 || inFriends());
}

// The account's place in Friends was read, or changed (data/friendRepository.ts). Before the database is open nobody knows whether
// there is a group, so nothing is taken back then: the groups' own read decides.
export function pushFriendsRead(): void {
  if (!live) return;
  if (inFriends()) follow(true);
  else if (isDatabaseOpen()) void inAGroup().then((member) => (live && !member && !inFriends() ? follow(false) : undefined));
}

// Sign-out (signOutCleanup), right after the live talk and Realtime end: the token goes while the session still works. Never
// longer than PUSH_SIGN_OUT_LIMIT_MS, and never a failure: sign-out goes on whatever happens.
export async function removePushTokenAtSignOut(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, PUSH_SIGN_OUT_LIMIT_MS);
  });
  await Promise.race([remove().catch(() => undefined), limit]);
  clearTimeout(timer);
  sent = null;
  registeredThisSession = false;
  useGroupStore.getState().setPushSent(false);
}
