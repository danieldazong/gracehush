import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ReminderRow } from "@/components/reading/ReminderRow";
import { orderPicture, pacePicture, ReadingPicture } from "@/components/reading/ReadingPicture";
import { openAndroidTimeDialog, ReminderTimePicker } from "@/components/ReminderTimePicker";
import { Skeleton } from "@/components/Skeleton";
import { StepProgress } from "@/components/StepProgress";
import { copy } from "@/constants/copy";
import { PLAN_ARRANGEMENTS, PLAN_SPANS, planFor, type PlanArrangement, type PlanSpan } from "@/constants/readingPlans";
import { colors } from "@/constants/theme";
import { startReadingJourney } from "@/data/readingRepository";
import { usePlanFile, useReadingPlans } from "@/hooks/useReadingPlans";
import type { RootStackScreenProps } from "@/navigation/types";
import { track } from "@/services/analytics";
import { haptics } from "@/services/haptics";
import { enableReadingReminder } from "@/services/readingReminder";
import { useReadingStore } from "@/store/readingStore";
import { formatCalendarDate } from "@/utils/format";
import { dayTitle, firstReadingDayFrom, isoDate, isStartDate, nextStartDate, sameDay } from "@/utils/planCalendar";
import type { CalendarDay } from "@/utils/zonedTime";

const words = copy.reading.wizard;
const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  check: { android: "check", ios: "checkmark" },
} satisfies Record<string, SymbolViewProps["name"]>;
const STEPS = 3;
// The air under the Continue button.
const BOTTOM_AIR = 16;

type Start = "today" | "beginning";

// Starts a reading plan (prompt 45): the pace, the order, and when to begin, with the daily reminder. One header, one Continue
// at the bottom that becomes "Start my plan"; the chevron goes a step back and closes the screen on the first step. A plan the
// person already follows cannot be chosen again, and the plan starts offline too: it is saved on the phone and sent later. When
// it is saved, the person lands on the plan's screen, which becomes the plan opened last.
export function ReadingPlanStartScreen({ navigation }: RootStackScreenProps<"ReadingPlanStart">) {
  const { journeys, today, setLead } = useReadingPlans();
  const [step, setStep] = useState(0);
  const [span, setSpan] = useState<PlanSpan | null>(null);
  const [arrangement, setArrangement] = useState<PlanArrangement | null>(null);
  const [start, setStart] = useState<Start>("today");
  const [notice, setNotice] = useState<string | null>(null);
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

  const plan = span !== null && arrangement !== null ? planFor(arrangement, span) : null;
  const { state: file } = usePlanFile(plan?.id ?? null);
  const running = new Set(journeys.filter((view) => !view.finished).map((view) => view.plan.id));

  // The phone's back gesture or key goes a step back too, until the first step.
  useEffect(() => {
    stepRef.current = step;
  }, [step]);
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

  // "Start today" begins with today's day (on a rest day, the next day with a reading); "Start at the beginning" begins with
  // day 1 on the plan's next start date. When today is that date the two are one.
  const beginning: CalendarDay | null = plan === null ? null : nextStartDate(plan, today);
  const todayIsStart = plan !== null && isStartDate(plan, today);
  const firstFromToday = plan === null ? null : firstReadingDayFrom(plan, today, today);
  const titleOf = (day: number | undefined) => {
    if (file.status !== "ready" || day === undefined) return null;
    const planDay = file.file.days[day - 1];
    return planDay === undefined ? null : dayTitle(planDay);
  };
  const todayTitle = titleOf(firstFromToday?.day);
  const firstTitle = titleOf(1);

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

  async function startPlan() {
    if (plan === null || beginning === null || starting) return;
    setStarting(true);
    const startsOn = start === "today" || todayIsStart ? today : beginning;
    const result = await startReadingJourney(plan.id, startsOn);
    if (!result.ok) {
      setStarting(false);
      setNotice(result.message);
      return;
    }
    setLead(result.data.id);
    track("reading_plan_started", { arrangement: plan.arrangement, span: plan.span, start: sameDay(startsOn, beginning) ? "beginning" : "today" });
    leaving.current = true;
    navigation.replace("ReadingPlan", { journeyId: result.data.id });
  }

  const canContinue = step === 0 ? span !== null : step === 1 ? arrangement !== null : plan !== null;

  let body;
  if (step === 0) {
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
            disabledLine={null}
            onPress={() => setSpan(item)}
          />
        ))}
      </View>
    );
  } else if (step === 1) {
    body = (
      <View className="gap-4">
        <Text accessibilityRole="header" className="text-headline text-plum-deep">
          {words.orderTitle}
        </Text>
        {PLAN_ARRANGEMENTS.map((item) => {
          const taken = span !== null && running.has(planFor(item, span).id);
          return (
            <ChoiceCard
              key={item}
              picture={<ReadingPicture picture={orderPicture(item)} height={64} shape="square" />}
              title={copy.reading.names.arrangement[item]}
              body={words.order[item]}
              chosen={arrangement === item}
              disabledLine={taken ? words.alreadyFollowing : null}
              onPress={() => setArrangement(item)}
            />
          );
        })}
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
              body={todayTitle === null ? null : words.startTodayBody(todayTitle)}
              chosen={start === "today" || todayIsStart}
              disabledLine={null}
              onPress={() => setStart("today")}
            />
            {!todayIsStart && beginning !== null ? (
              <ChoiceCard
                picture={null}
                title={words.startAtBeginning}
                body={firstTitle === null ? null : words.startAtBeginningBody(formatCalendarDate(isoDate(beginning)), firstTitle)}
                chosen={start === "beginning"}
                disabledLine={null}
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
            total={STEPS}
            label={words.step(step + 1)}
            accessibilityLabel={copy.reading.a11y.stepDots(step + 1, STEPS)}
          />
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View className="screen__content gap-5 pt-5">
          {notice !== null ? <NoticeBanner message={notice} onDismiss={() => setNotice(null)} /> : null}
          {body}
        </View>
      </ScrollView>
      <View className="screen__content border-t border-petal bg-linen pt-3" style={{ paddingBottom: insets.bottom + BOTTOM_AIR }}>
        <PrimaryButton
          label={step === STEPS - 1 ? words.startPlan : words.continue}
          disabled={!canContinue}
          loading={starting}
          onPress={() => (step === STEPS - 1 ? void startPlan() : setStep(step + 1))}
        />
      </View>
      <ReminderTimePicker visible={timeOpen} value={reminderTime} onChange={setReminderTime} onClose={() => setTimeOpen(false)} />
    </SafeAreaView>
  );
}

type ChoiceCardProps = {
  picture: ReactNode;
  title: string;
  body: string | null;
  chosen: boolean;
  // A line that says why the card cannot be chosen; the card is then not a choice.
  disabledLine: string | null;
  onPress: () => void;
};

// One choice of a step: a picture where the step has one, a title, a line, and a mark when it is chosen.
function ChoiceCard({ picture, title, body, chosen, disabledLine, onPress }: ChoiceCardProps) {
  const disabled = disabledLine !== null;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen, disabled }}
      accessibilityLabel={copy.reading.a11y.pace(title, chosen)}
      accessibilityHint={disabledLine ?? undefined}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [pressed && styles.pressed, disabled && styles.disabled]}
    >
      <View className={`card flex-row items-center gap-3 p-3 ${chosen ? "border-plum" : ""}`}>
        {picture !== null ? <View style={styles.picture}>{picture}</View> : null}
        <View className="flex-1 gap-1">
          <Text className="text-label-lg text-ink">{title}</Text>
          {body !== null ? <Text className="text-body-sm text-mauve">{body}</Text> : null}
          {disabledLine !== null ? <Text className="text-body-sm text-rosewood">{disabledLine}</Text> : null}
        </View>
        <View className={`size-6 items-center justify-center rounded-full ${chosen ? "bg-plum" : "border border-petal"}`}>
          {chosen ? <Icon name={icons.check} size={14} color={colors.card} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.linen },
  content: { paddingBottom: 24 },
  picture: { width: 64 },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.6 },
});
