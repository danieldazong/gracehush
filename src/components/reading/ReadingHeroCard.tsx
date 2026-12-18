import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { PrimaryButton } from "@/components/PrimaryButton";
import { ProgressBar } from "@/components/reading/ProgressBar";
import { ReadingPicture } from "@/components/reading/ReadingPicture";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { heroStateOf, type HeroState, type JourneyView } from "@/hooks/useReadingPlans";
import { formatCalendarDate } from "@/utils/format";

const words = copy.reading;
const icons = {
  headphones: { android: "headphones", ios: "headphones" },
} satisfies Record<string, SymbolViewProps["name"]>;

type ReadingHeroCardProps = {
  view: JourneyView;
  // "home": the Bible tab's hero, with the picture and "Today’s reading". "today": Today's card, with the picture and
  // "Continue your Bible reading". "plan": the plan screen's card for today, with no picture.
  variant: "home" | "today" | "plan";
  onOpenDay: (day: number) => void;
  onOpenPlan: () => void;
  onStartAnother: () => void;
  onRetry: () => void;
  // Prompt 46, the Bible tab's hero alone: "Listen instead" under "Read today’s Scripture" while today has a reading left. With
  // it the two are real buttons and the card's words are one element; without it the whole card is the one button.
  onListen?: (day: number) => void;
};

type Face = {
  eyebrow: string | null;
  title: string;
  // The plan's name and "Day 73 of 365" and the bar: shown while the plan runs.
  meta: boolean;
  action: { label: string; onPress: () => void; hint: string } | null;
};

// The plan opened last, as the hero of the Bible tab, the card on Today and the top of the plan's screen (prompt 45). One state
// at a time: today's reading with its title and "Read today’s Scripture"; "You’ve read today’s passages." with "Open your plan";
// "No new reading today." (February 29, a six-month plan's last days of December); "Your plan begins on {date} with {title}."
// before the start; "You’ve read the whole plan." with "Start another plan"; and the plan's file offline or unavailable with
// "Try again". The whole card is one button, so a screen reader hears it once; the pill inside is a picture of the action.
// On the Bible tab, while today has a reading left, the card offers two: "Read today’s Scripture" and "Listen instead".
export function ReadingHeroCard({ view, variant, onOpenDay, onOpenPlan, onStartAnother, onRetry, onListen }: ReadingHeroCardProps) {
  const state = heroStateOf(view);
  const dayOf = view.today.kind === "day" ? words.numbers.dayOf(view.today.day, view.plan.totalDays) : null;
  const face = faceOf(state, variant, view, { onOpenDay, onOpenPlan, onStartAnother, onRetry });
  const picture = variant !== "plan";
  const listen = onListen !== undefined && variant === "home" && state.kind === "reading" ? onListen : null;

  if (state.kind === "loading") {
    return (
      <View className="card card--hero p-0" accessible accessibilityLabel={copy.bible.a11y.loading}>
        {picture ? <ReadingPicture picture="hero" height={132} shape="top" /> : null}
        <View className="gap-3 p-4">
          <Skeleton height={12} width="35%" radius={6} />
          <Skeleton height={24} width="70%" radius={8} />
          <Skeleton height={6} radius={3} />
        </View>
      </View>
    );
  }

  const spoken = [face.eyebrow, face.title, face.meta ? `${view.name}, ${dayOf ?? ""}` : view.name]
    .filter((part): part is string => part !== null && part !== "")
    .join(". ");

  const body = (
    <View className="card card--hero p-0">
      {picture ? <ReadingPicture picture="hero" height={132} shape="top" /> : null}
      <View className="gap-3 p-4">
        <View accessible={listen !== null} accessibilityLabel={listen !== null ? spoken : undefined} className="gap-3">
          {face.eyebrow !== null ? <Text className="eyebrow">{face.eyebrow}</Text> : null}
          <Text className="text-headline text-plum-deep">{face.title}</Text>
          {face.meta ? (
            <View className="gap-2">
              <Text className="text-body-sm text-mauve">{dayOf === null ? view.name : `${view.name} · ${dayOf}`}</Text>
              <ProgressBar percent={view.percent} />
            </View>
          ) : null}
        </View>
        {listen !== null && state.kind === "reading" && face.action !== null ? (
          <View className="mt-1 gap-2">
            <PrimaryButton label={face.action.label} onPress={face.action.onPress} accessibilityHint={face.action.hint} />
            <PrimaryButton
              label={words.listen.instead}
              tone="ghost"
              iconLeft={icons.headphones}
              onPress={() => listen(state.day)}
              accessibilityHint={words.a11y.listenHint}
            />
          </View>
        ) : face.action !== null ? (
          <View className="mt-1 self-start rounded-full bg-plum px-5 py-3">
            <Text className="text-label-lg text-white">{face.action.label}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );

  if (listen !== null) return body;
  if (face.action === null) {
    return (
      <View accessible accessibilityLabel={spoken}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${spoken}. ${face.action.label}`}
      accessibilityHint={face.action.hint}
      onPress={face.action.onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {body}
    </Pressable>
  );
}

function faceOf(
  state: HeroState,
  variant: ReadingHeroCardProps["variant"],
  view: JourneyView,
  on: Pick<ReadingHeroCardProps, "onOpenDay" | "onOpenPlan" | "onStartAnother" | "onRetry">,
): Face {
  const eyebrow = variant === "today" ? words.today.title : words.home.todaysReading;
  const openPlan = variant === "plan" ? null : { label: words.state.openPlan, onPress: on.onOpenPlan, hint: words.a11y.planHint };
  switch (state.kind) {
    case "reading":
      return {
        eyebrow,
        title: state.title,
        meta: true,
        action: {
          label: variant === "today" ? words.today.open : words.home.readToday,
          onPress: () => on.onOpenDay(state.day),
          hint: words.a11y.heroHint,
        },
      };
    case "done":
      return {
        eyebrow,
        title: words.state.done,
        meta: true,
        action: openPlan ?? { label: words.home.todaysReading, onPress: () => on.onOpenDay(state.day), hint: words.a11y.heroHint },
      };
    case "rest":
      return { eyebrow, title: words.state.rest, meta: true, action: openPlan };
    case "notYet":
      return {
        eyebrow,
        title: words.state.notYet(formatCalendarDate(view.journey.startsOn), state.title),
        meta: true,
        action: openPlan,
      };
    case "finished":
      return {
        eyebrow: null,
        title: words.state.finished,
        meta: false,
        action: { label: words.state.startAnother, onPress: on.onStartAnother, hint: words.a11y.planHint },
      };
    case "offline":
      return {
        eyebrow: null,
        title: words.state.offlinePlan,
        meta: false,
        action: { label: words.state.tryAgain, onPress: on.onRetry, hint: words.a11y.planHint },
      };
    default:
      return {
        eyebrow: null,
        title: words.state.unavailablePlan,
        meta: false,
        action: { label: words.state.tryAgain, onPress: on.onRetry, hint: words.a11y.planHint },
      };
  }
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
});
