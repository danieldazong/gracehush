import { useIsFocused } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { BibleTools } from "@/components/bible/BibleTools";
import { ChapterBlocks } from "@/components/bible/ChapterBlocks";
import { ReaderSettingsButton } from "@/components/bible/ReaderSettings";
import { SelectionBar } from "@/components/bible/SelectionBar";
import { TranslationChip } from "@/components/bible/TranslationChip";
import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { FLOATING_PLAYER_ROOM, FloatingPlayer } from "@/components/reading/FloatingPlayer";
import { PlanProgress } from "@/components/reading/PlanProgress";
import { ReadingPlayerCard } from "@/components/reading/ReadingPlayerCard";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { colors, layout } from "@/constants/theme";
import { bibleTranslationToRead } from "@/data/bibleRepository";
import { useBibleMinute } from "@/hooks/useBibleMinute";
import { useChapterMarks } from "@/hooks/useChapterMarks";
import { useKeptPlace } from "@/hooks/useKeptPlace";
import { useKnownTranslation } from "@/hooks/useKnownTranslation";
import { type ReadingOnPage, useListenCarry } from "@/hooks/useListenCarry";
import { type ReaderLook, useReaderLook } from "@/hooks/useReaderLook";
import { useDayComments, useGroupsOpen, useMyGroups } from "@/hooks/useReadingGroups";
import { useReadingDay, type ReadingView, useStartShortPlan } from "@/hooks/useReadingPlans";
import { useVerseSelection, type VerseSelection } from "@/hooks/useVerseSelection";
import { useVoiceFollow, type VoiceFollow } from "@/hooks/useVoiceFollow";
import type { RootStackScreenProps } from "@/navigation/types";
import { hearAsJourney, startReadings } from "@/services/readingPlayer";
import { useLeftAnswerStore } from "@/store/leftAnswerStore";
import { useReadingPlayerStore } from "@/store/readingPlayerStore";
import { useReadingStore } from "@/store/readingStore";
import { formatCalendarDayLong } from "@/utils/format";
import { planOnLockScreen, planReadLine } from "@/utils/planName";

const words = copy.reading;
const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  unread: { android: "radio_button_unchecked", ios: "circle" },
  read: { android: "check_circle", ios: "checkmark.circle.fill" },
  check: { android: "check", ios: "checkmark" },
  speak: { android: "mic", ios: "mic.fill" },
  comment: { android: "chat_bubble", ios: "bubble.left" },
  people: { android: "group", ios: "person.2" },
} satisfies Record<string, SymbolViewProps["name"]>;
const BOTTOM_AIR = 36;

// One day of a reading plan (prompt 45): the date, the day's title, and each reading with its tick and its passage from the Bible
// as the server read it (the chapter, or the verses of a range with "Read the whole chapter" under it), in the person's
// translation since prompt 43b, named under the title. A tap on a verse selects it, with the same bar as in the Bible (prompt
// 52). "Mark as complete" ticks every reading; a finished plan's days are read only. Opening a day of a running plan makes it the
// plan opened last (a finished plan's never does, prompt 49). Nothing here is sent anywhere but the ticks, which say a day and a
// position, never a word. The player card (prompt 46) reads the day aloud from the first reading not yet read; a reading heard to
// its end is ticked as a tap would tick it. Every day ends in the person's own prayer: "Speak your prayer" opens an entry with the
// microphone, and "Write about this reading" one to write. Since 2026-12-28 (the owner) the header has the Bible tab's translation chip,
// search and highlights; a new translation is the day's words' and its voice's. Once the player's card has scrolled away its controls
// float at the foot of the page (FloatingPlayer), so the voice can be started and stopped from anywhere in the day. Since 2026-12-29
// another translation takes nothing from the person: the page stays as far down its words as it was (useKeptPlace), and a voice that
// reads the day goes on in the new translation from the verse it was at (useListenCarry). The same day the page began to move with
// the voice that reads it (useVoiceFollow).
//
// Since 2026-12-26 a day opens before its plan starts too, by the plan alone: all of it is there but the ticks, and "Start this plan"
// stands where "Mark as complete" will. Once the plan runs, started here or on another phone, the page goes on as that journey's day,
// and a listen with it.
//
// Since 2026-12-30 (the lead) a day ends in its group's discussion: while reading groups are open, on a day of a plan through the whole
// Bible that runs, "Comment" stands where "Speak your prayer" stood. Read with a group it opens that day's thread, says how many
// comments it has, and whom a comment is shared with. Read alone it opens a card that says the plan has no group yet, with the way to
// start one and to join one. "Write about this reading" stays, and its page can speak. Everywhere else the day ends as before.
export function ReadingDayScreen({ navigation, route }: RootStackScreenProps<"ReadingDay">) {
  const { params } = route;
  const { day } = params;
  const journeyId = params.journeyId ?? null;
  const planId = "planId" in params ? params.planId : null;
  const [chosen, setChosen] = useKnownTranslation();
  const state = useReadingDay(journeyId, day, planId, chosen);
  const setLead = useReadingStore((state) => state.setLead);
  const insets = useSafeAreaInsets();
  // The finger is on the player's scrubber: the list holds still until it lifts.
  const [touching, setTouching] = useState(false);
  // Where the player's card ends on the page, and whether the page has been scrolled past it.
  const [cardEnd, setCardEnd] = useState<number | null>(null);
  const [pastCard, setPastCard] = useState(false);
  const [noGroupOpen, setNoGroupOpen] = useState(false);
  const groupsOpen = useGroupsOpen();
  const myGroups = useMyGroups();

  // The plan is gone from this phone, or the day is not one of its: back.
  useEffect(() => {
    if (state.status === "missing") navigation.goBack();
  }, [state.status, navigation]);

  const view = state.status === "ready" ? state.view : null;
  const startedAs = state.status === "ready" ? state.startedAs : null;
  useEffect(() => {
    if (planId === null || startedAs === null) return;
    navigation.setParams({ journeyId: startedAs });
    hearAsJourney(planId, startedAs);
  }, [planId, startedAs, navigation]);
  // The day's discussion: its group's, when the plan is read with one (see the note above).
  const journey = view?.journey ?? null;
  const commentsOn = groupsOpen && view !== null && journey !== null && !view.finished && view.plan.kind === "calendar";
  const groupId = commentsOn ? journey.groupId : null;
  const groupName = groupId === null ? null : (myGroups.get(groupId)?.name ?? null);
  const comments = useDayComments(groupId, day);
  // Why a comment of this day was not shared, for someone who came back here before the answer: its words wait where it was written.
  const notShared = useLeftAnswerStore(
    (state) => state.posts.find((post) => post.groupId === groupId && post.day === day)?.line ?? null,
  );
  const toStart = view !== null && view.journey === null && view.plan.kind === "short" ? view.plan : null;
  const { start, starting, notice, closeNotice } = useStartShortPlan(toStart);
  // A running plan's day opened makes the plan the lead; a finished plan's never does (prompt 49, Decision 5).
  const running = view !== null && view.journey !== null && !view.finished;
  useEffect(() => {
    if (running && journeyId !== null) setLead(journeyId);
  }, [running, journeyId, setLead]);
  // A minute with the day's words makes a day with the Bible (prompt 59), for the person who reads and forgets to tick.
  useBibleMinute(view !== null && view.readings.some((reading) => reading.passage.status === "ready"));
  const scrollRef = useRef<ScrollViewInstance>(null);
  const selection = useVerseSelection(view === null ? "" : `${view.translation}/${view.plan.id}/${day}`, scrollRef);
  const total = view?.plan.totalDays ?? null;
  const dayToPlay =
    view === null
      ? null
      : {
          journeyId: view.journey?.id ?? null,
          planId: view.plan.id,
          planName: planOnLockScreen(view.plan, day),
          day,
          finished: view.finished,
          readings: view.readings.map((reading) => ({ position: reading.position, label: reading.reading.label, read: reading.read })),
        };
  const heardHere = useReadingPlayerStore(
    (heard) => dayToPlay !== null && heard.planId === dayToPlay.planId && heard.journeyId === dayToPlay.journeyId && heard.day === day,
  );
  // What the plan has read, of all its days (2026-12-30), shown under the header once a day is read.
  const readLine = view === null ? null : planReadLine(view);

  // The person's look for the Bible's page (the reader's settings, behind the gear): the day is such a page.
  const look = useReaderLook();
  const focused = useIsFocused();
  // Beside the gear the title has little room on a narrow phone, where it may take a second line.
  const narrow = useWindowDimensions().width < layout.narrowBreakpoint;

  // Another translation (2026-12-29): a listen of this day goes on in it from the verse it was at, once the reading's new words are
  // here, and the page stays as far down its words as it was while they come.
  const heardLoaded = useReadingPlayerStore((heard) => heard.status !== "idle" && heard.status !== "done");
  const dayReadings: ReadingOnPage[] =
    view === null
      ? []
      : view.readings.map(({ position, reading, passage }) => ({
          position,
          place: reading,
          words: passage.status === "ready" ? { translation: passage.translation, blocks: passage.blocks } : null,
          failed: passage.status === "offline" || passage.status === "unavailable",
        }));
  useListenCarry(heardHere && heardLoaded, dayReadings, chosen, () => dayToPlay);
  const readIn = bibleTranslationToRead(chosen);
  const shownPage = view === null ? null : `${view.plan.id}/${day}`;
  const keptPlace = useKeptPlace(
    scrollRef,
    shownPage,
    chosen,
    view !== null &&
      view.readings.every(({ passage }) => (passage.status === "ready" ? passage.translation === readIn : passage.status !== "loading")),
  );
  // The page moves with the voice (2026-12-29, the lead), while it is the page in front and nothing is selected on it.
  const follow = useVoiceFollow(scrollRef, shownPage, heardHere && focused && selection.passage === null, dayReadings);

  let body;
  if (state.status === "offline" || state.status === "unavailable") {
    body = (
      <View className="screen__content flex-1 items-center justify-center gap-4 pb-24">
        <Text className={`text-center text-body ${look.words}`}>
          {state.status === "offline" ? words.state.offlinePlan : words.state.unavailablePlan}
        </Text>
        <PrimaryButton label={words.state.tryAgain} dark={look.dark} onPress={state.retry} />
      </View>
    );
  } else if (state.status !== "ready") {
    body = (
      <View accessible accessibilityLabel={copy.bible.a11y.loading} className={`screen__content gap-3 pt-6 ${look.loading}`}>
        <Skeleton height={12} width="45%" radius={6} />
        <Skeleton height={28} width="70%" radius={8} />
        {[100, 94, 98, 90, 96].map((width, index) => (
          <Skeleton key={index} height={18} width={`${width}%`} radius={6} />
        ))}
      </View>
    );
  } else {
    const { view: shown, setRead, completeDay, retryPassage } = state;
    // An entry of the person's own, spoken or written, with the day's title in its name; saving it comes back here.
    const ownWords = (mode: "speak" | "write") =>
      navigation.navigate("NewEntry", { mode, origin: "today", title: shown.title, returnTo: "back" });
    // The day's date, and the era of a chronological plan. A short plan's day has neither (prompt 54).
    const eyebrow = [shown.date === null ? null : formatCalendarDayLong(shown.date), shown.planDay.era]
      .filter((part): part is string => part !== null)
      .join(" · ");
    body = (
      <ScrollView
        ref={scrollRef}
        onScroll={(event) => {
          selection.onScroll(event);
          keptPlace.onScroll(event);
          follow.onScroll(event);
          setPastCard(cardEnd !== null && event.nativeEvent.contentOffset.y > cardEnd);
        }}
        onScrollBeginDrag={() => {
          keptPlace.onScrollBeginDrag();
          follow.onScrollBeginDrag();
        }}
        onScrollEndDrag={follow.onScrollEndDrag}
        onLayout={follow.onLayout}
        onContentSizeChange={(width, height) => {
          keptPlace.onContentSizeChange(width, height);
          follow.onContentSizeChange(width, height);
        }}
        scrollEventThrottle={16}
        scrollEnabled={!touching}
        scrollIndicatorInsets={{ bottom: Math.max(insets.bottom, selection.footRoom) }}
        // The page ends above whatever stands at its foot: the selection's bar, or the floating player.
        contentContainerStyle={{ paddingBottom: insets.bottom + BOTTOM_AIR + Math.max(selection.footRoom, FLOATING_PLAYER_ROOM) }}
      >
        <View className="screen__content pt-5">
          <Text className={`mb-2 text-label-md ${look.label}`}>{shown.name}</Text>
          {eyebrow !== "" ? <Text className={look.eyebrow}>{eyebrow}</Text> : null}
          <Text accessibilityRole="header" className={`${eyebrow === "" ? "" : "mt-2 "}text-headline ${look.title}`}>
            {shown.title}
          </Text>
          <Text className={`mb-2 mt-1 font-dm-bold text-[11px] uppercase leading-[16px] tracking-[0.8px] ${look.label}`}>
            {copy.bible.translations.names[shown.translation]}
          </Text>
          <View className="mt-3" onLayout={({ nativeEvent }) => setCardEnd(nativeEvent.layout.y + nativeEvent.layout.height)}>
            {dayToPlay !== null ? <ReadingPlayerCard day={dayToPlay} onTouchingChange={setTouching} /> : null}
          </View>
          {shown.readings.map((reading) => (
            <Reading
              key={reading.position}
              look={look}
              reading={reading}
              selection={selection}
              follow={follow}
              ticks={shown.journey !== null}
              readOnly={shown.finished}
              onToggle={() => setRead(reading.position, !reading.read)}
              onWholeChapter={() =>
                navigation.navigate("BibleChapter", { bookId: reading.reading.book, chapter: reading.reading.chapter })
              }
              onRetry={() => retryPassage(reading.position)}
            />
          ))}
          <View className="mt-10 gap-4">
            {shown.journey === null ? (
              <View className="gap-3">
                {notice !== null ? <NoticeBanner message={notice} onDismiss={closeNotice} /> : null}
                <PrimaryButton
                  label={words.find.start}
                  accessibilityHint={words.find.a11y.startHint}
                  loading={starting}
                  dark={look.dark}
                  onPress={start}
                />
              </View>
            ) : shown.complete ? (
              <View
                accessible
                accessibilityLabel={words.day.complete}
                className={`min-h-12 flex-row items-center justify-center gap-2 rounded-full px-6 ${look.dark ? "bg-white/10" : "bg-blush"}`}
              >
                <Icon name={icons.check} size={18} color={look.accent} />
                <Text className={`text-label-lg ${look.dark ? "text-white" : "text-plum"}`}>{words.day.complete}</Text>
              </View>
            ) : !shown.finished ? (
              <View className="gap-3">
                <PrimaryButton label={words.day.markComplete} dark={look.dark} onPress={completeDay} />
                <Text className={`text-center text-body-sm ${look.words}`}>{words.listen.ticks}</Text>
              </View>
            ) : null}
            {commentsOn ? (
              <View className="gap-2">
                <PrimaryButton
                  label={comments !== null && comments > 0 ? words.day.comments(comments) : words.day.comment}
                  accessibilityHint={groupId === null ? undefined : words.day.commentHint}
                  iconLeft={icons.comment}
                  tone="ghost"
                  dark={look.dark}
                  onPress={() =>
                    groupId === null
                      ? setNoGroupOpen(true)
                      : navigation.navigate("ReadingGroup", { groupId, section: "discussion", day })
                  }
                />
                {notShared !== null || groupName !== null ? (
                  <Text accessibilityLiveRegion="polite" className={`text-center text-body-sm ${look.words}`}>
                    {notShared ?? words.day.sharedWith(groupName ?? "")}
                  </Text>
                ) : null}
              </View>
            ) : (
              <PrimaryButton label={words.day.speakPrayer} iconLeft={icons.speak} tone="ghost" dark={look.dark} onPress={() => ownWords("speak")} />
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={words.day.writeAbout}
              onPress={() => ownWords("write")}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="min-h-11 items-center justify-center">
                <Text className={`text-label-lg underline ${look.link}`}>{words.day.writeAbout}</Text>
              </View>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    );
  }

  return (
    <SafeAreaView edges={["top"]} style={[styles.screen, { backgroundColor: look.screen }]}>
      {/* On the black page the clock and the battery are white, while this screen is the one in front. */}
      {look.dark && focused ? <StatusBar style="light" /> : null}
      <View className={look.bar}>
        <View className="screen__content gap-2 pb-3">
          <View className="h-14 flex-row items-center">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={words.a11y.back}
              onPress={() => navigation.goBack()}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="-ml-3 size-11 items-center justify-center">
                <Icon name={icons.back} size={22} color={look.icon} />
              </View>
            </Pressable>
            {/* Beside the controls it takes the room there is: smaller in large text, on two lines on a narrow phone, never cut. */}
            <Text
              accessibilityRole="header"
              numberOfLines={narrow ? 2 : 1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              className={`mr-2 flex-1 text-section ${look.title}`}
            >
              {total === null ? "" : words.numbers.dayOf(day, total)}
            </Text>
            {view !== null ? <TranslationChip shown={view.translation} chosen={chosen} onChosen={setChosen} /> : null}
            <BibleTools />
            <ReaderSettingsButton translation={view?.translation ?? null} />
          </View>
          {view !== null && readLine !== null ? (
            <PlanProgress line={readLine} percent={view.percent} tone={look.dark ? "dark" : "light"} />
          ) : null}
        </View>
      </View>
      {body}
      {dayToPlay !== null && state.status === "ready" && pastCard && selection.passage === null ? (
        <FloatingPlayer
          mine={heardHere}
          onStart={() => void startReadings(dayToPlay)}
          startLabel={words.a11y.play}
          bottom={insets.bottom}
        />
      ) : null}
      <SelectionBar selection={selection} />
      <BottomSheet visible={noGroupOpen} onClose={() => setNoGroupOpen(false)}>
        <View className="items-center gap-3">
          <View className="size-14 items-center justify-center rounded-full bg-card">
            <Icon name={icons.people} size={26} color={colors.plum} />
          </View>
          <Text accessibilityRole="header" className="text-center text-headline text-plum-deep">
            {words.day.noGroup.title}
          </Text>
          <Text className="text-center text-body text-ink">{words.day.noGroup.body}</Text>
        </View>
        <View className="gap-3 pt-6">
          <PrimaryButton
            label={words.day.noGroup.start}
            onPress={() => {
              setNoGroupOpen(false);
              if (journey !== null) navigation.navigate("ReadingGroupCreate", { journeyId: journey.id });
            }}
          />
          <PrimaryButton
            label={words.day.noGroup.join}
            tone="ghost"
            onPress={() => {
              setNoGroupOpen(false);
              navigation.navigate("ReadingGroupJoin");
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy.common.notNow}
            onPress={() => setNoGroupOpen(false)}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="min-h-11 items-center justify-center">
              <Text className="text-label-lg text-plum">{copy.common.notNow}</Text>
            </View>
          </Pressable>
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

type ReadingProps = {
  look: ReaderLook;
  reading: ReadingView;
  selection: VerseSelection;
  // What moves the page with the voice: it is told where this reading and its verses stand.
  follow: VoiceFollow;
  // Whether the reading has a tick: not while its plan has not started.
  ticks: boolean;
  readOnly: boolean;
  onToggle: () => void;
  onWholeChapter: () => void;
  onRetry: () => void;
};

// One reading of the day: its label as a heading with the tick beside it, then its passage.
function Reading({ look, reading, selection, follow, ticks, readOnly, onToggle, onWholeChapter, onRetry }: ReadingProps) {
  const { label, verses, book, chapter } = reading.reading;
  const { passage, position } = reading;
  const marks = useChapterMarks(book, chapter);
  return (
    <View className="mt-6" onLayout={follow.within(position, "reading")}>
      <View className="min-h-11 flex-row items-center gap-2">
        {ticks ? (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: reading.read, disabled: readOnly }}
            accessibilityLabel={words.a11y.tick(label, reading.read)}
            disabled={readOnly}
            onPress={onToggle}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="-ml-2 size-11 items-center justify-center">
              <Icon name={reading.read ? icons.read : icons.unread} size={26} color={reading.read ? look.accent : look.quiet} />
            </View>
          </Pressable>
        ) : null}
        <Text accessibilityRole="header" className={`shrink text-section ${look.title}`}>
          {label}
        </Text>
      </View>
      {passage.status === "ready" ? (
        <View className="mt-2" onLayout={follow.within(position, "passage")}>
          <ChapterBlocks
            blocks={passage.blocks}
            highlight={null}
            marks={marks}
            selected={selection.rangeIn(book, chapter)}
            onVerse={(verse, pageY) =>
              selection.tap({ book, chapter, blocks: passage.blocks, translation: passage.translation }, verse, pageY)
            }
            place={{ translation: passage.translation, bookId: book, chapter }}
            onVerseLayout={follow.verses(position)}
          />
          {verses !== null ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={words.day.wholeChapter}
              onPress={onWholeChapter}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="min-h-11 justify-center">
                <Text className={`text-label-lg underline ${look.link}`}>{words.day.wholeChapter}</Text>
              </View>
            </Pressable>
          ) : null}
        </View>
      ) : passage.status === "loading" ? (
        <View accessible accessibilityLabel={copy.bible.a11y.loading} className={`mt-3 gap-3 ${look.loading}`}>
          {[100, 94, 98, 72].map((width, index) => (
            <Skeleton key={index} height={18} width={`${width}%`} radius={6} />
          ))}
        </View>
      ) : (
        <View className="mt-3 gap-3">
          <Text className={`text-body ${look.words}`}>
            {passage.status === "offline" ? words.state.offlinePassage : words.state.unavailablePassage}
          </Text>
          <View className="self-start">
            <PrimaryButton label={words.state.tryAgain} tone="ghost" dark={look.dark} onPress={onRetry} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pressed: { opacity: 0.6 },
});
