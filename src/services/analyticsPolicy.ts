import { ACQUISITION_SOURCES, AMBIENT_SOUNDS, BIBLE_TRANSLATIONS, PLAYBACK_RATES } from "@/constants/app";
import {
  PLAN_ARRANGEMENTS,
  PLAN_SPANS,
  type PlanArrangement,
  type PlanSpan,
  type ReadingPlanInfo,
} from "@/constants/readingPlans";
import { SCHOLAR_VOICE_KEYS, type ScholarVoiceKey } from "@/constants/scholarVoices";
import type { MainTabParamList, RootStackParamList } from "@/navigation/types";
import type {
  AcquisitionSource,
  AmbientSound,
  BibleTranslation,
  EntryOrigin,
  PackageKind,
  PlaybackRate,
  PurchaseErrorCode,
  TimeSlot,
} from "@/types";

// What the app may send to PostHog (step 34), and the filter every event passes on its way out. Pure: no PostHog, no
// React Native. services/analytics.ts is the only caller.

// The needs_action codes of syncPolicy.ts that an entry_failed event may carry; any other code is "OTHER".
export type EntryFailedCode = "TOO_SHORT" | "NO_SPEECH" | "PAYLOAD_TOO_LARGE" | "AUDIO_NOT_FOUND" | "UNREADABLE" | "OTHER";

// What an event may say of a reading plan (prompt 45): the order and the pace of one of the fifteen, or (prompt 54) that it was a
// short one. Never which short plan or its group: what one is about says something of the person.
export type PlanEventProps = { arrangement: PlanArrangement | "short"; span: PlanSpan | "days" };

export function planEventProps(plan: ReadingPlanInfo): PlanEventProps {
  return plan.kind === "short" ? { arrangement: "short", span: "days" } : { arrangement: plan.arrangement, span: plan.span };
}

// The place of an affirmation a person added (2026-11-09): the fourth to the tenth of its reflection. A number, never the entry.
export type AddedPosition = 4 | 5 | 6 | 7 | 8 | 9 | 10;

// The catalog: the only events track() accepts. No event, property or value is about a crisis entry, Support Resources,
// signing in or out, or anything a person wrote; there are no ids, titles, verses, counts of words or free text.
export type AnalyticsEvent =
  | { name: "onboarding_completed"; props: { permissions_prompted: boolean } }
  // 2026-11-20: onboarding's "How did you hear about GraceHush?", sent once, after the person said yes to sharing.
  | {
      name: "acquisition_source_answered";
      props: { source: AcquisitionSource };
    }
  | {
      name: "reflection_ready";
      props: { input: "text" | "voice"; scripture_verified: boolean };
    }
  // Prompt 42: the server saved an entry of the person's own as it is. Once per entry, never for an edit or a heavy one. Prompt
  // 44: the tab it was saved from, and whether it was placed on Prayers (the person's choice from Prayers, the server's one
  // question from Today).
  | {
      name: "entry_saved";
      props: { input: "text" | "voice"; source: EntryOrigin; tracked: boolean };
    }
  | { name: "entry_failed"; props: { code: EntryFailedCode } }
  | { name: "devotional_played"; props: { rate: PlaybackRate } }
  | { name: "devotional_completed"; props: { rate: PlaybackRate } }
  | {
      name: "ambient_changed";
      props: { sound: AmbientSound; source: "now_playing" | "profile" };
    }
  | { name: "affirmation_favorited"; props: { favorited: boolean } }
  | { name: "affirmation_added"; props: { position: AddedPosition } }
  | { name: "affirmation_notification_opened"; props: { slot: TimeSlot } }
  | { name: "prayer_tracked_changed"; props: { tracked: boolean } }
  | { name: "prayer_marked_answered"; props: { has_note: boolean } }
  | { name: "prayer_removed"; props: { was_answered: boolean } }
  | { name: "reflection_deleted"; props: { source: "reflection" | "prayers" } }
  | {
      name: "paywall_viewed";
      props: { source: "profile" | "limit" | "scholar" };
    }
  | { name: "purchase_completed"; props: { plan: PackageKind; trial: boolean } }
  | { name: "purchase_failed"; props: { code: PurchaseErrorCode } }
  | { name: "restore_completed"; props: { found: boolean } }
  | { name: "data_export_requested"; props: Record<string, never> }
  // Scholar (step 38): with the first answered message of a conversation, and after each answer. Never in a heavy conversation.
  | {
      name: "scholar_conversation_started";
      props: { source: "tab" | "starter" | "reflection" };
    }
  | {
      name: "scholar_message_sent";
      props: { mode: "text" | "voice"; turn: "first" | "follow_up" };
    }
  // Step 39: a live talk, never about a heavy one. The voice is one of the eight keys, the length a bucket, the end a reason.
  | { name: "scholar_talk_started"; props: { voice: ScholarVoiceKey } }
  | {
      name: "scholar_talk_ended";
      props: {
        length: "under_1" | "1_to_5" | "over_5";
        ended_by: "person" | "cap" | "left_app" | "dropped" | "goodbye";
      };
    }
  // The reading plans (prompt 45, Decision 22): a plan started (its arrangement, its span and whether it began today or at the
  // plan's own beginning) and a day marked complete (nothing more). No event names a book, a chapter, a verse, a day or a plan id.
  // Prompt 54: a short plan is "short" and "days", and always starts today.
  | {
      name: "reading_plan_started";
      props: PlanEventProps & { start: "today" | "date" | "beginning" };
    }
  | { name: "reading_day_completed"; props: Record<string, never> }
  // Prompt 46: a day's readings read aloud, once when the voice first starts (not on a resume), with the kind of voice alone:
  // never the plan, the day or the reading. Since prompt 43b the voice is always Google's (the narrators' recordings are gone).
  | { name: "reading_listen_started"; props: { voice: "google" } }
  // Prompt 49: a plan finished, sent once by the phone where its last day became complete (a tick, "Mark as complete" or a
  // reading heard to its end), never by a refresh or another phone of the account. Its order and pace alone.
  | { name: "reading_plan_finished"; props: PlanEventProps }
  // Prompt 47, Decision 19: a reading group created, a group joined, and a post published, with nothing of their own: never a
  // group's name or id, a post's words, a day or a plan. Never an event for a heavy post, a refused post, a report or a block.
  | { name: "reading_group_created"; props: Record<string, never> }
  | { name: "reading_group_joined"; props: Record<string, never> }
  | { name: "group_post_sent"; props: Record<string, never> }
  // Prompt 48, Decision 12: an encouragement sent, once the server took it, with nothing of its own: never the line, the group or
  // the member. Nothing about notifications, tokens or what anyone shares.
  | { name: "encouragement_sent"; props: Record<string, never> }
  // Prompt 50: a request to join a discoverable group, once the server took it, with nothing of its own: never the group, a
  // search, a filter or the answer. Nothing for a heavy or refused name, a listing, a welcome, a decline or a report.
  | { name: "group_join_requested"; props: Record<string, never> }
  // Prompt 55, Decision 15: two people became friends, sent by the phone whose tap did it, once the server had, with nothing of its
  // own: never who, or by what way. Nothing for a request, "Not now", a friend removed, a block, a report or a name.
  | { name: "friend_added"; props: Record<string, never> }
  // Prompt 56, Decision 12: a prayer request was shared with friends, a friend prayed, a request was marked answered, each once the
  // server has done it, with nothing of its own: never a word, a name or how many. Nothing for one that was heavy, refused, removed
  // or reported. The copy kept in Prayers is an entry like any other (entry_saved).
  | { name: "prayer_request_shared"; props: Record<string, never> }
  | { name: "prayer_prayed"; props: Record<string, never> }
  | { name: "prayer_request_answered"; props: Record<string, never> }
  // Prompt 57, Decision 12: something was shared with friends, a verse or a finished plan, and a heart was given (not one taken back), each
  // once the server has done it. Never which verse, which plan or who. Nothing for a removal, the bell or what anyone reads there.
  | { name: "friend_share_sent"; props: { kind: "verse" | "plan" } }
  | { name: "friend_reaction_sent"; props: Record<string, never> }
  // Prompt 58, Decision 21: a guided prayer began (its voice was first heard) and one was heard to its end, nothing more: never which verse or
  // day, how long, or a silence.
  | { name: "guided_prayer_started"; props: Record<string, never> }
  | { name: "guided_prayer_finished"; props: Record<string, never> }
  // Prompt 59, Decision 13: this phone's own mark made the days with the Bible of this year a milestone, once and nothing more: never the
  // number, the date or what was read, and never a testament. It is sent the same after a heavy moment, so it tells nothing of one.
  | { name: "bible_milestone_reached"; props: Record<string, never> }
  // Prompt 43b: the Bible translation chosen in the Bible tab, one of the four codes. Never what is read.
  | { name: "bible_translation_changed"; props: { translation: BibleTranslation } };

export type AnalyticsEventName = AnalyticsEvent["name"];
export type AnalyticsProps<N extends AnalyticsEventName> = Extract<AnalyticsEvent, { name: N }>["props"];

// The screens a $screen event may name (route names, never params). Reflection is not one: the same route shows the crisis
// view, and the navigator cannot tell them apart. Support Resources, Onboarding and Sign In are not either, and neither is a
// Scholar conversation (step 38: it can be a heavy one); the Scholar tab is. The Bible tab (prompt 43) and the Plans tab (2026-12-28) are
// named and nothing more: no event says which book, chapter or verse anyone reads, or which of the plans' chips shows. Profile keeps its
// name as a screen on the root stack.
// The reading plans (prompt 45) add the chapter screen, the wizard, a plan and a day: names alone, never which plan or day.
// Prompt 54 adds Find a plan and a short plan's page before it starts: names alone, never which plan, group or saved plan.
// Your Entries is not one. Reading groups (prompt 47) add a group, Create and Join, and
// prompt 48 a group's Sharing and notifications, and prompt 50 Find a group: names alone, never which group, search or filter.
// Friends' two screens (prompt 55) are not.
export const TRACKED_SCREENS = [
  "Journal",
  "Scholar",
  "Prayers",
  "Bible",
  "Plans",
  "Profile",
  "NewEntry",
  "NowPlaying",
  "Paywall",
  "BibleChapter",
  "GuidedPrayer",
  "ReadingPlanStart",
  "ReadingPlan",
  "ReadingDay",
  "ReadingPlanFind",
  "ReadingPlanPreview",
  "ReadingGroup",
  "ReadingGroupCreate",
  "ReadingGroupJoin",
  "GroupSharing",
  "ReadingGroupFind",
] as const satisfies readonly (keyof RootStackParamList | keyof MainTabParamList)[];
export type TrackedScreen = (typeof TRACKED_SCREENS)[number];

// The SDK's own events that may leave the phone, with no property of their own but $screen's name. Application Installed and
// Updated never fire (the build sets no $app_build), and Application Opened's `url` is dropped (in Expo Go it is the dev
// server's address).
export const SYSTEM_EVENTS = ["$screen", "Application Opened", "Application Became Active", "Application Backgrounded"] as const;

export type JsonValue = string | number | boolean | null | { [key: string]: JsonValue } | JsonValue[];
// The shape PostHog hands to before_send (its CaptureEvent), written out so this file needs no PostHog import.
export type SendableEvent = {
  uuid?: string;
  event: string;
  properties?: { [key: string]: JsonValue };
  $set?: { [key: string]: JsonValue };
  $set_once?: { [key: string]: JsonValue };
  timestamp?: Date;
};

type Check = (value: unknown) => boolean;
const bool: Check = (value) => typeof value === "boolean";
const oneOf =
  (values: readonly unknown[]): Check =>
  (value) =>
    values.includes(value);
const shortText: Check = (value) => typeof value === "string" && value.length > 0 && value.length <= 64;
// Every value of the union, so a new member is a type error here until it is listed.
const everyKey = <K extends string>(record: Record<K, true>): readonly K[] => Object.keys(record) as K[];

const ENTRY_FAILED_CODES = everyKey<EntryFailedCode>({
  TOO_SHORT: true,
  NO_SPEECH: true,
  PAYLOAD_TOO_LARGE: true,
  AUDIO_NOT_FOUND: true,
  UNREADABLE: true,
  OTHER: true,
});
const PURCHASE_CODES = everyKey<PurchaseErrorCode>({
  CANCELLED: true,
  PENDING: true,
  NETWORK: true,
  NOT_ALLOWED: true,
  ALREADY_OWNED: true,
  UNKNOWN: true,
});
const SLOTS = everyKey<TimeSlot>({ morning: true, afternoon: true, evening: true });
const PLANS = everyKey<PackageKind>({ annual: true, monthly: true });
const ADDED_POSITIONS: readonly AddedPosition[] = [4, 5, 6, 7, 8, 9, 10];
const planArrangement = oneOf([...PLAN_ARRANGEMENTS, "short"]);
const planSpan = oneOf([...PLAN_SPANS, "days"]);

// Each event's own properties: all of them must be there and valid, or the event is dropped.
const EVENT_PROPS: {
  [N in AnalyticsEventName]: { [K in keyof AnalyticsProps<N>]-?: Check };
} = {
  onboarding_completed: { permissions_prompted: bool },
  acquisition_source_answered: { source: oneOf(ACQUISITION_SOURCES) },
  reflection_ready: { input: oneOf(["text", "voice"]), scripture_verified: bool },
  entry_saved: {
    input: oneOf(["text", "voice"]),
    source: oneOf(["today", "prayers"]),
    tracked: bool,
  },
  entry_failed: { code: oneOf(ENTRY_FAILED_CODES) },
  devotional_played: { rate: oneOf(PLAYBACK_RATES) },
  devotional_completed: { rate: oneOf(PLAYBACK_RATES) },
  ambient_changed: { sound: oneOf(AMBIENT_SOUNDS), source: oneOf(["now_playing", "profile"]) },
  affirmation_favorited: { favorited: bool },
  affirmation_added: { position: oneOf(ADDED_POSITIONS) },
  affirmation_notification_opened: { slot: oneOf(SLOTS) },
  prayer_tracked_changed: { tracked: bool },
  prayer_marked_answered: { has_note: bool },
  prayer_removed: { was_answered: bool },
  reflection_deleted: { source: oneOf(["reflection", "prayers"]) },
  paywall_viewed: { source: oneOf(["profile", "limit", "scholar"]) },
  purchase_completed: { plan: oneOf(PLANS), trial: bool },
  purchase_failed: { code: oneOf(PURCHASE_CODES) },
  restore_completed: { found: bool },
  data_export_requested: {},
  scholar_conversation_started: { source: oneOf(["tab", "starter", "reflection"]) },
  scholar_message_sent: { mode: oneOf(["text", "voice"]), turn: oneOf(["first", "follow_up"]) },
  scholar_talk_started: { voice: oneOf(SCHOLAR_VOICE_KEYS) },
  scholar_talk_ended: {
    length: oneOf(["under_1", "1_to_5", "over_5"]),
    ended_by: oneOf(["person", "cap", "left_app", "dropped", "goodbye"]),
  },
  reading_plan_started: {
    arrangement: planArrangement,
    span: planSpan,
    start: oneOf(["today", "date", "beginning"]),
  },
  reading_day_completed: {},
  reading_listen_started: { voice: oneOf(["google"]) },
  reading_plan_finished: { arrangement: planArrangement, span: planSpan },
  reading_group_created: {},
  reading_group_joined: {},
  group_post_sent: {},
  encouragement_sent: {},
  group_join_requested: {},
  friend_added: {},
  prayer_request_shared: {},
  prayer_prayed: {},
  prayer_request_answered: {},
  friend_share_sent: { kind: oneOf(["verse", "plan"]) },
  friend_reaction_sent: {},
  guided_prayer_started: {},
  guided_prayer_finished: {},
  bible_milestone_reached: {},
  bible_translation_changed: { translation: oneOf(BIBLE_TRANSLATIONS) },
};

const SYSTEM_PROPS: Record<(typeof SYSTEM_EVENTS)[number], Record<string, Check>> = {
  $screen: { $screen_name: oneOf(TRACKED_SCREENS) },
  "Application Opened": {},
  "Application Became Active": {},
  "Application Backgrounded": {},
};

// Kept on every event when present and valid. $screen_name is the last tracked screen (the SDK keeps it for the session);
// tier, app_version, build and acquisition_source (2026-11-20: how the person heard about GraceHush) are the app's own
// super properties.
const COMMON_PROPS: Record<string, Check> = {
  $lib: shortText,
  $lib_version: shortText,
  $os: shortText,
  $os_name: shortText,
  $os_version: shortText,
  $device_type: shortText,
  $session_id: shortText,
  $is_identified: (value) => value === false,
  $screen_name: oneOf(TRACKED_SCREENS),
  tier: oneOf(["free", "trial", "pro"]),
  app_version: (value) => typeof value === "string" && /^\d{1,4}(\.\d{1,4}){0,3}$/.test(value),
  build: oneOf(["development", "release"]),
  acquisition_source: oneOf(ACQUISITION_SOURCES),
};

const has = (record: object, key: string) => Object.prototype.hasOwnProperty.call(record, key);

function ownChecks(name: string): { checks: Record<string, Check>; required: boolean } | null {
  if (has(EVENT_PROPS, name)) {
    return { checks: EVENT_PROPS[name as AnalyticsEventName] as Record<string, Check>, required: true };
  }
  if (has(SYSTEM_PROPS, name)) {
    return { checks: SYSTEM_PROPS[name as keyof typeof SYSTEM_PROPS], required: name === "$screen" };
  }
  return null;
}

// PostHog's before_send. An event that is not in the catalog or the system list is dropped; so is a catalog event (or a
// $screen) whose own properties are missing or not valid. Every other property goes unless COMMON_PROPS keeps it, and the two
// flags PostHog reads to skip a person profile and the IP's location are set on every event, whatever came in.
export function sanitizeEvent(input: SendableEvent): SendableEvent | null {
  const own = ownChecks(input.event);
  if (own === null) return null;
  const source = input.properties ?? {};
  for (const key of Object.keys(own.checks)) {
    const ok = has(source, key) && own.checks[key](source[key]);
    if (!ok && own.required) return null;
  }
  const properties: { [key: string]: JsonValue } = {};
  for (const key of Object.keys(source)) {
    const check = has(own.checks, key) ? own.checks[key] : has(COMMON_PROPS, key) ? COMMON_PROPS[key] : undefined;
    if (check !== undefined && check(source[key])) properties[key] = source[key];
  }
  properties.$process_person_profile = false;
  properties.$geoip_disable = true;
  return { ...input, properties, $set: undefined, $set_once: undefined };
}

// The five tabs: where a quiet stretch ends when the person does not go back to the screen it began on (prompt 54).
const TABS = everyKey<keyof MainTabParamList>({ Journal: true, Bible: true, Plans: true, Scholar: true, Prayers: true });

export function isTab(routeName: string | undefined): boolean {
  return (TABS as readonly string[]).includes(routeName ?? "");
}

// A tracked screen's name, or null for a route that is never sent.
export function screenToTrack(routeName: string | undefined): TrackedScreen | null {
  return (TRACKED_SCREENS as readonly string[]).includes(routeName ?? "") ? (routeName as TrackedScreen) : null;
}

// syncPolicy's needs_action codes as an entry_failed code.
export function toEntryFailedCode(code: string | null): EntryFailedCode {
  return (ENTRY_FAILED_CODES as readonly string[]).includes(code ?? "") && code !== "OTHER"
    ? (code as EntryFailedCode)
    : "OTHER";
}
