import { useFocusEffect } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ChoiceCard, SymbolCircle } from "@/components/reading/ChoiceCard";
import { ReminderRow } from "@/components/reading/ReminderRow";
import { orderPicture, pacePicture, ReadingPicture } from "@/components/reading/ReadingPicture";
import { openAndroidStartDate, StartDatePicker } from "@/components/reading/StartDatePicker";
import { openAndroidTimeDialog, ReminderTimePicker } from "@/components/ReminderTimePicker";
import { Skeleton } from "@/components/Skeleton";
import { StepProgress } from "@/components/StepProgress";
import { READING_START_DAYS_AHEAD } from "@/constants/app";
import { copy } from "@/constants/copy";
import { PLAN_ARRANGEMENTS, PLAN_SPANS, planFor, type PlanArrangement, type PlanSpan } from "@/constants/readingPlans";
import { colors } from "@/constants/theme";
import { startReadingJourney } from "@/data/readingRepository";
import { useGroupsOpen } from "@/hooks/useReadingGroups";
import { usePlanFile, useReadingPlans } from "@/hooks/useReadingPlans";
import type { RootStackScreenProps } from "@/navigation/types";
import { track } from "@/services/analytics";
import { planEventProps } from "@/services/analyticsPolicy";
import { haptics } from "@/services/haptics";
import { enableReadingReminder } from "@/services/readingReminder";
import { useReadingStore } from "@/store/readingStore";
import { formatCalendarDate } from "@/utils/format";
import { dayTitle, firstReadingDayFrom, isoDate, isStartDate, nextStartDate, parseIsoDate } from "@/utils/planCalendar";
import { startablePlan } from "@/utils/planProgress";
import { addDays, type CalendarDay } from "@/utils/zonedTime";

const words = copy.reading.wizard;
const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  alone: { android: "menu_book", ios: "book" },
  together: { android: "group", ios: "person.2" },
} satisfies Record<string, SymbolViewProps["name"]>;
// The air under the Continue button.
const BOTTOM_AIR = 16;

// "date" is a plan read alone, on the day the person picks; "beginning" is a group's, on the calendar's next start.
type Start = "today" | "date" | "beginning";
type How = "alone" | "together";
type StepKind = "pace" | "order" | "how" | "start";

// The wizard's steps: the pace (unless it was chosen under Find plans), the order, how to read (only while reading groups are open,
// prompt 47), and when to begin.
function stepsOf(withPace: boolean, withGroups: boolean): readonly StepKind[] {
  return [...(withPace ? (["pace"] as const) : []), "order", ...(withGroups ? (["how"] as const) : []), "start"];
}

// Starts a reading plan (prompt 45): the pace, the order, and when to begin (since 2026-12-28 the plan's first day falls today or
// on a date the person picks), with the daily reminder. One header, one Continue
// at the bottom that becomes "Start my plan"; the chevron goes a step back and closes the screen on the first step. A plan the
// person already follows cannot be chosen again: its order says so and opens that plan, over the wizard, where it can be stopped
// (2026-12-28). The plan starts offline too: it is saved on the phone and sent later. When
// it is saved, the person lands on the plan's screen, which becomes the plan opened last. "Begin the next journey" (prompt 49)
// opens it on its last step with the finished plan chosen. While reading groups are open (prompt 47), a step after the order
// asks how to read: on one's own, or together, where the last step's Continue opens "Create a reading group" with the plan and
// its start (four steps either way). The steps are fixed when the wizard opens, so a switch's answer arriving meanwhile never
// moves a step under the person.
export function ReadingPlanStartScreen({ navigation, route }: RootStackScreenProps<"ReadingPlanStart">) {
  const { loading, journeys, today, setLead, canStartWhole } = useReadingPlans();
  const groupsOpen = useGroupsOpen();
  const [steps] = useState(() => stepsOf(route.params?.span === undefined, groupsOpen));
  const stepCount = steps.length;
  const [step, setStep] = useState(0);
  const [how, setHow] = useState<How | null>(null);
  const [span, setSpan] = useState<PlanSpan | null>(route.params?.span ?? null);
  const [arrangement, setArrangement] = useState<PlanArrangement | null>(null);
  const [start, setStart] = useState<Start>("today");
  // The day picked, "YYYY-MM-DD"; null until the person picks one.
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // With three plans through the whole Bible running the wizard says so from its first step, never only after its last (2026-12-26).
  const [limitClosed, setLimitClosed] = useState(false);
  const shownNotice = notice ?? (loading || canStartWhole || limitClosed ? null : copy.reading.notice.limit);
  const [starting, setStarting] = useState(false);
  const [reminderDenied, setReminderDenied] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const reminderOn = useReadingStore((state) => state.reminderOn);
  const reminderTime = useReadingStore((state) => state.reminderTime);
  const setReminderOn = useReadingStore((state) => state.setReminderOn);
  const setReminderTime = useReadingStore((state) => state.setReminderTime);
  const insets = useSafeAreaInsets();
  const stepRef = useRef(step);
  const leaving = useRef(false);
  // "Start my plan" asks once: a second tap can land before the button shows that it is busy.
  const asked = useRef(false);

  // A plan named by "Begin the next journey": once the plans are read, a plan none of whose journeys runs opens the last step
  // with its pace and order chosen, reading alone; a running or unknown one, and a short plan (prompt 54: it has no wizard), opens
  // the first step, as with none. Back still goes a step back.
  const [presetting, setPresetting] = useState(route.params?.planId !== undefined);
  if (presetting && !loading) {
    setPresetting(false);
    const preset = startablePlan(route.params?.planId, journeys.map((view) => view.journey));
    if (preset !== null && preset.kind === "calendar") {
      setSpan(preset.span);
      setArrangement(preset.arrangement);
      setHow("alone");
      setStep(stepCount - 1);
    }
  }

  const plan = span !== null && arrangement !== null ? planFor(arrangement, span) : null;
  const { state: file } = usePlanFile(plan?.id ?? null);
  // The plans the person follows, each with its journey.
  const running = new Map(journeys.filter((view) => !view.finished).map((view) => [view.plan.id, view.journey.id]));
  const followed = (order: PlanArrangement) => (span === null ? undefined : running.get(planFor(order, span).id));

  // The phone's back gesture or key goes a step back too, until the first step. "Create a reading group", pushed over the last
  // step, lets the wizard go when it lands in the group; coming back to the wizard makes the back gesture a step back again.
  useEffect(() => {
    stepRef.current = step;
  }, [step]);
  useFocusEffect(
    useCallback(() => {
      leaving.current = false;
    }, []),
  );
  useEffect(
    () =>
      navigation.addListener("beforeRemove", (event) => {
        if (leaving.current || stepRef.current === 0) return;
        event.preventDefault();
        setStep((shown) => shown - 1);
      }),
    [navigation],
  );

  function back() {
    if (step === 0) navigation.goBack();
    else setStep(step - 1);
  }

  // Read alone, a plan begins with day 1, today or on the date picked: tomorrow is the first one, because today is the card above
  // (so a date the screen stood open past is tomorrow again).
  const together = how === "together";
  const firstDate = isoDate(addDays(today, 1));
  const lastDate = isoDate(addDays(today, READING_START_DAYS_AHEAD));
  const chosenDate = pickedDate === null || pickedDate < firstDate ? firstDate : pickedDate;
  // Read with a group, a plan follows the calendar: "Start today" begins with today's day (on a rest day, the next day with a
  // reading), "Start at the beginning" with day 1 on the next start date. When today is that date the two are one.
  const beginning: CalendarDay | null = plan === null ? null : nextStartDate(plan, today);
  const todayIsStart = plan !== null && isStartDate(plan, today);
  const firstFromToday = plan === null ? null : firstReadingDayFrom(plan, today);
  const titleOf = (day: number | undefined) => {
    if (file.status !== "ready" || day === undefined) return null;
    const planDay = file.file.days[day - 1];
    return planDay === undefined ? null : dayTitle(planDay);
  };
  const groupTodayTitle = titleOf(firstFromToday?.day);
  const firstTitle = titleOf(1);
  const groupTodayLine = groupTodayTitle === null ? null : words.groupStartTodayBody(groupTodayTitle);
  const aloneTodayLine = firstTitle === null ? null : words.startTodayBody(firstTitle);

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

  function chooseHow(next: How) {
    setHow(next);
    setStart("today");
  }

  function chooseDate() {
    setStart("date");
    if (Platform.OS === "android") {
      openAndroidStartDate({ value: chosenDate, first: firstDate, last: lastDate }, setPickedDate);
      return;
    }
    setDateOpen(true);
  }

  function changeTime() {
    if (Platform.OS === "android") {
      openAndroidTimeDialog(reminderTime, setReminderTime);
      return;
    }
    setTimeOpen(true);
  }

  async function startPlan() {
    if (plan === null || beginning === null || asked.current) return;
    // Together: the group is made with the plan, on Create (which starts the plan and sends reading_plan_started).
    if (together) {
      leaving.current = true;
      const groupStart = start === "today" || todayIsStart ? today : beginning;
      navigation.navigate("ReadingGroupCreate", { planId: plan.id, startsOn: isoDate(groupStart) });
      return;
    }
    asked.current = true;
    setStarting(true);
    const result = await startReadingJourney(plan.id, start === "date" ? parseIsoDate(chosenDate) : today);
    if (!result.ok) {
      asked.current = false;
      setStarting(false);
      setNotice(result.message);
      return;
    }
    setLead(result.data.id);
    // Back from the plan's own page is My plans, where it now stands first.
    useReadingStore.getState().setPlansChip("mine");
    track("reading_plan_started", { ...planEventProps(plan), start: start === "date" ? "date" : "today" });
    leaving.current = true;
    navigation.replace("ReadingPlan", { journeyId: result.data.id });
  }

  const kind = steps[step] ?? "start";
  // An order chosen at one pace may be a plan the person follows at another: then nothing is chosen.
  const orderChosen = arrangement !== null && followed(arrangement) === undefined;
  const canContinue =
    kind === "pace" ? span !== null : kind === "order" ? orderChosen : kind === "how" ? how !== null : plan !== null;

  let body;
  if (presetting) {
    body = (
      <View className="gap-4" accessible accessibilityLabel={copy.bible.a11y.loading}>
        <Skeleton height={28} width="70%" radius={8} />
        <Skeleton height={88} radius={16} />
      </View>
    );
  } else if (kind === "pace") {
    body = (
      <View className="gap-4">
        <View className="gap-1">
          <Text accessibilityRole="header" className="text-headline text-plum-deep">
            {words.paceTitle}
          </Text>
          <Text className="text-body text-mauve">{words.paceBody}</Text>
        </View>
        {PLAN_SPANS.map((item) => (
          <ChoiceCard
            key={item}
            picture={<ReadingPicture picture={pacePicture(item)} height={64} shape="square" />}
            title={words.pace[item].title}
            body={words.pace[item].body}
            chosen={span === item}
            onPress={() => setSpan(item)}
          />
        ))}
      </View>
    );
  } else if (kind === "order") {
    body = (
      <View className="gap-4">
        <Text accessibilityRole="header" className="text-headline text-plum-deep">
          {words.orderTitle}
        </Text>
        {PLAN_ARRANGEMENTS.map((item) => {
          const journeyId = followed(item);
          return (
            <ChoiceCard
              key={item}
              picture={<ReadingPicture picture={orderPicture(item)} height={64} shape="square" />}
              title={copy.reading.names.arrangement[item]}
              body={words.order[item]}
              chosen={arrangement === item}
              onOpenPlan={journeyId === undefined ? undefined : () => navigation.navigate("ReadingPlan", { journeyId })}
              onPress={() => setArrangement(item)}
            />
          );
        })}
      </View>
    );
  } else if (kind === "how") {
    // Draft 05: the book and the people symbols in blush circles in place of paintings.
    body = (
      <View className="gap-4">
        <Text accessibilityRole="header" className="text-headline text-plum-deep">
          {words.howTitle}
        </Text>
        <ChoiceCard
          picture={<SymbolCircle icon={icons.alone} />}
          title={words.alone}
          body={words.aloneBody}
          chosen={how === "alone"}
          onPress={() => chooseHow("alone")}
        />
        <ChoiceCard
          picture={<SymbolCircle icon={icons.together} />}
          title={words.together}
          body={words.togetherBody}
          chosen={how === "together"}
          onPress={() => chooseHow("together")}
        />
      </View>
    );
  } else {
    body = (
      <View className="gap-4">
        <Text accessibilityRole="header" className="text-headline text-plum-deep">
          {words.startTitle}
        </Text>
        {file.status === "loading" ? (
          <View className="card gap-3" accessible accessibilityLabel={copy.bible.a11y.loading}>
            <Skeleton height={20} width="40%" radius={6} />
            <Skeleton height={16} width="80%" radius={6} />
          </View>
        ) : null}
        {file.status === "ready" || file.status === "offline" || file.status === "unavailable" ? (
          <>
            <ChoiceCard
              picture={null}
              title={words.startToday}
              body={together ? groupTodayLine : aloneTodayLine}
              chosen={start === "today" || (together && todayIsStart)}
              onPress={() => setStart("today")}
            />
            {!together ? (
              <ChoiceCard
                picture={null}
                title={words.chooseDate}
                body={start === "date" ? words.startOnBody(formatCalendarDate(chosenDate), firstTitle) : words.chooseDateBody}
                chosen={start === "date"}
                value={start === "date" ? formatCalendarDate(chosenDate) : undefined}
                onPress={chooseDate}
              />
            ) : null}
            {together && !todayIsStart && beginning !== null ? (
              <ChoiceCard
                picture={null}
                title={words.startAtBeginning}
                body={firstTitle === null ? null : words.startOnBody(formatCalendarDate(isoDate(beginning)), firstTitle)}
                chosen={start === "beginning"}
                onPress={() => setStart("beginning")}
              />
            ) : null}
          </>
        ) : null}
        <ReminderRow
          on={reminderOn}
          time={reminderTime}
          onToggle={(on) => void toggleReminder(on)}
          onChangeTime={changeTime}
          denied={reminderDenied}
        />
      </View>
    );
  }

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
      <View className="border-b border-petal bg-linen">
        <View className="screen__content">
          <View className="h-14 flex-row items-center">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.reading.a11y.back}
              onPress={back}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="-ml-3 size-11 items-center justify-center">
                <Icon name={icons.back} size={22} color={colors.ink} />
              </View>
            </Pressable>
            <Text accessibilityRole="header" numberOfLines={1} className="shrink text-section text-plum-deep">
              {words.title}
            </Text>
          </View>
          <StepProgress
            step={step}
            total={stepCount}
            label={words.step(step + 1, stepCount)}
            accessibilityLabel={copy.reading.a11y.stepDots(step + 1, stepCount)}
          />
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View className="screen__content gap-5 pt-5">
          {shownNotice !== null ? (
            <NoticeBanner
              message={shownNotice}
              onDismiss={() => {
                setNotice(null);
                setLimitClosed(true);
              }}
            />
          ) : null}
          {body}
        </View>
      </ScrollView>
      <View className="screen__content border-t border-petal bg-linen pt-3" style={{ paddingBottom: insets.bottom + BOTTOM_AIR }}>
        <PrimaryButton
          label={step === stepCount - 1 && how !== "together" ? words.startPlan : words.continue}
          disabled={!canContinue}
          loading={starting}
          onPress={() => (step === stepCount - 1 ? void startPlan() : setStep(step + 1))}
        />
      </View>
      <ReminderTimePicker visible={timeOpen} value={reminderTime} onChange={setReminderTime} onClose={() => setTimeOpen(false)} />
      <StartDatePicker
        visible={dateOpen}
        value={chosenDate}
        first={firstDate}
        last={lastDate}
        onChange={setPickedDate}
        onClose={() => setDateOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.linen },
  content: { paddingBottom: 24 },
  pressed: { opacity: 0.7 },
});
