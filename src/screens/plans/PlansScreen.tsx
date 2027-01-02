import { useScrollToTop } from "@react-navigation/native";
import { type ReactNode, useRef, useState } from "react";
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { YearRow } from "@/components/bible/YearRow";
import { ChoiceChip } from "@/components/ChoiceChip";
import { FriendsView } from "@/components/friends/FriendsView";
import { ShareWithFriendsDialog } from "@/components/friends/ShareWithFriendsDialog";
import { NoticeBanner } from "@/components/NoticeBanner";
import { FinishCard } from "@/components/reading/FinishCard";
import { JourneyRow } from "@/components/reading/JourneyRow";
import { PaceRow } from "@/components/reading/PaceRow";
import { PlanCard, SHELF_CARD_WIDTH } from "@/components/reading/PlanCard";
import { PlanShelf } from "@/components/reading/PlanShelf";
import { ReadingHeroCard } from "@/components/reading/ReadingHeroCard";
import { HeroPill, ReadingHeroFrame, ReadingHeroLoading } from "@/components/reading/ReadingHeroFrame";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Skeleton } from "@/components/Skeleton";
import { Toast } from "@/components/Toast";
import { SHORT_PLANS_OFFERED } from "@/constants/app";
import { copy } from "@/constants/copy";
import { mayShareFinish, PLAN_SPANS, type ReadingPlanInfo } from "@/constants/readingPlans";
import { useColors } from "@/hooks/useColors";
import { useFriendsChip } from "@/hooks/useFriends";
import { useGroupsOpen, useMyGroups } from "@/hooks/useReadingGroups";
import {
  finishedViews,
  listenToDay,
  nextJourneys,
  useOpenJourney,
  useOpenPlan,
  useReadingPlans,
} from "@/hooks/useReadingPlans";
import { useTabBarClearance } from "@/hooks/useTabScreenBottomPadding";
import { useToast } from "@/hooks/useToast";
import type { MainTabScreenProps } from "@/navigation/types";
import { selectInFriends, useFriendStore } from "@/store/friendStore";
import { useNoticeStore } from "@/store/noticeStore";
import { type PlansChip, useReadingStore } from "@/store/readingStore";
import { newYearOf } from "@/utils/planCalendar";
import { planName } from "@/utils/planName";
import { lastReadFirst } from "@/utils/planProgress";
import { planShelf } from "@/utils/planShelf";

const words = copy.reading;
// The air under the last control, as on Today: the tab has no dock, so its content clears the tab bar alone.
const BOTTOM_AIR = 36;

type Plans = ReturnType<typeof useReadingPlans>;
type PartProps = { plans: Plans; navigation: MainTabScreenProps<"Plans">["navigation"]; onChip: (chip: PlansChip) => void };

// The Plans tab (2026-12-28, the lead: one place for each thing, as in Bible.com; until then the plans were the Bible tab's home). Four
// words at the top, one shown at a time: "My plans" is what the person reads, today's reading first; "Find plans" the plans there are;
// "Completed" the ones they finished, and how many days of this year they spent with the Bible (prompt 59); and "Friends" (prompt 55),
// only while Friends is open, with how many people wait for an answer. A screen or a notification can lead to one of them (the reading
// store's `plansChip`); it opens on My plans. No event says what anyone reads.
export function PlansScreen({ navigation }: MainTabScreenProps<"Plans">) {
  const colors = useColors();
  const asked = useReadingStore((state) => state.plansChip);
  const setChip = useReadingStore((state) => state.setPlansChip);
  const friendsOpen = useFriendsChip(asked === "friends");
  const chip = asked === "friends" && !friendsOpen ? "mine" : asked;
  const waiting = useFriendStore((state) => state.waiting);
  const plans = useReadingPlans();
  const openPlan = useOpenPlan(plans.journeys);
  const bottom = useTabBarClearance();
  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTop(scrollRef);
  // The finished plan about to be shared with friends (prompt 57), while the question is open.
  const [sharing, setSharing] = useState<ReadingPlanInfo | null>(null);
  const { toast, say } = useToast();

  const chips: PlansChip[] = ["mine", "find", "completed", ...(friendsOpen ? (["friends"] as const) : [])];
  const labelOf = (item: PlansChip) =>
    item === "friends" && waiting > 0 ? `${words.home.chips.friends} ${waiting}` : words.home.chips[item];
  const part = { plans, navigation, onChip: setChip };

  return (
    <SafeAreaView edges={["top"]} style={[styles.screen, { backgroundColor: colors.linen }]}>
      <ScreenHeader title={copy.tabs.plans} />
      {/* The rows' gap keeps each chip's touch area clear of the next row's, where a narrow screen or large text wraps them. */}
      <View className="screen__content flex-row flex-wrap gap-2 pb-1 pt-4">
        {chips.map((item) => (
          <ChoiceChip
            key={item}
            label={labelOf(item)}
            accessibilityLabel={words.home.a11y.chip(
              item === "friends" && waiting > 0 ? copy.friends.a11y.waiting(waiting) : words.home.chips[item],
              chip === item,
            )}
            selected={chip === item}
            large
            silent
            onPress={() => setChip(item)}
          />
        ))}
      </View>
      {chip === "friends" ? (
        <FriendsView onOpenPlan={openPlan} />
      ) : (
        <ScrollView
          // Each part starts at its own top.
          key={chip}
          ref={scrollRef}
          scrollIndicatorInsets={{ bottom }}
          contentContainerStyle={{ paddingBottom: bottom + BOTTOM_AIR }}
        >
          <View className="screen__content gap-6 pt-4">
            {chip === "mine" ? <MyPlans {...part} onShare={setSharing} /> : chip === "find" ? <FindPlans {...part} /> : <Completed {...part} />}
          </View>
        </ScrollView>
      )}
      <Toast {...toast} />
      <ShareWithFriendsDialog
        what={sharing === null ? null : { kind: "plan", plan: sharing }}
        onSay={say}
        onClose={() => setSharing(null)}
      />
    </SafeAreaView>
  );
}

// What the person reads: the plan opened last as the hero, with the day's readings aloud from its play button (prompt 46), then the other
// plans that run, the one read last first. With none an invitation in the same card. A finished plan that leads is celebrated in the
// hero's place (prompt 49) until another leads, and can be shared with friends (prompt 57). A start the
// server refused for good is said here (the notice store) until it is dismissed. While reading groups are open (prompt 47) "Join a
// group" stands under the invitation's button or at the end of the plans, and a plan read with a group says "With {group name}".
// Such a plan opens its group, on Today, from the card and from its row (2026-12-31, the lead: useOpenJourney); every other plan its own page.
function MyPlans({ plans, navigation, onChip, onShare }: PartProps & { onShare: (plan: ReadingPlanInfo) => void }) {
  const { loading, journeys, lead, retryFile } = plans;
  const openPlan = useOpenPlan(journeys);
  const openJourney = useOpenJourney();
  const groupsOpen = useGroupsOpen();
  const myGroups = useMyGroups();
  const inFriends = useFriendStore(selectInFriends);
  const refused = useNoticeStore((state) => state.readingRefused);
  const joinGroup = () => navigation.navigate("ReadingGroupJoin");
  const groupNameOf = (groupId: string | null) =>
    groupsOpen && groupId !== null ? (myGroups.get(groupId)?.name ?? null) : null;
  const running = lastReadFirst(journeys.filter((view) => !view.finished), lead?.journey.id ?? null);
  const others = running.filter((view) => view.journey.id !== lead?.journey.id);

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
        onAnother={() => onChip("find")}
        onEarlier={() => onChip("completed")}
        onOpenGroup={(groupId) => navigation.navigate("ReadingGroup", { groupId })}
        onShare={inFriends && mayShareFinish(lead.plan) ? () => onShare(lead.plan) : undefined}
      />
    );
  } else if (lead !== null) {
    hero = (
      <ReadingHeroCard
        view={lead}
        variant="home"
        onOpenDay={(day) => navigation.navigate("ReadingDay", { journeyId: lead.journey.id, day })}
        onOpenPlan={() => openJourney(lead.journey)}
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
          <HeroPill label={words.home.findPlan} tone="dark" onPress={() => onChip("find")} />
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
    <>
      {refused !== null ? (
        <NoticeBanner message={words.notice[refused]} onDismiss={() => useNoticeStore.getState().setReadingRefused(null)} />
      ) : null}
      {hero}
      {others.length > 0 ? (
        <View className="gap-3">
          <Text accessibilityRole="header" className="text-section text-plum-deep">
            {lead !== null && !lead.finished ? words.home.otherPlans : words.home.yourPlans}
          </Text>
          {others.map((view) => (
            <JourneyRow
              key={view.journey.id}
              view={view}
              groupName={groupNameOf(view.journey.groupId)}
              onOpen={() => openJourney(view.journey)}
            />
          ))}
        </View>
      ) : null}
      {groupsOpen && journeys.length > 0 ? (
        <View className="items-center">
          <JoinGroupLink tone="plum" onPress={joinGroup} />
        </View>
      ) : null}
    </>
  );
}

// The plans there are, under a title of the season around New Year: the whole Bible at five paces, each opening the wizard after the pace, at the order and then the day it begins.
// The short plans join them under it once they are offered (constants/app.ts): one shelf (utils/planShelf.ts says which cards it holds
// today), with every one behind "See all".
function FindPlans({ plans, navigation }: PartProps) {
  const newYear = newYearOf(plans.today);
  const openPlan = useOpenPlan(plans.journeys);
  let short: ReactNode = null;
  if (SHORT_PLANS_OFFERED) {
    const running = new Set(plans.journeys.filter((view) => !view.finished).map((view) => view.plan.id));
    const cards = plans.loading ? null : planShelf({ saved: plans.saved, running, today: plans.today });
    short = (
      <PlanShelf
        title={words.find.title}
        seeAllLabel={words.find.a11y.seeAll}
        onSeeAll={() => navigation.navigate("ReadingPlanFind")}
      >
        {cards === null
          ? null
          : cards.map(({ plan, saved }) => (
              <PlanCard
                key={plan.id}
                plan={plan}
                title={planName(plan)}
                line={words.find.days(plan.totalDays)}
                saved={saved}
                width={SHELF_CARD_WIDTH}
                onPress={() => openPlan(plan.id)}
              />
            ))}
      </PlanShelf>
    );
  }
  return (
    <>
      <View className="gap-1">
        <Text accessibilityRole="header" className="text-headline text-plum-deep">
          {newYear === null ? words.home.findTitle : words.home.newYearTitle(newYear)}
        </Text>
        <Text className="text-body text-mauve">{newYear === null ? words.wizard.paceBody : words.home.newYearBody}</Text>
      </View>
      <View className="gap-3">
        {PLAN_SPANS.map((span) => (
          <PaceRow key={span} span={span} onPress={() => navigation.navigate("ReadingPlanStart", { span })} />
        ))}
      </View>
      {short}
    </>
  );
}

// What the person finished (prompt 49's Earlier journeys, a screen of its own until 2026-12-28): how many days of this year they spent
// with the Bible, from their seventh, then every finished plan, the latest finish first, with when it ran, each opening its page.
// Everything is on the phone, so it works offline.
function Completed({ plans, navigation, onChip }: PartProps) {
  const { loading, journeys } = plans;
  const finished = finishedViews(journeys);
  const running = journeys.some((view) => !view.finished);
  return (
    <>
      <YearRow plans={journeys} />
      {loading ? (
        <View accessible accessibilityLabel={copy.bible.a11y.loading} className="gap-3">
          <Skeleton height={88} />
          <Skeleton height={88} />
        </View>
      ) : finished.length === 0 ? (
        <View className="items-center gap-1.5 px-6 pt-6">
          <Text accessibilityRole="header" className="text-center text-section text-plum-deep">
            {words.home.noneCompleted}
          </Text>
          <Text className="text-center text-body text-mauve">{words.home.noneCompletedBody}</Text>
          <View className="mt-3">
            <HeroPill
              label={running ? words.home.chips.mine : words.home.findPlan}
              tone="light"
              onPress={() => onChip(running ? "mine" : "find")}
            />
          </View>
        </View>
      ) : (
        <View className="gap-3">
          {finished.map((view) => (
            <JourneyRow
              key={view.journey.id}
              view={view}
              onOpen={() => navigation.navigate("ReadingPlan", { journeyId: view.journey.id })}
            />
          ))}
        </View>
      )}
    </>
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
  screen: { flex: 1 },
  pressed: { opacity: 0.7 },
});
