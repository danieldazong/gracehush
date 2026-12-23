import type { SymbolViewProps } from "expo-symbols";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { ProgressBar } from "@/components/reading/ProgressBar";
import { HeroPill, ReadingHeroFrame, ReadingHeroLoading } from "@/components/reading/ReadingHeroFrame";
import { ReadingPicture } from "@/components/reading/ReadingPicture";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";
import { heroStateOf, type HeroState, type JourneyView } from "@/hooks/useReadingPlans";
import { formatCalendarDate } from "@/utils/format";
import { planReadLine } from "@/utils/planName";

const words = copy.reading;
const icons = {
  play: { android: "play_arrow", ios: "play.fill" },
  chevron: { android: "chevron_right", ios: "chevron.right" },
} satisfies Record<string, SymbolViewProps["name"]>;
// Scholar's hero eyebrow, on the plum-deep card.
const DARK_EYEBROW = "font-dm-bold text-[11px] uppercase leading-[16px] tracking-[0.8px] text-white/70";

type ReadingHeroCardProps = {
  view: JourneyView;
  // "home": the Bible tab's hero, plum-deep with the painting melting into it. "today": Today's card, white, with the painting
  // and "Continue your Bible reading". "plan": the first of a plan's readings, a blush card under "Today", with no picture.
  variant: "home" | "today" | "plan";
  onOpenDay: (day: number) => void;
  onOpenPlan: () => void;
  onRetry: () => void;
  // The round play button beside the action while today has a reading left (prompt 46 on the Bible tab; on every card since
  // 2026-12-18): it starts the day's readings aloud and opens the day. With it the action and the play button are two real
  // buttons and the card's words one element; without it the whole card is one button.
  onListen?: (day: number) => void;
};

type Face = {
  eyebrow: string | null;
  title: string;
  // A line under the title: the day of a short plan that is ready next (prompt 54).
  line?: string;
  // The plan's name, "Day 73 of 365" and what has been read: shown while the plan runs.
  meta: boolean;
  action: { label: string; onPress: () => void; hint: string } | null;
};

// The plan opened last, as the hero of the Bible tab, the card on Today and the first of a plan's readings (prompt 45; redrawn
// 2026-12-18). One state at a time: today's reading with its title and "Read today’s Scripture"; "You’ve read today’s
// passages." with "Open your plan" (and, for a short plan, "Day 2 is ready when you are.": the next day never opens by itself,
// prompt 54); "No new reading today." (February 29, a six-month plan's last days of December); "Your plan
// begins on {date} with {title}." before the start; and the plan's file offline or unavailable with "Try again". What has been
// read shows once a day is ("2 of 3 days read"), never before. A finished plan shows the finish card instead (prompt 49), so
// this card draws nothing for one.
export function ReadingHeroCard({ view, variant, onOpenDay, onOpenPlan, onRetry, onListen }: ReadingHeroCardProps) {
  const state = heroStateOf(view);
  if (state.kind === "finished") return null;
  if (state.kind === "loading") return <HeroLoading variant={variant} />;
  const face = faceOf(state, variant, view, { onOpenDay, onOpenPlan, onRetry });
  const listen = onListen !== undefined && state.kind === "reading" ? () => onListen(state.day) : null;
  if (variant === "plan") return <PlanToday view={view} state={state} face={face} listen={listen} />;

  const dark = variant === "home";
  const dayOf = view.today.kind === "day" ? words.numbers.dayOf(view.today.day, view.plan.totalDays) : null;
  const read = face.meta ? planReadLine(view) : null;
  const meta = dayOf === null ? view.name : `${view.name} · ${dayOf}`;
  const about = face.meta ? [view.name, dayOf].filter(Boolean).join(", ") : view.name;
  const spoken = joinSpoken([face.eyebrow, face.title, face.line ?? null, about, read]);

  const inside = (
    <>
      <View accessible={listen !== null} accessibilityLabel={listen !== null ? spoken : undefined}>
        {face.eyebrow !== null ? <Text className={dark ? DARK_EYEBROW : "eyebrow"}>{face.eyebrow}</Text> : null}
        <Text className={dark ? "mt-1 text-headline text-white" : "mt-1 text-headline text-plum-deep"}>{face.title}</Text>
        {face.line !== undefined ? (
          <Text className={dark ? "mt-1.5 text-body text-white" : "mt-1.5 text-body text-ink"}>{face.line}</Text>
        ) : null}
        {face.meta ? (
          <Text className={dark ? "mt-1.5 text-body-sm text-white/80" : "mt-1.5 text-body-sm text-mauve"}>{meta}</Text>
        ) : null}
        {read !== null ? (
          <View className="mt-3 flex-row items-center gap-2">
            <View className="flex-1">
              <ProgressBar percent={view.percent} label={read} tone={dark ? "dark" : "light"} />
            </View>
            <Text className={dark ? "text-label-md text-white/80" : "text-label-md text-mauve"}>{read}</Text>
          </View>
        ) : null}
      </View>
      {face.action !== null ? (
        <View className="mt-4 flex-row items-center justify-between gap-3">
          {listen !== null ? (
            <HeroPill label={face.action.label} tone={dark ? "dark" : "light"} onPress={face.action.onPress} hint={face.action.hint} />
          ) : (
            <HeroPill label={face.action.label} tone={dark ? "dark" : "light"} />
          )}
          {listen !== null ? <ListenButton size="large" onPress={listen} /> : null}
        </View>
      ) : null}
    </>
  );
  const card = dark ? (
    <ReadingHeroFrame>{inside}</ReadingHeroFrame>
  ) : (
    <View className="card card--hero p-0">
      <ReadingPicture picture="hero" height={132} shape="top" />
      <View className="p-4">{inside}</View>
    </View>
  );
  return listen !== null ? card : wholeCard(card, spoken, face);
}

// The first of a plan's readings (2026-12-18): a blush card under "Today" with the day's title and, while today has a reading
// left, the 44 plum play button; a partly read day shows how much ("1 of 3 read" with a thin bar). The card opens the day.
function PlanToday({ view, state, face, listen }: { view: JourneyView; state: HeroState; face: Face; listen: (() => void) | null }) {
  const day = state.kind === "reading" ? state.day : null;
  const total = day === null ? 0 : (view.file?.days[day - 1]?.readings.length ?? 0);
  const ticked = day === null ? 0 : new Set(view.ticks.filter((tick) => tick.day === day).map((tick) => tick.position)).size;
  const part = ticked > 0 && ticked < total ? words.numbers.partRead(ticked, total) : null;
  const opensDay = state.kind === "reading" || state.kind === "done";
  const spoken = joinSpoken([face.eyebrow, face.title, face.line ?? null, part]);
  const text = (
    <View className="gap-1">
      {face.eyebrow !== null ? <Text className="eyebrow">{face.eyebrow}</Text> : null}
      <Text className="text-section text-plum-deep">{face.title}</Text>
      {face.line !== undefined ? <Text className="text-body-sm text-ink">{face.line}</Text> : null}
      {part !== null ? (
        <View className="mt-1 flex-row items-center gap-2">
          <View className="w-16">
            <ProgressBar percent={Math.floor((ticked / total) * 100)} label={part} thin />
          </View>
          <Text className="text-label-md text-mauve">{part}</Text>
        </View>
      ) : null}
      {face.action !== null && !opensDay ? (
        <View className="mt-2 self-start">
          <HeroPill label={face.action.label} tone="light" />
        </View>
      ) : null}
    </View>
  );
  if (listen !== null && face.action !== null) {
    return (
      <View className="flex-row items-center rounded-card bg-blush">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={spoken}
          accessibilityHint={face.action.hint}
          onPress={face.action.onPress}
          style={({ pressed }) => [styles.grow, pressed && styles.pressed]}
        >
          <View className="py-4 pl-4 pr-2">{text}</View>
        </Pressable>
        <View className="pr-4">
          <ListenButton size="small" onPress={listen} />
        </View>
      </View>
    );
  }
  const card = (
    <View className="flex-row items-center gap-3 rounded-card bg-blush p-4">
      <View className="flex-1">{text}</View>
      {face.action !== null && opensDay ? <Icon name={icons.chevron} size={18} color={colors.mauve} /> : null}
    </View>
  );
  return wholeCard(card, spoken, face);
}

// The round play button (2026-12-18): 48 and rose on the hero and Today's card, as the Reflection player's; 44 and plum on a
// plan's today card. It starts the day's readings aloud and opens the day, where the player is.
function ListenButton({ size, onPress }: { size: "large" | "small"; onPress: () => void }) {
  const large = size === "large";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={words.listen.title}
      accessibilityHint={words.a11y.listenHint}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View
        className={
          large
            ? "size-12 items-center justify-center rounded-full bg-rose"
            : "size-11 items-center justify-center rounded-full bg-plum"
        }
      >
        <Icon name={icons.play} size={large ? 24 : 20} color={large ? colors.plumDeep : colors.card} />
      </View>
    </Pressable>
  );
}

// A card with one thing to do is one button, so a screen reader hears it once; with nothing to do, one element.
function wholeCard(card: ReactNode, spoken: string, face: Face) {
  if (face.action === null) {
    return (
      <View accessible accessibilityLabel={spoken}>
        {card}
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
      {card}
    </Pressable>
  );
}

function joinSpoken(parts: readonly (string | null)[]): string {
  return parts
    .filter((part): part is string => part !== null && part !== "")
    .map((part) => part.replace(/\.$/, ""))
    .join(". ");
}

function HeroLoading({ variant }: { variant: ReadingHeroCardProps["variant"] }) {
  if (variant === "home") return <ReadingHeroLoading />;
  if (variant === "plan") {
    return (
      <View className="gap-3 rounded-card bg-blush p-4" accessible accessibilityLabel={copy.bible.a11y.loading}>
        <Skeleton height={12} width="25%" radius={6} />
        <Skeleton height={22} width="60%" radius={8} />
      </View>
    );
  }
  return (
    <View className="card card--hero p-0" accessible accessibilityLabel={copy.bible.a11y.loading}>
      <ReadingPicture picture="hero" height={132} shape="top" />
      <View className="gap-3 p-4">
        <Skeleton height={12} width="35%" radius={6} />
        <Skeleton height={24} width="70%" radius={8} />
        <Skeleton height={6} radius={3} />
      </View>
    </View>
  );
}

function faceOf(
  state: HeroState,
  variant: ReadingHeroCardProps["variant"],
  view: JourneyView,
  on: Pick<ReadingHeroCardProps, "onOpenDay" | "onOpenPlan" | "onRetry">,
): Face {
  const eyebrow = variant === "today" ? words.today.title : variant === "plan" ? words.plan.today : words.home.todaysReading;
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
        ...(state.next === null ? {} : { line: words.state.nextReady(state.next) }),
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
  grow: { flex: 1 },
  pressed: { opacity: 0.7 },
});
