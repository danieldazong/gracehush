import { useScrollToTop } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useRef } from "react";
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { JourneyRow } from "@/components/reading/JourneyRow";
import { ReadingHeroCard } from "@/components/reading/ReadingHeroCard";
import { ReadingPicture } from "@/components/reading/ReadingPicture";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";
import { useReadingPlans } from "@/hooks/useReadingPlans";
import { startReadings } from "@/services/readingPlayer";
import { useTabBarClearance } from "@/hooks/useTabScreenBottomPadding";
import type { MainTabScreenProps } from "@/navigation/types";
import { useBibleStore } from "@/store/bibleStore";
import { useNoticeStore } from "@/store/noticeStore";
import { bibleBook } from "@/utils/bible";
import { readingsWithTicks } from "@/utils/readingAudio";

const words = copy.reading;
const icons = {
  book: { android: "menu_book", ios: "book" },
  chevron: { android: "chevron_right", ios: "chevron.right" },
} satisfies Record<string, SymbolViewProps["name"]>;
// The air under the last control, as on Today: the Bible has no dock, so its content clears the tab bar alone.
const BOTTOM_AIR = 36;

// The Bible tab's home (prompt 45; prompt 43's chapter reader moved to BibleChapter, a screen pushed over the tabs). The plan
// opened last as a hero, every plan the person follows, the way to start one (up to three at a time), and the Bible itself,
// which continues at the last chapter read. Without a plan the hero gives way to an invitation; a start the server refused for
// good is said here (the notice store) until it is dismissed. No floating pen or mic here, and no event says what anyone reads.
// "Listen instead" (prompt 46) starts the day's readings aloud from the first not yet read and opens the day, where the player is.
export function BibleScreen({ navigation }: MainTabScreenProps<"Bible">) {
  const { loading, journeys, lead, canStart, retryFile } = useReadingPlans();
  const last = useBibleStore((state) => state.last);
  // A start the server refused for good (the sync engine dropped the plan from the phone): said here until it is dismissed.
  const refused = useNoticeStore((state) => state.readingRefused);
  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTop(scrollRef);
  const barClearance = useTabBarClearance();
  const paddingBottom = barClearance + BOTTOM_AIR;

  const lastName = last === null ? null : bibleBook(last.bookId)?.name;
  const browseLabel = lastName === undefined || lastName === null || last === null
    ? copy.bible.pickerTitle
    : words.home.continueAt(copy.bible.place(lastName, last.chapter));
  const startPlan = () => navigation.navigate("ReadingPlanStart");

  let hero;
  if (loading) {
    hero = (
      <View className="card card--hero p-0" accessible accessibilityLabel={copy.bible.a11y.loading}>
        <ReadingPicture picture="hero" height={132} shape="top" />
        <View className="gap-3 p-4">
          <Skeleton height={12} width="35%" radius={6} />
          <Skeleton height={24} width="70%" radius={8} />
          <Skeleton height={6} radius={3} />
        </View>
      </View>
    );
  } else if (lead !== null) {
    hero = (
      <ReadingHeroCard
        view={lead}
        variant="home"
        onOpenDay={(day) => navigation.navigate("ReadingDay", { journeyId: lead.journey.id, day })}
        onOpenPlan={() => navigation.navigate("ReadingPlan", { journeyId: lead.journey.id })}
        onStartAnother={startPlan}
        onRetry={() => retryFile(lead.plan.id)}
        onListen={(day) => {
          const planDay = lead.file?.days[day - 1];
          if (planDay !== undefined) {
            void startReadings({
              journeyId: lead.journey.id,
              planId: lead.plan.id,
              planName: lead.name,
              day,
              finished: lead.finished,
              readings: readingsWithTicks(planDay.readings, lead.ticks, day),
            });
          }
          navigation.navigate("ReadingDay", { journeyId: lead.journey.id, day });
        }}
      />
    );
  } else {
    hero = (
      <View className="card card--hero p-0">
        <ReadingPicture picture="hero" height={132} shape="top" />
        <View className="gap-3 p-4">
          <Text accessibilityRole="header" className="text-headline text-plum-deep">
            {words.home.inviteTitle}
          </Text>
          <Text className="text-body text-mauve">{words.home.inviteBody}</Text>
          <View className="mt-1 self-start">
            <PrimaryButton label={words.home.startPlan} onPress={startPlan} />
          </View>
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
      <ScreenHeader title={copy.tabs.bible} />
      <ScrollView
        ref={scrollRef}
        scrollIndicatorInsets={{ bottom: barClearance }}
        contentContainerStyle={{ paddingBottom }}
      >
        <View className="screen__content gap-6 pt-5">
          <View className="gap-1">
            <Text accessibilityRole="header" className="text-title text-plum-deep">
              {words.home.title}
            </Text>
            <Text className="text-body-muted">{words.home.subtitle}</Text>
          </View>
          {refused !== null ? (
            <NoticeBanner
              message={words.notice[refused]}
              onDismiss={() => useNoticeStore.getState().setReadingRefused(null)}
            />
          ) : null}
          {hero}
          {journeys.length > 0 ? (
            <View className="gap-3">
              <Text accessibilityRole="header" className="text-section text-plum-deep">
                {words.home.yourPlans}
              </Text>
              {journeys.map((view) => (
                <JourneyRow
                  key={view.journey.id}
                  view={view}
                  onOpen={() => navigation.navigate("ReadingPlan", { journeyId: view.journey.id })}
                />
              ))}
              {canStart ? (
                <PrimaryButton label={words.home.startPlan} tone="ghost" onPress={startPlan} />
              ) : (
                <Text className="text-center text-body-sm text-mauve">{words.home.threePlans}</Text>
              )}
            </View>
          ) : null}
          <View className="gap-3">
            <Text accessibilityRole="header" className="text-section text-plum-deep">
              {words.home.browse}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={browseLabel}
              accessibilityHint={copy.bible.a11y.pickerHint}
              onPress={() => navigation.navigate("BibleChapter", last === null ? undefined : { ...last })}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="card min-h-[60px] flex-row items-center gap-3 px-3 py-2.5">
                <View className="size-10 items-center justify-center rounded-full bg-blush">
                  <Icon name={icons.book} size={20} color={colors.plum} />
                </View>
                <Text className="flex-1 text-label-lg text-ink">{browseLabel}</Text>
                <Icon name={icons.chevron} size={18} color={colors.mauve} />
              </View>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.linen },
  pressed: { opacity: 0.7 },
});
