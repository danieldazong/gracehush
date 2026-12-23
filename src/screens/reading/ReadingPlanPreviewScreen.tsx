import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { PlanDayRow } from "@/components/reading/PlanDayRow";
import { planBanner, ReadingPicture } from "@/components/reading/ReadingPicture";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { planById } from "@/constants/readingPlans";
import { colors } from "@/constants/theme";
import { setBookmark, startReadingJourney } from "@/data/readingRepository";
import { todayCalendar, usePlanFile, useReadingPlans } from "@/hooks/useReadingPlans";
import type { RootStackScreenProps } from "@/navigation/types";
import { track } from "@/services/analytics";
import { planEventProps } from "@/services/analyticsPolicy";
import { useReadingStore } from "@/store/readingStore";
import { planAbout, planLength, planName } from "@/utils/planName";

const words = copy.reading;
const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  save: { android: "bookmark_border", ios: "bookmark" },
  saved: { android: "bookmark_added", ios: "bookmark.fill" },
} satisfies Record<string, SymbolViewProps["name"]>;
const BOTTOM_AIR = 36;

// A short plan before it starts (prompt 54, Decision 9): its banner (160 high, as on a running plan's page, so starting it moves
// nothing), how long it is, what it is about, "Start this plan", "Save for later", and its days with their titles and passages,
// there to be read. A short plan has no wizard: it starts today, and waits for the person from then on. With three plans running
// the limit's line stands in the button's place, and saving still works. The days wait for the plan's file; everything else is on
// the phone, so the plan can be started and saved offline too. A plan that runs opens its own page instead.
export function ReadingPlanPreviewScreen({ navigation, route }: RootStackScreenProps<"ReadingPlanPreview">) {
  const found = planById(route.params.planId);
  const plan = found?.kind === "short" ? found : null;
  const { loading, journeys, canStart, saved } = useReadingPlans();
  const { state: file, retry } = usePlanFile(plan?.id ?? null);
  const setLead = useReadingStore((state) => state.setLead);
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  const isSaved = plan !== null && saved.includes(plan.id);
  const running = journeys.find((view) => view.plan.id === plan?.id && !view.finished)?.journey.id ?? null;

  // Not a short plan of the catalog: back. One that runs (started here, or on another phone): its own page takes this one's place.
  useEffect(() => {
    if (plan === null) navigation.goBack();
    else if (running !== null) navigation.replace("ReadingPlan", { journeyId: running });
  }, [plan, running, navigation]);

  async function start() {
    if (plan === null || starting) return;
    setStarting(true);
    const result = await startReadingJourney(plan.id, todayCalendar());
    if (!result.ok) {
      setStarting(false);
      setNotice(result.message);
      return;
    }
    setLead(result.data.id);
    track("reading_plan_started", { ...planEventProps(plan), start: "today" });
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
            {plan === null ? "" : planName(plan)}
          </Text>
        </View>
      </View>
      {plan === null ? null : (
        <ScrollView
          scrollIndicatorInsets={{ bottom: insets.bottom }}
          contentContainerStyle={{ paddingBottom: insets.bottom + BOTTOM_AIR }}
        >
          <View className="screen__content gap-6 pt-5">
            <View className="gap-4">
              <ReadingPicture picture={planBanner(plan)} height={160} shape="banner" />
              <Text className="text-body-sm text-mauve">{planLength(plan)}</Text>
              <Text className="text-body text-ink">{planAbout(plan)}</Text>
            </View>
            {notice !== null ? <NoticeBanner message={notice} onDismiss={() => setNotice(null)} /> : null}
            <View className="gap-3">
              {loading || canStart ? (
                <PrimaryButton
                  label={words.find.start}
                  accessibilityHint={words.find.a11y.startHint}
                  disabled={loading}
                  loading={starting}
                  onPress={() => void start()}
                />
              ) : (
                <Text className="text-center text-body-sm text-mauve">{words.home.threePlans}</Text>
              )}
              <PrimaryButton
                label={isSaved ? words.find.saved : words.find.save}
                accessibilityHint={isSaved ? words.find.a11y.unsaveHint : words.find.a11y.saveHint}
                iconLeft={isSaved ? icons.saved : icons.save}
                tone="ghost"
                onPress={() => void setBookmark(plan.id, !isSaved)}
              />
            </View>
            <View className="gap-3">
              <Text accessibilityRole="header" className="text-section text-plum-deep">
                {words.find.theDays}
              </Text>
              {file.status === "ready" ? (
                file.file.days.map((day) => <PlanDayRow key={day.day} day={day} />)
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
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.linen },
  pressed: { opacity: 0.7 },
});
