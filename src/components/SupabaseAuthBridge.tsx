import { useAuth } from "@clerk/expo";
import { useEffect, useLayoutEffect } from "react";
import { AppState } from "react-native";

import { startAffirmationSchedule, stopAffirmationSchedule } from "@/services/affirmationScheduler";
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
      stopNewReflectionAmbient();
      void stopRealtime();
    };
  }, [signedInUserId]);

  return null;
}
