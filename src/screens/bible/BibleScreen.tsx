import { useScrollToTop } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BibleRow } from "@/components/bible/BibleRow";
import { GuidedPrayerRow } from "@/components/bible/GuidedPrayerRow";
import { VerseOfDayCard } from "@/components/bible/VerseOfDayCard";
import { VerseSheet } from "@/components/bible/VerseSheet";
import { YearRow } from "@/components/bible/YearRow";
import { FriendsView } from "@/components/friends/FriendsView";
import { ShareWithFriendsDialog } from "@/components/friends/ShareWithFriendsDialog";
import { Icon } from "@/components/Icon";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { EarlierJourneysRow, FinishCard } from "@/components/reading/FinishCard";
import { JourneyRow } from "@/components/reading/JourneyRow";
import { PlanCard, SHELF_CARD_WIDTH } from "@/components/reading/PlanCard";
import { PlanShelf } from "@/components/reading/PlanShelf";
import { ReadingHeroCard } from "@/components/reading/ReadingHeroCard";
import { HeroPill, ReadingHeroFrame, ReadingHeroLoading } from "@/components/reading/ReadingHeroFrame";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { ShareSheet } from "@/components/ShareSheet";
import { Toast } from "@/components/Toast";
import { READING_PLANS_SHOWN } from "@/constants/app";
import { copy } from "@/constants/copy";
import { playerScenes } from "@/constants/images";
import { mayShareFinish, type ReadingPlanInfo } from "@/constants/readingPlans";
import { colors } from "@/constants/theme";
import { saveVerses } from "@/data/marksRepository";
import { useChapterMarks, useMarks } from "@/hooks/useChapterMarks";
import { useBibleChip } from "@/hooks/useFriends";
import { useGroupsOpen, useMyGroups } from "@/hooks/useReadingGroups";
import { listenToDay, nextJourneys, useOpenPlan, useReadingPlans } from "@/hooks/useReadingPlans";
import { useTabBarClearance } from "@/hooks/useTabScreenBottomPadding";
import { useToast } from "@/hooks/useToast";
import { useVerseListen } from "@/hooks/useVerseListen";
import { useVerseOfDay } from "@/hooks/useVerseOfDay";
import { useVerseShare } from "@/hooks/useVerseShare";
import { useVerseSheet } from "@/hooks/useVerseSheet";
import { useBringWholeBible } from "@/hooks/useWholeBible";
import type { MainTabScreenProps } from "@/navigation/types";
import { stopVerse } from "@/services/verseAudio";
import { useBibleStore } from "@/store/bibleStore";
import { selectInFriends, useFriendStore } from "@/store/friendStore";
import { useNoticeStore } from "@/store/noticeStore";
import { bibleBook } from "@/utils/bible";
import { passageMark } from "@/utils/marks";
import { planName } from "@/utils/planName";
import { lastReadFirst } from "@/utils/planProgress";
import { planShelf } from "@/utils/planShelf";
import { dayOfYear } from "@/utils/verseOfDay";

const words = copy.reading;
const icons = {
  book: { android: "menu_book", ios: "book" },
  saved: { android: "bookmark_added", ios: "bookmark.fill" },
  search: { android: "search", ios: "magnifyingglass" },
} satisfies Record<string, SymbolViewProps["name"]>;
// The air under the last control, as on Today: the Bible has no dock, so its content clears the tab bar alone.
const BOTTOM_AIR = 36;

// The Bible tab's home (prompt 45; prompt 43's chapter reader moved to BibleChapter, a screen pushed over the tabs; redrawn
// 2026-12-18, art first). The plan opened last as the hero, the plans the person follows (the three read last, then "Show all"),
// "Find a plan" (prompt 54: one shelf of at most twelve cards, and Find behind "See all"), and the Bible itself, which continues at the last
// chapter read. The header names the tab, so the hero comes first, with no second title. Without a plan the hero gives way to an
// invitation in the same card; a start the server refused for good is said here (the notice store) until it is dismissed. No
// floating pen or mic here, and no event says what anyone reads. The hero's play button (prompt 46) starts the day's readings
// aloud from the first not yet read and opens the day, where the player is. A finished plan that leads is celebrated in the
// hero's place (prompt 49) until another plan leads; "Your reading plans" lists the running plans, and the finished ones are a
// row away, on Earlier journeys. While reading groups are open (prompt 47), "Join a group" sits under the invitation's button and
// at the end of the plans, and a plan read with a group says "With {group name}". Under the hero,
// whatever it shows, is the verse of the day (prompt 51), and under it, on the days that have one, its guided prayer (prompt 58). What the person highlighted or saved in the Bible is one row above
// "Browse the Bible", there only while there is some (prompt 52). First of all, under the header, is the pill that opens the Bible's
// search (prompt 53); the whole Bible comes to the phone from here, so that search is ready when it opens. While Friends is open
// (prompt 55), two chips stand over all of it: "For you", which is this home, and "Friends", with how many people wait for an answer. A
// finished plan's hero offers to share it with them (prompt 57), after a question that names it. The last thing is how many days of this
// year the person spent with the Bible (prompt 59), there from their seventh.
export function BibleScreen({ navigation }: MainTabScreenProps<"Bible">) {
  useBringWholeBible();
  const { open: friendsOpen, chip } = useBibleChip();
  const waitingFriends = useFriendStore((state) => state.waiting);
  // The verse of the day's card leaves the screen with "For you", and its voice with it.
  useEffect(() => {
    if (chip === "friends") stopVerse();
  }, [chip]);
  const plans = useReadingPlans();
  const { loading, journeys, lead, retryFile, saved, today } = plans;
  const openPlan = useOpenPlan(journeys);
  const groupsOpen = useGroupsOpen();
  const myGroups = useMyGroups();
  const joinGroup = () => navigation.navigate("ReadingGroupJoin");
  const inFriends = useFriendStore(selectInFriends);
  // The finished plan about to be shared with friends, while the question is open.
  const [sharingPlan, setSharingPlan] = useState<ReadingPlanInfo | null>(null);
  const { toast, say } = useToast();
  const groupNameOf = (groupId: string | null) =>
    groupsOpen && groupId !== null ? (myGroups.get(groupId)?.name ?? null) : null;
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
  // The verse of the day: its words from the server, its voice, its picture and its sheet.
  const { state: verseState, retry: retryVerse } = useVerseOfDay();
  const verse = verseState.status === "ready" ? verseState.verse : null;
  const listen = useVerseListen(verse);
  const share = useVerseShare();
  const sheet = useVerseSheet();
  // The person's highlights and saved verses (prompt 52): whether there are any, and whether today's verse is one of them.
  const marks = useMarks();
  const dayMarks = useChapterMarks(verse?.place.book ?? null, verse?.place.chapter ?? null);
  const daySaved = verse !== null && passageMark(dayMarks, verse.place).saved;

  function shareVerse() {
    if (verse === null) return;
    const { text, reference, translation, date } = verse;
    const scene = dayOfYear(date) % playerScenes.length;
    void share.share({ headline: copy.bible.verseOfDay.pictureHeadline, text, reference, translation, scene });
  }

  const findPlan = () => navigation.navigate("ReadingPlanFind");
  const openEarlier = () => navigation.navigate("ReadingHistory");
  const running = lastReadFirst(journeys.filter((view) => !view.finished), lead?.journey.id ?? null);
  const [allPlans, setAllPlans] = useState(false);
  const listed = allPlans ? running : running.slice(0, READING_PLANS_SHOWN);
  const anyFinished = running.length < journeys.length;
  const shelf = loading ? null : planShelf({ saved, running: new Set(running.map((view) => view.plan.id)), today });

  let hero;
  if (loading) {
    hero = <ReadingHeroLoading />;
  } else if (lead !== null && lead.finished) {
    hero = (
      <FinishCard
        view={lead}
        variant="home"
        {...nextJourneys(lead, plans)}
        onAgain={() => openPlan(lead.plan.id)}
        onAnother={findPlan}
        onEarlier={openEarlier}
        onOpenGroup={(groupId) => navigation.navigate("ReadingGroup", { groupId })}
        onShare={inFriends && mayShareFinish(lead.plan) ? () => setSharingPlan(lead.plan) : undefined}
      />
    );
  } else if (lead !== null) {
    hero = (
      <ReadingHeroCard
        view={lead}
        variant="home"
        onOpenDay={(day) => navigation.navigate("ReadingDay", { journeyId: lead.journey.id, day })}
        onOpenPlan={() => navigation.navigate("ReadingPlan", { journeyId: lead.journey.id })}
        onRetry={() => retryFile(lead.plan.id)}
        onListen={(day) => {
          listenToDay(lead, day);
          navigation.navigate("ReadingDay", { journeyId: lead.journey.id, day });
        }}
      />
    );
  } else {
    hero = (
      <ReadingHeroFrame>
        <Text accessibilityRole="header" className="text-headline text-white">
          {words.home.inviteTitle}
        </Text>
        <Text className="mt-1.5 text-body text-white/80">{words.home.inviteBody}</Text>
        <View className="mt-4 self-start">
          <HeroPill label={words.home.findPlan} tone="dark" onPress={findPlan} />
        </View>
        {groupsOpen ? (
          <View className="mt-1 self-start">
            <JoinGroupLink tone="white" onPress={joinGroup} />
          </View>
        ) : null}
      </ReadingHeroFrame>
    );
  }

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
      <ScreenHeader title={copy.tabs.bible} />
      {friendsOpen ? (
        <View className="screen__content pt-3">
          <SegmentedControl
            accessibilityLabel={copy.friends.a11y.chips}
            value={chip}
            onChange={(next) => useFriendStore.getState().setChip(next)}
            items={[
              { value: "forYou", label: copy.friends.chips.forYou },
              {
                value: "friends",
                label: copy.friends.chips.friends,
                ...(waitingFriends > 0
                  ? { count: waitingFriends, accessibilityLabel: copy.friends.a11y.waiting(waitingFriends) }
                  : {}),
              },
            ]}
          />
        </View>
      ) : null}
      {chip === "friends" ? (
        <FriendsView onOpenPlan={openPlan} />
      ) : (
        <ScrollView
          ref={scrollRef}
          scrollIndicatorInsets={{ bottom: barClearance }}
          contentContainerStyle={{ paddingBottom }}
        >
          <View className="screen__content gap-6 pt-5">
            <SearchPill onPress={() => navigation.navigate("BibleSearch")} />
            {refused !== null ? (
              <NoticeBanner
                message={words.notice[refused]}
                onDismiss={() => useNoticeStore.getState().setReadingRefused(null)}
              />
            ) : null}
            {hero}
            <VerseOfDayCard
              state={verseState}
              onRetry={retryVerse}
              listening={listen.listening}
              onListen={listen.toggle}
              saved={daySaved}
              onSave={() => {
                if (verse !== null) void saveVerses(verse.place, !daySaved);
              }}
              onShare={shareVerse}
              sharing={share.preparing}
              onMore={() => {
                if (verse !== null) sheet.openPassage(verse.place);
              }}
            />
            <GuidedPrayerRow verse={verse} onOpen={(date) => navigation.navigate("GuidedPrayer", { date })} />
            {journeys.length > 0 ? (
              <View className="gap-3">
                <Text accessibilityRole="header" className="text-section text-plum-deep">
                  {words.home.yourPlans}
                </Text>
                {listed.map((view) => (
                  <JourneyRow
                    key={view.journey.id}
                    view={view}
                    groupName={groupNameOf(view.journey.groupId)}
                    onOpen={() => navigation.navigate("ReadingPlan", { journeyId: view.journey.id })}
                  />
                ))}
                {listed.length < running.length ? (
                  <PrimaryButton label={words.home.showAll(running.length)} tone="ghost" onPress={() => setAllPlans(true)} />
                ) : null}
                {anyFinished ? <EarlierJourneysRow label={words.finish.earlier} onPress={openEarlier} /> : null}
                {groupsOpen ? (
                  <View className="items-center">
                    <JoinGroupLink tone="plum" onPress={joinGroup} />
                  </View>
                ) : null}
              </View>
            ) : null}
            {/* "Find a plan" (prompt 54, Decision 6). Which cards it holds today is utils/planShelf.ts's. */}
            <PlanShelf title={words.find.title} seeAllLabel={words.find.a11y.seeAll} onSeeAll={findPlan}>
              {shelf === null
                ? null
                : shelf.map((card) =>
                    card.kind === "whole" ? (
                      <PlanCard
                        key="whole"
                        plan="whole"
                        title={words.find.wholeBible.title}
                        line={words.find.wholeBible.body}
                        width={SHELF_CARD_WIDTH}
                        onPress={() => navigation.navigate("ReadingPlanStart")}
                      />
                    ) : (
                      <PlanCard
                        key={card.plan.id}
                        plan={card.plan}
                        title={planName(card.plan)}
                        line={words.find.days(card.plan.totalDays)}
                        saved={card.saved}
                        width={SHELF_CARD_WIDTH}
                        onPress={() => openPlan(card.plan.id)}
                      />
                    ),
                  )}
            </PlanShelf>
            {marks !== null && marks.length > 0 ? (
              <BibleRow
                icon={icons.saved}
                label={copy.bible.marks.title}
                onPress={() => navigation.navigate("BibleMarks")}
              />
            ) : null}
            <View className="gap-3">
              <Text accessibilityRole="header" className="text-section text-plum-deep">
                {words.home.browse}
              </Text>
              <BibleRow
                icon={icons.book}
                label={browseLabel}
                hint={copy.bible.a11y.pickerHint}
                onPress={() => navigation.navigate("BibleChapter", last === null ? undefined : { ...last })}
              />
            </View>
            <YearRow plans={journeys} />
          </View>
        </ScrollView>
      )}
      <Toast message={listen.notice.message} visible={listen.notice.visible} tone="note" />
      <Toast {...toast} />
      <ShareWithFriendsDialog
        what={sharingPlan === null ? null : { kind: "plan", plan: sharingPlan }}
        onSay={say}
        onClose={() => setSharingPlan(null)}
      />
      <VerseSheet
        visible={sheet.visible}
        content={sheet.content}
        onClose={sheet.close}
        onReadChapter={sheet.readChapter}
        onAskScholar={sheet.askScholar}
        onWrite={sheet.writeAbout}
      />
      <ShareSheet text={share.panel.text} whatsApp={share.panel.whatsApp} onClose={share.panel.close} />
    </SafeAreaView>
  );
}

// "Search the Bible" (prompt 53): the books' field drawn as a button.
function SearchPill({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={copy.bible.search.title}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="min-h-[46px] flex-row items-center gap-2 rounded-full border border-petal bg-card px-4">
        <Icon name={icons.search} size={18} color={colors.mauve} />
        <Text className="flex-1 text-body text-mauve">{copy.bible.search.title}</Text>
      </View>
    </Pressable>
  );
}

// "Join a group" (prompt 47): a text button, white under the invitation's pill on the plum hero, plum at the end of the plans.
function JoinGroupLink({ tone, onPress }: { tone: "white" | "plum"; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={words.home.joinGroup}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="min-h-11 justify-center px-2">
        <Text className={tone === "white" ? "text-label-lg text-white" : "text-label-lg text-plum"}>{words.home.joinGroup}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.linen },
  pressed: { opacity: 0.7 },
});
