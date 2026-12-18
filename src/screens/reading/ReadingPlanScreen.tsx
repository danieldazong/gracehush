import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ProgressBar } from "@/components/reading/ProgressBar";
import { ReadingHeroCard } from "@/components/reading/ReadingHeroCard";
import { ReminderRow } from "@/components/reading/ReminderRow";
import { openAndroidTimeDialog, ReminderTimePicker } from "@/components/ReminderTimePicker";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";
import { stopReadingJourney } from "@/data/readingRepository";
import { useReadingPlans } from "@/hooks/useReadingPlans";
import type { RootStackScreenProps } from "@/navigation/types";
import { haptics } from "@/services/haptics";
import { enableReadingReminder } from "@/services/readingReminder";
import { useReadingStore } from "@/store/readingStore";
import { formatCalendarDayShort } from "@/utils/format";
import { cameRound, dayTitle, parseIsoDate } from "@/utils/planCalendar";
import { planAbout } from "@/utils/planName";
import { ticksByDay } from "@/utils/planProgress";

const words = copy.reading;
const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  chevron: { android: "chevron_right", ios: "chevron.right" },
  partRead: { android: "incomplete_circle", ios: "circle.lefthalf.filled" },
} satisfies Record<string, SymbolViewProps["name"]>;
const EARLIER_SHOWN = 7;
const BOTTOM_AIR = 36;

// One plan the person follows (prompt 45): where it stands, today's card, the earlier readings that are not fully read (the
// newest first, seven at a time), the daily reminder, what the plan is, and the way to stop it. Opening it makes it the plan
// opened last. A plan stopped here leaves the phone at once and the server when the stop is sent.
export function ReadingPlanScreen({ navigation, route }: RootStackScreenProps<"ReadingPlan">) {
  const { journeyId } = route.params;
  const { loading, journeys, today, setLead, retryFile } = useReadingPlans();
  const view = journeys.find((item) => item.journey.id === journeyId) ?? null;
  const [showAll, setShowAll] = useState(false);
  const [stopOpen, setStopOpen] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [reminderDenied, setReminderDenied] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const reminderOn = useReadingStore((state) => state.reminderOn);
  const reminderTime = useReadingStore((state) => state.reminderTime);
  const setReminderOn = useReadingStore((state) => state.setReminderOn);
  const setReminderTime = useReadingStore((state) => state.setReminderTime);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    setLead(journeyId);
  }, [journeyId, setLead]);

  // The plan is gone from this phone (stopped, or the server no longer has it): back to where the person came from.
  useEffect(() => {
    if (!loading && view === null && !stopping) navigation.goBack();
  }, [loading, view, stopping, navigation]);

  // The switch ticks once for a changed value, like every toggle in the app (UI Quality Bar): off always changes it, and on only
  // when the reminder is really on (a denied permission leaves the switch off and makes no haptic).
  async function toggleReminder(on: boolean) {
    if (!on) {
      setReminderOn(false);
      setReminderDenied(false);
      haptics.selection();
      return;
    }
    const outcome = await enableReadingReminder();
    setReminderDenied(outcome === "denied");
    if (outcome === "on") haptics.selection();
  }

  function changeTime() {
    if (Platform.OS === "android") {
      openAndroidTimeDialog(reminderTime, setReminderTime);
      return;
    }
    setTimeOpen(true);
  }

  async function stop() {
    if (view === null) return;
    setStopping(true);
    setStopOpen(false);
    await stopReadingJourney(view.journey.id);
    navigation.goBack();
  }

  let body;
  if (view === null) {
    body = (
      <View className="gap-3" accessible accessibilityLabel={copy.bible.a11y.loading}>
        <Skeleton height={16} width="40%" radius={6} />
        <Skeleton height={120} />
      </View>
    );
  } else {
    const startsOn = parseIsoDate(view.journey.startsOn);
    const byDay = ticksByDay(view.ticks);
    // Earlier readings: the days that came round and are not fully read, the newest first.
    const earlier = view.file === null
      ? []
      : cameRound(view.plan, startsOn, today).filter((item) => {
          const planDay = view.file?.days[item.day - 1];
          return planDay !== undefined && (byDay.get(item.day)?.size ?? 0) < planDay.readings.length;
        });
    const shown = showAll ? earlier : earlier.slice(0, EARLIER_SHOWN);
    const standing = view.finished
      ? words.numbers.complete
      : view.today.kind === "day"
        ? `${words.numbers.dayOf(view.today.day, view.plan.totalDays)} · ${words.numbers.percent(view.percent)}`
        : words.numbers.percent(view.percent);
    body = (
      <>
        <View className="gap-2">
          <Text className="text-body-sm text-mauve">{standing}</Text>
          <ProgressBar percent={view.percent} />
        </View>
        <ReadingHeroCard
          view={view}
          variant="plan"
          onOpenDay={(day) => navigation.navigate("ReadingDay", { journeyId, day })}
          onOpenPlan={() => undefined}
          onStartAnother={() => navigation.navigate("ReadingPlanStart")}
          onRetry={() => retryFile(view.plan.id)}
        />
        {shown.length > 0 ? (
          <View className="gap-3">
            <Text accessibilityRole="header" className="text-section text-plum-deep">
              {words.plan.earlier}
            </Text>
            {shown.map((item) => {
              const planDay = view.file?.days[item.day - 1];
              if (planDay === undefined) return null;
              const partRead = (byDay.get(item.day)?.size ?? 0) > 0;
              const title = dayTitle(planDay);
              const date = formatCalendarDayShort(item.date);
              return (
                <Pressable
                  key={item.day}
                  accessibilityRole="button"
                  accessibilityLabel={[date, title, partRead ? words.a11y.partRead : null].filter(Boolean).join(", ")}
                  accessibilityHint={words.a11y.dayHint}
                  onPress={() => navigation.navigate("ReadingDay", { journeyId, day: item.day })}
                  style={({ pressed }) => pressed && styles.pressed}
                >
                  <View className="card min-h-[60px] flex-row items-center gap-3 px-3 py-2.5">
                    <View className="flex-1 gap-0.5">
                      <Text className="text-label-md text-mauve">{date}</Text>
                      <Text className="text-label-lg text-ink">{title}</Text>
                    </View>
                    {partRead ? <Icon name={icons.partRead} size={18} color={colors.plum} /> : null}
                    <Icon name={icons.chevron} size={18} color={colors.mauve} />
                  </View>
                </Pressable>
              );
            })}
            {!showAll && earlier.length > EARLIER_SHOWN ? (
              <PrimaryButton label={words.plan.showAll} tone="ghost" onPress={() => setShowAll(true)} />
            ) : null}
          </View>
        ) : null}
        {!view.finished ? (
          <ReminderRow
            on={reminderOn}
            time={reminderTime}
            onToggle={(on) => void toggleReminder(on)}
            onChangeTime={changeTime}
            denied={reminderDenied}
          />
        ) : null}
        <View className="gap-2">
          <Text accessibilityRole="header" className="text-section text-plum-deep">
            {words.plan.about}
          </Text>
          <Text className="text-body text-mauve">{planAbout(view.plan)}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={words.plan.stop}
          onPress={() => setStopOpen(true)}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="min-h-11 items-center justify-center">
            <Text className="text-label-lg text-crisis">{words.plan.stop}</Text>
          </View>
        </Pressable>
      </>
    );
  }

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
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
      <BottomSheet visible={stopOpen} onClose={() => setStopOpen(false)}>
        <View className="gap-4">
          <Text accessibilityRole="header" className="text-headline text-plum-deep">
            {words.plan.stopTitle(view?.name ?? "")}
          </Text>
          <Text className="text-body text-ink">{words.plan.stopBody}</Text>
          <PrimaryButton label={words.plan.stopConfirm} tone="critical" onPress={() => void stop()} />
          <PrimaryButton label={words.plan.keepReading} tone="ghost" onPress={() => setStopOpen(false)} />
        </View>
      </BottomSheet>
      <ReminderTimePicker visible={timeOpen} value={reminderTime} onChange={setReminderTime} onClose={() => setTimeOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.linen },
  pressed: { opacity: 0.7 },
});
