import { CommonActions, StackActions } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { BottomSheet } from "@/components/BottomSheet";
import { ShareWithFriendsDialog } from "@/components/friends/ShareWithFriendsDialog";
import { Icon } from "@/components/Icon";
import { PrimaryButton } from "@/components/PrimaryButton";
import { EarlierReadings } from "@/components/reading/EarlierReadings";
import { EarlierJourneysRow, FinishCard } from "@/components/reading/FinishCard";
import { PlanDayRow } from "@/components/reading/PlanDayRow";
import { PlanProgress } from "@/components/reading/PlanProgress";
import { PlanReminder } from "@/components/reading/PlanReminder";
import { ReadingHeroCard } from "@/components/reading/ReadingHeroCard";
import { planBanner, ReadingPicture } from "@/components/reading/ReadingPicture";
import { Skeleton } from "@/components/Skeleton";
import { Toast } from "@/components/Toast";
import { copy } from "@/constants/copy";
import { mayShareFinish } from "@/constants/readingPlans";
import { leaveGroup } from "@/data/groupRepository";
import { stopReadingJourney } from "@/data/readingRepository";
import { useColors } from "@/hooks/useColors";
import { useGroupsOpen, useMyGroups } from "@/hooks/useReadingGroups";
import { listenToDay, nextJourneys, useOpenPlan, useReadingPlans } from "@/hooks/useReadingPlans";
import { useToast } from "@/hooks/useToast";
import type { RootStackScreenProps } from "@/navigation/types";
import { selectInFriends, useFriendStore } from "@/store/friendStore";
import { useReadingStore } from "@/store/readingStore";
import { planAbout, planReadLine } from "@/utils/planName";
import { completedDays } from "@/utils/planProgress";

const words = copy.reading;
const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  people: { android: "group", ios: "person.2" },
} satisfies Record<string, SymbolViewProps["name"]>;
const BOTTOM_AIR = 36;

// One plan the person follows (prompt 45; a show page since 2026-12-18): the order's painting as a banner, where the plan
// stands ("Day 352 of 365 · 2 of 3 days read" and the bar, once a day is read), then one list, "Readings": today first, as a
// blush card with its play button, then the earlier readings that are not fully read (the newest first, seven at a time, a
// partly read day saying how much), the daily reminder, what the plan is, and the way to stop it. Opening a running plan makes
// it the plan opened last. A plan stopped here leaves the phone at once and the server when the stop is sent. A finished plan
// (prompt 49) shows the finish card in place of its readings, has no reminder, and is removed, not stopped, the same way.
// While reading groups are open (prompt 47), a plan read with a group says "With {group name}" and has "Open the group"; a
// running plan read alone has "Read this plan with others". Stopping a plan read with a group leaves the group too, so it needs
// the internet and says so. A short plan (prompt 54) has no dates and no group: after today's card come "All the days", each with
// its title, its passages and a check once it is read, and every one opens; they stay under a finished one's card too. That card offers to
// share the plan with friends (prompt 57), after a question that names it.
// 2026-12-31 (the lead): a running plan read with a group has no page here while groups are open. Its group's screen is that page
// (Today holds the readings, the reminder and what the plan is, and the menu stops it), every way to the plan opens the group, and
// a page of it that is still open leaves the stack. A plan read alone and a finished one keep this page.
export function ReadingPlanScreen({ navigation, route }: RootStackScreenProps<"ReadingPlan">) {
  const colors = useColors();
  const { journeyId } = route.params;
  const plans = useReadingPlans();
  const { loading, journeys, today, setLead, retryFile } = plans;
  const openPlan = useOpenPlan(journeys);
  const view = journeys.find((item) => item.journey.id === journeyId) ?? null;
  const groupsOpen = useGroupsOpen();
  const myGroups = useMyGroups();
  // The group this journey is read with, while groups are open (Decision 16: nothing of groups shows otherwise).
  const groupId = groupsOpen ? (view?.journey.groupId ?? null) : null;
  // Stopping a plan read with a group always leaves the group, even while groups are closed (the server lets `leave` through),
  // so the person is never left a member with no plan; only the words follow the switch.
  const readWith = view?.journey.groupId ?? null;
  const groupName = groupId === null ? null : (myGroups.get(groupId)?.name ?? null);
  const [stopNotice, setStopNotice] = useState<string | null>(null);
  // The sheet that asks before the journey leaves: "Stop" for a running plan, "Remove" for a finished one, kept as it opened.
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetKind, setSheetKind] = useState<"stop" | "remove">("stop");
  const [stopping, setStopping] = useState(false);
  const insets = useSafeAreaInsets();
  const inFriends = useFriendStore(selectInFriends);
  const [sharing, setSharing] = useState(false);
  const { toast, say } = useToast();

  // A running plan opened becomes the lead; a finished one never does (prompt 49, Decision 5).
  const running = view !== null && !view.finished;
  useEffect(() => {
    if (running) setLead(journeyId);
  }, [running, journeyId, setLead]);

  // The plan is gone from this phone (stopped, or the server no longer has it): back to where the person came from.
  useEffect(() => {
    if (!loading && view === null && !stopping) navigation.goBack();
  }, [loading, view, stopping, navigation]);

  // A running plan read with a group has no page of its own (2026-12-31, the lead): its group's Today is that page. A page still
  // open when its plan comes to be read with a group (made into one from here or from one of its days, joined, or on another
  // phone) leaves the stack; in front, the group takes its place.
  const groupPage = running ? groupId : null;
  const routeKey = route.key;
  useEffect(() => {
    if (groupPage === null) return;
    navigation.dispatch((state) => {
      if (state.routes[state.index]?.key === routeKey) return StackActions.replace("ReadingGroup", { groupId: groupPage });
      const routes = state.routes.filter((item) => item.key !== routeKey);
      return CommonActions.reset({ ...state, routes, index: routes.length - 1 });
    });
  }, [groupPage, navigation, routeKey]);

  function openSheet(kind: "stop" | "remove") {
    setSheetKind(kind);
    setStopNotice(null);
    setSheetOpen(true);
  }

  // Stop this plan, or Remove this journey: the journey and its ticks leave the phone now and the server when it is sent. A
  // running plan read with a group leaves the group on the server first, which stops the journey there too (online only).
  async function stop() {
    if (view === null) return;
    if (readWith !== null && sheetKind === "stop") {
      setStopping(true);
      const outcome = await leaveGroup(readWith, true);
      if (outcome.kind !== "ok") {
        setStopping(false);
        setStopNotice(outcome.kind === "error" ? outcome.message : copy.groups.post.actionFailed);
        return;
      }
      setSheetOpen(false);
      navigation.goBack();
      return;
    }
    setStopping(true);
    setSheetOpen(false);
    await stopReadingJourney(view.journey.id);
    navigation.goBack();
  }

  const name = view?.name ?? "";
  const sheetWords = sheetKind === "remove"
    ? {
        title: words.finish.removeTitle(name),
        body: words.finish.removeBody,
        confirm: words.finish.removeConfirm,
        keep: words.finish.keep,
      }
    : {
        title: words.plan.stopTitle(name),
        body:
          groupId === null
            ? words.plan.stopBody
            : groupName === null
              ? words.plan.stopGroupBodyUnnamed
              : words.plan.stopGroupBody(groupName),
        confirm: words.plan.stopConfirm,
        keep: words.plan.keepReading,
      };

  let body;
  if (view === null) {
    body = (
      <View className="gap-3" accessible accessibilityLabel={copy.bible.a11y.loading}>
        <Skeleton height={160} radius={24} />
        <Skeleton height={16} width="40%" radius={6} />
      </View>
    );
  } else {
    const short = view.plan.kind === "short";
    const dayLine = !view.finished && view.today.kind === "day" ? words.numbers.dayOf(view.today.day, view.plan.totalDays) : null;
    const read = planReadLine(view);
    const complete = short && view.file !== null ? completedDays(view.file, view.ticks) : new Set<number>();
    const allDays =
      short && view.file !== null ? (
        <View className="gap-3">
          <Text accessibilityRole="header" className="text-section text-plum-deep">
            {words.plan.allDays}
          </Text>
          {view.file.days.map((planDay) => (
            <PlanDayRow
              key={planDay.day}
              day={planDay}
              read={complete.has(planDay.day)}
              onOpen={() => navigation.navigate("ReadingDay", { journeyId, day: planDay.day })}
            />
          ))}
        </View>
      ) : null;
    body = (
      <>
        <View className="gap-4">
          <ReadingPicture picture={planBanner(view.plan)} height={160} shape="banner" />
          {groupName !== null ? <Text className="text-label-lg text-plum">{words.plan.withGroup(groupName)}</Text> : null}
          {dayLine !== null || read !== null ? (
            <View className="gap-2">
              {dayLine !== null ? <Text className="text-body-sm text-mauve">{dayLine}</Text> : null}
              {read !== null ? <PlanProgress line={read} percent={view.percent} /> : null}
            </View>
          ) : null}
        </View>
        {view.finished ? (
          <FinishCard
            view={view}
            variant="plan"
            {...nextJourneys(view, plans)}
            onAgain={() => openPlan(view.plan.id)}
            onAnother={() => {
              useReadingStore.getState().setPlansChip("find");
              navigation.popTo("MainTabs", { screen: "Plans" });
            }}
            onOpenGroup={(id) => navigation.navigate("ReadingGroup", { groupId: id })}
            onShare={inFriends && mayShareFinish(view.plan) ? () => setSharing(true) : undefined}
          />
        ) : (
          <View className="gap-3">
            {short ? null : (
              <Text accessibilityRole="header" className="text-section text-plum-deep">
                {words.plan.readings}
              </Text>
            )}
            <ReadingHeroCard
              view={view}
              variant="plan"
              onOpenDay={(day) => navigation.navigate("ReadingDay", { journeyId, day })}
              onOpenPlan={() => undefined}
              onRetry={() => retryFile(view.plan.id)}
              onListen={(day) => {
                listenToDay(view, day);
                navigation.navigate("ReadingDay", { journeyId, day });
              }}
            />
            <EarlierReadings view={view} today={today} onOpenDay={(day) => navigation.navigate("ReadingDay", { journeyId, day })} />
          </View>
        )}
        {allDays}
        {groupId !== null ? (
          <EarlierJourneysRow
            label={words.plan.openGroup}
            icon={icons.people}
            hint={copy.reading.finish.openGroupHint}
            onPress={() => navigation.navigate("ReadingGroup", { groupId })}
          />
        ) : groupsOpen && !view.finished && !short ? (
          <EarlierJourneysRow
            label={words.plan.withOthers}
            icon={icons.people}
            hint={copy.groups.create.title}
            onPress={() => navigation.navigate("ReadingGroupCreate", { journeyId })}
          />
        ) : null}
        {!view.finished ? <PlanReminder /> : null}
        <View className="gap-2">
          <Text accessibilityRole="header" className="text-section text-plum-deep">
            {words.plan.about}
          </Text>
          <Text className="text-body text-mauve">{planAbout(view.plan)}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={view.finished ? words.finish.remove : words.plan.stop}
          onPress={() => openSheet(view.finished ? "remove" : "stop")}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="min-h-11 items-center justify-center">
            <Text className="text-label-lg text-crisis">{view.finished ? words.finish.remove : words.plan.stop}</Text>
          </View>
        </Pressable>
      </>
    );
  }

  return (
    <SafeAreaView edges={["top"]} style={[styles.screen, { backgroundColor: colors.linen }]}>
      <View className="border-b border-petal bg-linen">
        <View className="screen__content h-16 flex-row items-center">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={words.a11y.back}
            onPress={() => navigation.goBack()}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="-ml-3 size-11 items-center justify-center">
              <Icon name={icons.back} size={22} color={colors.ink} />
            </View>
          </Pressable>
          <Text accessibilityRole="header" numberOfLines={1} className="shrink text-section text-plum-deep">
            {view?.name ?? ""}
          </Text>
        </View>
      </View>
      <ScrollView
        scrollIndicatorInsets={{ bottom: insets.bottom }}
        contentContainerStyle={{ paddingBottom: insets.bottom + BOTTOM_AIR }}
      >
        <View className="screen__content gap-6 pt-5">{body}</View>
      </ScrollView>
      <BottomSheet visible={sheetOpen} onClose={() => setSheetOpen(false)}>
        <View className="gap-4">
          <Text accessibilityRole="header" className="text-headline text-plum-deep">
            {sheetWords.title}
          </Text>
          <Text className="text-body text-ink">{sheetWords.body}</Text>
          {stopNotice !== null ? (
            <Text accessibilityLiveRegion="polite" className="text-body-sm text-ink">
              {stopNotice}
            </Text>
          ) : null}
          <PrimaryButton label={sheetWords.confirm} tone="critical" loading={stopping} onPress={() => void stop()} />
          <PrimaryButton label={sheetWords.keep} tone="ghost" onPress={() => setSheetOpen(false)} />
        </View>
      </BottomSheet>
      <ShareWithFriendsDialog
        what={sharing && view !== null ? { kind: "plan", plan: view.plan } : null}
        onSay={say}
        onClose={() => setSharing(false)}
      />
      <Toast {...toast} bottom={insets.bottom + 12} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pressed: { opacity: 0.7 },
});
