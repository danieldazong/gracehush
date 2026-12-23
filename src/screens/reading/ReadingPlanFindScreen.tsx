import type { SymbolViewProps } from "expo-symbols";
import { useRef, useState } from "react";
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { ChoiceChip } from "@/components/ChoiceChip";
import { Icon } from "@/components/Icon";
import { CARD_GAP, PlanCard, SHELF_CARD_WIDTH } from "@/components/reading/PlanCard";
import { PlanShelf } from "@/components/reading/PlanShelf";
import { ReadingHeroFrame } from "@/components/reading/ReadingHeroFrame";
import { copy } from "@/constants/copy";
import { PLAN_GROUPS, type PlanGroup, SHORT_PLANS, type ShortPlan } from "@/constants/readingPlans";
import { colors, layout } from "@/constants/theme";
import { useOpenPlan, useReadingPlans } from "@/hooks/useReadingPlans";
import type { RootStackScreenProps } from "@/navigation/types";
import { planName } from "@/utils/planName";

const words = copy.reading.find;
const back = { android: "chevron_left", ios: "chevron.left" } satisfies SymbolViewProps["name"];
const BOTTOM_AIR = 36;

type Filter = "all" | "saved" | PlanGroup;

// Find a plan (prompt 54, Decision 8; the covers lead since 2026-12-23, the owner's yes), pushed from the Bible home's "See all",
// from the invitation and from a finish card's "Choose another plan": every plan of the catalog. Under "All" the whole Bible comes
// first, a wide card that opens the wizard, then a shelf of covers for each group. A chip, or a shelf's "See all", shows that
// group whole, two covers to a row; "Saved" is there while a plan is saved for later. A plan that runs says its day and opens its
// own page. The titles are on the phone, so it works offline. Nothing counts people, rates or ranks.
export function ReadingPlanFindScreen({ navigation, route }: RootStackScreenProps<"ReadingPlanFind">) {
  const plans = useReadingPlans();
  const openPlan = useOpenPlan(plans.journeys);
  const [chosen, setChosen] = useState<Filter>(route.params?.saved === true ? "saved" : "all");
  const scrollRef = useRef<ScrollViewInstance>(null);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const side = width < layout.narrowBreakpoint ? layout.screenPaddingNarrow : layout.screenPadding;
  const half = Math.floor((width - 2 * side - CARD_GAP) / 2);
  const saved = plans.saved
    .map((id) => SHORT_PLANS.find((plan) => plan.id === id))
    .filter((plan): plan is ShortPlan => plan !== undefined);
  // The last saved plan taken off (or not read yet) leaves "Saved" with nothing to show: the whole list again.
  const filter: Filter = chosen === "saved" && saved.length === 0 ? "all" : chosen;
  const isSaved = new Set(plans.saved);
  const chips: Filter[] = ["all", ...(saved.length > 0 ? (["saved"] as const) : []), ...PLAN_GROUPS];

  // What is chosen starts at its top, wherever on the page "See all" was pressed.
  function choose(next: Filter) {
    setChosen(next);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

  // "Day 3 of 7" for a plan that runs, once its day is known; else its days.
  function lineOf(plan: ShortPlan): string {
    const running = plans.journeys.find((view) => view.plan.id === plan.id && !view.finished);
    return running?.today.kind === "day"
      ? copy.reading.numbers.dayOf(running.today.day, plan.totalDays)
      : words.days(plan.totalDays);
  }

  const inGroup = (group: PlanGroup) => SHORT_PLANS.filter((plan) => plan.group === group);
  const cards = (list: readonly ShortPlan[], cardWidth: number) =>
    list.map((plan) => (
      <PlanCard
        key={plan.id}
        plan={plan}
        title={planName(plan)}
        line={lineOf(plan)}
        saved={isSaved.has(plan.id)}
        width={cardWidth}
        onPress={() => openPlan(plan.id)}
      />
    ));

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
      <View className="min-h-14 flex-row items-center gap-1 border-b border-petal px-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.reading.a11y.back}
          onPress={() => navigation.goBack()}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="size-11 items-center justify-center">
            <Icon name={back} size={22} color={colors.ink} />
          </View>
        </Pressable>
        <Text accessibilityRole="header" numberOfLines={1} className="shrink text-section text-plum-deep">
          {words.title}
        </Text>
      </View>
      <ScrollView
        ref={scrollRef}
        scrollIndicatorInsets={{ bottom: insets.bottom }}
        contentContainerStyle={{ paddingBottom: insets.bottom + BOTTOM_AIR }}
      >
        <View className="screen__content gap-6 pt-4">
          {/* The rows' gap keeps each chip's 44 touch area clear of the next row's. */}
          <View className="flex-row flex-wrap gap-x-2 gap-y-3">
            {chips.map((item) => (
              <ChoiceChip
                key={item}
                label={words.groups[item]}
                accessibilityLabel={words.a11y.filter(words.groups[item], filter === item)}
                selected={filter === item}
                silent
                onPress={() => choose(item)}
              />
            ))}
          </View>
          {filter === "all" ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={words.a11y.card(words.wholeBible.title, words.wholeBible.body, false)}
                accessibilityHint={copy.reading.a11y.planHint}
                onPress={() => navigation.navigate("ReadingPlanStart")}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <ReadingHeroFrame>
                  <Text className="text-headline text-white">{words.wholeBible.title}</Text>
                  <Text className="mt-1 text-body-sm text-white/80">{words.wholeBible.body}</Text>
                </ReadingHeroFrame>
              </Pressable>
              <View className="gap-4">
                {PLAN_GROUPS.map((group) => (
                  <PlanShelf
                    key={group}
                    title={words.groups[group]}
                    seeAllLabel={words.a11y.seeGroup(words.groups[group])}
                    onSeeAll={() => choose(group)}
                  >
                    {cards(inGroup(group), SHELF_CARD_WIDTH)}
                  </PlanShelf>
                ))}
              </View>
            </>
          ) : (
            <View style={styles.columns}>{cards(filter === "saved" ? saved : inGroup(filter), half)}</View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.linen },
  columns: { flexDirection: "row", flexWrap: "wrap", columnGap: CARD_GAP, rowGap: 20 },
  pressed: { opacity: 0.7 },
});
