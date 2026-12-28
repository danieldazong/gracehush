import { useUser } from "@clerk/expo";
import { useIsFocused, useScrollToTop } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AnalyticsConsentCard } from "@/components/AnalyticsConsentCard";
import { GuidedPrayerRow } from "@/components/bible/GuidedPrayerRow";
import { VerseOfDayCard } from "@/components/bible/VerseOfDayCard";
import { VerseSheet } from "@/components/bible/VerseSheet";
import { NoticeBanner } from "@/components/NoticeBanner";
import { OfflineBanner } from "@/components/OfflineBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ScreenHeader } from "@/components/ScreenHeader";
import { ShareSheet } from "@/components/ShareSheet";
import { Skeleton } from "@/components/Skeleton";
import { Toast } from "@/components/Toast";
import { CaptureBar } from "@/components/today/CaptureBar";
import { EntryCard } from "@/components/today/EntryCard";
import { EntrySheets } from "@/components/today/EntrySheets";
import { ListenAgainCard } from "@/components/today/ListenAgainCard";
import { ReadingCard } from "@/components/today/ReadingCard";
import { TodayHero } from "@/components/today/TodayHero";
import { WeekStrip } from "@/components/today/WeekStrip";
import { WordStack } from "@/components/today/WordStack";
import { TODAY_RECENT_ENTRIES } from "@/constants/app";
import { copy } from "@/constants/copy";
import { analyticsEnv } from "@/constants/env";
import { colors, layout } from "@/constants/theme";
import {
  getAffirmationForSlot,
  getGreeting,
  getListenAgainEntry,
  getPlaybackTrack,
  getPlayerSceneForHour,
  getUnsentCount,
  getWeekDots,
  getWordStack,
  type WordStackCard,
} from "@/data/selectors";
import { useAiPermission } from "@/hooks/useAiPermission";
import { useAnnounce } from "@/hooks/useAnnounce";
import { useDayVerse } from "@/hooks/useDayVerse";
import { useEntryActions, type EntryNotice } from "@/hooks/useEntryActions";
import { useJournalHome } from "@/hooks/useJournalHome";
import { useShareSheet } from "@/hooks/useShareSheet";
import { useTabBarClearance } from "@/hooks/useTabScreenBottomPadding";
import { useWordShare } from "@/hooks/useWordShare";
import type { MainTabScreenProps } from "@/navigation/types";
import { track } from "@/services/analytics";
import { useNoticeStore } from "@/store/noticeStore";
import { useOnboardingStore } from "@/store/onboardingStore";
import type { HomeEntry } from "@/types";
import {
  flowVerse,
  formatLongDate,
  formatTime12,
  getAffirmationSource,
  getDisplayName,
  quoteVerse,
} from "@/utils/format";
import { deckScenes } from "@/utils/sceneMatch";

const SYNCED_TOAST_MS = 2500;

// The HTML's gap between its state toggle and the greeting. The toggle is not built, the gap stays.
const LIST_TOP_PADDING = 20;

// The Today tab has no dock (the hero's orb is the way in), so its content ends the bar's clearance and this much air above it.
const BOTTOM_AIR = 36;

const icons = {
  chevron: { android: "chevron_right", ios: "chevron.right" },
} satisfies Record<string, SymbolViewProps["name"]>;

const { entryNotice } = copy.journal;

// FlatList clones ListEmptyComponent with a style and an onLayout, so each state forwards both to its root.
type ListEmptyProps = {
  style?: StyleProp<ViewStyle>;
  onLayout?: (event: LayoutChangeEvent) => void;
};

function CenteredState({ style, onLayout, children }: ListEmptyProps & { children: ReactNode }) {
  return (
    <View className="flex-1 items-center justify-center gap-4" style={style} onLayout={onLayout}>
      {children}
    </View>
  );
}

function LoadingState({ style, onLayout }: ListEmptyProps) {
  return (
    <View
      accessible
      accessibilityLabel={copy.journal.loading}
      accessibilityState={{ busy: true }}
      style={style}
      onLayout={onLayout}
    >
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="gap-5">
        <Skeleton height={180} />
        <View className="gap-3.5">
          <Skeleton height={130} />
          <Skeleton height={130} />
          <Skeleton height={130} />
        </View>
      </View>
    </View>
  );
}

function ErrorState({ onRetry, style, onLayout }: ListEmptyProps & { onRetry: () => void }) {
  return (
    <CenteredState style={style} onLayout={onLayout}>
      <View className="card w-full items-center gap-4">
        <Text className="text-center text-body text-ink">{copy.journal.error.message}</Text>
        <PrimaryButton label={copy.journal.error.retry} onPress={onRetry} />
      </View>
    </CenteredState>
  );
}

// New people see the hero above and have nothing to press here: the empty list says what will gather and stays quiet.
function EmptyState({ style, onLayout }: ListEmptyProps) {
  return (
    <View className="items-center gap-1.5 px-6 pt-2" style={style} onLayout={onLayout}>
      <Text accessibilityRole="header" className="text-center text-section tracking-[-0.5px] text-ink">
        {copy.journal.empty.title}
      </Text>
      <Text className="max-w-[320px] text-center text-body text-mauve">{copy.journal.empty.body}</Text>
    </View>
  );
}

// The greeting while the data loads: the hero under it does not wait for the data.
function GreetingSkeleton() {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="gap-1 pt-1">
      <Skeleton width="35%" height={16} radius={8} />
      <Skeleton width="60%" height={28} radius={8} />
    </View>
  );
}

type GreetingBlockProps = {
  now: Date;
  name: string | null;
};

function GreetingBlock({ now, name }: GreetingBlockProps) {
  return (
    <View className="pt-1">
      {/* The date as a small muted eyebrow above the greeting (2026-11-01, the user's request: the date and the streak
          had shared one line under it, at two heights, which read as clutter). */}
      <Text className="font-dm-bold text-[11px] leading-[16px] uppercase tracking-[0.8px] text-mauve">
        {formatLongDate(now)}
      </Text>
      {/* A welcome, not the screen's headline: it takes the content's heading size ("Your Reflections", the
          word card's section heading), under the 22-px wordmark. The days of reflection are the week strip's now
          (2026-11-16), which replaced the tag that sat at this row's right edge. */}
      <Text
        accessibilityRole="header"
        accessibilityLabel={copy.journal.greeting(getGreeting(now), name)}
        className="mt-1 text-section tracking-[-0.5px] text-plum-deep"
      >
        {copy.journal.greetingPrefix(getGreeting(now), name !== null)}
        {/* The name in rosewood (2026-11-01): the one personal word on the screen, in the brand's second colour. */}
        {name !== null ? <Text className="text-rosewood"> {name}</Text> : null}
      </Text>
    </View>
  );
}

function ItemSeparator() {
  return <View className="h-3.5" />;
}

export function JournalFeedScreen({ navigation }: MainTabScreenProps<"Journal">) {
  const { user } = useUser();
  const state = useJournalHome();
  const { allowed: aiAllowed } = useAiPermission();
  const { width, fontScale } = useWindowDimensions();
  // The list's side padding. It also gives the word card its width, which the picture of the card is drawn at.
  const sidePadding = width < layout.narrowBreakpoint ? layout.screenPaddingNarrow : layout.screenPadding;
  const barClearance = useTabBarClearance();
  const shareSheet = useShareSheet();
  const wordShare = useWordShare();
  const day = useDayVerse();
  const paddingBottom = barClearance + BOTTOM_AIR;
  const focused = useIsFocused();
  // Blocks a second tap before New Entry has taken focus, as the dock did. It resets when the tab is in front again.
  const opening = useRef(false);
  useEffect(() => {
    if (focused) {
      opening.current = false;
    }
  }, [focused]);
  // Since 2026-12-16 the orb and the pen open New Entry for an entry of the person's own, as the dock on Prayers does (the
  // owner's decision: one gesture means one thing on every tab); since prompt 44 the entry says it came from Today (`origin`),
  // lands back here, and the server's one question says whether it goes on Prayers too. A reflection is made from the entry's
  // card ("Reflect on this"); New Reflection is reached only by "Edit and resend" below.
  function openNewEntry(mode: "speak" | "write") {
    if (opening.current) {
      return;
    }
    opening.current = true;
    navigation.navigate("NewEntry", { mode, origin: "today" });
  }
  const listRef = useRef<FlatList<HomeEntry>>(null);
  useScrollToTop(listRef);

  // Screen state, reset when the screen unmounts.
  // The card of the deck whose picture is being made for sharing: its Share button shows the spinner.
  const [sharingId, setSharingId] = useState<string | null>(null);

  // The analytics question, once, on the first visit after sign-in (2026-11-01, round 8; until then onboarding's fourth
  // step): shown while the device has not answered and a PostHog token is set. Sharing also sends the first event, as the
  // step did; an unanswered card means no, as before.
  const analyticsConsent = useOnboardingStore((state) => state.analyticsConsent);
  const setAnalyticsConsent = useOnboardingStore((state) => state.setAnalyticsConsent);
  const askConsent = analyticsEnv.status === "ok" && analyticsConsent === "unset";
  function chooseAnalytics(choice: "granted" | "declined") {
    setAnalyticsConsent(choice);
    if (choice === "granted") {
      track("onboarding_completed", {
        permissions_prompted: useOnboardingStore.getState().permissionsPromptedAt !== null,
      });
    }
  }

  // The synced toast shows when the device goes from offline to online and nothing is left to send. The previous
  // value is kept in state and compared during render, and only while the data is ready: a scenario switch shows the
  // skeleton in between, and it must still count as offline to online. With reflections still waiting, "All
  // reflections synced" would not be true yet: their cards change instead.
  const unsentCount = state.status === "ready" ? getUnsentCount(state.entries) : 0;
  const isOffline = state.status === "ready" ? state.isOffline : null;
  const [wasOffline, setWasOffline] = useState(false);
  const [syncedVisible, setSyncedVisible] = useState(false);
  if (isOffline !== null && isOffline !== wasOffline) {
    setWasOffline(isOffline);
    if (wasOffline) {
      setSyncedVisible(unsentCount === 0);
    }
  }
  useEffect(() => {
    if (!syncedVisible) {
      return undefined;
    }
    const timer = setTimeout(() => setSyncedVisible(false), SYNCED_TOAST_MS);
    return () => clearTimeout(timer);
  }, [syncedVisible]);

  const ready = state.status === "ready" ? state : null;
  // The newest entries (2026-12-18), the ones waiting on this phone first, so they stay in view. "See all" under them opens Your
  // Entries, which lists them all.
  const recentEntries = ready ? ready.entries.slice(0, TODAY_RECENT_ENTRIES) : [];
  const hasNoEntries = ready !== null && ready.entries.length === 0;

  // What this screen says under the greeting (prompt 44): a choice made in an entry's menu, or that an entry saved from here is
  // saved ("Saved.", or "Saved and added to Prayers." when the server placed it on Prayers), set by the sync engine once the
  // server had it, inside New Entry's handoff or after it. It stays until it is dismissed or the list is refreshed, never on a
  // timer, and a notice of this screen's own takes the saved one's place.
  const [todayNotice, setTodayNotice] = useState<EntryNotice | null>(null);
  const savedHere = useNoticeStore((store) => (store.entrySaved?.origin === "today" ? store.entrySaved : null));
  const noticeMessage =
    todayNotice !== null
      ? entryNotice[todayNotice]
      : savedHere !== null
        ? savedHere.tracked
          ? entryNotice.savedTracked
          : entryNotice.saved
        : null;
  useAnnounce(noticeMessage);

  function clearTodayNotice() {
    setTodayNotice(null);
    useNoticeStore.getState().clearEntrySaved("today");
  }

  function showTodayNotice(next: EntryNotice) {
    useNoticeStore.getState().clearEntrySaved("today");
    setTodayNotice(next);
  }

  // An entry card's actions (hooks/useEntryActions.ts), the same on Your Entries; the notice they leave is this screen's.
  const entryActions = useEntryActions(ready, { show: showTodayNotice, clear: clearTodayNotice });
  // A Journal card's play pill and the "Listen again" row play through the one function.
  const playEntry = entryActions.card.play;

  // Share on a card of the deck sends the card itself, as a picture (2026-11-20), drawn with the card's own scene. A heavy
  // moment's word keeps the text share it had, and so does a word whose reflection this screen does not hold: what leaves the
  // app for a heavy moment is the owner's to change.
  function shareWord(card: WordStackCard, scene: number) {
    const { affirmation } = card;
    const verse = affirmation.verse;
    if (!verse) return;
    const asPicture = card.entry !== null && !card.entry.isCrisis;
    // The verse as text, the way Reflection shares it: also where no picture can be made (Expo Go, Android) or the drawing
    // fails.
    const asText = () =>
      shareSheet.share(copy.reflection.share.message(quoteVerse(verse.text), verse.reference, verse.translation));
    if (!asPicture) {
      asText();
      return;
    }
    // One picture at a time: a press on another card while one is being made does nothing.
    if (wordShare.preparing) return;
    setSharingId(affirmation.id);
    void wordShare.share(
      {
        headline: affirmation.headline,
        detail: quoteVerse(flowVerse(verse.text)),
        reference: copy.affirmationVerse.reference(verse.reference, verse.translation),
        scene,
        width: width - 2 * sidePadding,
        fontScale,
      },
      asText,
    );
  }

  // The deck of words (2026-11-20). On top lies today's word, on the painted scene that interprets its reflection (deckScenes;
  // the hour's scene when the screen does not hold the reflection): since 2026-11-17 the word the last
  // reminder carried, from the Word Deck's calendar (the reflections of the week take turns, and the card agrees with the lock
  // screen, notifications on or off), and without one (the calendar has none, or the phone no longer holds that word) the newest
  // reflection's affirmation for the current slot, as before. Behind it lies one card for each earlier reflection, newest
  // first, and a swipe turns them. A person with no reflection has no affirmation, and sees the hero.
  let wordStack: ReactElement | null = null;
  if (ready && !hasNoEntries) {
    const word = ready.word;
    const fallback = word === null ? getAffirmationForSlot(ready.affirmations, ready.currentSlot) : null;
    const affirmation = word?.affirmation ?? fallback;
    // The slot is the one the word was delivered at, which is not always its own.
    const slot = word?.slot ?? fallback?.slot ?? null;
    if (affirmation && slot) {
      const source =
        word !== null ? word.entry : (ready.entries.find((entry) => entry.id === affirmation.entryId) ?? null);
      const cards = getWordStack({ affirmation, entry: source, slot }, ready.entries, ready.words);
      wordStack = (
        <WordStack
          cards={cards}
          scenes={deckScenes(
            cards.map((card) => card.entry),
            getPlayerSceneForHour(ready.now.getHours()),
          )}
          pageWidth={width}
          side={sidePadding}
          // Shown where the verse's reference would be, for an affirmation with no verse: today's word says when it came,
          // an earlier card what it is tied to.
          footer={(card) =>
            card.slot !== null
              ? copy.journal.affirmation.footer(
                  formatTime12(ready.profile.reminders[card.slot]),
                  card.entry ? getAffirmationSource(card.entry.createdAt, ready.now) : null,
                )
              : card.entry
                ? copy.today.word.tiedTo(getAffirmationSource(card.entry.createdAt, ready.now))
                : ""
          }
          sharing={wordShare.preparing ? sharingId : null}
          saveFailed={ready.favoriteFailed}
          onOpen={(card) => navigation.navigate("Reflection", { entryId: card.affirmation.entryId, tab: "affirmations" })}
          onToggleFavorite={(card) => ready.toggleFavorite(card.affirmation)}
          onShare={shareWord}
          onNearEnd={ready.loadMore}
        />
      );
    }
  }

  // The latest devotional that can be played, for the "Listen again" row. A heavy moment is never put on the first screen.
  const listenEntry = ready ? getListenAgainEntry(ready.entries) : null;
  const listenTrack = listenEntry ? getPlaybackTrack(listenEntry) : null;

  let greeting: ReactElement | null = null;
  if (ready) {
    const weekDots = getWeekDots(ready.entries, ready.now, ready.profile.timezone);
    greeting = (
      <View className="gap-4">
        <GreetingBlock
          now={ready.now}
          name={getDisplayName({
            firstName: user?.firstName,
            email: user?.primaryEmailAddress?.emailAddress,
          })}
        />
        {/* The week appears once one of its days is filled: a week with nothing in it is not drawn, so it never reads as a blank. */}
        {weekDots.some((dot) => dot.reflected) ? (
          <WeekStrip dots={weekDots} streakDays={ready.reflectionDays} />
        ) : null}
      </View>
    );
  } else if (state.status === "loading") {
    greeting = <GreetingSkeleton />;
  }

  // The way in needs no data, so it is drawn in every state: the person can start while the rest loads. A new person (no
  // reflection yet) sees the hero, the one big orb; everyone else sees the word card first and the compact capture bar under
  // it (2026-11-16). While the data loads, or if it could not be loaded, the compact bar stands in: it is the action at its
  // smallest, and the hero only grows in once, for a person who has none.
  const wayIn = hasNoEntries ? (
    <TodayHero active={focused} onSpeak={() => openNewEntry("speak")} onWrite={() => openNewEntry("write")} />
  ) : (
    <CaptureBar active={focused} onSpeak={() => openNewEntry("speak")} onWrite={() => openNewEntry("write")} />
  );
  const header = (
    <View className="gap-6 pb-6">
      {greeting}
      {/* While the person's permission is off nothing will go by itself when the phone reconnects. */}
      {ready?.isOffline ? <OfflineBanner unsyncedCount={aiAllowed ? unsentCount : 0} /> : null}
      {ready && ready.savedNote !== null ? (
        <NoticeBanner message={copy.journal.notes[ready.savedNote]} onDismiss={ready.dismissNote} />
      ) : null}
      {noticeMessage !== null ? <NoticeBanner message={noticeMessage} onDismiss={clearTodayNotice} /> : null}
      {wordStack}
      {wayIn}
      {ready && askConsent ? (
        <AnalyticsConsentCard onShare={() => chooseAnalytics("granted")} onNotNow={() => chooseAnalytics("declined")} />
      ) : null}
      {/* The verse of the day (prompt 51), here alone since 2026-12-28 (the lead), and its guided prayer (prompt 58) on the days that have one. */}
      <VerseOfDayCard {...day.card} />
      <GuidedPrayerRow verse={day.verse} onOpen={(date) => navigation.navigate("GuidedPrayer", { date })} />
      {/* The plan opened last (prompt 45), for a person who follows one; nothing otherwise. */}
      <ReadingCard />
      {listenEntry && listenTrack ? (
        <ListenAgainCard
          title={listenTrack.title}
          reference={listenEntry.scripture?.reference ?? null}
          durationMs={listenTrack.durationMs}
          onPlay={() => playEntry(listenEntry)}
        />
      ) : null}
      {/* Today's newest entries (2026-12-18), under the Scholar tab's kind of heading; the whole list is Your Entries'. */}
      {ready && !hasNoEntries ? (
        <Text accessibilityRole="header" className="pt-1 text-section tracking-[-0.5px] text-ink">
          {copy.journal.section.title}
        </Text>
      ) : null}
    </View>
  );

  let emptyState: ReactElement | null = null;
  if (state.status === "loading") {
    emptyState = <LoadingState />;
  } else if (state.status === "error") {
    emptyState = <ErrorState onRetry={state.retry} />;
  } else if (hasNoEntries) {
    emptyState = <EmptyState />;
  }

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
      <ScreenHeader title={copy.tabs.today} />
      <FlatList
        ref={listRef}
        data={recentEntries}
        keyExtractor={(entry) => entry.id}
        renderItem={({ item }) =>
          ready ? (
            <EntryCard
              entry={item}
              now={ready.now}
              active={focused}
              online={ready.isOffline ? false : ready.isOnline}
              allowed={aiAllowed}
              actions={entryActions.card}
            />
          ) : null
        }
        // The card timestamps follow `now`, which is not part of the data.
        extraData={ready?.now}
        ItemSeparatorComponent={ItemSeparator}
        ListHeaderComponent={header}
        ListEmptyComponent={emptyState ?? undefined}
        // More entries than these: a row under the last card opens Your Entries, and says how many there are in all.
        ListFooterComponent={
          ready && ready.entryCount > TODAY_RECENT_ENTRIES ? (
            <View className="pt-3.5">
              <PrimaryButton
                tone="ghost"
                label={copy.journal.section.seeAll(ready.entryCount)}
                iconRight={icons.chevron}
                accessibilityHint={copy.journal.section.seeAllHint}
                onPress={() => navigation.navigate("Entries")}
              />
            </View>
          ) : undefined
        }
        // The content runs under the floating tab bar; the indicator stops above it.
        scrollIndicatorInsets={{ bottom: barClearance }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: sidePadding,
          paddingTop: LIST_TOP_PADDING,
          paddingBottom,
        }}
        refreshControl={
          ready ? (
            <RefreshControl
              refreshing={ready.refreshing}
              onRefresh={() => {
                clearTodayNotice();
                void ready.refresh();
              }}
              tintColor={colors.plum}
              colors={[colors.plum]}
            />
          ) : undefined
        }
      />
      <Toast message={copy.journal.synced} visible={syncedVisible} />
      <Toast message={day.notice.message} visible={day.notice.visible} tone="note" />
      <ShareSheet text={shareSheet.text} whatsApp={shareSheet.whatsApp} onClose={shareSheet.close} />
      <VerseSheet {...day.sheet} />
      <ShareSheet {...day.panel} />
      <EntrySheets {...entryActions.sheets} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.linen },
});
