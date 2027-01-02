import { StackActions } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useEffect } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { PlanCard, SHELF_CARD_WIDTH } from "@/components/reading/PlanCard";
import { PlanDayRow } from "@/components/reading/PlanDayRow";
import { PlanShelf } from "@/components/reading/PlanShelf";
import { planBanner, ReadingPicture } from "@/components/reading/ReadingPicture";
import { Skeleton } from "@/components/Skeleton";
import { SHORT_PLANS_OFFERED } from "@/constants/app";
import { copy } from "@/constants/copy";
import { planById, SHORT_PLANS, type ShortPlan } from "@/constants/readingPlans";
import { setBookmark } from "@/data/readingRepository";
import { useColors } from "@/hooks/useColors";
import { planCardLine, usePlanFile, useReadingPlans, useStartShortPlan } from "@/hooks/useReadingPlans";
import type { RootStackScreenProps } from "@/navigation/types";
import { planAbout, planLength, planName } from "@/utils/planName";

const words = copy.reading;
const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  save: { android: "bookmark_border", ios: "bookmark" },
  saved: { android: "bookmark_added", ios: "bookmark.fill" },
} satisfies Record<string, SymbolViewProps["name"]>;
// Under the last thing on the page, over the button's bar.
const PAGE_AIR = 28;
// Under the button, over the phone's own bar: the wizard's.
const FOOT_AIR = 16;

// A short plan before it starts (prompt 54, Decision 9; redrawn 2026-12-26, when the owner found the page a dead end): its banner
// (160 high, as on a running plan's page), how long it is, what it is about, "Save for later", its days, and "More like this", the
// other plans of its shelf. Every day opens before the plan starts, to be read and heard. "Start this plan" stands at the foot
// whatever the page shows, and whatever else the person follows: a short plan never counts among the three. It has no wizard: it
// starts today, and waits for the person from then on. The days wait for the plan's file; everything else is on the phone, so the
// plan can be started and saved offline too. A plan that runs opens its own page instead.
export function ReadingPlanPreviewScreen({ navigation, route }: RootStackScreenProps<"ReadingPlanPreview">) {
  const colors = useColors();
  const found = planById(route.params.planId);
  const plan = found?.kind === "short" ? found : null;
  const { loading, journeys, saved } = useReadingPlans();
  const { state: file, retry } = usePlanFile(plan?.id ?? null);
  const { start, starting, notice, closeNotice } = useStartShortPlan(plan);
  const insets = useSafeAreaInsets();
  const isSaved = plan !== null && saved.includes(plan.id);
  const running = journeys.find((view) => view.plan.id === plan?.id && !view.finished)?.journey.id ?? null;

  // Not a short plan of the catalog: back. One that runs (started here, from one of its days, or on another phone): its own page takes
  // this one's place. Under an open day this page is not the one on top, so it says which one goes: a plain replace takes the top one.
  useEffect(() => {
    if (plan === null) navigation.goBack();
    else if (running !== null) {
      const toItsPage = StackActions.replace("ReadingPlan", { journeyId: running });
      navigation.dispatch({ ...toItsPage, source: route.key, target: navigation.getState().key });
    }
  }, [plan, running, navigation, route.key]);

  // Another plan of the shelf: a page of its own over this one, so the way back leads here. The second of two quick taps opens nothing.
  function openPlan(other: ShortPlan) {
    if (!navigation.isFocused()) return;
    const journey = journeys.find((view) => view.plan.id === other.id && !view.finished)?.journey;
    if (journey === undefined) navigation.push("ReadingPlanPreview", { planId: other.id });
    else navigation.push("ReadingPlan", { journeyId: journey.id });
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
            {plan === null ? "" : planName(plan)}
          </Text>
        </View>
      </View>
      {plan === null ? null : (
        <>
          <ScrollView contentContainerStyle={styles.page}>
            <View className="screen__content gap-6 pt-5">
              <View className="gap-4">
                <ReadingPicture picture={planBanner(plan)} height={160} shape="banner" />
                <Text className="text-body-sm text-mauve">{planLength(plan)}</Text>
                <Text className="text-body text-ink">{planAbout(plan)}</Text>
              </View>
              <PrimaryButton
                label={isSaved ? words.find.saved : words.find.save}
                accessibilityHint={isSaved ? words.find.a11y.unsaveHint : words.find.a11y.saveHint}
                iconLeft={isSaved ? icons.saved : icons.save}
                tone="ghost"
                onPress={() => void setBookmark(plan.id, !isSaved)}
              />
              <View className="gap-3">
                <Text accessibilityRole="header" className="text-section text-plum-deep">
                  {words.find.theDays}
                </Text>
                {file.status === "ready" ? (
                  file.file.days.map((day) => (
                    <PlanDayRow
                      key={day.day}
                      day={day}
                      onOpen={() => navigation.navigate("ReadingDay", { planId: plan.id, day: day.day })}
                    />
                  ))
                ) : file.status === "loading" ? (
                  <View accessible accessibilityLabel={words.find.a11y.loading} className="gap-3">
                    <Skeleton height={76} />
                    <Skeleton height={76} />
                    <Skeleton height={76} />
                  </View>
                ) : (
                  <View className="items-start gap-3">
                    <Text className="text-body text-mauve">
                      {file.status === "offline" ? words.state.offlinePlan : words.state.unavailablePlan}
                    </Text>
                    <PrimaryButton label={words.state.tryAgain} tone="ghost" onPress={retry} />
                  </View>
                )}
              </View>
              {SHORT_PLANS_OFFERED ? (
                <PlanShelf
                  title={words.find.moreLikeThis}
                  seeAllLabel={words.find.a11y.seeGroup(words.find.groups[plan.group])}
                  onSeeAll={() => navigation.navigate("ReadingPlanFind", { group: plan.group })}
                >
                  {SHORT_PLANS.filter((other) => other.group === plan.group && other.id !== plan.id).map((other) => (
                    <PlanCard
                      key={other.id}
                      plan={other}
                      title={planName(other)}
                      line={planCardLine(other, journeys)}
                      saved={saved.includes(other.id)}
                      width={SHELF_CARD_WIDTH}
                      onPress={() => openPlan(other)}
                    />
                  ))}
                </PlanShelf>
              ) : null}
            </View>
          </ScrollView>
          <View
            className="screen__content gap-3 border-t border-petal bg-linen pt-3"
            style={{ paddingBottom: insets.bottom + FOOT_AIR }}
          >
            {notice !== null ? <NoticeBanner message={notice} onDismiss={closeNotice} /> : null}
            <PrimaryButton
              label={words.find.start}
              accessibilityHint={words.find.a11y.startHint}
              disabled={loading}
              loading={starting}
              onPress={start}
            />
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  page: { paddingBottom: PAGE_AIR },
  pressed: { opacity: 0.7 },
});
