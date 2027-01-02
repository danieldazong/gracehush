import { useAuth, useUser } from "@clerk/expo";
import { useFocusEffect } from "@react-navigation/native";
import Constants from "expo-constants";
import type { SymbolViewProps } from "expo-symbols";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import {
  Animated,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DevToolsPanel } from "@/components/dev/DevToolsPanel";
import { Icon } from "@/components/Icon";
import { PrimaryButton } from "@/components/PrimaryButton";
import { AmbientPanel } from "@/components/profile/AmbientPanel";
import { VoiceRows } from "@/components/scholar/VoiceRows";
import { PlanCard } from "@/components/profile/PlanCard";
import { RemindersPanel } from "@/components/profile/RemindersPanel";
import { BlockedPeopleSheet } from "@/components/groups/BlockedPeopleSheet";
import { AppearanceSheet } from "@/components/profile/AppearanceSheet";
import { SettingsGroup } from "@/components/profile/SettingsGroup";
import { SettingsRow } from "@/components/profile/SettingsRow";
import { openAndroidTimeDialog, ReminderTimePicker } from "@/components/ReminderTimePicker";
import { Skeleton } from "@/components/Skeleton";
import { UserAvatar } from "@/components/UserAvatar";
import { HEALTH_DATA_POLICY_URL, PRIVACY_POLICY_URL, SUPPORT_EMAIL, TERMS_URL } from "@/constants/app";
import { copy } from "@/constants/copy";
import { analyticsEnv } from "@/constants/env";
import { useAiPermission, useScholarVoice, useVoicePermission } from "@/hooks/useAiPermission";
import { useAnnounce } from "@/hooks/useAnnounce";
import { useColors } from "@/hooks/useColors";
import { useEntitlement } from "@/hooks/useEntitlement";
import { useProfileSettings } from "@/hooks/useProfileSettings";
import { usePulse } from "@/hooks/usePulse";
import { useFriendsOpen } from "@/hooks/useFriends";
import { useGroupsOpen } from "@/hooks/useReadingGroups";
import type { RootStackScreenProps } from "@/navigation/types";
import { countPendingPrayerChanges, countUnsentItems } from "@/data/journalRepository";
import { deleteAccount, requestDataExport, signOutCleanup } from "@/services/account";
import { requestAffirmationReschedule } from "@/services/affirmationScheduler";
import { track } from "@/services/analytics";
import { isPreviewing, previewAmbient, stopPreview, subscribePreview } from "@/services/ambientPlayer";
import { confirmWithApple } from "@/services/appleReauth";
import {
  openExportDownload,
  openLegalPage,
  openManageSubscription,
  openSupportEmail,
  type LinkResult,
} from "@/services/externalLinks";
import { haptics } from "@/services/haptics";
import { requestNotificationPermission } from "@/services/notifications";
import { restorePurchases } from "@/services/purchases";
import { voiceSupported } from "@/services/voiceSupport";
import { useAppearanceStore } from "@/store/appearanceStore";
import { useBibleStore } from "@/store/bibleStore";
import { useOnboardingStore } from "@/store/onboardingStore";
import { usePlayerStore } from "@/store/playerStore";
import type { PermissionResult, ProfilePatch, TimeSlot } from "@/types";
import { formatTime12, getFullName } from "@/utils/format";

const { profile: text } = copy;
const { rhythm } = copy.onboarding;

const SLOTS: readonly TimeSlot[] = ["morning", "afternoon", "evening"];

const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  appearance: { android: "contrast", ios: "circle.lefthalf.filled" },
  reminders: { android: "schedule", ios: "clock" },
  ambient: { android: "graphic_eq", ios: "waveform" },
  affirmations: { android: "notifications", ios: "bell" },
  aiPermission: { android: "pan_tool", ios: "hand.raised" },
  scholarVoice: { android: "record_voice_over", ios: "person.wave.2" },
  voicePermission: { android: "settings_voice", ios: "mic.badge.plus" },
  analytics: { android: "bar_chart", ios: "chart.bar" },
  // The row's tile is a plain cloud: the trailing icon carries the state, so a "done" cloud would contradict "pending".
  cloud: { android: "cloud", ios: "icloud" },
  synced: { android: "check_circle", ios: "checkmark.circle.fill" },
  pending: { android: "cloud_upload", ios: "icloud.and.arrow.up" },
  export: { android: "download", ios: "square.and.arrow.down" },
  download: { android: "download", ios: "arrow.down" },
  document: { android: "description", ios: "doc.text" },
  lock: { android: "lock", ios: "lock" },
  delete: { android: "delete", ios: "trash" },
  warning: { android: "warning", ios: "exclamationmark.triangle" },
  help: { android: "help", ios: "questionmark.circle" },
  external: { android: "open_in_new", ios: "arrow.up.right.square" },
  signOut: { android: "logout", ios: "rectangle.portrait.and.arrow.right" },
  chevron: { android: "chevron_right", ios: "chevron.right" },
  chevronDown: { android: "keyboard_arrow_down", ios: "chevron.down" },
  blessing: { android: "volunteer_activism", ios: "hands.sparkles" },
  arrow: { android: "arrow_forward", ios: "arrow.right" },
  blocked: { android: "block", ios: "nosign" },
} satisfies Record<string, SymbolViewProps["name"]>;


// The Export Journal row's trailing picture while the export is ready (step 31): a plum disc with a download arrow in the
// chevron's place, and a soft halo that grows and fades every 2 seconds until the person taps the row (or leaves Profile).
// Under Reduce Motion it never moves (usePulse rests at 1).
function DownloadBadge() {
  const colors = useColors();
  const scale = usePulse(1.45, true);
  const opacity = scale.interpolate({ inputRange: [1, 1.45], outputRange: [0, 0.45] });

  return (
    <View className="size-8 items-center justify-center">
      <Animated.View style={[StyleSheet.absoluteFill, { opacity, transform: [{ scale }] }]}>
        <View className="flex-1 rounded-full bg-plum-40" />
      </Animated.View>
      <View className="size-8 items-center justify-center rounded-full bg-plum">
        <Icon name={icons.download} size={16} color={colors.white} />
      </View>
    </View>
  );
}

// One ConfirmDialog serves all four, so the content follows the step. The delete dialog has two steps.
type DialogKind = "signOut" | "export" | "delete1" | "delete2";

const DIALOGS: Record<
  DialogKind,
  {
    strings: { title: string; body: string; confirm: string; cancel: string };
    icon?: SymbolViewProps["name"];
    destructive: boolean;
  }
> = {
  signOut: { strings: text.dialogs.signOut, destructive: false },
  export: { strings: text.dialogs.export, icon: icons.document, destructive: false },
  delete1: { strings: text.dialogs.deleteFirst, icon: icons.warning, destructive: true },
  delete2: { strings: text.dialogs.deleteFinal, icon: icons.delete, destructive: true },
};

// A calm line under the group it belongs to. It stays until the next action or until the user leaves Profile,
// never on a timer.
type NoticeKind =
  | "saveAmbient"
  | "saveAffirmations"
  | "subscription"
  | "restored"
  | "restoreNone"
  | "restoreError"
  | "download"
  | "email"
  | "page";

function Notice({
  message,
  tone = "rosewood",
  centered = false,
  selectable = false,
}: {
  message: string;
  tone?: "rosewood" | "mauve";
  centered?: boolean;
  selectable?: boolean;
}) {
  useAnnounce(message);

  return (
    <Text
      accessibilityLiveRegion="polite"
      selectable={selectable}
      className={[
        "px-2 text-body-sm",
        tone === "rosewood" ? "text-rosewood" : "text-mauve",
        centered ? "text-center" : "",
      ].join(" ")}
    >
      {message}
    </Text>
  );
}

// The name, email and picture come from Clerk and need no profile data, so they show in every state. The picture is
// UserAvatar, the same one the tab header shows: the photo, otherwise the initials, otherwise a person icon. The name
// is the content's heading tier (text-section, 20/28), not the screen's headline: at 24 it filled the row, wrapped on a
// 375 or 390 wide phone and outweighed the wordmark above it. There is no "member since" line: nothing in a private
// journal gains from it.
function AccountHeader() {
  const { user } = useUser();
  const email = user?.primaryEmailAddress?.emailAddress ?? null;
  const names = { firstName: user?.firstName, lastName: user?.lastName, email };

  return (
    <View className="flex-row items-center gap-4">
      {/* The name beside it says who this is, so the avatar is hidden from screen readers. */}
      <UserAvatar size={64} />
      <View className="flex-1">
        <Text className="text-section text-plum-deep">{getFullName(names) ?? text.account.friend}</Text>
        {email ? <Text className="text-body-sm text-mauve">{email}</Text> : null}
      </View>
    </View>
  );
}

// A group's label line over its card.
function SkeletonGroup({ height }: { height: number }) {
  return (
    <View className="gap-1">
      <Skeleton width={110} height={16} radius={8} />
      <Skeleton height={height} />
    </View>
  );
}

// The shape of the sections: the plan card with its Restore purchases button, and the three groups. The heights
// are those of the real sections (collapsed, at normal text size), so the page does not jump when the data arrives.
function LoadingSections() {
  return (
    <View
      accessible
      accessibilityLabel={text.loading}
      accessibilityState={{ busy: true }}
      className="gap-6"
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="gap-6"
      >
        <View className="items-center gap-1">
          <Skeleton height={284} />
          <Skeleton width={150} height={44} radius={22} />
        </View>
        <SkeletonGroup height={148} />
        <SkeletonGroup height={148} />
        <SkeletonGroup height={168} />
      </View>
    </View>
  );
}

function ErrorCard({ onRetry }: { onRetry: () => void }) {
  return (
    <View className="card items-center gap-4">
      <Text className="text-center text-body text-ink">{text.errors.load}</Text>
      <PrimaryButton label={text.errors.retry} onPress={onRetry} />
    </View>
  );
}

// Shown under Notifications & storage while Daily Affirmations is on and the phone will not show them.
function NotificationCard({
  status,
  onOpenSettings,
  onAllow,
}: {
  status: PermissionResult;
  onOpenSettings: () => void;
  onAllow: () => void;
}) {
  if (status === "granted") return null;
  const denied = status === "denied";

  return (
    <View className="card card--blush gap-3">
      {denied ? (
        <View className="gap-1">
          <Text className="text-label-lg text-ink">{text.notifications.deniedTitle}</Text>
          <Text className="text-body-sm text-mauve">{text.notifications.deniedBody}</Text>
        </View>
      ) : (
        <Text className="text-body text-ink">{text.notifications.undeterminedTitle}</Text>
      )}
      <PrimaryButton
        tone="ghost"
        label={denied ? text.notifications.openSettings : text.notifications.allow}
        onPress={denied ? onOpenSettings : onAllow}
      />
    </View>
  );
}

// What the first delete step adds under its body: a way to export first, and for a paid plan the reminder that
// deleting the account does not cancel the subscription.
function DeleteFirstExtras({
  isPaid,
  onExportFirst,
  onManage,
}: {
  isPaid: boolean;
  onExportFirst: () => void;
  onManage: () => void;
}) {
  const colors = useColors();
  const { deleteFirst } = text.dialogs;

  return (
    <View className="mt-3 w-full items-center">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={deleteFirst.exportFirst}
        onPress={onExportFirst}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <View className="min-h-11 flex-row items-center justify-center gap-1">
          <Text className="btn-text__label btn-text__label--rosewood">{deleteFirst.exportFirst}</Text>
          <Icon name={icons.arrow} size={16} color={colors.rosewood} />
        </View>
      </Pressable>
      {isPaid ? (
        <>
          <Text className="mt-2 text-center text-body-sm text-mauve">
            {deleteFirst.subscriptionWarning}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={text.plan.manage}
            onPress={onManage}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="min-h-11 items-center justify-center">
              <Text className="btn-text__label text-plum">{text.plan.manage}</Text>
            </View>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

function Footer() {
  const colors = useColors();
  const version = Constants.expoConfig?.version ?? null;
  // The credit names the four while the server offers a choice of translation (prompt 43b).
  const translations = useBibleStore((state) => state.offered.length > 1);

  return (
    <View className="items-center gap-1 py-2">
      <Text className="text-center font-dm text-[11px] leading-[16px] text-mauve">
        {text.footer.line(version, translations)}
      </Text>
      <View className="mt-1 flex-row items-center gap-1.5">
        <Icon name={icons.blessing} size={15} color={colors.rosewood} />
        <Text className="text-body-sm text-rosewood">{text.footer.blessing}</Text>
      </View>
    </View>
  );
}

// Profile and settings: since prompt 43 a screen pushed on the root stack from the profile picture on every tab, with a back
// button, in place of the fourth tab. Everything in it stayed: the plan card, the settings, sign out, the export and the deletion.
export function ProfileScreen({ navigation }: RootStackScreenProps<"Profile">) {
  const colors = useColors();
  // The trailing pictures of the rows: a chevron for a row that opens something, and the external-link mark for a
  // page that leaves the app.
  const chevron = <Icon name={icons.chevron} size={20} color={colors.mauve} />;
  const externalMark = <Icon name={icons.external} size={20} color={colors.mauve} />;
  const state = useProfileSettings();
  // RevenueCat's own link to this customer's subscription page, when it has one (step 30).
  const { managementUrl } = useEntitlement();
  const { signOut } = useAuth();
  const { user } = useUser();
  // The person's Apple user id when they signed in with Apple (step 35): deleting the account asks Apple's sheet first. clerk-js
  // strips `oauth_` from an external account's provider.
  const appleUserId = user?.externalAccounts.find((account) => account.provider === "apple")?.providerUserId ?? null;
  const reminders = useOnboardingStore((store) => store.reminders);
  const setReminder = useOnboardingStore((store) => store.setReminder);
  // Share Usage Data (step 34): the device's answer, kept on the phone only, so it never fails.
  const sharing = useOnboardingStore((store) => store.analyticsConsent === "granted");
  const setAnalyticsConsent = useOnboardingStore((store) => store.setAnalyticsConsent);
  // Share with Google's AI (2026-11-03): this account's answer, kept on the phone only, so it never fails.
  const { allowed: aiAllowed, setAllowed: setAiAllowed } = useAiPermission();
  // Scholar's live talk (step 39): the chosen voice and the ElevenLabs permission, kept on this phone only. Both rows show only in
  // a build that can hold a talk.
  const { allowed: voiceAllowed, setAllowed: setVoiceAllowed } = useVoicePermission();
  const { voice, setVoice, locked: voicesLocked } = useScholarVoice();
  const showVoice = voiceSupported();
  const [voiceOpen, setVoiceOpen] = useState(false);

  // Screen state, reset when the screen unmounts. Both accordion rows start closed.
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [ambientOpen, setAmbientOpen] = useState(false);
  // Reading groups (prompt 47) and Friends (prompt 55): the section shows while either is open, and "Blocked people" opens its sheet.
  const groupsOpen = useGroupsOpen();
  const friendsOpen = useFriendsOpen();
  const [blockedOpen, setBlockedOpen] = useState(false);
  // The app light, dark or as the phone is set (2027-01-01): the row says the choice and opens its sheet.
  const appearance = useAppearanceStore((state) => state.appearance);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  // iOS only: the slot shown in the time sheet. Android uses its native dialog.
  const [editingSlot, setEditingSlot] = useState<TimeSlot | null>(null);
  // True while a finger is on the volume track: the page does not scroll then.
  const [isSeeking, setIsSeeking] = useState(false);
  const [notices, setNotices] = useState<NoticeKind[]>([]);
  // The dialog keeps its kind after it closes, so the fade-out never shows empty content.
  const [dialog, setDialog] = useState<DialogKind>("signOut");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  // The finished export (step 31): its one-hour link, when that link stops working, and whether audio was left out. While
  // it is set the Export Journal row is the download. It goes with the notices when Profile loses focus, so the row never
  // offers an export older than what the person has just written (a new one within 10 minutes is the same file anyway).
  const [exportLink, setExportLink] = useState<{ url: string; expiresAt: string; partial: boolean } | null>(null);
  // What this phone holds that the server has never been given, which signing out deletes: reflections (step 24) and prayers
  // with changes waiting (step 29 follow-up).
  const [unsent, setUnsent] = useState({ reflections: 0, prayers: 0 });
  // "Restore purchases" is running. The ref blocks a second tap in the same tick, before the state has rendered.
  const [restoring, setRestoring] = useState(false);
  const restoreRunning = useRef(false);
  useAnnounce(dialogError);
  useAnnounce(exportLink ? text.privacy.exportReady : null);
  // The ambient preview (step 27) plays only while no devotional is playing.
  const previewing = useSyncExternalStore(subscribePreview, isPreviewing);
  const devotionalPlaying = usePlayerStore((store) => store.status === "playing");

  // Leaving Profile (or opening a screen over it) clears every notice and the finished export, and stops a preview.
  useFocusEffect(
    useCallback(
      () => () => {
        setNotices([]);
        setExportLink(null);
        stopPreview();
      },
      [],
    ),
  );

  const ready = state.status === "ready" ? state : null;
  const isPaid = ready !== null && ready.usage.tier !== "free";
  const has = (kind: NoticeKind) => notices.includes(kind);

  function showNotice(kind: NoticeKind) {
    setNotices((current) => (current.includes(kind) ? current : [...current, kind]));
  }

  function hideNotice(...kinds: NoticeKind[]) {
    setNotices((current) => current.filter((kind) => !kinds.includes(kind)));
  }

  function changeTime(slot: TimeSlot) {
    if (Platform.OS === "android") {
      openAndroidTimeDialog(reminders[slot], (hhmm) => setReminder(slot, hhmm));
      return;
    }
    setEditingSlot(slot);
  }

  // The affirmation notifications follow the new time by themselves: the scheduler watches the reminder times (step 28).
  function changeReminder(hhmm: string) {
    if (editingSlot) setReminder(editingSlot, hhmm);
  }

  async function changeAffirmations(enabled: boolean) {
    if (state.status !== "ready") return;
    const result = await state.save({ affirmationsEnabled: enabled });
    if (result.ok) {
      hideNotice("saveAffirmations", "saveAmbient");
      // Off cancels the affirmation notifications and on schedules them again (step 28).
      requestAffirmationReschedule();
    } else {
      showNotice("saveAffirmations");
    }
  }

  async function changeAmbient(patch: ProfilePatch) {
    if (state.status !== "ready") return;
    // Read before the save, which shows the change at once.
    const previousSound = state.profile.ambientSound;
    const result = await state.save(patch);
    if (result.ok) {
      hideNotice("saveAffirmations", "saveAmbient");
      // The saved choice is what the next devotional starts with. What is playing keeps its sound and volume.
      usePlayerStore.getState().reseedAmbient();
      // A different sound is an analytics event; a volume change is not.
      if (patch.ambientSound !== undefined && patch.ambientSound !== previousSound) {
        track("ambient_changed", { sound: patch.ambientSound, source: "profile" });
      }
    } else {
      showNotice("saveAmbient");
    }
  }

  async function allowNotifications() {
    await requestNotificationPermission();
    requestAffirmationReschedule();
    if (state.status === "ready") await state.refresh();
  }

  async function openSystemSettings() {
    try {
      await Linking.openSettings();
    } catch {
      // The system Settings could not open. There is nothing to show: the card stays as it is.
    }
  }

  // Asks the store for the user's earlier purchases. The plan card follows a restored plan by itself: the mock
  // tells Profile to reload, and RevenueCat's answer reaches it through the entitlement store (step 30).
  async function restore() {
    if (restoreRunning.current) return;
    restoreRunning.current = true;
    setRestoring(true);
    hideNotice("subscription", "restored", "restoreNone", "restoreError");
    try {
      const result = await restorePurchases();
      if (!result.ok) showNotice("restoreError");
      else showNotice(result.restored ? "restored" : "restoreNone");
      if (result.ok) track("restore_completed", { found: result.restored });
    } catch {
      showNotice("restoreError");
    } finally {
      restoreRunning.current = false;
      setRestoring(false);
    }
  }

  // Opens a link, and shows or clears the notice that belongs to it.
  async function openLink(open: () => Promise<LinkResult>, notice: NoticeKind) {
    const result = await open();
    if (result.ok) hideNotice(notice);
    else showNotice(notice);
  }

  // The plan card is behind the delete dialog, so a link that fails there is reported inside the dialog.
  async function manageFromDialog() {
    const result = await openManageSubscription(managementUrl);
    setDialogError(result.ok ? null : text.errors.subscription);
  }

  // The ready Export Journal row: opens the link while it lives, and once the browser has it the row is Export Journal
  // again (the app cannot see the download finish; a new export within 10 minutes gives back the same file). A link that
  // cannot be opened keeps the row ready, with the calm line under the group. A link that has run out starts a new export.
  async function downloadExport() {
    if (exportLink !== null && Date.parse(exportLink.expiresAt) > Date.now()) {
      const result = await openExportDownload(exportLink.url);
      if (result.ok) {
        hideNotice("download");
        setExportLink(null);
      } else {
        showNotice("download");
      }
      return;
    }
    setExportLink(null);
    openDialog("export");
  }

  function openDialog(kind: DialogKind) {
    setDialog(kind);
    setDialogError(null);
    setDialogOpen(true);
  }

  // The counts are read before the dialog opens, so its first frame already says the truth.
  async function openSignOut() {
    const [reflections, prayers] = await Promise.all([countUnsentItems(), countPendingPrayerChanges()]);
    setUnsent({ reflections, prayers });
    openDialog("signOut");
  }

  // Sign out and account deletion both end here. deleteAccount has already run the cleanup. On success the
  // navigator shows Sign In and removes this screen, so nothing below sets state.
  async function endSession(runCleanup: boolean) {
    try {
      if (runCleanup) await signOutCleanup();
      await signOut();
    } catch {
      // After an account deletion (deleteAccount ran the cleanup) the session is already gone on this phone: clerk-js clears it
      // before it asks Clerk to end it, and that request fails because the user no longer exists (step 31). Nothing to show.
      if (!runCleanup) return;
      setBusy(false);
      setDialogError(text.errors.signOut);
    }
  }

  async function confirmDialog() {
    if (busy) return;
    if (dialog === "delete1") {
      // A line from step 1 (its "Manage subscription" link failing) must not follow the user to step 2.
      setDialogError(null);
      setDialog("delete2");
      return;
    }
    setBusy(true);
    setDialogError(null);
    if (dialog === "signOut") {
      await endSession(true);
    } else if (dialog === "export") {
      const result = await requestDataExport();
      setBusy(false);
      if (result.ok) {
        setDialogOpen(false);
        hideNotice("download");
        setExportLink({ url: result.data.url, expiresAt: result.data.expiresAt, partial: result.data.partial });
        track("data_export_requested", {});
      } else {
        setDialogError(result.message);
      }
    } else {
      // Apple first (step 35), before anything stops or is deleted, so a cancel changes nothing.
      const apple = await confirmWithApple(appleUserId);
      if (apple.kind === "cancelled") {
        setBusy(false);
        setDialogError(text.errors.deleteAppleCancelled);
        return;
      }
      const result = await deleteAccount(apple.kind === "code" ? apple.code : null);
      if (result.ok) {
        await endSession(false);
      } else {
        setBusy(false);
        setDialogError(result.message);
      }
    }
  }

  const dialogContent = DIALOGS[dialog];
  const { signOutUnsent } = text.dialogs;
  const dialogStrings =
    dialog === "signOut" && (unsent.reflections > 0 || unsent.prayers > 0)
      ? {
          ...dialogContent.strings,
          body: signOutUnsent.body(unsent.reflections, unsent.prayers),
          confirm: signOutUnsent.confirm,
          cancel: signOutUnsent.cancel,
        }
      : dialog === "delete2" && appleUserId !== null
        ? { ...dialogContent.strings, body: text.dialogs.deleteFinal.bodyApple }
        : dialogContent.strings;
  const reminderTimes = SLOTS.map((slot) => ({
    name: rhythm.slots[slot].name,
    time: formatTime12(reminders[slot]),
  }));
  // "Soft Rain, 50% volume", or "Off" (the volume does not matter then).
  const ambientSummary = ready
    ? text.ambient.summary(
        copy.ambient.labels[ready.profile.ambientSound],
        ready.profile.ambientSound === "off" ? null : Math.round(ready.profile.ambientVolume * 100),
      )
    : "";

  return (
    <SafeAreaView edges={["top", "bottom"]} style={[styles.screen, { backgroundColor: colors.linen }]}>
      {/* The back chevron and the title, as Scholar's History screen draws them; no picture here, this is where it leads. */}
      <View className="min-h-14 flex-row items-center gap-1 border-b border-petal px-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={text.back}
          onPress={() => navigation.goBack()}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="size-11 items-center justify-center">
            <Icon name={icons.back} size={22} color={colors.ink} />
          </View>
        </Pressable>
        <Text accessibilityRole="header" className="flex-1 text-section text-plum-deep">
          {copy.tabs.profile}
        </Text>
      </View>
      <ScrollView
        scrollEnabled={!isSeeking}
        contentContainerStyle={styles.content}
        refreshControl={
          ready ? (
            <RefreshControl
              refreshing={ready.refreshing}
              onRefresh={() => {
                ready.refresh();
              }}
              tintColor={colors.plum}
              colors={[colors.plum]}
            />
          ) : undefined
        }
      >
        <View className="screen__content gap-6 pt-4">
          <AccountHeader />

          {state.status === "loading" ? <LoadingSections /> : null}
          {state.status === "error" ? <ErrorCard onRetry={state.retry} /> : null}

          {ready ? (
            <>
              <View className="gap-1">
                <PlanCard
                  usage={ready.usage}
                  trialEligible={ready.trialEligible}
                  onStartTrial={() => navigation.navigate("Paywall", { source: "profile" })}
                  onManage={() => {
                    // The restore line belongs to the last plan-card action, so the next one replaces it.
                    hideNotice("restored", "restoreNone", "restoreError");
                    openLink(() => openManageSubscription(managementUrl), "subscription");
                  }}
                />
                {has("subscription") ? <Notice message={text.errors.subscription} /> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={text.plan.restore}
                  accessibilityState={{ disabled: restoring, busy: restoring }}
                  disabled={restoring}
                  onPress={restore}
                  style={({ pressed }) => [pressed && styles.pressed, restoring && styles.disabled]}
                >
                  <View className="min-h-11 items-center justify-center">
                    <Text className="btn-text__label btn-text__label--rosewood">{text.plan.restore}</Text>
                  </View>
                </Pressable>
                {has("restored") ? (
                  <Notice message={text.plan.restored} tone="mauve" centered />
                ) : null}
                {has("restoreNone") ? (
                  <Notice message={text.plan.restoreNone} tone="mauve" centered />
                ) : null}
                {has("restoreError") ? <Notice message={text.plan.restoreError} centered /> : null}
              </View>

              <View className="gap-2">
                <SettingsGroup title={text.groups.preferences}>
                  <SettingsRow
                    icon={icons.appearance}
                    title={copy.appearance.title}
                    subtitle={copy.appearance.choices[appearance]}
                    trailing={chevron}
                    onPress={() => setAppearanceOpen(true)}
                    accessibilityLabel={text.rowLabel(copy.appearance.title, copy.appearance.choices[appearance])}
                  />
                  <View>
                    <SettingsRow
                      icon={icons.reminders}
                      title={text.reminders.title}
                      subtitle={text.reminders.summary(reminderTimes)}
                      trailing={
                        <Icon
                          name={remindersOpen ? icons.chevronDown : icons.chevron}
                          size={20}
                          color={colors.mauve}
                        />
                      }
                      onPress={() => setRemindersOpen((open) => !open)}
                      accessibilityLabel={text.rowLabel(
                        text.reminders.title,
                        text.reminders.spoken(reminderTimes),
                      )}
                      accessibilityHint={
                        remindersOpen ? text.reminders.hideHint : text.reminders.showHint
                      }
                      accessibilityState={{ expanded: remindersOpen }}
                    />
                    {remindersOpen ? (
                      <RemindersPanel
                        reminders={reminders}
                        timezone={ready.profile.timezone}
                        onChangeTime={changeTime}
                      />
                    ) : null}
                  </View>
                  <View>
                    <SettingsRow
                      icon={icons.ambient}
                      title={text.ambient.title}
                      subtitle={ambientSummary}
                      trailing={
                        <Icon
                          name={ambientOpen ? icons.chevronDown : icons.chevron}
                          size={20}
                          color={colors.mauve}
                        />
                      }
                      onPress={() => setAmbientOpen((open) => !open)}
                      accessibilityLabel={text.rowLabel(text.ambient.title, ambientSummary)}
                      accessibilityHint={ambientOpen ? text.ambient.hideHint : text.ambient.showHint}
                      accessibilityState={{ expanded: ambientOpen }}
                    />
                    {ambientOpen ? (
                      <AmbientPanel
                        sound={ready.profile.ambientSound}
                        volume={ready.profile.ambientVolume}
                        // A preview that is playing follows a new choice at once (Off stops it).
                        onChangeSound={(ambientSound) => {
                          if (previewing) previewAmbient(ambientSound, ready.profile.ambientVolume);
                          changeAmbient({ ambientSound });
                        }}
                        onChangeVolume={(ambientVolume) => {
                          if (previewing) previewAmbient(ready.profile.ambientSound, ambientVolume);
                          changeAmbient({ ambientVolume });
                        }}
                        onSeekingChange={setIsSeeking}
                        previewing={previewing}
                        previewBlocked={devotionalPlaying}
                        onTogglePreview={() => {
                          if (previewing) stopPreview();
                          else previewAmbient(ready.profile.ambientSound, ready.profile.ambientVolume);
                        }}
                        onDragVolume={(ambientVolume) => {
                          if (previewing) previewAmbient(ready.profile.ambientSound, ambientVolume);
                        }}
                      />
                    ) : null}
                  </View>
                  {showVoice ? (
                    <View>
                      <SettingsRow
                        icon={icons.scholarVoice}
                        title={text.scholarVoice.title}
                        subtitle={copy.scholarVoice.voices[voice].name}
                        trailing={
                          <Icon
                            name={voiceOpen ? icons.chevronDown : icons.chevron}
                            size={20}
                            color={colors.mauve}
                          />
                        }
                        onPress={() => setVoiceOpen((open) => !open)}
                        accessibilityLabel={text.rowLabel(text.scholarVoice.title, copy.scholarVoice.voices[voice].name)}
                        accessibilityHint={voiceOpen ? text.scholarVoice.hideHint : text.scholarVoice.showHint}
                        accessibilityState={{ expanded: voiceOpen }}
                      />
                      {voiceOpen ? (
                        <View className="gap-2 pb-2">
                          <Text className="pl-[68px] pr-4 text-body-sm text-mauve">{text.scholarVoice.helper}</Text>
                          <VoiceRows
                            selected={voice}
                            onSelect={setVoice}
                            framed={false}
                            locked={voicesLocked}
                            onLocked={() => navigation.navigate("Paywall", { source: "scholar", reason: "voice" })}
                          />
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </SettingsGroup>
                {has("saveAmbient") ? <Notice message={text.errors.save} /> : null}
              </View>

              <View className="gap-2">
                <SettingsGroup title={text.groups.notifications}>
                  <SettingsRow
                    icon={icons.affirmations}
                    title={text.affirmations.title}
                    subtitle={text.affirmations.subtitle}
                    trailing={
                      <Switch
                        value={ready.profile.affirmationsEnabled}
                        trackColor={{ false: colors.petal, true: colors.plumFill }}
                        thumbColor={colors.white}
                        ios_backgroundColor={colors.petal}
                      />
                    }
                    onPress={() => {
                      haptics.selection();
                      changeAffirmations(!ready.profile.affirmationsEnabled);
                    }}
                    accessibilityRole="switch"
                    accessibilityLabel={text.affirmations.title}
                    accessibilityHint={text.affirmations.subtitle}
                    accessibilityState={{ checked: ready.profile.affirmationsEnabled }}
                  />
                  <SettingsRow
                    icon={icons.cloud}
                    title={text.sync.title}
                    subtitle={text.sync.status(ready.syncSummary.synced, ready.syncSummary.pending)}
                    trailing={
                      <Icon
                        name={ready.syncSummary.pending === 0 ? icons.synced : icons.pending}
                        size={22}
                        color={ready.syncSummary.pending === 0 ? colors.sage : colors.mauve}
                      />
                    }
                    accessibilityLabel={text.sync.label(
                      ready.syncSummary.synced,
                      ready.syncSummary.pending,
                    )}
                  />
                </SettingsGroup>
                {ready.profile.affirmationsEnabled ? (
                  <NotificationCard
                    status={ready.notificationStatus}
                    onOpenSettings={openSystemSettings}
                    onAllow={allowNotifications}
                  />
                ) : null}
                {has("saveAffirmations") ? <Notice message={text.errors.save} /> : null}
              </View>

              <View className="gap-2">
                <SettingsGroup title={text.groups.privacy}>
                  <SettingsRow
                    icon={icons.aiPermission}
                    title={text.aiPermission.title}
                    subtitle={aiAllowed ? text.aiPermission.on : text.aiPermission.off}
                    trailing={
                      <Switch
                        value={aiAllowed}
                        trackColor={{ false: colors.petal, true: colors.plumFill }}
                        thumbColor={colors.white}
                        ios_backgroundColor={colors.petal}
                      />
                    }
                    onPress={() => {
                      haptics.selection();
                      setAiAllowed(!aiAllowed);
                    }}
                    accessibilityRole="switch"
                    accessibilityLabel={text.aiPermission.title}
                    accessibilityHint={aiAllowed ? text.aiPermission.on : text.aiPermission.off}
                    accessibilityState={{ checked: aiAllowed }}
                  />
                  {showVoice ? (
                    <SettingsRow
                      icon={icons.voicePermission}
                      title={text.voicePermission.title}
                      subtitle={voiceAllowed ? text.voicePermission.on : text.voicePermission.off}
                      trailing={
                        <Switch
                          value={voiceAllowed}
                          trackColor={{ false: colors.petal, true: colors.plumFill }}
                          thumbColor={colors.white}
                          ios_backgroundColor={colors.petal}
                        />
                      }
                      onPress={() => {
                        haptics.selection();
                        setVoiceAllowed(!voiceAllowed);
                      }}
                      accessibilityRole="switch"
                      accessibilityLabel={text.voicePermission.title}
                      accessibilityHint={voiceAllowed ? text.voicePermission.on : text.voicePermission.off}
                      accessibilityState={{ checked: voiceAllowed }}
                    />
                  ) : null}
                  {analyticsEnv.status === "ok" ? (
                    <SettingsRow
                      icon={icons.analytics}
                      title={text.analytics.title}
                      subtitle={text.analytics.subtitle}
                      trailing={
                        <Switch
                          value={sharing}
                          trackColor={{ false: colors.petal, true: colors.plumFill }}
                          thumbColor={colors.white}
                          ios_backgroundColor={colors.petal}
                        />
                      }
                      onPress={() => {
                        haptics.selection();
                        setAnalyticsConsent(sharing ? "declined" : "granted");
                      }}
                      accessibilityRole="switch"
                      accessibilityLabel={text.analytics.title}
                      accessibilityHint={text.analytics.subtitle}
                      accessibilityState={{ checked: sharing }}
                    />
                  ) : null}
                  {exportLink ? (
                    <SettingsRow
                      icon={icons.export}
                      title={text.privacy.exportTitle}
                      subtitle={text.privacy.exportReadySubtitle}
                      subtitleTone="accent"
                      trailing={<DownloadBadge />}
                      onPress={downloadExport}
                      accessibilityLabel={text.privacy.downloadLabel}
                      accessibilityHint={text.privacy.downloadHint}
                    />
                  ) : (
                    <SettingsRow
                      icon={icons.export}
                      title={text.privacy.exportTitle}
                      subtitle={text.privacy.exportSubtitle}
                      trailing={chevron}
                      onPress={() => openDialog("export")}
                      accessibilityLabel={text.rowLabel(
                        text.privacy.exportTitle,
                        text.privacy.exportSubtitle,
                      )}
                    />
                  )}
                  <SettingsRow
                    icon={icons.delete}
                    iconTone="destructive"
                    title={text.privacy.deleteTitle}
                    titleTone="destructive"
                    subtitle={text.privacy.deleteSubtitle}
                    trailing={<Icon name={icons.warning} size={20} color={colors.crisis} />}
                    onPress={() => openDialog("delete1")}
                    accessibilityLabel={text.rowLabel(
                      text.privacy.deleteTitle,
                      text.privacy.deleteSubtitle,
                    )}
                  />
                </SettingsGroup>
                {exportLink?.partial ? <Notice message={text.privacy.exportPartial} tone="mauve" /> : null}
                {has("download") ? <Notice message={text.errors.link} /> : null}
              </View>
            </>
          ) : null}

          {groupsOpen || friendsOpen ? (
            <View className="gap-2">
              <SettingsGroup title={friendsOpen ? copy.friends.profile : copy.groups.profile.group}>
                <SettingsRow
                  icon={icons.blocked}
                  title={copy.groups.block.blockedPeople}
                  trailing={chevron}
                  onPress={() => setBlockedOpen(true)}
                  accessibilityLabel={copy.groups.block.blockedPeople}
                />
              </SettingsGroup>
              {groupsOpen ? (
                <Text selectable className="px-4 text-body-sm text-mauve">
                  {copy.groups.profile.support(SUPPORT_EMAIL)}
                </Text>
              ) : null}
            </View>
          ) : null}

          <View className="gap-2">
            <SettingsGroup title={text.groups.about}>
              <SettingsRow
                icon={icons.help}
                iconTone="bare"
                title={text.about.help}
                trailing={chevron}
                onPress={() => openLink(openSupportEmail, "email")}
                accessibilityLabel={text.about.help}
                accessibilityHint={text.about.helpHint}
              />
              <SettingsRow
                icon={icons.lock}
                iconTone="bare"
                title={text.about.privacyPolicy}
                trailing={externalMark}
                onPress={() => openLink(() => openLegalPage(PRIVACY_POLICY_URL), "page")}
                accessibilityLabel={text.about.privacyPolicy}
                accessibilityHint={text.about.pageHint}
              />
              <SettingsRow
                icon={icons.lock}
                iconTone="bare"
                title={text.about.healthDataPolicy}
                trailing={externalMark}
                onPress={() => openLink(() => openLegalPage(HEALTH_DATA_POLICY_URL), "page")}
                accessibilityLabel={text.about.healthDataPolicy}
                accessibilityHint={text.about.pageHint}
              />
              <SettingsRow
                icon={icons.document}
                iconTone="bare"
                title={text.about.terms}
                trailing={externalMark}
                onPress={() => openLink(() => openLegalPage(TERMS_URL), "page")}
                accessibilityLabel={text.about.terms}
                accessibilityHint={text.about.pageHint}
              />
              <SettingsRow
                icon={icons.signOut}
                iconTone="bare"
                title={text.about.signOut}
                titleTone="muted"
                onPress={openSignOut}
                accessibilityLabel={text.about.signOut}
              />
            </SettingsGroup>
            {has("email") ? <Notice message={text.errors.email(SUPPORT_EMAIL)} selectable /> : null}
            {has("page") ? <Notice message={text.errors.link} /> : null}
          </View>

          <Footer />
          <DevToolsPanel />
        </View>
      </ScrollView>

      <BlockedPeopleSheet visible={blockedOpen} onClose={() => setBlockedOpen(false)} />
      <AppearanceSheet visible={appearanceOpen} onClose={() => setAppearanceOpen(false)} />
      <ReminderTimePicker
        visible={editingSlot !== null}
        value={reminders[editingSlot ?? "morning"]}
        onChange={changeReminder}
        onClose={() => setEditingSlot(null)}
      />
      <ConfirmDialog
        visible={dialogOpen}
        tone={dialogContent.destructive ? "destructive" : "default"}
        icon={dialogContent.icon}
        title={dialogStrings.title}
        body={dialogStrings.body}
        confirmLabel={dialogStrings.confirm}
        cancelLabel={dialogStrings.cancel}
        loading={busy}
        onConfirm={confirmDialog}
        onCancel={() => setDialogOpen(false)}
      >
        {dialog === "delete1" ? (
          <DeleteFirstExtras
            isPaid={isPaid}
            onExportFirst={() => openDialog("export")}
            onManage={manageFromDialog}
          />
        ) : null}
        {dialogError ? (
          <Text
            accessibilityLiveRegion="polite"
            className="mt-3 text-center text-body-sm text-rosewood"
          >
            {dialogError}
          </Text>
        ) : null}
      </ConfirmDialog>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // A pushed screen: no tab bar to clear, only the home indicator (the bottom edge) and a little air.
  content: { paddingBottom: 32 },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.5 },
});
