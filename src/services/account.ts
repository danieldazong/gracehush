import { deleteAccount as deleteAccountOnServer, exportData } from "@/api/journalApi";
import { copy } from "@/constants/copy";
import { forgetPrayerMemory } from "@/data/friendPrayerRepository";
import { forgetFriendMemory } from "@/data/friendRepository";
import { forgetGroupMemory } from "@/data/groupRepository";
import { simulateWrite } from "@/data/journalRepository";
import { getDataSource, takeMockPrayerMutationFailure } from "@/data/mock/scenario";
import { forgetScholarSession } from "@/data/scholarRepository";
import { clearBibleText } from "@/db/bibleText";
import { deleteUserDatabase } from "@/db/database";
import { clearAffirmations } from "@/services/affirmationScheduler";
import { resetAnalytics } from "@/services/analytics";
import { deleteAllDevotionalAudio } from "@/services/devotionalAudio";
import { forgetGuidedPrayer } from "@/services/guidedPrayer";
import { endOfflineSession } from "@/services/offlineSession";
import { cancelProfileSync, pauseProfileSync, resumeProfileSync } from "@/services/profileSync";
import { removePushTokenAtSignOut } from "@/services/pushRegistration";
import { startRealtime, stopRealtime } from "@/services/realtime";
import { deleteAllRecordings } from "@/services/recordingFiles";
import { endRevenueCatSession } from "@/services/revenuecat";
import { clearScholarAudio } from "@/services/scholarPlayer";
import { endLiveTalk } from "@/services/scholarTalk";
import { startPlanWatch, stopPlanWatch } from "@/services/subscriptionSync";
import { getSupabaseUserId } from "@/services/supabaseClient";
import { isSyncEngineStarted, startSyncEngine, stopSyncEngine } from "@/services/syncEngine";
import { clearReadingAudio } from "@/services/readingPlayer";
import { clearReadingReminder } from "@/services/readingReminder";
import { clearTrialReminder } from "@/services/trialReminder";
import { clearVerseAudio } from "@/services/verseAudio";
import { stopWholeBible } from "@/services/wholeBible";
import { deleteWordPictures } from "@/services/wordCardShare";
import { useBibleStore } from "@/store/bibleStore";
import { useOnboardingStore } from "@/store/onboardingStore";
import { usePlayerStore } from "@/store/playerStore";
import { useProfilePrefsStore } from "@/store/profilePrefsStore";
import { useReadingStore } from "@/store/readingStore";
import type { RepoResult } from "@/types";

// Profile's two account actions, and the cleanup every sign-out shares. The export and the deletion run on the server (step 31:
// export-data and delete-account, called through src/api/journalApi.ts). The mock data source keeps the step 15 mocks, which a
// release build never reaches.

// How long a mock request waits, so a dialog shows its spinner.
const ACCOUNT_REQUEST_MS = 600;
// The mock export's link: a placeholder, development only.
const MOCK_EXPORT_URL = "https://example.com/gracehush-journal.zip";

// What Profile needs of a finished export: the one-hour link, and whether audio was left out or the ZIP was handed back again.
export type ExportLink = { url: string; expiresAt: string; partial: boolean; reused: boolean };

function failureCode(code: string): "NETWORK" | "UNAUTHORIZED" | "UNKNOWN" {
  return code === "NETWORK" || code === "UNAUTHORIZED" ? code : "UNKNOWN";
}

// A ZIP of everything the person has, prayers, answered dates and gratitude notes included, and a link to it. The mock shares
// the dev failure flag with the mock data's writes ("Fail next save (dev)").
export async function requestDataExport(): Promise<RepoResult<ExportLink>> {
  if (getDataSource() === "mock") {
    await simulateWrite(ACCOUNT_REQUEST_MS);
    if (takeMockPrayerMutationFailure()) return { ok: false, code: "NETWORK", message: copy.profile.errors.export };
    const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
    return { ok: true, data: { url: MOCK_EXPORT_URL, expiresAt, partial: false, reused: false } };
  }
  const result = await exportData();
  if (!result.ok) return { ok: false, code: failureCode(result.code), message: copy.profile.errors.export };
  const { url, expiresAt, partial, reused } = result.data;
  return { ok: true, data: { url, expiresAt, partial, reused } };
}

// Deletes the account for good: its files, its rows, its RevenueCat customer and its Clerk user (delete-account). The caller
// signs out of Clerk afterwards. The caller has also asked Apple for a one-time code when the person signed in with Apple (step
// 35): it goes to that one request and nowhere else. The mock source has no use for it.
//
// First this phone stops its own background work, so nothing it does can make the account's data again while the server
// deletes it: the sync engine (a reflection being prepared makes the profile row), the plan watch (a sync re-reads RevenueCat,
// which makes a customer), Realtime (the deletion sends a message for every entry, step 33) and the profile sync (it makes the
// profile row). A success, or UNAUTHORIZED (the account or its session is already gone), runs the sign-out cleanup and forgets
// the account's settings kept on this phone: signing out is always safe. A failure clears nothing and starts again what was
// stopped.
export async function deleteAccount(appleAuthorizationCode: string | null = null): Promise<RepoResult<null>> {
  if (getDataSource() === "mock") return await deleteMockAccount();
  const userId = getSupabaseUserId();
  const engineWasRunning = isSyncEngineStarted();
  stopSyncEngine();
  stopPlanWatch();
  await stopRealtime();
  if (userId !== null) pauseProfileSync(userId);
  const result = await deleteAccountOnServer(appleAuthorizationCode);
  if (result.ok || result.code === "UNAUTHORIZED") {
    await signOutCleanup();
    if (userId !== null) useProfilePrefsStore.getState().forgetUser(userId);
    return { ok: true, data: null };
  }
  resumeProfileSync();
  if (engineWasRunning) startSyncEngine();
  if (userId !== null) {
    startPlanWatch(userId);
    startRealtime(userId);
  }
  return { ok: false, code: failureCode(result.code), message: copy.profile.errors.delete };
}

// The step 15 mock: it waits, honours "Fail next save (dev)" and clears the phone as a real deletion does. It never deletes the
// real Clerk user.
async function deleteMockAccount(): Promise<RepoResult<null>> {
  await simulateWrite(ACCOUNT_REQUEST_MS);
  if (takeMockPrayerMutationFailure()) return { ok: false, code: "NETWORK", message: copy.profile.errors.delete };
  const userId = getSupabaseUserId();
  await signOutCleanup();
  if (userId !== null) useProfilePrefsStore.getState().forgetUser(userId);
  return { ok: true, data: null };
}

// Everything that belongs to the signed-in user and must not outlive the session. It runs before Clerk's
// signOut() for both sign out and account deletion, and never touches the onboarding store: that one is
// device-level (AGENTS.md, Authentication Rules). Steps 17, 24, 26, 28, 30, 33 and 34 each add their line (step 27's is
// inside the player store's stop()), and prompt 48 the push token's.
export async function signOutCleanup(): Promise<void> {
  // A live talk with Scholar ends first (step 39): its microphone closes and the server is told while the session still works.
  // Nothing of a talk is kept on the phone.
  await endLiveTalk();
  // Realtime stops next (step 33), before the database and the token go: a message on its way, or a read it started, then
  // writes nothing.
  await stopRealtime();
  // The phone's push token goes next (prompt 48), while the session still works, so the account's group notifications stop
  // reaching this phone: within five seconds, and never a failure (offline it moves at the next registration on this phone).
  await removePushTokenAtSignOut();
  // A reminder edit that has not reached the server belongs to the account that made it: it must never be sent to
  // the next account that signs in on this phone. (The reminder times are device-wide. An unsent setting is kept
  // per user in the prefs store and is sent when that account signs in again.)
  cancelProfileSync();
  useOnboardingStore.getState().discardUnsyncedReminders();
  // The sync engine stops first, so nothing is sent or written while the files go. Then this user's database is deleted
  // with its key (the outbox, the cached entries and every written word in them: step 24), and every recording on this
  // phone: a prayer must not outlive the session (step 23). A take that is still being made cannot be running here: Sign
  // Out is on Profile, and New Entry, which owns the recorder, is a screen above the tabs. Profile has already asked
  // when reflections that were never sent would be lost.
  const userId = getSupabaseUserId();
  await endOfflineSession();
  if (userId !== null) await deleteUserDatabase(userId);
  await deleteAllRecordings();
  // A full reset of the player: the sound stops, the lock screen is cleared and the player is released, and the position,
  // the speed and the session's ambient choice go, with the ambient bed and Profile's preview (step 27). Then the
  // devotionals downloaded to this phone, and any download still running (step 26): a prayer's audio must not outlive the
  // session either.
  usePlayerStore.getState().stop();
  await deleteAllDevotionalAudio();
  // The day's readings (prompt 46): the voice stops, the playlist is released with its lock-screen card, and the parts
  // downloaded to this phone go. Which readings a person listens to is theirs.
  await clearReadingAudio();
  // The verse of the day's own file (prompt 51), and its voice.
  clearVerseAudio();
  // The day's guided prayer (prompt 58), whose voice stopped with the readings' player: its words and its parts.
  forgetGuidedPrayer();
  // The whole Bible kept for the search (prompt 53): what is on its way stops, and the files go. The words are public, but a file's
  // name says which translation this account chose.
  stopWholeBible();
  await clearBibleText();
  // Scholar (step 38): its voice stops and the parts it read are deleted, and the turn in flight and the uploads this session
  // remembers go with the session. Conversations themselves live on the server and nothing of them is kept on the phone.
  clearScholarAudio();
  forgetScholarSession();
  // The picture of the word card made for the last share (2026-11-20): it holds a headline and a verse from this account's
  // reflection, so it goes with the session too.
  deleteWordPictures();
  // The Bible tab (prompt 43): the chapter this account read last is forgotten, so the next account's Bible opens at its own place.
  // The chapters kept for reading offline went with the database above.
  useBibleStore.getState().forget();
  // The reading plans (prompt 45): which plan led and the reminder's switch and time are this account's; the plans, the ticks and
  // the plan files went with the database above.
  useReadingStore.getState().forget();
  // Reading groups (prompt 47): what other members wrote (held in memory only), the server switch's answer and an invitation
  // code waiting for sign-in. The person's kept groups went with the database above.
  forgetGroupMemory();
  // Friends (prompt 55): who they are (held in memory only), the two flags and a friend's code waiting for sign-in. Prompt 56: what
  // friends ask each other to pray for, and the words being typed.
  forgetPrayerMemory();
  forgetFriendMemory();
  // The affirmation notifications this account scheduled, and the ones still in the notification center (step 28): an
  // affirmation must not reach the phone, or open, after its account has gone.
  await clearAffirmations();
  // The trial-end reminder (2026-11-18): it names this account's trial, so it must not reach the phone after the account has gone.
  await clearTrialReminder();
  // The reading plans' daily reminder (prompt 45): it names this account's plan, so it goes too, waiting or shown.
  await clearReadingReminder();
  // RevenueCat (step 30): the plan watch stops, so nothing asks the server about this account any more, then RevenueCat logs
  // out of it and the entitlement it reported is forgotten.
  stopPlanWatch();
  await endRevenueCatSession();
  // Analytics (step 34): a new anonymous id for the next account on this phone; the device's consent is applied again.
  await resetAnalytics();
}
