import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import { AppState, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ReadingHeroFrame } from "@/components/reading/ReadingHeroFrame";
import { orderBanner } from "@/components/reading/ReadingPicture";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { calendarPlanById } from "@/constants/readingPlans";
import { readSharing, setSharing } from "@/data/groupRepository";
import { useColors } from "@/hooks/useColors";
import { useMyGroups } from "@/hooks/useReadingGroups";
import type { RootStackScreenProps } from "@/navigation/types";
import { haptics } from "@/services/haptics";
import { getNotificationPermission } from "@/services/notifications";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import type { PermissionResult, ReadingGroupSharingResponse } from "@/types";
import { planName } from "@/utils/planName";

const words = copy.groups;
const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  finished: { android: "check", ios: "checkmark" },
  progress: { android: "bar_chart", ios: "chart.bar" },
  encouragement: { android: "volunteer_activism", ios: "hands.sparkles" },
  notifications: { android: "notifications", ios: "bell" },
  lock: { android: "lock", ios: "lock" },
} satisfies Record<string, SymbolViewProps["name"]>;
const BOTTOM_AIR = 36;

type SwitchKey = keyof ReadingGroupSharingResponse;
type LoadState = { kind: "loading" } | { kind: "ready" } | { kind: "offline" } | { kind: "failed" };

// Sharing and notifications (prompt 48, draft 9 without its Save button), pushed from the group's menu: the group's name and plan
// over its order's painting, the three sharing switches (when the person finishes a day's reading, how many days they have read,
// whether members may encourage them), the group's Notifications switch, and the statement that the journal, prayers and
// reflections are never shared. The switches are read from the server when the screen opens (online only, and it says so
// offline) and each applies at once, as Profile's do, with the selection tick; a write that fails puts the switch back and says
// so. When notifications are off for GraceHush, the Notifications row says so, with the way to Settings.
export function GroupSharingScreen({ navigation, route }: RootStackScreenProps<"GroupSharing">) {
  const colors = useColors();
  const { groupId } = route.params;
  const insets = useSafeAreaInsets();
  const canSend = useOfflineStore(selectCanSend);
  const group = useMyGroups().get(groupId) ?? null;
  const plan = group === null ? null : calendarPlanById(group.planId);
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [values, setValues] = useState<ReadingGroupSharingResponse | null>(null);
  // The switches whose write is on its way: one write at a time per switch.
  const pending = useRef(new Set<SwitchKey>());
  const [notice, setNotice] = useState<string | null>(null);
  const [permission, setPermission] = useState<PermissionResult>("undetermined");
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Read on opening, again when the internet comes back to a screen that could not read them, and on Try again (a new attempt).
  const [attempt, setAttempt] = useState(0);
  const loaded = values !== null;
  useEffect(() => {
    if (!canSend || loaded) return;
    let live = true;
    void readSharing(groupId).then((outcome) => {
      if (!live) return;
      if (outcome.kind === "ok") {
        setValues(outcome.data);
        setLoad({ kind: "ready" });
      } else {
        setLoad(outcome.kind === "error" && outcome.code === "NETWORK" ? { kind: "offline" } : { kind: "failed" });
      }
    });
    return () => {
      live = false;
    };
  }, [canSend, loaded, groupId, attempt]);

  // Whether notifications are allowed for GraceHush: read on opening and when the app comes back (from Settings, say).
  useEffect(() => {
    let live = true;
    const ask = () =>
      void getNotificationPermission().then((answer) => {
        if (live) setPermission(answer);
      });
    ask();
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") ask();
    });
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);

  // A switch applies at once; the server answers the four, and only this one is taken from the answer (another may be on its
  // way).
  async function toggle(key: SwitchKey, on: boolean) {
    if (values === null || pending.current.has(key)) return;
    haptics.selection();
    setNotice(null);
    setValues((current) => (current === null ? current : { ...current, [key]: on }));
    pending.current.add(key);
    const outcome = await setSharing(groupId, { [key]: on });
    pending.current.delete(key);
    if (!mounted.current) return;
    if (outcome.kind === "ok") {
      setValues((current) => (current === null ? outcome.data : { ...current, [key]: outcome.data[key] }));
      return;
    }
    setValues((current) => (current === null ? current : { ...current, [key]: !on }));
    setNotice(outcome.kind === "error" && outcome.code === "NETWORK" ? words.sharing.offline : words.sharing.failed);
  }

  function retry() {
    setLoad({ kind: "loading" });
    setAttempt((count) => count + 1);
  }

  let body;
  if (values === null && (!canSend || load.kind === "offline" || load.kind === "failed")) {
    // Offline, or the server did not answer: the line, and a way to try again once the phone is online.
    body = (
      <View className="items-center gap-4 pt-6">
        <Text accessibilityLiveRegion="polite" className="text-center text-body text-ink">
          {!canSend || load.kind === "offline" ? words.sharing.offline : words.sharing.failed}
        </Text>
        {canSend ? <PrimaryButton label={copy.reading.state.tryAgain} tone="ghost" onPress={retry} /> : null}
      </View>
    );
  } else if (values === null) {
    body = (
      <View className="gap-3" accessible accessibilityLabel={copy.bible.a11y.loading}>
        <Skeleton height={88} radius={16} />
        <Skeleton height={88} radius={16} />
        <Skeleton height={88} radius={16} />
      </View>
    );
  } else {
    body = (
      <View className="gap-3">
        <SharingRow
          icon={icons.finished}
          title={words.sharing.finished}
          line={words.sharing.finishedLine}
          on={values.shareFinishedDays}
          onToggle={(on) => void toggle("shareFinishedDays", on)}
        />
        <SharingRow
          icon={icons.progress}
          title={words.sharing.progress}
          line={words.sharing.progressLine}
          on={values.shareProgress}
          onToggle={(on) => void toggle("shareProgress", on)}
        />
        <SharingRow
          icon={icons.encouragement}
          title={words.sharing.encouragement}
          line={words.sharing.encouragementLine}
          on={values.welcomeEncouragement}
          onToggle={(on) => void toggle("welcomeEncouragement", on)}
        />
        <View className="mt-3">
          <SharingRow
            icon={icons.notifications}
            title={words.sharing.notifications}
            line={words.sharing.notificationsLine}
            on={values.notificationsOn}
            onToggle={(on) => void toggle("notificationsOn", on)}
          />
        </View>
        {permission === "denied" ? (
          <View className="px-1">
            <Text className="text-body-sm text-ink">{words.sharing.denied}</Text>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={words.sharing.openSettings}
              accessibilityHint={words.a11y.settingsHint}
              onPress={() => void Linking.openSettings().catch(() => undefined)}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="min-h-11 justify-center self-start">
                <Text className="text-label-lg text-plum underline">{words.sharing.openSettings}</Text>
              </View>
            </Pressable>
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <SafeAreaView edges={["top"]} style={[styles.screen, { backgroundColor: colors.linen }]}>
      <View className="min-h-14 flex-row items-center gap-1 px-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.reading.a11y.back}
          onPress={() => navigation.goBack()}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="size-11 items-center justify-center">
            <Icon name={icons.back} size={22} color={colors.ink} />
          </View>
        </Pressable>
        <Text accessibilityRole="header" className="flex-1 text-section text-plum-deep">
          {words.sharing.title}
        </Text>
      </View>
      <ScrollView
        scrollIndicatorInsets={{ bottom: insets.bottom }}
        contentContainerStyle={{ paddingBottom: insets.bottom + BOTTOM_AIR }}
      >
        <View className="screen__content gap-5 pt-1">
          <Text className="text-body text-mauve">{words.sharing.line}</Text>
          {group !== null ? (
            <ReadingHeroFrame picture={plan === null ? "hero" : orderBanner(plan.arrangement)}>
              <Text className="text-headline text-white">{group.name}</Text>
              {plan !== null ? <Text className="mt-1 text-body-sm text-white/80">{planName(plan)}</Text> : null}
            </ReadingHeroFrame>
          ) : null}
          {notice !== null ? <NoticeBanner message={notice} onDismiss={() => setNotice(null)} /> : null}
          {body}
          <View
            accessible
            accessibilityLabel={words.sharing.never}
            className="flex-row items-center gap-3 rounded-card bg-linen-deep p-4"
          >
            <Icon name={icons.lock} size={20} color={colors.plum} />
            <Text className="flex-1 text-body-sm text-ink">{words.sharing.never}</Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

type SharingRowProps = {
  icon: SymbolViewProps["name"];
  title: string;
  line: string;
  on: boolean;
  onToggle: (on: boolean) => void;
};

// One switch: an icon tile, a title, a line and the switch. The row is the switch's touch target (the native Switch alone is 31
// tall), so the Switch is only a picture of the state, as on the reading reminder's row.
function SharingRow({ icon, title, line, on, onToggle }: SharingRowProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={words.a11y.sharingSwitch(title, on)}
      accessibilityHint={line}
      onPress={() => onToggle(!on)}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="card flex-row items-center gap-3 p-3.5">
        <View className="size-11 items-center justify-center rounded-input bg-blush">
          <Icon name={icon} size={20} color={colors.plum} />
        </View>
        <View className="flex-1 gap-0.5">
          <Text className="text-label-lg text-ink">{title}</Text>
          <Text className="text-body-sm text-mauve">{line}</Text>
        </View>
        <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Switch
            value={on}
            trackColor={{ false: colors.petal, true: colors.plumFill }}
            thumbColor={colors.white}
            ios_backgroundColor={colors.petal}
          />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pressed: { opacity: 0.7 },
});
