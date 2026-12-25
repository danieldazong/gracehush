import { useAuth } from "@clerk/expo";
import { useEffect, useLayoutEffect } from "react";
import { AppState } from "react-native";

import { refreshFriends, refreshFriendStatus } from "@/data/friendRepository";
import { readGroupsAtSessionStart, refreshGroupsForTap } from "@/data/groupRepository";
import { startAffirmationSchedule, stopAffirmationSchedule } from "@/services/affirmationScheduler";
import { startGroupFacts } from "@/services/groupFacts";
import { setFriendTapRefresh, setGroupTapRefresh } from "@/services/notificationRouting";
import { startPushRegistration } from "@/services/pushRegistration";
import { startReadingReminder } from "@/services/readingReminder";
import { startConnectivity, stopConnectivity } from "@/services/connectivity";
import { startNewReflectionAmbient, stopNewReflectionAmbient } from "@/services/newReflectionAmbient";
import { endOfflineSession, startOfflineSession } from "@/services/offlineSession";
import { syncProfile, syncProfileOnForeground, watchReminderEdits } from "@/services/profileSync";
import { startRealtime, stopRealtime } from "@/services/realtime";
import { startRevenueCat } from "@/services/revenuecat";
import { startPlanWatch } from "@/services/subscriptionSync";
import { setSupabaseSession } from "@/services/supabaseClient";
import { watchPlan } from "@/services/upgradeWatcher";

// Connects the signed-in Clerk user to Supabase and renders nothing. It sits above the navigator, inside
// ClerkProvider and after the splash gate, so the stores it uses have loaded.
export function SupabaseAuthBridge() {
  const { isSignedIn, userId, getToken } = useAuth();
  const signedInUserId = isSignedIn && userId ? userId : null;

  // A layout effect, so the session is set before any screen's own effect asks the repository for the profile.
  useLayoutEffect(() => {
    setSupabaseSession(
      signedInUserId === null ? null : { userId: signedInUserId, getToken: (options) => getToken(options) },
    );
    return () => setSupabaseSession(null);
  }, [signedInUserId, getToken]);

  // NetInfo's answers go to the offline store for as long as the app runs (step 24).
  useEffect(() => {
    startConnectivity();
    return stopConnectivity;
  }, []);

  // The signed-in user's own database and the sync engine that reads it (step 24). Opened before any screen reads it:
  // the Journal waits for it. A different user closes the previous one first.
  useEffect(() => {
    if (signedInUserId === null) return;
    void startOfflineSession(signedInUserId);
    return () => {
      void endOfflineSession();
    };
  }, [signedInUserId]);

  // The work that follows a sign-in, and again when the app returns to the foreground. A failure blocks nothing:
  // the next foreground tries again. Later steps add their lines here.
  useEffect(() => {
    if (signedInUserId === null) return;
    syncProfile();
    const stopWatchingReminders = watchReminderEdits();
    // A plan that turns paid sends what the free limit held back (step 25).
    const stopWatchingPlan = watchPlan(signedInUserId);
    // Purchases are RevenueCat's, for this account (step 30), and the plan watch keeps the server's plan in step with it.
    void startRevenueCat(signedInUserId);
    const stopPlanWatch = startPlanWatch(signedInUserId);
    // The daily affirmation notifications follow this account until the session ends (step 28).
    startAffirmationSchedule(signedInUserId);
    // The reading plans' daily reminder (prompt 45): planned a week ahead from the plan opened last, and planned again as things
    // change, until the session ends.
    const stopReadingReminder = startReadingReminder(signedInUserId);
    // Prompt 48: the group notifications' token and taps, and the phone's facts in its reading groups. The account's groups are
    // read once the database is open, so the token follows them from the session's start, whatever screen is in front.
    const stopPushRegistration = startPushRegistration();
    const stopGroupsRead = readGroupsAtSessionStart();
    const stopGroupFacts = startGroupFacts();
    // Prompt 50: a tapped "You’re in {group}." names a group the phone does not keep yet, so its tap reads the account's groups
    // again first.
    setGroupTapRefresh(refreshGroupsForTap);
    // Prompt 55: whether Friends is open and the account is in it, once a session, so the token follows that too; and a tapped
    // notification of Friends reads them again.
    void refreshFriendStatus(true);
    setFriendTapRefresh(() => void refreshFriends(true));
    // Each reflection made on this phone starts with Gentle Piano at 100% under its devotional (2026-11-20).
    startNewReflectionAmbient();
    // Realtime follows this account's entries while the app is in front (step 33): it waits for its own conditions.
    startRealtime(signedInUserId);
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") syncProfileOnForeground();
    });
    return () => {
      subscription.remove();
      stopWatchingReminders();
      stopWatchingPlan();
      stopPlanWatch();
      stopAffirmationSchedule();
      stopReadingReminder();
      stopPushRegistration();
      stopGroupsRead();
      stopGroupFacts();
      setGroupTapRefresh(null);
      setFriendTapRefresh(null);
      stopNewReflectionAmbient();
      void stopRealtime();
    };
  }, [signedInUserId]);

  return null;
}
