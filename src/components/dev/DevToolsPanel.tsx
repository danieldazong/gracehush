import { useAuth, useUser } from "@clerk/expo";
import { useNavigation } from "@react-navigation/native";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Pressable, Text, View } from "react-native";

import { getLastFunctionCall, type FunctionCall } from "@/api/journalApi";
import { ENTRIES_PAGE_SIZE } from "@/constants/app";
import {
  countPendingPrayerChanges,
  getLatestAffirmations,
  getProfile,
  getUsage,
  listEntries,
  listPrayers,
  readCachedEntries,
  readCachedPrayers,
  setMockSubscriptionTier,
} from "@/data/journalRepository";
import { runProcessEntryCheck } from "@/components/dev/processEntryCheck";
import { countPendingReadingChanges } from "@/data/readingRepository";
import { currentRevenueCatKey } from "@/services/revenuecat";
import { syncPlanNow } from "@/services/subscriptionSync";
import { useEntitlementStore } from "@/store/entitlementStore";
import { supabaseEnv } from "@/constants/env";
import { changePrayer } from "@/data/entriesLive";
import { getLastEntriesError } from "@/data/entriesRemote";
import {
  countVisibleProfileRows,
  getLastProfileError,
  selectProfileRow,
} from "@/data/profileRemote";
import type {
  DataSource,
  MockPurchaseOutcome,
  MockScenario,
  MockScholarOutcome,
  MockSubmitOutcome,
} from "@/data/mock/scenario";
import {
  getAffirmationForSlot,
  getCurrentSlot,
  getPrayerCounts,
  getReflectionDays,
  selectActivePrayers,
} from "@/data/selectors";
import { isDatabaseOpen } from "@/db/database";
import * as outbox from "@/db/outbox";
import type { RootStackParamList, RootStackScreenProps } from "@/navigation/types";
import { signOutCleanup } from "@/services/account";
import { flushAnalytics, getAnalyticsSummary, type AnalyticsSummary } from "@/services/analytics";
import {
  getAffirmationScheduleSummary,
  rescheduleAffirmationsNow,
  scheduleTestAffirmation,
} from "@/services/affirmationScheduler";
import { countRawUploads, uploadRawRecording } from "@/services/mediaUpload";
import { listRecordings } from "@/services/recordingFiles";
import { getTalkState, subscribeTalk } from "@/services/scholarTalk";
import { voiceSupported } from "@/services/voiceSupport";
import { resumeAfterUpgrade, subscribe, syncNow } from "@/services/syncEngine";
import { getCurrentOffering } from "@/services/purchases";
import { clearTrialReminder, scheduleTestTrialReminder } from "@/services/trialReminder";
import {
  checkSessionToken,
  describeSessionToken,
  getSupabaseUserId,
  type SessionTokenCheck,
} from "@/services/supabaseClient";
import { useDevStore } from "@/store/devStore";
import { useOnboardingStore } from "@/store/onboardingStore";
import { useProfilePrefsStore } from "@/store/profilePrefsStore";
import { useRealtimeStore } from "@/store/realtimeStore";
import type { JournalEntry, OutboxStatus, PermissionResult, SubscriptionTier } from "@/types";
import {
  formatDuration,
  formatEntryTimestamp,
  formatMonthYear,
  formatTime12,
  getDisplayName,
  getInitials,
} from "@/utils/format";

// Developer controls. Never shown to users, so the strings here stay inline (AGENTS.md "Copy & Tone
// Rules"). Later steps add their own controls to this panel as new sections.

const SCENARIOS: MockScenario[] = ["default", "empty", "offline"];
const SUBMIT_OUTCOMES: MockSubmitOutcome[] = ["ready", "crisis", "failed", "limit", "too_short"];
// What the next Scholar message answers on the mock data (step 38).
const SCHOLAR_OUTCOMES: MockScholarOutcome[] = ["ready", "heavy", "failed", "limit", "plan", "trial", "resting"];
const OUTBOX_STATES: OutboxStatus[] = ["queued", "sending", "needs_action", "limit_reached", "paused_auth"];
const PLANS: SubscriptionTier[] = ["free", "trial", "pro"];
const DATA_SOURCES: DataSource[] = ["supabase", "mock"];
// The Journal's page size: the real one, and a small one that reaches the second page with a few entries.
const PAGE_SIZES: number[] = [ENTRIES_PAGE_SIZE, 5];

// The count of finished recordings kept on this phone (recordings/ in the app's own folder).
function recordingsLine(): string {
  return `recordings on this phone: ${listRecordings().length}`;
}

// How many reflections are in each state of the outbox: numbers only, never a word that was written.
async function outboxLine(): Promise<string> {
  if (!isDatabaseOpen()) return "outbox: the database is not open";
  try {
    const counts = await outbox.countsByStatus();
    return `outbox: ${OUTBOX_STATES.map((name) => `${name} ${counts[name] ?? 0}`).join(", ")}`;
  } catch {
    return "outbox: could not be read";
  }
}

// How many prayer changes (step 29) and reading changes (prompt 45) wait on this phone to be sent: counts only.
async function pendingChangesLine(): Promise<string> {
  return `Pending changes: ${await countPendingPrayerChanges()} · reading: ${await countPendingReadingChanges()}`;
}

// Check 8 of the step 29 walk-through: a prayer change the database refuses for good ("answered" with no date breaks the
// answered_fields_match rule), on the oldest open prayer this phone has. It shows at once, then the server refuses it: the
// notice shows and the prayer is read again, and nothing is tried again. Real data only.
async function sendBadPrayerChange(): Promise<void> {
  const target = selectActivePrayers(await readCachedPrayers())[0];
  if (target === undefined) return;
  const changed = await changePrayer(target.id, () => ({ ok: true, data: { is_answered: true } }));
  if (changed.ok) void syncNow("manual");
}
const TOKEN_LABELS: Record<SessionTokenCheck, string> = {
  ok: "has role = authenticated",
  "no-role-claim": "NO role claim: activate the Supabase integration in Clerk",
  "no-session": "none",
  unreadable: "could not read it (offline?)",
};
// What the next mock purchase answers; it goes back to "success" after each one.
const PURCHASE_OUTCOMES: { value: MockPurchaseOutcome; label: string }[] = [
  { value: "success", label: "success" },
  { value: "cancelled", label: "cancelled" },
  { value: "pending", label: "pending" },
  { value: "failed", label: "failed" },
  { value: "not-allowed", label: "not allowed" },
  { value: "already-owned", label: "already owned" },
];
// "real" is the actual notification permission; the others override what Profile reads (see devStore).
const NOTIFICATION_STATUSES: (PermissionResult | "real")[] = [
  "real",
  "granted",
  "denied",
  "undetermined",
];
// An id no entry has, to reach Reflection's not-found view.
const MISSING_ENTRY_ID = "entry-missing-dev";

type ReflectionTarget = { label: string; entryId: string | null };

// The first entry of each kind in the current scenario, for the "Open reflection" row. A kind the
// scenario has no entry for (the empty one has none) gets null, and its button is disabled.
function getReflectionTargets(entries: JournalEntry[]): ReflectionTarget[] {
  const find = (match: (entry: JournalEntry) => boolean) =>
    entries.find(match)?.id ?? null;
  const isReady = (entry: JournalEntry) =>
    entry.status === "ready" && !entry.isCrisis && entry.devotional !== null;
  const hasAudio = (entry: JournalEntry) => Boolean(entry.devotional?.audioPath);

  return [
    { label: "Ready", entryId: find((entry) => isReady(entry) && hasAudio(entry)) },
    { label: "No audio", entryId: find((entry) => isReady(entry) && !hasAudio(entry)) },
    { label: "Typed", entryId: find((entry) => isReady(entry) && entry.inputType === "text") },
    { label: "Processing", entryId: find((entry) => entry.status === "processing") },
    { label: "Pending", entryId: find((entry) => entry.status === "pending") },
    { label: "Failed", entryId: find((entry) => entry.status === "failed") },
    { label: "Heavy", entryId: find((entry) => entry.isCrisis) },
    { label: "Not found", entryId: MISSING_ENTRY_ID },
  ];
}

async function loadDataCheck(
  scenario: MockScenario,
): Promise<{ lines: string[]; targets: ReflectionTarget[]; tier: SubscriptionTier }> {
  const now = new Date();
  const [profile, usage, entries, prayers, affirmations] = await Promise.all([
    getProfile().catch(() => null), // a failure here is shown by the Supabase check, not by this list
    getUsage(),
    listEntries(),
    listPrayers().then((result) => (result.ok ? result.data : [])),
    getLatestAffirmations(),
  ]);
  const ready = entries.filter((entry) => entry.status === "ready" && !entry.isCrisis);
  const countStatus = (status: string) => entries.filter((entry) => entry.status === status).length;
  const scriptures = entries.flatMap((entry) => (entry.scripture ? [entry.scripture] : []));
  const prayerCounts = getPrayerCounts(prayers);
  const slot = getCurrentSlot(now, profile?.reminders ?? useOnboardingStore.getState().reminders);
  const affirmation = getAffirmationForSlot(affirmations, slot);
  const first = ready[0];
  const name = (email: string | null) => getDisplayName({ firstName: null, email }) ?? "none";

  const lines = [
    `scenario: ${scenario}`,
    `entries: ${entries.length} (ready ${ready.length}, processing ${countStatus("processing")}, pending ${countStatus("pending")}, failed ${countStatus("failed")}, heavy ${entries.filter((entry) => entry.isCrisis).length})`,
    `reflection days: ${getReflectionDays(entries, now)}`,
    `prayers: active ${prayerCounts.active} · answered ${prayerCounts.answered} · total ${prayerCounts.total}`,
    `current slot: ${slot} → ${affirmation ? `"${affirmation.headline}"` : "none"}`,
    `plan: ${usage.used} of ${usage.limit ?? "unlimited"} (${usage.tier})`,
    `scripture verified: ${scriptures.filter((scripture) => scripture.verified).length}/${scriptures.length}`,
    `first card: ${
      first
        ? [
            formatEntryTimestamp(first.createdAt, now),
            first.dominantEmotion,
            first.scripture?.reference,
            formatDuration(first.devotional?.durationMs ?? 0),
          ].join(" · ")
        : "none"
    }`,
    `format: ${formatDuration(75000)} · ${formatDuration(58000)} · ${formatTime12("08:00")} · ${formatTime12("13:00")} · ${profile ? formatMonthYear(profile.createdAt) : "no profile"}`,
    `names: ${getDisplayName({ firstName: "Sarah", email: null })} | ${getInitials({ firstName: "Sarah", lastName: "Johnson", email: null })}, ${name("sarah.j92@example.com")} (from sarah.j92@example.com), ${name("x92@example.com")} (from x92@example.com)`,
  ];
  return { lines, targets: getReflectionTargets(entries), tier: usage.tier };
}

// The last Edge Function call as one line: its name, what came back and how long it took. No body, no id.
function describeFunctionCall(call: FunctionCall | null): string {
  if (call === null) return "none";
  const answer = call.status === 0 ? "no answer" : String(call.status);
  return `${call.name} ${answer}${call.code === null ? "" : ` ${call.code}`}, ${Math.round(call.ms / 100) / 10} s`;
}

const KEY_LABELS = { test_store: "test store", app_store: "app store", play_store: "play store" } as const;

// Billing (step 30): which RevenueCat key this build uses (its kind, never the key), what RevenueCat and the server say the plan
// is for the signed-in account, and how the app's last sync-subscription call went.
function billingLines(userId: string | null): string[] {
  const choice = currentRevenueCatKey();
  const entitlement = useEntitlementStore.getState();
  const fromRevenueCat = userId !== null && entitlement.userId === userId ? entitlement.tier : null;
  const fromServer =
    userId === null ? null : (useProfilePrefsStore.getState().byUser[userId]?.snapshot?.subscriptionTier ?? null);
  const last = entitlement.lastSync;
  return [
    `revenuecat key: ${choice.kind === "none" ? `none (${choice.reason})` : KEY_LABELS[choice.kind]}`,
    `entitlement: ${fromRevenueCat ?? "not known"}`,
    `server plan: ${fromServer ?? "not known"}`,
    `last plan sync: ${last === null ? "none" : last.ok ? "ok" : last.code}`,
  ];
}

// What the Supabase check shows on screen: yes or no and a code, never an id, a token or a row.
async function runSupabaseCheck(source: DataSource): Promise<string[]> {
  const signedIn = getSupabaseUserId() !== null;
  const lines = [
    `Supabase keys in .env.local: ${supabaseEnv.status === "ok" ? "yes" : "no"}`,
    `data source: ${source}`,
    `signed in: ${signedIn ? "yes" : "no"}`,
  ];
  if (supabaseEnv.status !== "ok" || !signedIn) return lines;
  lines.push(`Clerk token: ${TOKEN_LABELS[await checkSessionToken()]}`);
  // The issuer shown here is what the Edge Function's CLERK_ISSUER secret must be (step 19).
  const facts = await describeSessionToken();
  if (facts) {
    const yes = (value: boolean) => (value ? "yes" : "no");
    lines.push(
      `token issuer: ${facts.issuerHost ?? "none"} | sid ${yes(facts.sid)} | azp ${yes(facts.azp)} | sts ${facts.sts ?? "none"}`,
    );
  }
  const found = await selectProfileRow();
  lines.push(
    `profile row: ${found.ok ? (found.data === null ? "not found" : "found") : `error ${found.code}`}`,
  );
  // The columns step 18 added: a database without them has not had the v1 migration applied.
  if (found.ok && found.data !== null) {
    lines.push(`settings columns: ${"ambient_sound" in found.data ? "yes" : "NO: apply the step 18 migration"}`);
  }
  // Row level security: this must say 1 (or 0 before the row exists) even when the table holds other accounts.
  const visible = await countVisibleProfileRows();
  lines.push(`rows this user can see: ${visible.ok ? visible.data : `error ${visible.code}`}`);
  // Settings changed on this device that the server has not confirmed yet (names only, never values).
  const userId = getSupabaseUserId();
  const unsent = userId === null ? [] : Object.keys(useProfilePrefsStore.getState().byUser[userId]?.unsent ?? {});
  lines.push(`unsent settings: ${unsent.length === 0 ? "none" : unsent.join(", ")}`);
  lines.push(`last error: ${getLastProfileError() ?? "none"}`);
  lines.push(`last entries error: ${getLastEntriesError() ?? "none"}`);
  lines.push(`last function call: ${describeFunctionCall(getLastFunctionCall())}`);
  lines.push(...billingLines(userId));
  return lines;
}

type DevButtonProps = {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
};

// Step 34: the analytics line of the developer panel. Words, counts and the id's last 8 characters, never a value.
function analyticsLine(summary: AnalyticsSummary): string {
  const optedOut = summary.optedOut === null ? "-" : summary.optedOut ? "yes" : "no";
  const id = summary.idTail === null ? "-" : `…${summary.idTail}`;
  return `analytics: env ${summary.env} | consent ${summary.consent} | client ${summary.client ? "yes" : "no"} | opted out ${optedOut} | queued ${summary.queued} | id ${id}`;
}

function DevButton({
  label,
  accessibilityLabel = label,
  onPress,
  selected,
  disabled = false,
}: DevButtonProps) {
  const className = ["btn-ghost", selected && "border-plum", disabled && "opacity-50"]
    .filter(Boolean)
    .join(" ");

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
    >
      <View className={className}>
        <Text className="btn-ghost__label">{label}</Text>
      </View>
    </Pressable>
  );
}

// Step 39: the live talk, in words and keys only: whether this build can hold one, the permission, the voice, and how the last
// talk started or ended (a code and a reason, never a token or an id).
function TalkLine() {
  const talk = useSyncExternalStore(subscribeTalk, getTalkState);
  const userId = getSupabaseUserId();
  const entry = useProfilePrefsStore((state) => (userId === null ? undefined : state.byUser[userId]));
  const parts = [
    `supported ${voiceSupported() ? "yes" : "no"}`,
    `permission ${entry?.voicePermissionAt != null ? "yes" : "no"}`,
    `voice ${entry?.scholarVoice ?? "warm (default)"}`,
    `phase ${talk.phase}`,
  ];
  if (talk.failure !== null) parts.push(`last start ${talk.failure.code}${talk.failure.usage ? ` (${talk.failure.usage.kind})` : ""}`);
  if (talk.endedBy !== null) parts.push(`ended by ${talk.endedBy}`);
  return <Text className="text-center text-body-sm text-ink">{`talk: ${parts.join(" | ")}`}</Text>;
}

function DevToolsContent() {
  const { signOut } = useAuth();
  const { user } = useUser();
  // The panel sits in Profile, a screen on the root stack since prompt 43.
  const navigation = useNavigation<RootStackScreenProps<"Profile">["navigation"]>();
  const resetOnboarding = useOnboardingStore((state) => state.resetOnboarding);
  const scenario = useDevStore((state) => state.scenario);
  const setScenario = useDevStore((state) => state.setScenario);
  const nextHomeLoadFails = useDevStore((state) => state.nextHomeLoadFails);
  const setNextHomeLoadFails = useDevStore((state) => state.setNextHomeLoadFails);
  const nextSubmitOutcome = useDevStore((state) => state.nextSubmitOutcome);
  const setNextSubmitOutcome = useDevStore((state) => state.setNextSubmitOutcome);
  const nextScholarOutcome = useDevStore((state) => state.nextScholarOutcome);
  const setNextScholarOutcome = useDevStore((state) => state.setNextScholarOutcome);
  const nextReflectionLoadFails = useDevStore((state) => state.nextReflectionLoadFails);
  const setNextReflectionLoadFails = useDevStore((state) => state.setNextReflectionLoadFails);
  const nextPrayerMutationFails = useDevStore((state) => state.nextPrayerMutationFails);
  const setNextPrayerMutationFails = useDevStore((state) => state.setNextPrayerMutationFails);
  const nextNetworkFails = useDevStore((state) => state.nextNetworkFails);
  const setNextNetworkFails = useDevStore((state) => state.setNextNetworkFails);
  const mockProfileVersion = useDevStore((state) => state.mockProfileVersion);
  const bumpMockProfileVersion = useDevStore((state) => state.bumpMockProfileVersion);
  const notificationStatusOverride = useDevStore((state) => state.notificationStatusOverride);
  const setNotificationStatusOverride = useDevStore((state) => state.setNotificationStatusOverride);
  const nextPurchaseOutcome = useDevStore((state) => state.nextPurchaseOutcome);
  const setNextPurchaseOutcome = useDevStore((state) => state.setNextPurchaseOutcome);
  const trialEligible = useDevStore((state) => state.trialEligible);
  const setTrialEligible = useDevStore((state) => state.setTrialEligible);
  const restoreFindsPurchase = useDevStore((state) => state.restoreFindsPurchase);
  const setRestoreFindsPurchase = useDevStore((state) => state.setRestoreFindsPurchase);
  const offeringUnavailable = useDevStore((state) => state.offeringUnavailable);
  const setOfferingUnavailable = useDevStore((state) => state.setOfferingUnavailable);
  const chosenDataSource = useDevStore((state) => state.dataSource);
  const setDataSource = useDevStore((state) => state.setDataSource);
  const pageSize = useDevStore((state) => state.pageSize);
  const setPageSize = useDevStore((state) => state.setPageSize);
  // Without a Supabase address in .env.local the mock is what the app really uses (getDataSource).
  const dataSource: DataSource = supabaseEnv.status === "ok" ? chosenDataSource : "mock";
  const [lines, setLines] = useState<string[]>([]);
  const [targets, setTargets] = useState<ReflectionTarget[]>([]);
  const [tier, setTier] = useState<SubscriptionTier | null>(null);
  const [supabaseLines, setSupabaseLines] = useState<string[]>([]);
  const [checking, setChecking] = useState(false);
  const [processLines, setProcessLines] = useState<string[]>([]);
  const [processChecking, setProcessChecking] = useState(false);
  const [recordingLines, setRecordingLines] = useState<string[]>(() => [recordingsLine()]);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [affirmationLines, setAffirmationLines] = useState<string[]>(["affirmations: …"]);
  const [affirmationBusy, setAffirmationBusy] = useState(false);
  const [trialReminderLine, setTrialReminderLine] = useState<string | null>(null);
  const [trialReminderBusy, setTrialReminderBusy] = useState(false);
  const [outboxText, setOutboxText] = useState("outbox: …");
  const [pendingText, setPendingText] = useState("Pending changes: …");
  const realtime = useRealtimeStore();
  // Read when the panel loads and after each of its buttons: no live subscription.
  const [analytics, setAnalytics] = useState<AnalyticsSummary>(() => getAnalyticsSummary());
  const [preparingNote, setPreparingNote] = useState<string | null>(null);
  // The entries behind the paywall's "Limit + entry" and "Heavy moment" buttons.
  const readyEntryId = targets.find((target) => target.label === "Ready")?.entryId ?? null;
  const crisisEntryId = targets.find((target) => target.label === "Heavy")?.entryId ?? null;

  // Reloads when the mock plan changes too, so the "plan:" line and the selected plan button follow.
  useEffect(() => {
    let cancelled = false;
    loadDataCheck(scenario).then((next) => {
      if (!cancelled) {
        setLines(next.lines);
        setTargets(next.targets);
        setTier(next.tier);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [scenario, mockProfileVersion]);

  // The outbox counts follow the sync engine: every change it makes to the queue refreshes them, and the waiting prayer
  // changes with them.
  useEffect(() => {
    let cancelled = false;
    const read = () => {
      Promise.all([outboxLine(), pendingChangesLine()]).then(([line, pending]) => {
        if (cancelled) return;
        setOutboxText(line);
        setPendingText(pending);
      });
    };
    read();
    const stopFollowing = subscribe(read);
    return () => {
      cancelled = true;
      stopFollowing();
    };
  }, []);

  function changePlan(next: SubscriptionTier) {
    setMockSubscriptionTier(next);
    bumpMockProfileVersion();
    // What the free limit held back goes as soon as the plan is paid (a no-op on the free plan).
    void resumeAfterUpgrade();
  }

  // Profile and this panel reload through the mock profile version, as for a mock plan change. Journal Home follows the
  // data source itself.
  function changeDataSource(next: DataSource) {
    setDataSource(next);
    setSupabaseLines([]);
    bumpMockProfileVersion();
  }

  // Opens Reflection on the newest entry this phone holds that a server is still preparing, read at the moment of the tap (step
  // 33): a preparing card on Journal does not open, and the "Open reflection" row is read when the panel loads.
  async function openNewestPreparing() {
    const entries = await readCachedEntries();
    const preparing = entries.find((entry) => entry.status === "processing");
    if (preparing === undefined) {
      setPreparingNote("No reflection is being prepared on this phone.");
      return;
    }
    setPreparingNote(null);
    navigation.navigate("Reflection", { entryId: preparing.id });
  }

  async function checkSupabase() {
    setChecking(true);
    setSupabaseLines(await runSupabaseCheck(dataSource));
    setChecking(false);
  }

  // Asks the server to re-read RevenueCat now (sync-subscription), then shows the check again.
  async function syncPlan() {
    setChecking(true);
    await syncPlanNow();
    setSupabaseLines(await runSupabaseCheck(dataSource));
    setChecking(false);
  }

  // Calls the deployed process-entry function with made-up text; each line appears as its case finishes.
  async function checkProcessEntry() {
    setProcessChecking(true);
    setProcessLines([]);
    await runProcessEntryCheck((line) => setProcessLines((current) => [...current, line]));
    setProcessChecking(false);
  }

  // The newest finished recording on this phone goes to the real bucket, under the signed-in user's raw/ folder.
  // The lines say ok or a code and a count, never a path, an id or a size.
  async function uploadLastRecording() {
    setRecordingBusy(true);
    const userId = getSupabaseUserId();
    const latest = listRecordings().sort((a, b) => b.modifiedAt - a.modifiedAt)[0];
    let result = "upload: no recording on this phone";
    if (userId === null) {
      result = "upload: not signed in";
    } else if (latest) {
      const uploaded = await uploadRawRecording(latest, userId);
      result = uploaded.ok ? "upload: ok" : `upload: ${uploaded.code}`;
    }
    setRecordingLines([recordingsLine(), result]);
    setRecordingBusy(false);
  }

  async function countUploads() {
    setRecordingBusy(true);
    const userId = getSupabaseUserId();
    const counted = userId === null ? null : await countRawUploads(userId);
    let result = "uploads: not signed in";
    if (counted?.ok) result = `uploads in your raw folder: ${counted.count}`;
    else if (counted) result = `uploads: ${counted.code}`;
    setRecordingLines([recordingsLine(), result]);
    setRecordingBusy(false);
  }

  // Step 28: how many affirmation notifications are scheduled and the next one's local day and time. Never a title or a
  // headline. "Reschedule" plans now; "Test in 10 s" sends one with the next planned title, headline and tap.
  async function showAffirmations(result: string | null) {
    const summary = await getAffirmationScheduleSummary().catch(() => null);
    const line =
      summary === null
        ? "affirmations: could not read"
        : `affirmations scheduled: ${summary.count}, next: ${summary.next ?? "none"}`;
    setAffirmationLines(result === null ? [line] : [line, result]);
  }

  async function rescheduleAffirmations() {
    setAffirmationBusy(true);
    await rescheduleAffirmationsNow();
    await showAffirmations("rescheduled");
    setAffirmationBusy(false);
  }

  async function testAffirmation() {
    setAffirmationBusy(true);
    const sent = await scheduleTestAffirmation(10_000);
    await showAffirmations(sent ? "test: in 10 s" : "test: nothing to send (switch, permission or reflection)");
    setAffirmationBusy(false);
  }

  // 2026-11-18: the trial-end reminder. "Trial reminder in 10 s" shows its real words in ten seconds for a pretend trial that
  // ends in three days (a permission never asked is asked once), with the price and period of the current offering's yearly plan,
  // as the Paywall would hand them over; "Clear" removes every trial reminder of ours. No date, no id, no price on screen.
  async function testTrialReminder() {
    setTrialReminderBusy(true);
    const offering = await getCurrentOffering().catch(() => null);
    const pkg = offering?.packages.find((item) => item.kind === "annual") ?? offering?.packages[0] ?? null;
    const sent =
      pkg === null ? false : await scheduleTestTrialReminder({ price: pkg.priceString, period: pkg.periodLabel }, 10_000);
    setTrialReminderLine(
      sent
        ? "test: in 10 s"
        : pkg === null
          ? "test: nothing sent (no plans to read a price from)"
          : "test: nothing sent (notifications are off or unavailable)",
    );
    setTrialReminderBusy(false);
  }

  async function clearTrialReminders() {
    setTrialReminderBusy(true);
    await clearTrialReminder();
    setTrialReminderLine("trial reminders cleared");
    setTrialReminderBusy(false);
  }

  // The session goes first, and the cleanup before it, as in Profile's own Sign out.
  async function signOutDev() {
    await signOutCleanup();
    await signOut();
  }

  function openReflection(entryId: string | null) {
    if (entryId) navigation.navigate("Reflection", { entryId });
  }

  function openPlayer(entryId: string | null) {
    if (entryId) navigation.navigate("NowPlaying", { entryId });
  }

  function openConversation(entryId: string | null) {
    navigation.navigate("Conversation", entryId ? { entryId } : {});
  }

  function openPaywall(params: RootStackParamList["Paywall"]) {
    navigation.navigate("Paywall", params);
  }

  // A paywall toggle also tells Profile to reload, so its plan card's button label follows.
  function setPaywallFlag(set: (value: boolean) => void, value: boolean) {
    set(value);
    bumpMockProfileVersion();
  }

  // The session goes first: while it is live, RootNavigator marks onboarding completed again.
  // clearStorage removes only the onboarding key, never AsyncStorage as a whole.
  async function resetOnboardingDev() {
    await signOutDev();
    resetOnboarding();
    useOnboardingStore.persist.clearStorage();
  }

  return (
    <View className="card gap-4">
      <Text className="eyebrow">Developer</Text>
      <Text className="text-body-sm text-mauve">{user?.primaryEmailAddress?.emailAddress}</Text>
      <View className="gap-2">
        {lines.length === 0 ? (
          <Text className="text-body-sm text-mauve">Loading…</Text>
        ) : (
          lines.map((line) => (
            <Text key={line} className="text-body-sm text-ink">
              {line}
            </Text>
          ))
        )}
      </View>
      <View className="flex-row flex-wrap justify-center gap-2">
        {SCENARIOS.map((name) => (
          <DevButton
            key={name}
            label={name}
            accessibilityLabel={`Mock scenario ${name} (dev)`}
            selected={name === scenario}
            onPress={() => setScenario(name)}
          />
        ))}
      </View>
      <View className="gap-2">
        <Text className="text-center text-body-sm text-mauve">
          Next submit (back to ready after each one)
        </Text>
        <View className="flex-row flex-wrap justify-center gap-2">
          {SUBMIT_OUTCOMES.map((name) => (
            <DevButton
              key={name}
              label={name}
              accessibilityLabel={`Next submit ${name} (dev)`}
              selected={name === nextSubmitOutcome}
              onPress={() => setNextSubmitOutcome(name)}
            />
          ))}
        </View>
      </View>
      <View className="gap-2">
        <Text className="text-center text-body-sm text-mauve">
          Next Scholar answer (mock data only; back to ready after each one)
        </Text>
        <View className="flex-row flex-wrap justify-center gap-2">
          {SCHOLAR_OUTCOMES.map((name) => (
            <DevButton
              key={name}
              label={name}
              accessibilityLabel={`Next Scholar answer ${name} (dev)`}
              selected={name === nextScholarOutcome}
              onPress={() => setNextScholarOutcome(name)}
            />
          ))}
        </View>
      </View>
      <View className="gap-2">
        <Text className="text-center text-body-sm text-mauve">Open conversation (dev)</Text>
        <View className="flex-row flex-wrap justify-center gap-2">
          <DevButton
            label="New"
            accessibilityLabel="Open a new conversation (dev)"
            onPress={() => openConversation(null)}
          />
          {targets
            .filter((target) => target.label === "Ready" || target.label === "Heavy")
            .map((target) => (
              <DevButton
                key={target.label}
                label={target.label}
                accessibilityLabel={`Open conversation ${target.label} (dev)`}
                disabled={target.entryId === null}
                onPress={() => openConversation(target.entryId)}
              />
            ))}
        </View>
      </View>
      <View className="gap-2">
        <Text className="text-center text-body-sm text-mauve">Open reflection (dev)</Text>
        <View className="flex-row flex-wrap justify-center gap-2">
          {targets.map((target) => (
            <DevButton
              key={target.label}
              label={target.label}
              accessibilityLabel={`Open reflection ${target.label} (dev)`}
              disabled={target.entryId === null}
              onPress={() => openReflection(target.entryId)}
            />
          ))}
        </View>
      </View>
      <View className="gap-2">
        <Text className="text-center text-body-sm text-mauve">Open player (dev)</Text>
        <View className="flex-row flex-wrap justify-center gap-2">
          {targets.map((target) => (
            <DevButton
              key={target.label}
              label={target.label}
              accessibilityLabel={`Open player ${target.label} (dev)`}
              disabled={target.entryId === null}
              onPress={() => openPlayer(target.entryId)}
            />
          ))}
        </View>
      </View>
      <View className="items-center gap-3">
        <DevButton
          label="Fail next Journal load (dev)"
          selected={nextHomeLoadFails}
          onPress={() => setNextHomeLoadFails(true)}
        />
        <DevButton
          label="Fail next Reflection load (dev)"
          selected={nextReflectionLoadFails}
          onPress={() => setNextReflectionLoadFails(true)}
        />
        {/* One flag for every mock write: a prayer change, a profile save, a data export and an account deletion. */}
        <DevButton
          label="Fail next save (dev)"
          selected={nextPrayerMutationFails}
          onPress={() => setNextPrayerMutationFails(true)}
        />
        {/* The next call the sync engine makes gets no answer, so its retries (5 s, 15 s, 60 s) can be watched. */}
        <DevButton
          label="Fail next network call (dev)"
          selected={nextNetworkFails}
          onPress={() => setNextNetworkFails(true)}
        />
        <View className="items-center gap-2">
          <Text className="text-center text-body-sm text-mauve">Outbox (dev)</Text>
          <Text className="text-center text-body-sm text-ink">{outboxText}</Text>
          <Text className="text-center text-body-sm text-ink">{pendingText}</Text>
          <DevButton label="Sync now (dev)" onPress={() => void syncNow("manual")} />
          <DevButton label="Bad prayer change (dev)" onPress={() => void sendBadPrayerChange()} />
        </View>
        <View className="gap-2">
          <Text className="text-center text-body-sm text-mauve">Data source (dev)</Text>
          <View className="flex-row flex-wrap justify-center gap-2">
            {DATA_SOURCES.map((name) => (
              <DevButton
                key={name}
                label={name}
                accessibilityLabel={`Data source ${name} (dev)`}
                selected={name === dataSource}
                onPress={() => changeDataSource(name)}
              />
            ))}
          </View>
          <Text className="text-center text-body-sm text-mauve">
            supabase: the real profile, entries and processing. mock: the step 06 data and the outcomes above.
          </Text>
          {supabaseEnv.status !== "ok" ? (
            <Text className="text-center text-body-sm text-mauve">
              No Supabase address in .env.local, so the app uses the mock.
            </Text>
          ) : null}
          <Text className="text-center text-body-sm text-mauve">Page size (dev)</Text>
          <View className="flex-row flex-wrap justify-center gap-2">
            {PAGE_SIZES.map((size) => (
              <DevButton
                key={size}
                label={String(size)}
                accessibilityLabel={`Page size ${size} (dev)`}
                selected={size === pageSize}
                onPress={() => setPageSize(size)}
              />
            ))}
          </View>
          <View className="items-center gap-2">
            <View className="flex-row flex-wrap justify-center gap-2">
              <DevButton label="Supabase check (dev)" disabled={checking} onPress={checkSupabase} />
              <DevButton label="Sync plan now (dev)" disabled={checking} onPress={syncPlan} />
            </View>
            {supabaseLines.map((line) => (
              <Text key={line} className="text-center text-body-sm text-ink">
                {line}
              </Text>
            ))}
          </View>
          {/* Step 33: the Realtime channel. Force polling keeps it stopped, so the step 25 polling can be watched. */}
          <View className="items-center gap-2">
            <Text className="text-center text-body-sm text-mauve">Realtime (dev)</Text>
            <Text className="text-center text-body-sm text-ink">
              {`realtime: ${realtime.status}${realtime.reason === null ? "" : ` (${realtime.reason})`} | events ${realtime.events} | reconnects ${realtime.reconnects}`}
            </Text>
            <View className="flex-row flex-wrap justify-center gap-2">
              <DevButton
                label="Force polling (dev)"
                selected={realtime.forcePolling}
                onPress={() => realtime.setForcePolling(!realtime.forcePolling)}
              />
              <DevButton label="Open newest preparing (dev)" onPress={() => void openNewestPreparing()} />
            </View>
            {preparingNote !== null ? (
              <Text className="text-center text-body-sm text-mauve">{preparingNote}</Text>
            ) : null}
          </View>
          {/* Step 39: Scholar's live talk. Words and keys only. */}
          <View className="items-center gap-2">
            <Text className="text-center text-body-sm text-mauve">Talk (dev)</Text>
            <TalkLine />
            <View className="flex-row flex-wrap justify-center gap-2">
              {/* Talk asks for the ElevenLabs permission again, as it does the first time. */}
              <DevButton
                label="Reset voice permission (dev)"
                onPress={() => {
                  const userId = getSupabaseUserId();
                  if (userId !== null) useProfilePrefsStore.getState().setVoicePermission(userId, null);
                }}
              />
            </View>
          </View>
          {/* Step 34: product analytics. Event names and property keys only. */}
          <View className="items-center gap-2">
            <Text className="text-center text-body-sm text-mauve">Analytics (dev)</Text>
            <Text className="text-center text-body-sm text-ink">{analyticsLine(analytics)}</Text>
            {analytics.recent.map((line, index) => (
              <Text key={`${index}-${line}`} className="text-center text-body-sm text-mauve">
                {line}
              </Text>
            ))}
            <View className="flex-row flex-wrap justify-center gap-2">
              <DevButton
                label="Flush (dev)"
                onPress={() => {
                  void flushAnalytics().finally(() => setAnalytics(getAnalyticsSummary()));
                }}
              />
              <DevButton
                label="Reset consent (dev)"
                onPress={() => {
                  useOnboardingStore.setState({ analyticsConsent: "unset" });
                  setAnalytics(getAnalyticsSummary());
                }}
              />
              {/* New Entry asks for the AI permission again, as it does the first time. */}
              <DevButton
                label="Reset AI permission (dev)"
                onPress={() => {
                  const userId = getSupabaseUserId();
                  if (userId !== null) useProfilePrefsStore.getState().setAiPermission(userId, null);
                }}
              />
            </View>
          </View>
          <View className="items-center gap-2">
            <DevButton
              label="Process-entry check (dev)"
              disabled={processChecking}
              onPress={checkProcessEntry}
            />
            {processLines.map((line, index) => (
              <Text key={`${index}-${line}`} className="text-center text-body-sm text-ink">
                {line}
              </Text>
            ))}
          </View>
          <View className="items-center gap-2">
            <Text className="text-center text-body-sm text-mauve">Recordings (dev)</Text>
            {recordingLines.map((line) => (
              <Text key={line} className="text-center text-body-sm text-ink">
                {line}
              </Text>
            ))}
            <View className="flex-row flex-wrap justify-center gap-2">
              <DevButton
                label="Upload last recording (dev)"
                disabled={recordingBusy}
                onPress={uploadLastRecording}
              />
              <DevButton label="Count my uploads (dev)" disabled={recordingBusy} onPress={countUploads} />
            </View>
          </View>
        </View>
        {/* The mock data source's plan (step 16). On the real one the plan is RevenueCat's (step 30). */}
        {dataSource === "mock" ? (
          <View className="gap-2">
            <Text className="text-center text-body-sm text-mauve">Mock plan (dev)</Text>
            <View className="flex-row flex-wrap justify-center gap-2">
              {PLANS.map((name) => (
                <DevButton
                  key={name}
                  label={name}
                  accessibilityLabel={`Mock plan ${name} (dev)`}
                  selected={name === tier}
                  onPress={() => changePlan(name)}
                />
              ))}
            </View>
          </View>
        ) : null}
        <View className="gap-2">
          <Text className="text-center text-body-sm text-mauve">Notifications (dev)</Text>
          <View className="flex-row flex-wrap justify-center gap-2">
            {NOTIFICATION_STATUSES.map((name) => (
              <DevButton
                key={name}
                label={name}
                accessibilityLabel={`Notification status ${name} (dev)`}
                selected={(notificationStatusOverride ?? "real") === name}
                onPress={() => setNotificationStatusOverride(name === "real" ? null : name)}
              />
            ))}
          </View>
        </View>
        <View className="items-center gap-2">
          <Text className="text-center text-body-sm text-mauve">Affirmation notifications (dev)</Text>
          {affirmationLines.map((line) => (
            <Text key={line} className="text-center text-body-sm text-ink">
              {line}
            </Text>
          ))}
          <View className="flex-row flex-wrap justify-center gap-2">
            <DevButton label="Show (dev)" disabled={affirmationBusy} onPress={() => void showAffirmations(null)} />
            <DevButton label="Reschedule now (dev)" disabled={affirmationBusy} onPress={rescheduleAffirmations} />
            <DevButton label="Test in 10 s (dev)" disabled={affirmationBusy} onPress={testAffirmation} />
          </View>
        </View>
        <View className="items-center gap-2">
          <Text className="text-center text-body-sm text-mauve">Trial reminder (dev)</Text>
          {trialReminderLine === null ? null : <Text className="text-center text-body-sm text-ink">{trialReminderLine}</Text>}
          <View className="flex-row flex-wrap justify-center gap-2">
            <DevButton label="Trial reminder in 10 s (dev)" disabled={trialReminderBusy} onPress={testTrialReminder} />
            <DevButton label="Clear trial reminders (dev)" disabled={trialReminderBusy} onPress={clearTrialReminders} />
          </View>
        </View>
        <View className="gap-2">
          <Text className="text-center text-body-sm text-mauve">Paywall (dev)</Text>
          <View className="flex-row flex-wrap justify-center gap-2">
            <DevButton
              label="Profile"
              accessibilityLabel="Open paywall from Profile (dev)"
              onPress={() => openPaywall({ source: "profile" })}
            />
            <DevButton
              label="Limit"
              accessibilityLabel="Open paywall from the limit (dev)"
              onPress={() => openPaywall({ source: "limit" })}
            />
            <DevButton
              label="Limit + entry"
              accessibilityLabel="Open paywall from the limit with an entry (dev)"
              disabled={readyEntryId === null}
              onPress={() => {
                if (readyEntryId) openPaywall({ source: "limit", entryId: readyEntryId });
              }}
            />
            <DevButton
              label="Heavy moment"
              accessibilityLabel="Open paywall for a heavy moment (dev)"
              disabled={crisisEntryId === null}
              onPress={() => {
                if (crisisEntryId) openPaywall({ source: "limit", entryId: crisisEntryId });
              }}
            />
          </View>
        </View>
        <View className="gap-2">
          <Text className="text-center text-body-sm text-mauve">Next purchase (dev)</Text>
          <View className="flex-row flex-wrap justify-center gap-2">
            {PURCHASE_OUTCOMES.map(({ value, label }) => (
              <DevButton
                key={value}
                label={label}
                accessibilityLabel={`Next purchase ${label} (dev)`}
                selected={value === nextPurchaseOutcome}
                onPress={() => setNextPurchaseOutcome(value)}
              />
            ))}
          </View>
        </View>
        <View className="flex-row flex-wrap justify-center gap-2">
          <DevButton
            label="Trial eligible (dev)"
            selected={trialEligible}
            onPress={() => setPaywallFlag(setTrialEligible, !trialEligible)}
          />
          <DevButton
            label="Restore finds purchase (dev)"
            selected={restoreFindsPurchase}
            onPress={() => setPaywallFlag(setRestoreFindsPurchase, !restoreFindsPurchase)}
          />
          <DevButton
            label="Plans unavailable (dev)"
            selected={offeringUnavailable}
            onPress={() => setPaywallFlag(setOfferingUnavailable, !offeringUnavailable)}
          />
        </View>
        <DevButton label="Sign out (dev)" onPress={signOutDev} />
        <DevButton label="Reset onboarding (dev)" onPress={resetOnboardingDev} />
        <Text className="text-center text-body-sm text-mauve">
          To re-test permission prompts, delete the app or reset permissions in device settings.
        </Text>
      </View>
    </View>
  );
}

// Development builds only. Release builds render nothing.
export function DevToolsPanel() {
  return __DEV__ ? <DevToolsContent /> : null;
}
