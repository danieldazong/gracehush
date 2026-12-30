import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { PostHog, PostHogPersistedProperty } from "posthog-react-native";

import { analyticsEnv } from "@/constants/env";
import { navigationRef } from "@/navigation/navigationRef";
import type { RootStackParamList } from "@/navigation/types";
import {
  isTab,
  sanitizeEvent,
  screenToTrack,
  toEntryFailedCode,
  type AnalyticsEventName,
  type AnalyticsProps,
  type JsonValue,
  type SendableEvent,
} from "@/services/analyticsPolicy";
import { subscribe as subscribeToSync } from "@/services/syncEngine";
import { useEntitlementStore } from "@/store/entitlementStore";
import { useOnboardingStore } from "@/store/onboardingStore";
import { usePlayerStore } from "@/store/playerStore";

// Product analytics (step 34): PostHog, only after the person said yes, and only events from the catalog in
// analyticsPolicy.ts. The client is made the first time consent is granted, never before: the SDK asks PostHog for its
// remote config as soon as a client exists, opted out or not, so a person who never said yes never reaches PostHog. This is
// the only file that imports posthog-react-native.

let client: PostHog | null = null;
let started = false;
// The route the last state change showed, tracked or not, so a return to the same tab after Reflection counts again.
let lastRoute: { name: string; key: string } | null = null;
// Prompt 54, the quiet stretch: a heavy group post or name is never published, and its private sheet can keep the words in the
// person's own journal: New Entry opens with `words` then, so a group's screen followed by New Entry would say what happened. (A
// post the group's leader did not share offers the same way, prompt 50c, and is as quiet.) From that moment nothing is sent, no
// screen and no event, the SDK's own included, until the person is back on the screen they came from (whose key this holds; it is
// not counted again) or on a tab (counted as usual). It hangs on `words` and never on a list of screens. Since 2026-12-30 the private
// sheet can also open as a page over any screen (HeavyMoment): the stretch begins with it, so not even a screen seen twice tells of it.
let quietFrom: string | null = null;
// The entries saved from there, by the id this phone gave them: whatever the server answers about one, and whenever, nothing is
// sent. Held in memory, and forgotten at sign-out.
const keptOut = new Set<string>();
// The devotional whose first play was sent; a replay after the end counts as a new play.
let playedEntryId: string | null = null;
// Development only: what the last events looked like when they left the filter, by name and property keys, never a value.
const recent: { name: string; keys: string[] }[] = [];

function consented(): boolean {
  return analyticsEnv.status === "ok" && useOnboardingStore.getState().analyticsConsent === "granted";
}

function beforeSend(event: SendableEvent): SendableEvent | null {
  if (quietFrom !== null) return null;
  const out = sanitizeEvent(event);
  if (__DEV__ && out !== null) {
    recent.unshift({ name: out.event, keys: Object.keys(out.properties ?? {}).sort() });
    recent.length = Math.min(recent.length, 20);
  }
  return out;
}

function makeClient(token: string, host: string): PostHog {
  return new PostHog(token, {
    host,
    // Off until optIn(): the line of defence if a client ever existed without consent.
    defaultOptIn: false,
    customStorage: AsyncStorage,
    personProfiles: "never",
    disableGeoip: true,
    before_send: beforeSend,
    captureAppLifecycleEvents: true,
    enableSessionReplay: false,
    preloadFeatureFlags: false,
    disableRemoteFeatureFlags: true,
    sendFeatureFlagEvent: false,
    disableSurveys: true,
    setDefaultPersonProperties: false,
    errorTracking: { autocapture: false },
    capturePushNotificationSubscriptions: false,
    capturePushNotificationOpened: false,
    flushAt: 20,
    flushInterval: 30_000,
  });
}

async function applySuperProperties(current: PostHog): Promise<void> {
  const tier = useEntitlementStore.getState().tier;
  const source = useOnboardingStore.getState().acquisitionSource;
  await current.register({
    app_version: Constants.expoConfig?.version ?? "0",
    build: __DEV__ ? "development" : "release",
    ...(tier === null ? {} : { tier }),
    ...(source === null ? {} : { acquisition_source: source }),
  });
  if (tier === null) await current.unregister("tier");
  if (source === null) await current.unregister("acquisition_source");
}

// Onboarding's "How did you hear about GraceHush?" (2026-11-20): sent once per device, and only once the person has said
// yes to sharing. An answer given while sharing is off waits on the phone until the yes; a later sign-out does not send
// it again (the super property keeps it on every event instead).
function sendAcquisitionOnce(): void {
  const { acquisitionSource, acquisitionSent, markAcquisitionSent } = useOnboardingStore.getState();
  if (acquisitionSource === null || acquisitionSent || client === null || !consented()) return;
  track("acquisition_source_answered", { source: acquisitionSource });
  markAcquisitionSent();
}

// Follows the consent: yes makes the client (once) and opts in; no opts out and drops what was still waiting to be sent,
// so nothing leaves the phone after the switch goes off.
function applyConsent(): void {
  if (consented() && analyticsEnv.status === "ok") {
    client ??= makeClient(analyticsEnv.token, analyticsEnv.host);
    void client.optIn();
    void applySuperProperties(client);
    sendAcquisitionOnce();
    return;
  }
  if (client !== null) {
    void client.optOut();
    client.setPersistedProperty(PostHogPersistedProperty.Queue, null);
  }
}

// The one way an event is sent. A no-op without consent or a token.
export function track<N extends AnalyticsEventName>(name: N, props: AnalyticsProps<N>): void {
  if (client === null || !consented() || quietFrom !== null) return;
  const properties: { [key: string]: JsonValue } = props;
  client.capture(name, properties);
}

// New Entry gives the id of an entry whose words came from a group (`words`), before it saves it.
export function keepOutOfAnalytics(clientEntryId: string): void {
  keptOut.add(clientEntryId);
}

// Called by the NavigationContainer on ready and on every state change. Route names only, never params, and only the
// screens analyticsPolicy.ts lists; nothing in a quiet stretch.
export function trackCurrentScreen(): void {
  if (!navigationRef.isReady()) return;
  const route = navigationRef.getCurrentRoute() ?? null;
  if (quietFrom !== null) {
    if (route?.key === quietFrom) {
      quietFrom = null;
      return;
    }
    if (!isTab(route?.name)) return;
    quietFrom = null;
  } else if (
    route?.name === "HeavyMoment" ||
    (route?.name === "NewEntry" && (route.params as RootStackParamList["NewEntry"]).words !== undefined)
  ) {
    quietFrom = lastRoute?.key ?? "";
    return;
  }
  const sameScreen = route?.name === lastRoute?.name;
  lastRoute = route === null ? null : { name: route.name, key: route.key };
  if (sameScreen) return;
  const screen = screenToTrack(route?.name);
  if (screen === null || client === null || !consented()) return;
  void client.screen(screen);
}

// Once, from App.tsx. Until the onboarding store has loaded the saved answer it reads "unset", so nothing is made; the
// subscription below then follows the loaded answer and every later change.
export function startAnalytics(): void {
  if (started) return;
  started = true;
  useOnboardingStore.subscribe((state, previous) => {
    if (state.acquisitionSource !== previous.acquisitionSource && client !== null && consented()) {
      void applySuperProperties(client);
      sendAcquisitionOnce();
    }
    if (state.analyticsConsent === previous.analyticsConsent) return;
    // A devotional played while sharing was off was never sent: the first play after sharing turns on counts.
    if (state.analyticsConsent === "granted") playedEntryId = null;
    applyConsent();
  });
  useEntitlementStore.subscribe((state, previous) => {
    if (state.tier !== previous.tier && client !== null && consented()) void applySuperProperties(client);
  });
  subscribeToSync((event) => {
    if ((event.type === "finished" || event.type === "settled") && keptOut.has(event.clientEntryId)) return;
    if (event.type === "finished" && !event.isCrisis) {
      const input = event.inputType === "audio" ? "voice" : "text";
      // Since 2026-11-09 the audio is made behind the answer, so whether it came is no fact of this moment. Prompt 42: an entry of
      // the person's own the server saved as it is sends entry_saved, once (an edit sends nothing), and never reflection_ready;
      // prompt 44: with the tab it came from and whether it was placed on Prayers.
      if (event.status === "ready") {
        track("reflection_ready", {
          input,
          scripture_verified: event.scriptureVerified,
        });
      } else if (event.status === "prayer" && event.sent === "prayer") {
        track("entry_saved", {
          input,
          source: event.origin ?? "prayers",
          tracked: event.tracked,
        });
      }
    } else if (event.type === "settled" && event.status === "needs_action") {
      track("entry_failed", { code: toEntryFailedCode(event.code) });
    }
  });
  usePlayerStore.subscribe((state, previous) => {
    if (state.status === "playing" && previous.status !== "playing" && state.entryId !== null && state.entryId !== playedEntryId) {
      playedEntryId = state.entryId;
      track("devotional_played", { rate: state.rate });
    } else if (state.status === "ended" && previous.status !== "ended") {
      playedEntryId = null;
      track("devotional_completed", { rate: state.rate });
    }
  });
  if (useOnboardingStore.persist.hasHydrated()) applyConsent();
}

// Sign-out and account deletion (signOutCleanup, last): the next account on this phone gets a new anonymous id. reset()
// also clears the opt-in and the super properties, so the device's consent is applied again. What was already waiting to be
// sent stays, under the old id.
export async function resetAnalytics(): Promise<void> {
  lastRoute = null;
  quietFrom = null;
  keptOut.clear();
  playedEntryId = null;
  if (client === null) return;
  client.reset();
  applyConsent();
}

export type AnalyticsSummary = {
  env: string;
  consent: string;
  client: boolean;
  optedOut: boolean | null;
  queued: number;
  // The last 8 characters of the random id made on the phone (its first characters are a timestamp, the same for two ids
  // made close together), so a sign-out can be seen to change it. Nothing else of the id is shown.
  idTail: string | null;
  recent: string[];
};

// The developer panel's "Analytics (dev)" group: names, keys, counts and the id's tail, never a value.
export function getAnalyticsSummary(): AnalyticsSummary {
  return {
    env: analyticsEnv.status,
    consent: useOnboardingStore.getState().analyticsConsent,
    client: client !== null,
    optedOut: client === null ? null : client.optedOut,
    queued: client === null ? 0 : (client.getPersistedProperty<unknown[]>(PostHogPersistedProperty.Queue) ?? []).length,
    idTail: client === null ? null : client.getDistinctId().slice(-8),
    recent: recent.map((entry) => `${entry.name} [${entry.keys.join(", ")}]`),
  };
}

export async function flushAnalytics(): Promise<void> {
  await client?.flush();
}
