// The step 34 checks: product analytics. They run the app's real TypeScript (the policy and its filter, the client wrapper, the
// env check, and the onboarding and entitlement stores) against a fake posthog-react-native 4.85.1: a PostHog class that records
// its constructor options and every call, runs `before_send` on what it captures, keeps a queue, drops events while opted out,
// and clears what reset() clears (the opt-in, the super properties and the id, never the queue). The sync engine, the navigation
// ref and the player store are small stand-ins a check drives itself. Nothing reaches PostHog or the network.
//
//   node --no-warnings supabase/tests/analytics/run.cjs
//   GRACEHUSH_REPO=<a copy of the repo> node --no-warnings supabase/tests/analytics/run.cjs
process.env.TZ = "UTC";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const REPO = process.env.GRACEHUSH_REPO ?? path.resolve(__dirname, "..", "..", "..");
process.env.GRACEHUSH_REPO = REPO;
const { makeEnv } = require("../profile-sync/loader.cjs");
const zustand = require(path.join(REPO, "node_modules", "zustand"));

// A made-up token of the right shape, never a real one.
const TOKEN = "phc_TestToken0123456789abcdefABCDEF";
const EU = "https://eu.i.posthog.com";
const US = "https://us.i.posthog.com";

let passed = 0;
const failures = [];
let stopped = false;

async function test(name, run) {
  // ONLY=<text> runs the checks whose name holds that text (ONLY="a|b" runs those holding either).
  if (process.env.ONLY !== undefined && !process.env.ONLY.split("|").some((part) => name.includes(part))) return;
  if (stopped) return;
  let limit;
  try {
    await Promise.race([
      run(),
      new Promise((_, reject) => {
        limit = setTimeout(() => reject(new Error("the check never finished: a promise was never settled")), 10000);
      }),
    ]);
    passed += 1;
  } catch (error) {
    failures.push(`${name}\n    ${String(error && error.stack ? error.stack : error).split("\n").slice(0, 7).join("\n    ")}`);
    if (process.env.FAILFAST) stopped = true;
  } finally {
    clearTimeout(limit);
  }
}

async function settle(rounds = 6) {
  for (let i = 0; i < rounds; i += 1) await new Promise((resolve) => setImmediate(resolve));
}

// ------------------------------------------------------------------ the fake SDK
// What posthog-react-native 4.85.1 adds to an event before before_send runs (React Native, with expo-device and without
// expo-application or expo-localization): the library, the OS and the device, the screen size, the session, the
// person-profile flag and the location flag. Locale and time zone are listed too, so the filter is seen to drop them.
const SDK_PROPERTIES = {
  $lib: "posthog-react-native",
  $lib_version: "4.85.1",
  $os: "iOS",
  $os_name: "iOS",
  $os_version: "26.1",
  $device_type: "Mobile",
  $device_name: "iPhone15,2",
  $device_manufacturer: "Apple",
  $is_emulator: false,
  $screen_height: 852,
  $screen_width: 393,
  $locale: "en-NG",
  $timezone: "Africa/Lagos",
  $session_id: "0192f0aa-0000-7000-8000-00000000abcd",
  $is_identified: false,
  $process_person_profile: false,
  $geoip_disable: true,
  $sr_debug: "replay",
};

function makePostHog() {
  const instances = [];
  let ids = 0;
  const nextId = () => {
    ids += 1;
    return `0192f0aa-1111-7aaa-8bbb-cccc${String(ids).padStart(8, "0")}`;
  };
  class PostHog {
    constructor(token, options) {
      this.token = token;
      this.options = options;
      this.calls = [];
      this.queue = [];
      this.sent = [];
      this.superProperties = {};
      this.session = {};
      this.distinctId = nextId();
      this.optedOut = !(options?.defaultOptIn ?? true);
      instances.push(this);
    }
    record(...args) {
      this.calls.push(args);
    }
    async optIn() {
      this.record("optIn");
      this.optedOut = false;
    }
    async optOut() {
      this.record("optOut");
      this.optedOut = true;
    }
    capture(...args) {
      this.record("capture", ...args);
      this.enqueue(args[0], args[1]);
    }
    enqueue(event, properties) {
      // The SDK drops an event captured while opted out.
      if (this.optedOut) return;
      const message = {
        uuid: `uuid-${this.calls.length}`,
        event,
        properties: { ...SDK_PROPERTIES, ...this.superProperties, ...this.session, ...(properties ?? {}) },
        $set: { $device_name: "iPhone15,2" },
        $set_once: { $initial_os: "iOS" },
        timestamp: new Date(0),
      };
      const out = this.options?.before_send ? this.options.before_send(message) : message;
      if (out !== null && out !== undefined) this.queue.push(out);
    }
    async screen(...args) {
      this.record("screen", ...args);
      // The SDK keeps the last screen's name for the session, so later events carry it.
      this.session.$screen_name = args[0];
      this.enqueue("$screen", { ...(args[1] ?? {}), $screen_name: args[0] });
    }
    async register(properties) {
      this.record("register", properties);
      Object.assign(this.superProperties, properties);
    }
    async unregister(key) {
      this.record("unregister", key);
      delete this.superProperties[key];
    }
    // As in 4.85.1: a new anonymous id, and every stored value cleared but the queue (the opt-in and the super properties go).
    reset() {
      this.record("reset");
      this.distinctId = nextId();
      this.superProperties = {};
      this.session = {};
      this.optedOut = !(this.options?.defaultOptIn ?? true);
    }
    setPersistedProperty(key, value) {
      this.record("setPersistedProperty", key, value);
      if (key === "queue") this.queue = value ?? [];
    }
    getPersistedProperty(key) {
      return key === "queue" ? this.queue : undefined;
    }
    getDistinctId() {
      return this.distinctId;
    }
    async flush() {
      this.record("flush");
      this.sent.push(...this.queue);
      this.queue = [];
    }
  }
  return {
    instances,
    module: { __esModule: true, PostHog, PostHogPersistedProperty: { Queue: "queue" } },
  };
}

// ------------------------------------------------------------------ one world per check
function setPostHogEnv(token, host) {
  if (token === undefined) delete process.env.EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN;
  else process.env.EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN = token;
  if (host === undefined) delete process.env.EXPO_PUBLIC_POSTHOG_HOST;
  else process.env.EXPO_PUBLIC_POSTHOG_HOST = host;
}

// `consent` is what the onboarding store has saved on the phone (version 3), or undefined for a fresh install. `saved` adds
// fields to that save and makes it version 5 (the acquisition answer, 2026-11-20). A token or host given as undefined means
// the variable is not set (a destructuring default would put the test token back).
function world(options = {}) {
  const { consent, saved } = options;
  const token = "token" in options ? options.token : TOKEN;
  const host = "host" in options ? options.host : US;
  setPostHogEnv(token, host);
  const posthog = makePostHog();
  const listeners = new Set();
  const sync = {
    __esModule: true,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const nav = { ready: true, route: undefined, key: undefined, params: undefined };
  const navigation = {
    __esModule: true,
    navigationRef: {
      isReady: () => nav.ready,
      getCurrentRoute: () =>
        nav.route === undefined
          ? undefined
          : { key: nav.key ?? `${nav.route}-1`, name: nav.route, params: nav.params ?? { entryId: "entry-secret" } },
    },
  };
  const player = zustand.create(() => ({ entryId: null, status: "idle", rate: 1 }));
  const stored =
    consent === undefined
      ? {}
      : {
          "gracehush.onboarding": JSON.stringify({
            state: {
              hasCompletedOnboarding: true,
              completedAt: "2026-10-31T09:00:00.000Z",
              reminders: { morning: "08:00", afternoon: "13:00", evening: "20:00" },
              permissionsPromptedAt: null,
              remindersSyncedAt: null,
              remindersDirty: false,
              analyticsConsent: consent,
              ...(saved ?? {}),
            },
            version: saved === undefined ? 3 : 5,
          }),
        };
  const env = makeEnv({
    stored,
    fakes: {
      "posthog-react-native": posthog.module,
      "expo-constants": { __esModule: true, default: { expoConfig: { version: "1.0.0" } } },
      "@/services/syncEngine": sync,
      "@/navigation/navigationRef": navigation,
      "@/store/playerStore": { __esModule: true, usePlayerStore: player },
    },
  });
  return {
    env,
    posthog,
    nav,
    player,
    emit: (event) => [...listeners].forEach((listener) => listener(event)),
    analytics: () => env.use("@/services/analytics"),
    policy: () => env.use("@/services/analyticsPolicy"),
    onboarding: () => env.use("@/store/onboardingStore").useOnboardingStore,
    entitlement: () => env.use("@/store/entitlementStore").useEntitlementStore,
    client: () => posthog.instances[0],
    // What the app does at launch: App.tsx starts analytics, and the onboarding store loads its saved state meanwhile.
    async start() {
      this.onboarding();
      this.analytics().startAnalytics();
      await settle();
    },
    // The events that left the filter and wait in the queue, by name.
    queued: () => (posthog.instances[0]?.queue ?? []).map((event) => event.event),
    captures: () => (posthog.instances[0]?.calls ?? []).filter((call) => call[0] === "capture"),
  };
}

// A message shaped like what the SDK hands to before_send.
function message(event, properties = {}, extra = {}) {
  return { uuid: "u-1", event, properties: { ...SDK_PROPERTIES, ...properties }, timestamp: new Date(0), ...extra };
}

const ALLOWED_COMMON = [
  "$lib",
  "$lib_version",
  "$os",
  "$os_name",
  "$os_version",
  "$device_type",
  "$session_id",
  "$is_identified",
  "$screen_name",
  "tier",
  "app_version",
  "build",
  "acquisition_source",
  "$process_person_profile",
  "$geoip_disable",
];

// ================================================================== the policy (pure)
async function policyChecks() {
  await test("policy: a valid catalog event keeps its own properties and the allowed SDK ones, loses $set and $set_once, and the two flags are forced", async () => {
    const { sanitizeEvent } = world().policy();
    const out = sanitizeEvent(
      message("devotional_played", { rate: 1.2, tier: "pro", app_version: "1.0.0", build: "release" }, { $set: { a: 1 }, $set_once: { b: 2 } }),
    );
    assert.notEqual(out, null);
    assert.equal(out.event, "devotional_played");
    assert.equal(out.uuid, "u-1");
    assert.equal(out.properties.rate, 1.2);
    assert.equal(out.properties.$lib, "posthog-react-native");
    assert.equal(out.properties.$os_version, "26.1");
    assert.equal(out.properties.tier, "pro");
    assert.equal(out.properties.$process_person_profile, false);
    assert.equal(out.properties.$geoip_disable, true);
    assert.equal(out.$set, undefined);
    assert.equal(out.$set_once, undefined);
    for (const key of Object.keys(out.properties)) assert.ok(ALLOWED_COMMON.includes(key) || key === "rate", key);
  });

  await test("policy: unknown events, every SDK event outside the list, and the names __proto__, constructor and the empty string are dropped", async () => {
    const { sanitizeEvent } = world().policy();
    for (const name of [
      "entry_submitted",
      "crisis_shown",
      "$autocapture",
      "$exception",
      "$feature_flag_called",
      "$identify",
      "$create_alias",
      "$groupidentify",
      "$pageview",
      "$snapshot",
      "$opt_in",
      "survey sent",
      "Application Installed",
      "Application Updated",
      "Deep Link Opened",
      "__proto__",
      "constructor",
      "toString",
      "hasOwnProperty",
      "",
    ]) {
      assert.equal(sanitizeEvent(message(name, {})), null, name);
    }
  });

  await test("policy: ids, words, device details, the network address and location fields are dropped", async () => {
    const { sanitizeEvent } = world().policy();
    const out = sanitizeEvent(
      message("prayer_marked_answered", {
        has_note: true,
        entry_id: "00000000-0000-4000-8000-000000000001",
        note: "a gratitude note",
        title: "A prayer",
        distinct_id: "user_abc",
        $ip: "102.89.1.1",
        $geoip_city_name: "Lagos",
        $set: { email: "a@b.c" },
        $app_version: "1.0.0",
        $app_build: "1",
      }),
    );
    assert.notEqual(out, null);
    for (const key of [
      "entry_id",
      "note",
      "title",
      "distinct_id",
      "$ip",
      "$geoip_city_name",
      "$set",
      "$device_name",
      "$device_manufacturer",
      "$is_emulator",
      "$screen_height",
      "$screen_width",
      "$locale",
      "$timezone",
      "$sr_debug",
      "$app_version",
      "$app_build",
    ]) {
      assert.equal(key in out.properties, false, key);
    }
    assert.equal(out.properties.has_note, true);
  });

  await test("policy: a value outside its list, a wrong type, or a missing property drops the whole event", async () => {
    const { sanitizeEvent } = world().policy();
    const dropped = [
      ["devotional_played", { rate: 1.5 }],
      ["devotional_played", { rate: "1" }],
      ["devotional_completed", {}],
      ["ambient_changed", { sound: "rain", source: "profile" }],
      ["ambient_changed", { sound: "soft-rain", source: "settings" }],
      ["ambient_changed", { sound: "soft-rain" }],
      ["reflection_ready", { input: "audio", scripture_verified: true }],
      ["reflection_ready", { input: "text", scripture_verified: "yes" }],
      ["reflection_ready", { input: "text" }],
      ["entry_saved", { input: "audio", source: "today", tracked: true }],
      ["entry_saved", { input: "text", source: "home", tracked: true }],
      ["entry_saved", { input: "text", source: "today", tracked: "yes" }],
      ["entry_saved", { input: "text" }],
      ["entry_saved", {}],
      ["entry_failed", { code: "AI_UNAVAILABLE" }],
      ["affirmation_favorited", {}],
      ["affirmation_notification_opened", { slot: "midday" }],
      ["paywall_viewed", { source: "limit_reached" }],
      ["purchase_completed", { plan: "weekly", trial: false }],
      ["purchase_completed", { plan: "annual" }],
      ["purchase_failed", { code: "STORE_PROBLEM" }],
      ["restore_completed", { found: 1 }],
      ["onboarding_completed", { permissions_prompted: null }],
      ["reflection_deleted", { source: "journal" }],
      // How a live talk ended is one of five words (goodbye since 2026-11-26: Scholar's goodbye closed it).
      ["scholar_talk_ended", { length: "under_1", ended_by: "farewell" }],
      ["scholar_talk_ended", { length: "under_1" }],
      // Prompt 45: a plan started says its arrangement, its span and whether it began today or at the beginning, from the lists.
      ["reading_plan_started", { arrangement: "traditional", span: "1_year" }],
      ["reading_plan_started", { arrangement: "classic", span: "1_year", start: "today" }],
      ["reading_plan_started", { arrangement: "traditional", span: "5_years", start: "today" }],
      ["reading_plan_started", { arrangement: "traditional", span: "1_year", start: "tomorrow" }],
      // 2026-12-30: a group begins like any plan, today or on a day picked; the calendar's "beginning" is said no more.
      ["reading_plan_started", { arrangement: "traditional", span: "1_year", start: "beginning" }],
      ["reading_plan_started", { arrangement: "short-02", span: "days", start: "today" }],
      ["reading_plan_started", { arrangement: "short", span: "7", start: "today" }],
      ["reading_plan_finished", { arrangement: "grief", span: "days" }],
      // Prompt 46: a day's readings read aloud say the kind of voice alone, one of two words.
      ["reading_listen_started", {}],
      ["reading_listen_started", { voice: "elevenlabs" }],
      // Prompt 43b: the narrators' recordings are gone, so a listen is always Google's voice.
      ["reading_listen_started", { voice: "recorded" }],
      // Prompt 43b: a translation is one of the four codes, never another or a name.
      ["bible_translation_changed", { translation: "NIV" }],
      ["bible_translation_changed", { translation: "King James Version" }],
      ["bible_translation_changed", { translation: 3 }],
      ["bible_translation_changed", {}],
    ];
    for (const [name, props] of dropped) assert.equal(sanitizeEvent(message(name, props)), null, `${name} ${JSON.stringify(props)}`);
    const kept = [
      ["devotional_played", { rate: 0.8 }],
      ["devotional_completed", { rate: 1 }],
      ["ambient_changed", { sound: "off", source: "now_playing" }],
      ["reflection_ready", { input: "voice", scripture_verified: false }],
      ["entry_saved", { input: "voice", source: "prayers", tracked: true }],
      ["entry_saved", { input: "text", source: "today", tracked: false }],
      ["entry_failed", { code: "OTHER" }],
      ["affirmation_notification_opened", { slot: "afternoon" }],
      ["purchase_failed", { code: "CANCELLED" }],
      ["data_export_requested", {}],
      ["scholar_talk_ended", { length: "under_1", ended_by: "goodbye" }],
      ["scholar_talk_ended", { length: "1_to_5", ended_by: "person" }],
      ["reading_plan_started", { arrangement: "balanced", span: "6_months", start: "today" }],
      ["reading_plan_started", { arrangement: "balanced", span: "6_months", start: "date" }],
      ["reading_plan_started", { arrangement: "short", span: "days", start: "today" }],
      ["reading_plan_finished", { arrangement: "short", span: "days" }],
      ["reading_day_completed", {}],
      ["reading_listen_started", { voice: "google" }],
      ["reading_group_created", {}],
      ["reading_group_joined", {}],
      ["group_post_sent", {}],
      ["encouragement_sent", {}],
      ["group_join_requested", {}],
      ["friend_added", {}],
      ["prayer_request_shared", {}],
      ["prayer_prayed", {}],
      ["prayer_request_answered", {}],
      ["friend_share_sent", { kind: "verse" }],
      ["friend_share_sent", { kind: "plan" }],
      ["friend_reaction_sent", {}],
      ["guided_prayer_started", {}],
      ["guided_prayer_finished", {}],
      ["bible_milestone_reached", {}],
      ["bible_translation_changed", { translation: "BSB" }],
      ["bible_translation_changed", { translation: "KJV" }],
      ["bible_translation_changed", { translation: "WEB" }],
      ["bible_translation_changed", { translation: "ASV" }],
    ];
    for (const [name, props] of kept) assert.notEqual(sanitizeEvent(message(name, props)), null, `${name} ${JSON.stringify(props)}`);
    // Prompt 43b: the translation event keeps the code alone: never a book, a chapter or what is read.
    const chose = sanitizeEvent(message("bible_translation_changed", { translation: "KJV", bookId: "JHN", chapter: 3 }));
    assert.deepEqual(Object.keys(chose.properties).filter((key) => ["translation", "bookId", "chapter"].includes(key)), ["translation"]);
    assert.equal(chose.properties.translation, "KJV");
    // Prompt 46: a property the catalog does not name is stripped, as on every event: the plan a person listens to never goes.
    const listen = sanitizeEvent(message("reading_listen_started", { voice: "google", plan: "traditional-order" }));
    assert.equal(listen.properties.voice, "google");
    assert.equal("plan" in listen.properties, false, "the plan is stripped from reading_listen_started");
    // 2026-12-28: a plan started on a day the person picked says so, and never which day.
    assert.equal(sanitizeEvent(message("reading_plan_started", { arrangement: "balanced", span: "6_months", start: "2027-01-01" })), null);
    const picked = sanitizeEvent(message("reading_plan_started", { arrangement: "balanced", span: "6_months", start: "date", startsOn: "2027-01-01" }));
    assert.deepEqual([picked.properties.start, "startsOn" in picked.properties], ["date", false]);
    // Prompt 47: the group events keep nothing of their own: never a group, a name, a post's words or a day.
    for (const name of ["reading_group_created", "reading_group_joined", "group_post_sent"]) {
      const out = sanitizeEvent(message(name, { groupId: "g", name: "Grace Group", body: "words", day: 3, planId: "p" }));
      assert.notEqual(out, null, name);
      for (const key of ["groupId", "name", "body", "day", "planId"]) assert.equal(key in out.properties, false, `${name} ${key}`);
    }
    // Prompt 48: encouragement keeps nothing of its own either: never the line, the group, who sent it or who received it.
    const cheer = sanitizeEvent(message("encouragement_sent", { line: "praying", groupId: "g", recipientId: "u", name: "Ruth" }));
    assert.notEqual(cheer, null);
    for (const key of ["line", "groupId", "recipientId", "name"]) assert.equal(key in cheer.properties, false, `encouragement_sent ${key}`);
    // Prompt 50: a request to join keeps nothing of its own: never the group, a search, a filter, the name asked with or the answer.
    const asked = sanitizeEvent(
      message("group_join_requested", { groupId: "g", query: "grace", arrangement: "balanced", displayName: "Ruth", answer: "ok" }),
    );
    assert.notEqual(asked, null);
    for (const key of ["groupId", "query", "arrangement", "displayName", "answer"]) {
      assert.equal(key in asked.properties, false, `group_join_requested ${key}`);
    }
    // Prompt 55: two people became friends, and nothing of who, how, or how many.
    const added = sanitizeEvent(message("friend_added", { userId: "u", displayName: "Ruth", code: "ABCD2345", by: "link", friends: 3 }));
    // Prompt 56: praying for each other, the same: never a word, a name, how many, or a request's id.
    for (const name of ["prayer_request_shared", "prayer_prayed", "prayer_request_answered"]) {
      const given = { words: "Pray for my interview", requestId: "r", line: "I got the job", userId: "u", friends: 3, kept: true, heavy: false };
      const kept = sanitizeEvent(message(name, given));
      for (const key of Object.keys(given)) assert.equal(key in kept.properties, false, `${name} ${key}`);
    }
    // Prompt 57: something shared with friends, by its kind alone, and a heart: never which verse or plan, or whose.
    for (const [name, props] of [["friend_share_sent", { kind: "verse" }], ["friend_reaction_sent", {}]]) {
      const given = { book: "JHN", chapter: 3, first: 16, reference: "John 3:16", planId: "short-01", shareId: "s", userId: "u", friends: 3 };
      const kept = sanitizeEvent(message(name, { ...props, ...given }));
      for (const key of Object.keys(given)) assert.equal(key in kept.properties, false, `${name} ${key}`);
    }
    for (const kind of ["heart", "John 3:16", "short-01", undefined]) assert.equal(sanitizeEvent(message("friend_share_sent", { kind })), null, String(kind));
    // Prompt 58: a guided prayer was started, or heard to its end, and nothing of it: never which verse or day, how long, or a silence.
    for (const name of ["guided_prayer_started", "guided_prayer_finished"]) {
      const given = { prayer: "PSA-46-10-10", reference: "Psalm 46:10", date: "2026-12-24", seconds: 170, skipped: 2, moment: 11, version: "a" };
      const kept = sanitizeEvent(message(name, given));
      assert.notEqual(kept, null, name);
      for (const key of Object.keys(given)) assert.equal(key in kept.properties, false, `${name} ${key}`);
    }
    // Prompt 59: this phone's own mark made a milestone of the year, and nothing of it: never the number, the date or what was read.
    const reached = { days: 30, count: 30, date: "2027-03-14", on: "2027-03-14", kind: "new", testament: "new", book: "JHN", chapter: 3, planId: "traditional-order", quiet: true };
    const milestone = sanitizeEvent(message("bible_milestone_reached", reached));
    assert.notEqual(milestone, null);
    for (const key of Object.keys(reached)) assert.equal(key in milestone.properties, false, `bible_milestone_reached ${key}`);
    assert.notEqual(added, null);
    for (const key of ["userId", "displayName", "code", "by", "friends"]) assert.equal(key in added.properties, false, `friend_added ${key}`);
    // Never an event for a heavy post, a refused post, a report or a block; nor for a push, a sharing switch or a notification
    // question (prompt 48).
    for (const name of [
      "group_post_heavy",
      "group_post_refused",
      "group_post_reported",
      "group_member_blocked",
      "push_registered",
      "group_sharing_changed",
      "group_notifications_allowed",
      // Prompt 50: nothing for a search, a listing, a welcome, a decline or a report of a group.
      "group_search",
      "group_listing_changed",
      "group_request_welcomed",
      "group_request_declined",
      "group_reported",
      // Prompt 55: nothing for a request, "Not now", a friend removed, a block, a report, a name or leaving.
      "friend_requested",
      "friend_request_passed",
      "friend_removed",
      "friend_blocked",
      "friend_reported",
      "friends_joined",
      "friends_left",
      // Prompt 56: nothing for a request that was heavy, refused, removed, reported or taken back.
      "prayer_request_heavy",
      "prayer_request_refused",
      "prayer_request_removed",
      "prayer_request_reported",
    ]) {
      assert.equal(sanitizeEvent(message(name, {})), null, name);
    }
  });

  await test("policy: data_export_requested keeps no property of its own, and an extra one is dropped", async () => {
    const { sanitizeEvent } = world().policy();
    const out = sanitizeEvent(message("data_export_requested", { size_bytes: 123, partial: true }));
    assert.notEqual(out, null);
    assert.equal("size_bytes" in out.properties, false);
    assert.equal("partial" in out.properties, false);
    // Prompt 45: a day read keeps nothing of its own either: never the plan, the day or the journey.
    const completed = sanitizeEvent(message("reading_day_completed", { day: 73, planId: "traditional-order", journeyId: "j" }));
    assert.notEqual(completed, null);
    for (const key of ["day", "planId", "journeyId"]) assert.equal(key in completed.properties, false, key);
  });

  // 2026-12-30: what a person reads about usage data says exactly what is true. Each event carries a random id made on the phone.
  await test("policy: the words about usage data say that it is off until turned on and not linked to a name, an email or an account, and never call it anonymous: the two switches, and the Privacy Policy wherever it names the events", async () => {
    const read = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8").replace(/\r\n/g, "\n");
    const words = read("src/constants/copy.ts");
    const policy = read("docs/privacy-policy.md");
    assert.ok(words.includes('title: "Share my answer and usage data",'), "the switch in the setup");
    assert.ok(words.includes('subtitle: "Not linked to your account. Never your words, prayers or recordings.",'), "the switch in Profile");
    for (const [name, text] of [["the app", words], ["the policy", policy]]) assert.equal(/anonym/i.test(text), false, `${name} calls something anonymous`);
    for (const line of [
      "Sharing usage data is your choice, and it is off until you turn it on. You can turn it on with a switch when you set up the app, and you can turn it on or off at any time with the Share Usage Data switch in Profile. (Versions before 1.6 ask on your first visit to the Journal.) When sharing is on, the app sends PostHog, our analytics provider, events from a fixed list, which are not linked to your name, email or account: which of these screens you open (",
      "whether you began today or on a day you picked, never the day)",
      "- To improve GraceHush, from the usage events in section 1.4, only if you opted in.",
      "| Usage analytics, stored in the United States | The events in section 1.4 |",
      "Usage events are kept for 12 months.",
      "| Internet or app activity | Usage events, only if you opt in | Improving GraceHush |",
    ]) assert.ok(policy.includes(line), line.slice(0, 80));
  });

  await test("policy: $screen keeps only a tracked name, and is dropped for Reflection, a Scholar conversation, Support Resources, Onboarding, Sign In, the tabs and no name", async () => {
    const { sanitizeEvent, TRACKED_SCREENS } = world().policy();
    // Prompt 45: the chapter screen and the reading plans’ three screens are named, never which plan or day. Prompt 47: a
    // reading group, Create and Join, never which group; prompt 48 a group's Sharing and notifications; prompt 50 Find a group,
    // never its search or filter; prompt 54 Find a plan and a short plan’s page, never which plan, group or saved plan; prompt 58 the
    // guided prayer, the same for everyone, never its date; and since 2026-12-28 the Plans tab, never which of its chips (21 in all).
    // Friends' two screens (prompt 55) are not among them.
    assert.deepEqual(
      [...TRACKED_SCREENS],
      ["Journal", "Scholar", "Prayers", "Bible", "Plans", "Profile", "NewEntry", "NowPlaying", "Paywall", "BibleChapter", "GuidedPrayer", "ReadingPlanStart", "ReadingPlan", "ReadingDay", "ReadingPlanFind", "ReadingPlanPreview", "ReadingGroup", "ReadingGroupCreate", "ReadingGroupJoin", "GroupSharing", "ReadingGroupFind"],
    );
    const find = sanitizeEvent(message("$screen", { $screen_name: "ReadingGroupFind", query: "grace", arrangement: "balanced" }));
    assert.equal(find.properties.$screen_name, "ReadingGroupFind");
    for (const key of ["query", "arrangement"]) assert.equal(key in find.properties, false, `ReadingGroupFind ${key}`);
    for (const screen of ["ReadingGroup", "GroupSharing"]) {
      const group = sanitizeEvent(message("$screen", { $screen_name: screen, groupId: "g", name: "Grace Group", section: "today" }));
      assert.equal(group.properties.$screen_name, screen);
      for (const key of ["groupId", "name", "section"]) assert.equal(key in group.properties, false, `${screen} ${key}`);
    }
    for (const screen of ["ReadingPlanFind", "ReadingPlanPreview"]) {
      const plan = sanitizeEvent(message("$screen", { $screen_name: screen, planId: "short-02", saved: true, group: "feelings" }));
      assert.equal(plan.properties.$screen_name, screen);
      for (const key of ["planId", "saved", "group"]) assert.equal(key in plan.properties, false, `${screen} ${key}`);
    }
    const prayer = sanitizeEvent(message("$screen", { $screen_name: "GuidedPrayer", date: "2026-12-24", reference: "Psalm 46:10" }));
    assert.equal(prayer.properties.$screen_name, "GuidedPrayer");
    for (const key of ["date", "reference"]) assert.equal(key in prayer.properties, false, `GuidedPrayer ${key}`);
    const day = sanitizeEvent(message("$screen", { $screen_name: "ReadingDay", journeyId: "j", day: 73, planId: "traditional-order" }));
    assert.equal(day.properties.$screen_name, "ReadingDay");
    for (const key of ["journeyId", "day", "planId"]) assert.equal(key in day.properties, false, key);
    // The Bible tab (prompt 43) is named, and nothing about what is read leaves the phone with it.
    const bible = sanitizeEvent(message("$screen", { $screen_name: "Bible", bookId: "JHN", chapter: 3, reference: "John 3:16" }));
    assert.equal(bible.properties.$screen_name, "Bible");
    for (const key of ["bookId", "chapter", "reference"]) assert.equal(key in bible.properties, false, key);
    for (const name of TRACKED_SCREENS) {
      const out = sanitizeEvent(message("$screen", { $screen_name: name, entryId: "x" }));
      assert.notEqual(out, null, name);
      assert.equal(out.properties.$screen_name, name);
      assert.equal("entryId" in out.properties, false);
    }
    for (const name of ["Reflection", "Conversation", "CrisisResources", "Onboarding", "SignIn", "MainTabs", "", undefined]) {
      assert.equal(sanitizeEvent(message("$screen", name === undefined ? {} : { $screen_name: name })), null, String(name));
    }
  });

  await test("policy: Scholar's two events keep only their fixed values, and the Paywall may say it came from Scholar", async () => {
    const { sanitizeEvent } = world().policy();
    const started = sanitizeEvent(message("scholar_conversation_started", { source: "reflection", conversationId: "c-1", text: "hello" }));
    assert.notEqual(started, null);
    assert.equal(started.properties.source, "reflection");
    assert.equal("conversationId" in started.properties, false, "never an id");
    assert.equal("text" in started.properties, false, "never a word of the conversation");
    assert.equal(sanitizeEvent(message("scholar_conversation_started", { source: "chat" })), null, "a source outside the list is dropped");
    const sent = sanitizeEvent(message("scholar_message_sent", { mode: "voice", turn: "follow_up", heavy: true }));
    assert.notEqual(sent, null);
    assert.deepEqual([sent.properties.mode, sent.properties.turn], ["voice", "follow_up"]);
    assert.equal("heavy" in sent.properties, false, "nothing about a heavy moment rides along");
    assert.equal(sanitizeEvent(message("scholar_message_sent", { mode: "text" })), null, "both properties are required");
    assert.equal(sanitizeEvent(message("scholar_message_sent", { mode: "video", turn: "first" })), null);
    assert.equal(sanitizeEvent(message("scholar_message_sent", { mode: "text", turn: "third" })), null, "a turn outside its list");
    assert.notEqual(sanitizeEvent(message("paywall_viewed", { source: "scholar" })), null);
    assert.equal(sanitizeEvent(message("paywall_viewed", { source: "chat" })), null);
  });

  await test("policy: the session's $screen_name rides along on other events only when it is a tracked screen", async () => {
    const { sanitizeEvent } = world().policy();
    assert.equal(sanitizeEvent(message("restore_completed", { found: true, $screen_name: "Profile" })).properties.$screen_name, "Profile");
    const fromReflection = sanitizeEvent(message("restore_completed", { found: true, $screen_name: "Reflection" }));
    assert.notEqual(fromReflection, null);
    assert.equal("$screen_name" in fromReflection.properties, false);
  });

  await test("policy: Application Opened loses its url, and the lifecycle events keep only the common properties", async () => {
    const { sanitizeEvent } = world().policy();
    const opened = sanitizeEvent(message("Application Opened", { url: "exp://192.168.1.5:8081", from_background: false }));
    assert.notEqual(opened, null);
    assert.equal("url" in opened.properties, false);
    assert.equal("from_background" in opened.properties, false);
    assert.notEqual(sanitizeEvent(message("Application Became Active", {})), null);
    assert.notEqual(sanitizeEvent(message("Application Backgrounded", {})), null);
  });

  await test("policy: the flags are forced whatever came in, and the super properties keep only their own values", async () => {
    const { sanitizeEvent } = world().policy();
    const out = sanitizeEvent(
      message("restore_completed", {
        found: false,
        $process_person_profile: true,
        $geoip_disable: false,
        $is_identified: true,
        tier: "enterprise",
        app_version: "1.0.0-beta.1",
        build: "staging",
        acquisition_source: "a friend at work",
        $lib: "x".repeat(65),
      }),
    );
    assert.equal(out.properties.$process_person_profile, false);
    assert.equal(out.properties.$geoip_disable, true);
    for (const key of ["$is_identified", "tier", "app_version", "build", "acquisition_source", "$lib"]) {
      assert.equal(key in out.properties, false, key);
    }
    const good = sanitizeEvent(
      message("restore_completed", { found: false, tier: "trial", app_version: "1.0", build: "development", acquisition_source: "church" }),
    );
    assert.equal(good.properties.acquisition_source, "church");
    assert.equal(good.properties.tier, "trial");
    assert.equal(good.properties.app_version, "1.0");
    assert.equal(good.properties.build, "development");
    assert.equal(good.properties.$is_identified, false);
  });

  await test("policy: acquisition_source_answered keeps one of the ten answers and nothing else; any other value drops it", async () => {
    const { sanitizeEvent } = world().policy();
    const answers = ["tiktok", "instagram", "facebook", "youtube", "google", "app_store", "friend_family", "church", "other", "skipped"];
    for (const source of answers) {
      const out = sanitizeEvent(message("acquisition_source_answered", { source }));
      assert.notEqual(out, null, source);
      assert.equal(out.properties.source, source);
    }
    for (const source of ["TikTok", "twitter", "my pastor Dan", "", null, 3, undefined, "__proto__"]) {
      assert.equal(sanitizeEvent(message("acquisition_source_answered", { source })), null, String(source));
    }
    const extra = sanitizeEvent(message("acquisition_source_answered", { source: "church", name: "Grace Fellowship" }));
    assert.equal(extra.properties.name, undefined, "a word beside the answer is dropped");
    const app = world().env.use("@/constants/app");
    assert.deepEqual([...app.ACQUISITION_SOURCES], answers, "the list the store and the filter share");
  });

  await test("policy: screenToTrack and toEntryFailedCode", async () => {
    const { screenToTrack, toEntryFailedCode } = world().policy();
    assert.equal(screenToTrack("Journal"), "Journal");
    assert.equal(screenToTrack("NowPlaying"), "NowPlaying");
    assert.equal(screenToTrack("Reflection"), null);
    assert.equal(screenToTrack("CrisisResources"), null);
    assert.equal(screenToTrack(undefined), null);
    assert.equal(screenToTrack(""), null);
    for (const code of ["TOO_SHORT", "NO_SPEECH", "PAYLOAD_TOO_LARGE", "AUDIO_NOT_FOUND", "UNREADABLE"]) assert.equal(toEntryFailedCode(code), code);
    for (const code of ["INVALID_REQUEST", "METHOD_NOT_ALLOWED", "OTHER", "AI_UNAVAILABLE", "", null]) assert.equal(toEntryFailedCode(code), "OTHER", String(code));
  });

  await test("policy: the input is not changed", async () => {
    const { sanitizeEvent } = world().policy();
    const input = message("devotional_played", { rate: 1, $device_name: "iPhone" }, { $set: { a: 1 } });
    const before = JSON.stringify(input);
    sanitizeEvent(input);
    assert.equal(JSON.stringify(input), before);
  });
}

// ================================================================== env
async function envChecks() {
  await test("env: checkAnalyticsEnv answers missing, invalid and ok, and never echoes the token", async () => {
    const { checkAnalyticsEnv } = world().env.use("@/constants/env");
    assert.equal(checkAnalyticsEnv("", "").status, "missing");
    assert.equal(checkAnalyticsEnv("  ", " ").status, "missing");
    const personal = checkAnalyticsEnv("phx_PersonalKey0123456789abcdefABCDEF", US);
    assert.equal(personal.status, "invalid");
    assert.ok(personal.message.includes("personal API key"));
    assert.ok(!personal.message.includes("PersonalKey0123"), "the key itself is never in the message");
    for (const [token, host] of [
      ["abc", US],
      ["phc_short", US],
      [TOKEN, ""],
      ["", US],
      [TOKEN, "https://us.posthog.com"],
      [TOKEN, "https://eu.posthog.com"],
      [TOKEN, "https://us.i.posthog.com/batch"],
      [TOKEN, "http://us.i.posthog.com"],
      [TOKEN, "https://app.posthog.com"],
    ]) {
      const result = checkAnalyticsEnv(token, host);
      assert.equal(result.status, "invalid", `${token.slice(0, 4)} ${host}`);
      assert.ok(!result.message.includes(TOKEN), "the token is never in the message");
    }
    assert.deepEqual(checkAnalyticsEnv(` ${TOKEN} `, `${EU}/`), { status: "ok", token: TOKEN, host: EU });
    assert.deepEqual(checkAnalyticsEnv(TOKEN, `${US}//`), { status: "ok", token: TOKEN, host: US });
  });

  await test("env: analyticsEnv reads the two variables by their full names", async () => {
    assert.equal(world({ token: undefined, host: undefined }).env.use("@/constants/env").analyticsEnv.status, "missing");
    assert.equal(world({ token: TOKEN, host: US }).env.use("@/constants/env").analyticsEnv.status, "ok");
    assert.equal(world({ token: "phx_PersonalKey0123456789abcdef", host: US }).env.use("@/constants/env").analyticsEnv.status, "invalid");
    const source = fs.readFileSync(path.join(REPO, "src", "constants", "env.ts"), "utf8");
    assert.ok(source.includes("process.env.EXPO_PUBLIC_POSTHOG_PROJECT_TOKEN"));
    assert.ok(source.includes("process.env.EXPO_PUBLIC_POSTHOG_HOST"));
  });
}

// ================================================================== the stored answer
async function storeChecks() {
  await test("store: a fresh install is unset; the answer is saved as version 5; reset clears it", async () => {
    const w = world({ token: undefined, host: undefined });
    const store = w.onboarding();
    await store.persist.rehydrate();
    assert.equal(store.getState().analyticsConsent, "unset");
    store.getState().setAnalyticsConsent("granted");
    assert.equal(store.getState().analyticsConsent, "granted");
    await settle();
    const saved = JSON.parse(w.env.storage.get("gracehush.onboarding"));
    assert.equal(saved.version, 5);
    assert.equal(saved.state.analyticsConsent, "granted");
    assert.equal(saved.state.acquisitionSource, null);
    assert.equal(saved.state.acquisitionSent, false);
    store.getState().setAnalyticsConsent("declined");
    assert.equal(store.getState().analyticsConsent, "declined");
    store.getState().resetOnboarding();
    assert.equal(store.getState().analyticsConsent, "unset");
  });

  await test("store: a version 2 save migrates to unset and keeps everything else; a bad value reads as unset", async () => {
    const v2 = {
      state: {
        hasCompletedOnboarding: true,
        completedAt: "2026-10-20T09:00:00.000Z",
        reminders: { morning: "07:15", afternoon: "13:00", evening: "20:00" },
        permissionsPromptedAt: "2026-10-20T09:00:00.000Z",
        remindersSyncedAt: null,
        remindersDirty: true,
      },
      version: 2,
    };
    const a = makeEnv({ stored: { "gracehush.onboarding": JSON.stringify(v2) } });
    const storeA = a.use("@/store/onboardingStore").useOnboardingStore;
    await storeA.persist.rehydrate();
    assert.equal(storeA.getState().analyticsConsent, "unset");
    assert.equal(storeA.getState().hasCompletedOnboarding, true);
    assert.equal(storeA.getState().reminders.morning, "07:15");
    assert.equal(storeA.getState().remindersDirty, true);
    for (const [value, expected] of [
      ["granted", "granted"],
      ["declined", "declined"],
      ["yes", "unset"],
      [true, "unset"],
      [null, "unset"],
      ["__proto__", "unset"],
    ]) {
      const b = makeEnv({ stored: { "gracehush.onboarding": JSON.stringify({ state: { ...v2.state, analyticsConsent: value }, version: 3 }) } });
      const storeB = b.use("@/store/onboardingStore").useOnboardingStore;
      await storeB.persist.rehydrate();
      assert.equal(storeB.getState().analyticsConsent, expected, String(value));
    }
  });
}

// ================================================================== consent and the client
const DECISION_4 = {
  host: US,
  defaultOptIn: false,
  personProfiles: "never",
  disableGeoip: true,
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
};

async function consentChecks() {
  await test("consent: with no token no PostHog is ever made, whatever the answer, and track and screens do nothing", async () => {
    const w = world({ token: undefined, host: undefined, consent: "granted" });
    await w.start();
    w.onboarding().getState().setAnalyticsConsent("declined");
    w.onboarding().getState().setAnalyticsConsent("granted");
    await settle();
    w.analytics().track("restore_completed", { found: true });
    w.nav.route = "Journal";
    w.analytics().trackCurrentScreen();
    assert.equal(w.posthog.instances.length, 0);
  });

  await test("consent: a personal API key in the token makes no client, even with the answer yes", async () => {
    const w = world({ token: "phx_PersonalKey0123456789abcdef", host: US, consent: "granted" });
    await w.start();
    w.analytics().track("restore_completed", { found: true });
    assert.equal(w.posthog.instances.length, 0);
  });

  await test("consent: unset or declined at start makes no client, and nothing is tracked", async () => {
    for (const consent of [undefined, "unset", "declined"]) {
      const w = world({ consent });
      await w.start();
      w.analytics().track("data_export_requested", {});
      w.nav.route = "Journal";
      w.analytics().trackCurrentScreen();
      w.emit({ type: "finished", clientEntryId: "c", entryId: "e", status: "ready", sent: "entry", isCrisis: false, inputType: "text", scriptureVerified: true });
      w.player.setState({ entryId: "e1", status: "playing", rate: 1 });
      await settle();
      assert.equal(w.posthog.instances.length, 0, String(consent));
    }
  });

  await test("consent: yes at start (once the store has loaded) makes one client with exactly the options of decision 4, opts in and registers the super properties", async () => {
    const w = world({ consent: "granted" });
    w.entitlement().getState().start("user_a", "test_store");
    w.entitlement().getState().setEntitlement("user_a", "pro", null);
    await w.start();
    assert.equal(w.posthog.instances.length, 1);
    const client = w.client();
    assert.equal(client.token, TOKEN);
    const { before_send: beforeSend, customStorage, ...rest } = client.options;
    assert.deepEqual(rest, DECISION_4);
    assert.equal(typeof beforeSend, "function");
    assert.equal(customStorage, w.env.use("@react-native-async-storage/async-storage").default, "the app's AsyncStorage");
    assert.equal(client.optedOut, false);
    assert.ok(client.calls.some((call) => call[0] === "optIn"));
    assert.deepEqual(client.superProperties, { app_version: "1.0.0", build: "development", tier: "pro" });
  });

  await test("consent: the client waits for the saved answer to load, then follows it", async () => {
    const w = world({ consent: "granted" });
    w.onboarding();
    w.analytics().startAnalytics();
    // Nothing is decided before the store has loaded.
    assert.equal(w.posthog.instances.length, 0);
    await settle();
    assert.equal(w.posthog.instances.length, 1);
  });

  await test("consent: yes given later (the Profile switch) makes the client then, with no tier while the plan is unknown", async () => {
    const w = world({ consent: "unset" });
    await w.start();
    assert.equal(w.posthog.instances.length, 0);
    w.onboarding().getState().setAnalyticsConsent("granted");
    await settle();
    assert.equal(w.posthog.instances.length, 1);
    assert.equal(w.client().optedOut, false);
    assert.deepEqual(w.client().superProperties, { app_version: "1.0.0", build: "development" });
  });

  await test("consent: no after yes opts out and empties the queue, sends nothing more and makes no second client; yes again opts the same client in", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    w.analytics().track("restore_completed", { found: true });
    assert.deepEqual(w.queued(), ["restore_completed"]);
    const capturesBefore = w.captures().length;
    w.onboarding().getState().setAnalyticsConsent("declined");
    await settle();
    const client = w.client();
    assert.equal(client.optedOut, true);
    assert.ok(client.calls.some((call) => call[0] === "optOut"));
    assert.ok(client.calls.some((call) => call[0] === "setPersistedProperty" && call[1] === "queue" && call[2] === null));
    assert.deepEqual(w.queued(), [], "what was waiting is gone");
    w.analytics().track("restore_completed", { found: false });
    w.nav.route = "Prayers";
    w.analytics().trackCurrentScreen();
    w.player.setState({ entryId: "e1", status: "playing", rate: 1 });
    w.emit({ type: "finished", clientEntryId: "c", entryId: "e", status: "ready", sent: "entry", isCrisis: false, inputType: "text", scriptureVerified: true });
    await settle();
    assert.equal(w.captures().length, capturesBefore, "nothing more is captured");
    assert.equal(client.calls.filter((call) => call[0] === "screen").length, 0);
    await client.flush();
    assert.deepEqual(client.sent, [], "nothing left the phone");
    w.onboarding().getState().setAnalyticsConsent("granted");
    await settle();
    assert.equal(w.posthog.instances.length, 1, "the same client");
    assert.equal(client.optedOut, false);
    w.analytics().track("data_export_requested", {});
    assert.deepEqual(w.queued(), ["data_export_requested"]);
  });

  await test("consent: track hands the catalog event to the SDK as given, and the filter drops what the type system would not allow", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    w.analytics().track("reflection_ready", { input: "voice", scripture_verified: true });
    w.analytics().track("devotional_played", { rate: 2 });
    w.analytics().track("made_up_event", { anything: "x" });
    const capture = w.captures()[0];
    assert.deepEqual(capture.slice(1), ["reflection_ready", { input: "voice", scripture_verified: true }]);
    assert.deepEqual(w.queued(), ["reflection_ready"]);
    const queued = w.client().queue[0];
    assert.equal(queued.properties.$process_person_profile, false);
    assert.equal(queued.properties.$geoip_disable, true);
    assert.equal(queued.$set, undefined);
    for (const key of Object.keys(queued.properties)) {
      assert.ok(ALLOWED_COMMON.includes(key) || ["input", "scripture_verified"].includes(key), key);
    }
  });
}

// ================================================================== sign-out
async function resetChecks() {
  await test("reset: with sharing on, reset() gives a new id and the consent is applied again (opt in, then the super properties)", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    const client = w.client();
    const before = client.getDistinctId();
    await w.analytics().resetAnalytics();
    await settle();
    const index = client.calls.findIndex((call) => call[0] === "reset");
    assert.ok(index >= 0);
    const after = client.calls.slice(index + 1).map((call) => call[0]);
    assert.ok(after.includes("optIn"), after.join(","));
    assert.ok(after.includes("register"), after.join(","));
    assert.notEqual(client.getDistinctId(), before);
    assert.equal(client.optedOut, false);
    assert.equal(client.superProperties.app_version, "1.0.0");
  });

  await test("reset: with sharing off it stays opted out with an empty queue; without a client nothing happens", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    w.onboarding().getState().setAnalyticsConsent("declined");
    await settle();
    await w.analytics().resetAnalytics();
    await settle();
    const client = w.client();
    const index = client.calls.findIndex((call) => call[0] === "reset");
    const after = client.calls.slice(index + 1).map((call) => call[0]);
    assert.ok(after.includes("optOut"), after.join(","));
    assert.ok(!after.includes("optIn"));
    assert.equal(client.optedOut, true);
    assert.deepEqual(w.queued(), []);
    const none = world({ consent: "declined" });
    await none.start();
    await none.analytics().resetAnalytics();
    assert.equal(none.posthog.instances.length, 0);
  });
}

// ================================================================== how they heard about GraceHush (2026-11-20)
async function sourceChecks() {
  const answered = (w) => w.captures().filter((call) => call[1] === "acquisition_source_answered").map((call) => call[2]);

  await test("source: the store keeps one of the ten answers, reads anything else as no answer, and the reset clears both fields", async () => {
    const w = world({ token: undefined, host: undefined });
    const store = w.onboarding();
    await store.persist.rehydrate();
    assert.equal(store.getState().acquisitionSource, null);
    assert.equal(store.getState().acquisitionSent, false);
    store.getState().setAcquisitionSource("church");
    store.getState().markAcquisitionSent();
    await settle();
    const saved = JSON.parse(w.env.storage.get("gracehush.onboarding"));
    assert.equal(saved.state.acquisitionSource, "church");
    assert.equal(saved.state.acquisitionSent, true);
    store.getState().resetOnboarding();
    assert.equal(store.getState().acquisitionSource, null);
    assert.equal(store.getState().acquisitionSent, false);
    for (const [value, expected] of [
      ["tiktok", "tiktok"],
      ["skipped", "skipped"],
      ["TikTok", null],
      ["my pastor", null],
      [true, null],
      ["__proto__", null],
    ]) {
      const b = world({ token: undefined, host: undefined, consent: "unset", saved: { acquisitionSource: value, acquisitionSent: "yes" } });
      const storeB = b.onboarding();
      await storeB.persist.rehydrate();
      assert.equal(storeB.getState().acquisitionSource, expected, String(value));
      assert.equal(storeB.getState().acquisitionSent, false, "only true counts as sent");
    }
    const v4 = world({ token: undefined, host: undefined, consent: "granted" });
    const old = v4.onboarding();
    await old.persist.rehydrate();
    assert.equal(old.getState().acquisitionSource, null, "an older save was never asked");
    assert.equal(old.getState().analyticsConsent, "granted", "and keeps what it had");
  });

  await test("source: an answer given while sharing is unset or off sends nothing and makes no client", async () => {
    for (const consent of ["unset", "declined"]) {
      const w = world({ consent });
      await w.start();
      w.onboarding().getState().setAcquisitionSource("tiktok");
      await settle();
      assert.equal(w.posthog.instances.length, 0, consent);
      assert.equal(w.onboarding().getState().acquisitionSent, false, consent);
    }
  });

  await test("source: an answer that waited is sent once when the person says yes, with the super property on it", async () => {
    const w = world({ consent: "unset" });
    await w.start();
    // Onboarding's switch is taken with Continue (2026-12-30), so a tile tapped on the way to the last one is never sent.
    w.onboarding().getState().setAcquisitionSource("tiktok");
    w.onboarding().getState().setAcquisitionSource("friend_family");
    await settle();
    w.onboarding().getState().setAnalyticsConsent("granted");
    await settle();
    assert.deepEqual(answered(w), [{ source: "friend_family" }]);
    assert.equal(w.client().superProperties.acquisition_source, "friend_family");
    const event = w.client().queue.find((queued) => queued.event === "acquisition_source_answered");
    assert.equal(event.properties.source, "friend_family");
    assert.equal(event.properties.acquisition_source, "friend_family", "registered before the event was captured");
    assert.equal(w.onboarding().getState().acquisitionSent, true);
    // Off and on again does not send it twice.
    w.onboarding().getState().setAnalyticsConsent("declined");
    await settle();
    w.onboarding().getState().setAnalyticsConsent("granted");
    await settle();
    assert.equal(answered(w).length, 1);
  });

  await test("source: with sharing on, an answer is sent at once and once; a changed answer moves the super property and is not sent again", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    assert.equal("acquisition_source" in w.client().superProperties, false, "no answer, no super property");
    w.onboarding().getState().setAcquisitionSource("youtube");
    await settle();
    assert.deepEqual(answered(w), [{ source: "youtube" }]);
    assert.equal(w.client().superProperties.acquisition_source, "youtube");
    w.onboarding().getState().setAcquisitionSource("church");
    await settle();
    assert.equal(answered(w).length, 1, "the first answer is the one sent");
    assert.equal(w.client().superProperties.acquisition_source, "church", "the super property follows the answer");
  });

  await test("source: Skip is an answer too, sent as skipped", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    w.onboarding().getState().setAcquisitionSource("skipped");
    await settle();
    assert.deepEqual(answered(w), [{ source: "skipped" }]);
    assert.equal(w.client().superProperties.acquisition_source, "skipped");
  });

  await test("source: an answer saved as sent is never sent again at the next launch, and the super property still rides along", async () => {
    const w = world({ consent: "granted", saved: { acquisitionSource: "instagram", acquisitionSent: true } });
    await w.start();
    assert.equal(answered(w).length, 0);
    assert.equal(w.client().superProperties.acquisition_source, "instagram");
    const unsent = world({ consent: "granted", saved: { acquisitionSource: "google", acquisitionSent: false } });
    await unsent.start();
    assert.deepEqual(answered(unsent), [{ source: "google" }], "one saved and not sent goes at the next launch");
  });

  await test("source: the sign-out reset keeps the answer on every later event and does not send it again", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    w.onboarding().getState().setAcquisitionSource("facebook");
    await settle();
    await w.analytics().resetAnalytics();
    await settle();
    assert.equal(w.client().superProperties.acquisition_source, "facebook");
    assert.equal(answered(w).length, 1);
  });

  await test("source: an answer given after sharing was turned off waits, with no super property, until sharing is on again", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    w.onboarding().getState().setAnalyticsConsent("declined");
    await settle();
    w.onboarding().getState().setAcquisitionSource("google");
    await settle();
    assert.equal(answered(w).length, 0, "nothing while sharing is off");
    assert.equal("acquisition_source" in w.client().superProperties, false, "not registered while sharing is off");
    assert.equal(w.onboarding().getState().acquisitionSent, false);
    w.onboarding().getState().setAnalyticsConsent("granted");
    await settle();
    assert.deepEqual(answered(w), [{ source: "google" }]);
    assert.equal(w.client().superProperties.acquisition_source, "google");
  });

  await test("source: the developer reset clears the answer, so a later yes carries no super property until a new answer", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    w.onboarding().getState().setAcquisitionSource("tiktok");
    await settle();
    assert.equal(answered(w).length, 1);
    w.onboarding().getState().resetOnboarding();
    await settle();
    w.onboarding().getState().setAnalyticsConsent("granted");
    await settle();
    assert.equal("acquisition_source" in w.client().superProperties, false, "the old answer is not kept");
    w.onboarding().getState().setAcquisitionSource("church");
    await settle();
    assert.deepEqual(answered(w), [{ source: "tiktok" }, { source: "church" }], "a fresh onboarding sends its own answer");
    assert.equal(w.client().superProperties.acquisition_source, "church");
  });
}

// ================================================================== the sync engine
async function engineChecks() {
  // Since 2026-11-09 the event has two facts, not three: the audio is made behind the server's answer, so whether a reflection
  // has it at the moment it finishes would always be no.
  await test("engine: a finished reflection sends reflection_ready with its two facts; a crisis entry sends nothing", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    const entry = { status: "ready", sent: "entry" };
    w.emit({ type: "finished", clientEntryId: "c1", entryId: "e1", ...entry, isCrisis: false, inputType: "audio", scriptureVerified: true });
    w.emit({ type: "finished", clientEntryId: "c2", entryId: "e2", ...entry, isCrisis: false, inputType: "text", scriptureVerified: false });
    w.emit({ type: "finished", clientEntryId: "c3", entryId: "e3", ...entry, isCrisis: true, inputType: "text", scriptureVerified: false });
    const sent = w.captures().map((call) => [call[1], call[2]]);
    assert.deepEqual(sent, [
      ["reflection_ready", { input: "voice", scripture_verified: true }],
      ["reflection_ready", { input: "text", scripture_verified: false }],
    ]);
    assert.ok(!JSON.stringify(sent).includes("has_audio"), "no has_audio: it would always be false");
  });

  // Prompt 42 (breakage 16): an entry the server saved as it is sends entry_saved with how it was made, once; prompt 44 (breakage
  // 10): with the tab it came from and whether it was placed on Prayers, and an event with no origin (none is made any more) reads
  // as Prayers. An edit sends nothing, a saved entry never sends reflection_ready, and a heavy entry (its whole reflection written
  // on its row) sends no event at all, whichever tab it came from.
  await test("engine: a saved entry sends entry_saved with its input, its tab and whether it is on Prayers, never reflection_ready; an edit and a heavy entry send nothing", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    const saved = { status: "prayer", isCrisis: false, scriptureVerified: false };
    w.emit({ type: "finished", clientEntryId: "p1", entryId: "e1", ...saved, sent: "prayer", inputType: "text", origin: "prayers", tracked: true });
    w.emit({ type: "finished", clientEntryId: "p2", entryId: "e2", ...saved, sent: "prayer", inputType: "audio", origin: "today", tracked: false });
    w.emit({ type: "finished", clientEntryId: "p3", entryId: "e3", ...saved, sent: "edit", inputType: "text", origin: "today", tracked: true });
    w.emit({ type: "finished", clientEntryId: "p4", entryId: "e4", status: "ready", sent: "prayer", isCrisis: true, inputType: "text", scriptureVerified: true, origin: "today", tracked: false });
    w.emit({ type: "finished", clientEntryId: "p5", entryId: "e5", status: "prayer", sent: "prayer", isCrisis: true, inputType: "audio", scriptureVerified: false, origin: "prayers", tracked: true });
    w.emit({ type: "finished", clientEntryId: "p6", entryId: "e6", status: "ready", sent: "edit", isCrisis: true, inputType: "text", scriptureVerified: false, origin: "today", tracked: false });
    w.emit({ type: "finished", clientEntryId: "p7", entryId: "e7", ...saved, sent: "prayer", inputType: "text", origin: "today", tracked: true });
    w.emit({ type: "finished", clientEntryId: "p8", entryId: "e8", ...saved, sent: "prayer", inputType: "text", origin: null, tracked: true });
    assert.deepEqual(
      w.captures().map((call) => [call[1], call[2]]),
      [
        ["entry_saved", { input: "text", source: "prayers", tracked: true }],
        ["entry_saved", { input: "voice", source: "today", tracked: false }],
        ["entry_saved", { input: "text", source: "today", tracked: true }],
        ["entry_saved", { input: "text", source: "prayers", tracked: true }],
      ],
    );
  });

  await test("engine: a reflection only the person can fix sends entry_failed with its mapped code; any other outcome sends nothing", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    w.emit({ type: "settled", clientEntryId: "c1", status: "needs_action", code: "TOO_SHORT", entryId: null });
    w.emit({ type: "settled", clientEntryId: "c2", status: "needs_action", code: "INVALID_REQUEST", entryId: null });
    for (const status of ["queued", "limit_reached", "paused_auth"]) {
      w.emit({ type: "settled", clientEntryId: "c3", status, code: "NETWORK", entryId: null });
    }
    w.emit({ type: "changed" });
    w.emit({ type: "stage", clientEntryId: "c1", stage: "reflecting" });
    w.emit({ type: "deleted", entryId: "e1" });
    w.emit({ type: "prayer", entryId: "e1", saved: true });
    assert.deepEqual(
      w.captures().map((call) => [call[1], call[2]]),
      [
        ["entry_failed", { code: "TOO_SHORT" }],
        ["entry_failed", { code: "OTHER" }],
      ],
    );
  });
}

// ================================================================== the player
async function playerChecks() {
  await test("player: the first play sends devotional_played once; pause and play send nothing; the end sends devotional_completed; a replay and another devotional count again", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    const set = (patch) => w.player.setState(patch);
    set({ entryId: "e1", status: "paused", rate: 1.2 });
    set({ status: "playing" });
    set({ status: "paused" });
    set({ status: "playing" });
    set({ status: "ended" });
    set({ status: "playing" });
    set({ entryId: "e2", status: "paused", rate: 0.8 });
    set({ status: "playing" });
    assert.deepEqual(
      w.captures().map((call) => [call[1], call[2]]),
      [
        ["devotional_played", { rate: 1.2 }],
        ["devotional_completed", { rate: 1.2 }],
        ["devotional_played", { rate: 1.2 }],
        ["devotional_played", { rate: 0.8 }],
      ],
    );
  });

  // Found in the step 34 walk-through (B4): a devotional played before sharing was on was remembered, so its first play
  // after sharing turned on looked like a resume and was never sent.
  await test("player: a devotional played while sharing was off counts once when it is played again after sharing turns on", async () => {
    const w = world({ consent: "unset" });
    await w.start();
    const set = (patch) => w.player.setState(patch);
    set({ entryId: "e1", status: "paused", rate: 1 });
    set({ status: "playing" });
    set({ status: "paused" });
    assert.deepEqual(w.captures(), [], "nothing is sent while sharing is unset");
    w.onboarding().getState().setAnalyticsConsent("granted");
    set({ status: "playing" });
    set({ status: "paused" });
    set({ status: "playing" });
    assert.deepEqual(
      w.captures().map((call) => [call[1], call[2]]),
      [["devotional_played", { rate: 1 }]],
    );
  });
}

// ================================================================== screens
async function screenChecks() {
  await test("screens: a tracked route sends screen(name) with no second argument; Reflection and Support Resources send nothing; the same route twice sends once; a return after Reflection sends again", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    const go = (route) => {
      w.nav.route = route;
      w.analytics().trackCurrentScreen();
    };
    go("Journal");
    go("Journal");
    go("Reflection");
    go("Journal");
    go("CrisisResources");
    go("Onboarding");
    go("SignIn");
    go("NowPlaying");
    const screens = w.client().calls.filter((call) => call[0] === "screen");
    assert.deepEqual(screens, [["screen", "Journal"], ["screen", "Journal"], ["screen", "NowPlaying"]]);
    w.nav.ready = false;
    go("Prayers");
    assert.equal(w.client().calls.filter((call) => call[0] === "screen").length, 3, "nothing while the navigator is not ready");
    assert.deepEqual(w.queued(), ["$screen", "$screen", "$screen"]);
    for (const event of w.client().queue) assert.equal("entryId" in event.properties, false);
  });
}

// ================================================================== the quiet stretch (prompt 54)
// A heavy group post is never published, and its private sheet can keep the words in the person's own journal: New Entry opens
// with `words`. A group's screen followed by New Entry would say what happened, so nothing is sent until the person is back.
async function quietChecks() {
  const moves = (w) => (route, params, key) => {
    Object.assign(w.nav, { route, params, key });
    w.analytics().trackCurrentScreen();
  };
  const screens = (w) => w.client().calls.filter((call) => call[0] === "screen").map((call) => call[1]);
  // What the SDK sends by itself, as when the phone is locked over New Entry.
  const lifecycle = (w) => {
    w.client().enqueue("Application Backgrounded", {});
    w.client().enqueue("Application Became Active", {});
  };
  const WORDS = { mode: "write", origin: "today", words: "made-up words", returnTo: "back" };

  await test("quiet: from New Entry opened with a group's words nothing is sent, no screen, no event and nothing of the SDK's own, until the person is back on that group, which is not counted again", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    const go = moves(w);
    go("Bible");
    go("ReadingGroup", { groupId: "group-secret" }, "ReadingGroup-a");
    const before = [w.queued().length, w.captures().length];
    go("NewEntry", WORDS);
    lifecycle(w);
    w.analytics().track("affirmation_favorited", { favorited: true });
    w.player.setState({ entryId: "e1", status: "playing" });
    assert.deepEqual([w.queued().length, w.captures().length], before, "nothing left the phone");
    go("ReadingGroup", { groupId: "group-secret" }, "ReadingGroup-a");
    assert.deepEqual(screens(w), ["Bible", "ReadingGroup"], "the return is not counted");
    // Everything counts again from here on.
    w.analytics().track("group_post_sent", {});
    lifecycle(w);
    go("ReadingDay");
    assert.deepEqual(w.queued().slice(before[0]), ["group_post_sent", "Application Backgrounded", "Application Became Active", "$screen"]);
    assert.deepEqual(screens(w), ["Bible", "ReadingGroup", "ReadingDay"]);
    assert.ok(!JSON.stringify(w.client().queue).includes("made-up words"));
  });

  await test("quiet: the way back through Reflection and Now Playing stays quiet, and it ends on a tab, which is counted as usual", async () => {
    for (const tab of ["Journal", "Bible", "Plans", "Scholar", "Prayers"]) {
      const w = world({ consent: "granted" });
      await w.start();
      const go = moves(w);
      go("ReadingGroup", {}, "ReadingGroup-a");
      go("NewEntry", WORDS);
      go("Reflection", { entryId: "e1" });
      lifecycle(w);
      go("NowPlaying", { entryId: "e1" });
      w.analytics().track("ambient_changed", { sound: "piano", source: "now_playing" });
      go("Reflection", { entryId: "e1" });
      go("ScholarConversation");
      go("Paywall");
      assert.deepEqual(w.queued(), ["$screen"], "still quiet");
      go(tab);
      assert.deepEqual(screens(w), ["ReadingGroup", tab]);
      go("Profile");
      assert.deepEqual(screens(w), ["ReadingGroup", tab, "Profile"]);
    }
  });

  await test("quiet: it is the very screen they came from that ends it, not another of the same name; and the group last seen is the one that counts", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    const go = moves(w);
    go("ReadingGroup", { groupId: "one" }, "ReadingGroup-a");
    go("ReadingGroup", { groupId: "two" }, "ReadingGroup-b");
    go("NewEntry", WORDS);
    go("ReadingGroup", { groupId: "one" }, "ReadingGroup-a");
    go("ReadingDay");
    assert.deepEqual(screens(w), ["ReadingGroup"], "another group's screen does not end it");
    go("ReadingGroup", { groupId: "two" }, "ReadingGroup-b");
    go("ReadingDay");
    assert.deepEqual(screens(w), ["ReadingGroup", "ReadingDay"]);
  });

  await test("quiet: an entry saved from there never sends entry_saved, entry_failed or reflection_ready, however late the server answers; any other entry does, and sign-out forgets it", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    const go = moves(w);
    go("ReadingGroup", {}, "ReadingGroup-a");
    go("NewEntry", WORDS);
    w.analytics().keepOutOfAnalytics("kept");
    go("ReadingGroup", {}, "ReadingGroup-a");
    go("Journal");
    const saved = (id) => ({ type: "finished", clientEntryId: id, entryId: "e1", status: "prayer", sent: "prayer", isCrisis: false, inputType: "text", scriptureVerified: false, origin: "today", tracked: false });
    const failed = (id) => ({ type: "settled", clientEntryId: id, status: "needs_action", code: "TOO_SHORT", entryId: null });
    const ready = (id) => ({ type: "finished", clientEntryId: id, entryId: "e1", status: "ready", sent: "entry", isCrisis: false, inputType: "text", scriptureVerified: true, origin: null, tracked: false });
    for (const event of [saved("kept"), failed("kept"), ready("kept")]) w.emit(event);
    assert.deepEqual(w.captures(), [], "nothing about the entry that was kept");
    for (const event of [saved("other"), failed("other"), ready("other")]) w.emit(event);
    assert.deepEqual(w.captures().map((call) => call[1]), ["entry_saved", "entry_failed", "reflection_ready"]);
    await w.analytics().resetAnalytics();
    w.emit(saved("kept"));
    assert.equal(w.captures().length, 4, "forgotten at sign-out");
  });

  await test("quiet: sign-out ends it; an ordinary New Entry counts as ever, with a title or an entry to edit too", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    const go = moves(w);
    go("Journal");
    go("NewEntry", { mode: "write", origin: "today" });
    go("Journal");
    go("NewEntry", { mode: "write", origin: "today", title: "Psalm 23", returnTo: "back" });
    go("ReadingDay");
    assert.deepEqual(screens(w), ["Journal", "NewEntry", "Journal", "NewEntry", "ReadingDay"]);
    go("NewEntry", WORDS);
    await w.analytics().resetAnalytics();
    go("Profile");
    assert.deepEqual(screens(w).at(-1), "Profile");
  });

  await test("quiet: a heavy name for friends (prompt 55) and a heavy prayer request (prompt 56) are as quiet, from each of their screens, which are never named, and from the Plans tab, where Friends is, which is not counted again", async () => {
    for (const from of ["FriendSetup", "FriendInvite", "AskPrayer"]) {
      const w = world({ consent: "granted" });
      await w.start();
      const go = moves(w);
      go("Plans", undefined, "Plans-a");
      go(from, {}, `${from}-a`);
      const before = [w.queued().length, w.captures().length];
      go("NewEntry", WORDS);
      lifecycle(w);
      w.analytics().track("affirmation_favorited", { favorited: true });
      go(from, {}, `${from}-a`);
      assert.deepEqual([w.queued().length, w.captures().length, screens(w)], [...before, ["Plans"]], from);
      go("ReadingDay");
      assert.deepEqual(screens(w), ["Plans", "ReadingDay"], from);
    }
    const w = world({ consent: "granted" });
    await w.start();
    const go = moves(w);
    go("Plans", undefined, "Plans-a");
    go("NewEntry", WORDS);
    go("Plans", undefined, "Plans-a");
    assert.deepEqual(screens(w), ["Plans"]);
  });

  await test("quiet: a heavy moment's own page (2026-12-30) is never named, and from the moment it opens nothing is sent, through New Entry with its words too, until the person is back on the very screen they were on, which is not counted again", async () => {
    for (const from of ["ReadingDay", "Journal", "BibleSearch"]) {
      const w = world({ consent: "granted" });
      await w.start();
      const go = moves(w);
      go("ReadingGroup", {}, "ReadingGroup-a");
      go(from, {}, `${from}-a`);
      const before = [w.queued().length, w.captures().length, screens(w)];
      go("HeavyMoment", undefined, "HeavyMoment-a");
      lifecycle(w);
      w.analytics().track("affirmation_favorited", { favorited: true });
      go("NewEntry", WORDS, "NewEntry-a");
      go("Reflection", {}, "Reflection-a");
      lifecycle(w);
      go(from, {}, `${from}-a`);
      assert.deepEqual([w.queued().length, w.captures().length, screens(w)], before, from);
      // Closed at once, it leaves no more: the same screen is not counted twice.
      go("HeavyMoment", undefined, "HeavyMoment-b");
      go(from, {}, `${from}-a`);
      assert.deepEqual([w.queued().length, screens(w)], [before[0], before[2]], from);
      go("Prayers", undefined, "Prayers-a");
      assert.deepEqual(screens(w), [...before[2], "Prayers"], "and counts as ever from there");
      assert.ok(!JSON.stringify(w.client().queue).includes("HeavyMoment"));
    }
  });

  await test("quiet: New Entry hands its id over before it saves, whenever it opened with words; the rule names no screen a person came from", async () => {
    const read = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8").replace(/\r\n/g, "\n");
    const screen = read("src/screens/journal/NewEntryScreen.tsx");
    const given = screen.indexOf("if (route.params.words !== undefined) keepOutOfAnalytics(item.clientEntryId);");
    assert.ok(given > 0 && given < screen.indexOf("await outbox.enqueue(item);"), "before the outbox");
    assert.equal(screen.split("await outbox.enqueue(").length, 2, "the only place it saves");
    const analytics = read("src/services/analytics.ts");
    for (const name of ["ReadingGroup", "ReadingGroupCreate", "ReadingGroupJoin", "FriendSetup", "FriendInvite", "AskPrayer"]) assert.ok(!analytics.includes(`"${name}"`), name);
    // Every way into New Entry from the groups and from Friends carries the words.
    for (const rel of [
      "screens/reading/ReadingGroupScreen.tsx",
      "screens/reading/ReadingGroupCreateScreen.tsx",
      "screens/reading/ReadingGroupJoinScreen.tsx",
      "components/friends/FriendsView.tsx",
      "screens/friends/AskPrayerScreen.tsx",
      "hooks/useFriendName.ts",
    ]) {
      const text = read(`src/${rel}`);
      const ways = text.split('navigate("NewEntry", {').slice(1).map((part) => part.slice(0, part.indexOf("}")));
      assert.ok(ways.length > 0 && ways.every((part) => /\bwords: /.test(part)), rel);
    }
  });
}

// ================================================================== the plan
async function tierChecks() {
  await test("tier: a plan change registers the new tier, and a plan that becomes unknown unregisters it", async () => {
    const w = world({ consent: "granted" });
    await w.start();
    const store = w.entitlement();
    store.getState().start("user_a", "test_store");
    store.getState().setEntitlement("user_a", "trial", null);
    await settle();
    assert.equal(w.client().superProperties.tier, "trial");
    store.getState().setEntitlement("user_a", "pro", null);
    await settle();
    assert.equal(w.client().superProperties.tier, "pro");
    store.getState().clear();
    await settle();
    assert.equal("tier" in w.client().superProperties, false);
    assert.ok(w.client().calls.some((call) => call[0] === "unregister" && call[1] === "tier"));
  });
}

// ================================================================== the developer summary
async function devChecks() {
  await test("dev: the summary holds names, keys, counts and an 8-character id tail, never a value", async () => {
    const off = world({ consent: "unset" });
    await off.start();
    assert.deepEqual(off.analytics().getAnalyticsSummary(), {
      env: "ok",
      consent: "unset",
      client: false,
      optedOut: null,
      queued: 0,
      idTail: null,
      recent: [],
    });
    const w = world({ consent: "granted" });
    await w.start();
    w.analytics().track("devotional_played", { rate: 1.2 });
    w.analytics().track("ambient_changed", { sound: "morning-birds", source: "profile" });
    const summary = w.analytics().getAnalyticsSummary();
    assert.equal(summary.env, "ok");
    assert.equal(summary.consent, "granted");
    assert.equal(summary.client, true);
    assert.equal(summary.optedOut, false);
    assert.equal(summary.queued, 2);
    assert.equal(summary.idTail.length, 8);
    assert.equal(summary.idTail, w.client().getDistinctId().slice(-8));
    assert.equal(summary.recent.length, 2);
    assert.ok(summary.recent[0].startsWith("ambient_changed ["));
    const text = JSON.stringify(summary);
    for (const value of ["1.2", "morning-birds", "profile\"", TOKEN, "posthog-react-native", "26.1"]) {
      assert.ok(!text.includes(value), `the summary holds a value: ${value}`);
    }
    await w.analytics().flushAnalytics();
    assert.equal(w.analytics().getAnalyticsSummary().queued, 0);
  });
}

// ================================================================== contracts
async function contractChecks() {
  const read = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8");
  function walk(dir) {
    const out = [];
    for (const name of fs.readdirSync(path.join(REPO, dir))) {
      const rel = path.join(dir, name);
      if (fs.statSync(path.join(REPO, rel)).isDirectory()) out.push(...walk(rel));
      else if (/\.(ts|tsx|cjs)$/.test(name)) out.push(rel.split(path.sep).join("/"));
    }
    return out;
  }

  await test("contract: a send that fails with no connection keeps its events and draws no toast in a development build", async () => {
    const core = read("node_modules/@posthog/core/dist/posthog-core-stateless.js");
    // The SDK's own words, which App.tsx must ignore exactly, and its rule that a network failure leaves the queue alone.
    assert.ok(core.includes("console.error('Error while flushing PostHog', err)"));
    assert.ok(core.includes("if (!(err instanceof PostHogFetchNetworkError)) await persistQueueChange();"));
    assert.ok(read("App.tsx").includes('LogBox.ignoreLogs(["Error while flushing PostHog"]);'));
  });

  await test("contract: only services/analytics.ts imports posthog-react-native, and nothing identifies, groups, records or logs", async () => {
    const files = walk("src");
    const importers = files.filter((rel) => /from "posthog-react-native"|require\("posthog-react-native"\)/.test(read(rel)));
    assert.deepEqual(importers, ["src/services/analytics.ts"]);
    for (const rel of files) {
      const text = read(rel);
      for (const word of ["identify(", ".alias(", ".group(", "captureException", "captureLog", ".debug(", "PostHogProvider", "startSessionRecording"]) {
        assert.ok(!text.includes(word), `${rel} holds ${word}`);
      }
    }
  });

  await test("contract: no TODO(34) is left, and no event name or analytics string says crisis", async () => {
    for (const rel of [...walk("src"), ...walk("supabase/tests").filter((rel) => !rel.startsWith("supabase/tests/analytics/"))]) {
      assert.ok(!read(rel).includes("TODO(34)"), rel);
    }
    const policy = read("src/services/analyticsPolicy.ts");
    const names = [...policy.matchAll(/name: "([a-z_]+)"/g)].map((match) => match[1]);
    // Step 39 added scholar_talk_started and scholar_talk_ended, 2026-11-20 acquisition_source_answered, prompt 42 prayer_saved
    // (entry_saved since prompt 44), prompt 45 reading_plan_started and reading_day_completed, prompt 46 reading_listen_started
    // and prompt 49 reading_plan_finished; prompt 47 reading_group_created, reading_group_joined and group_post_sent; prompt 48
    // encouragement_sent; prompt 50 group_join_requested; prompt 43b bible_translation_changed; prompt 55 friend_added; prompt 56
    // prayer_request_shared, prayer_prayed and prayer_request_answered; prompt 57 friend_share_sent and friend_reaction_sent; prompt 58
    // guided_prayer_started and guided_prayer_finished; prompt 59 bible_milestone_reached (43 in all).
    assert.equal(names.length, 43, names.join(","));
    for (const name of names) assert.ok(!/crisis|support|sign/.test(name), name);
  });
}

(async () => {
  await policyChecks();
  await envChecks();
  await storeChecks();
  await consentChecks();
  await resetChecks();
  await sourceChecks();
  await engineChecks();
  await playerChecks();
  await screenChecks();
  await quietChecks();
  await tierChecks();
  await devChecks();
  await contractChecks();
  const total = passed + failures.length;
  if (failures.length > 0) {
    console.error(`\n${passed} checks passed, ${failures.length} FAILED:\n`);
    for (const failure of failures) console.error(` - ${failure}\n`);
    process.exitCode = 1;
    return;
  }
  console.log(`${total} checks passed`);
})();
