import { useAuth } from "@clerk/expo";
import { useFocusEffect } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EncourageSheet } from "@/components/groups/EncourageSheet";
import { GroupReportSheet, type ReportTarget } from "@/components/groups/GroupReportSheet";
import { MemberAvatar } from "@/components/groups/MemberAvatar";
import { Icon } from "@/components/Icon";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrayerMenuSheet } from "@/components/prayers/PrayerMenuSheet";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Skeleton } from "@/components/Skeleton";
import { GROUP_ENCOURAGEMENT_SHOWN_MS } from "@/constants/app";
import { copy } from "@/constants/copy";
import { mayBeFriend, personBlocked } from "@/data/friendRepository";
import {
  answerJoinRequest,
  blockMember,
  changeGroup,
  readJoinRequests,
  type GroupOutcome,
} from "@/data/groupRepository";
import { useColors } from "@/hooks/useColors";
import { useDiscoverableOpen, useGroupSpace } from "@/hooks/useReadingGroups";
import { todayCalendar } from "@/hooks/useReadingPlans";
import type { RootStackScreenProps } from "@/navigation/types";
import type { GroupJoinRequest, GroupMember } from "@/types";
import { GROUP_MENU, type GroupMenuAction } from "@/utils/groupMenu";
import { isoDate } from "@/utils/planCalendar";

const words = copy.groups;
const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  more: { android: "more_horiz", ios: "ellipsis" },
} satisfies Record<string, SymbolViewProps["name"]>;
const BOTTOM_AIR = 36;

// What a confirmation asks before it is done.
type Confirm =
  | { kind: "handOver"; member: GroupMember }
  | { kind: "removeMember"; member: GroupMember }
  // `friend` when the block may end a friendship too, and the question says so (prompt 55).
  | { kind: "block"; member: GroupMember; friend: boolean };

function confirmed(confirm: Confirm, groupId: string): Promise<GroupOutcome<unknown>> {
  switch (confirm.kind) {
    case "handOver":
      return changeGroup({ action: "hand-over", groupId, userId: confirm.member.userId });
    case "removeMember":
      return changeGroup({ action: "remove", groupId, userId: confirm.member.userId });
    case "block":
      return blockMember(groupId, confirm.member.userId);
  }
}

// A reading group's members (prompt 47), a page of their own since 2026-12-31 (the lead: the group's own screen is its plan's page,
// with Today and Discussion alone), pushed from the first row of the group's menu: the people who read together, with their
// pictures (initials without one), the leader marked, and what each chose to share ("Read today", "{n} days read": prompt 48). A
// member who welcomes it can be encouraged, once in 24 hours; every other member has a menu (Report and Block, and for the leader
// Hand over and Remove). While groups anyone can find are open (prompt 50), the leader sees who is asking to join first, each
// with Welcome and Decline, read when the page opens and on pull, and held here alone. The members are this session's memory
// (data/groupRepository.ts); every action says it needs the internet. No haptic, no sound, and no event of its own.
export function GroupMembersScreen({ navigation, route }: RootStackScreenProps<"GroupMembers">) {
  const colors = useColors();
  const { groupId } = route.params;
  const { userId } = useAuth();
  const me = userId ?? null;
  const insets = useSafeAreaInsets();
  const discoverableOpen = useDiscoverableOpen();
  const space = useGroupSpace(groupId);
  const reload = space.reload;
  const ready = space.state.kind === "ready" ? space.state : null;
  const group = ready?.group ?? null;
  const leader = group !== null && me !== null && group.leaderId === me;

  const [notice, setNotice] = useState<string | null>(null);
  const [pulling, setPulling] = useState(false);
  // Whose menu is open: kept while the sheet slides away, so its choice still knows.
  const [menuMember, setMenuMember] = useState<GroupMember | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [encouraging, setEncouraging] = useState<GroupMember | null>(null);
  const [encourageOpen, setEncourageOpen] = useState(false);
  // The leader's waiting requests (prompt 50): never kept.
  const [requests, setRequests] = useState<GroupJoinRequest[]>([]);
  const [answering, setAnswering] = useState<string | null>(null);

  // "Read today" is the viewer's own date, and an encouragement shows for 24 hours: both are read again whenever the page comes
  // to the front.
  const [clock, setClock] = useState(() => ({ now: Date.now(), today: isoDate(todayCalendar()) }));
  useFocusEffect(
    useCallback(() => {
      setClock({ now: Date.now(), today: isoDate(todayCalendar()) });
    }, []),
  );

  // The requests are the leader's, while groups anyone can find are open: read each time the page comes to the front.
  const readsRequests = leader && discoverableOpen;
  useFocusEffect(
    useCallback(() => {
      if (!readsRequests) return undefined;
      let live = true;
      void readJoinRequests(groupId).then((outcome) => {
        if (live && outcome.kind === "ok") setRequests(outcome.data);
      });
      return () => {
        live = false;
      };
    }, [readsRequests, groupId]),
  );

  async function pull() {
    setPulling(true);
    const asked = readsRequests ? readJoinRequests(groupId) : null;
    await reload();
    const outcome = await asked;
    if (outcome?.kind === "ok") setRequests(outcome.data);
    setPulling(false);
  }

  // Welcome puts the person in the group (the members are read again); Decline tells them nothing. A person who can no longer
  // join, and a request gone meanwhile, leave the list; a full group keeps the request waiting, with the line that says so.
  async function answer(request: GroupJoinRequest, welcome: boolean) {
    if (answering !== null) return;
    setAnswering(request.requestId);
    setNotice(null);
    const outcome = await answerJoinRequest(groupId, request.requestId, welcome);
    setAnswering(null);
    const drop = () => setRequests((list) => list.filter((item) => item.requestId !== request.requestId));
    if (outcome.kind === "ok") {
      drop();
      if (outcome.data === "lapsed") setNotice(words.find.cantJoin(request.displayName));
      else if (welcome) void reload();
      return;
    }
    if (outcome.kind === "error" && outcome.code === "NOT_FOUND") {
      drop();
      void reload();
    }
    setNotice(outcome.kind === "error" ? outcome.message : words.post.actionFailed);
  }

  function ask(next: Confirm) {
    setConfirm(next);
    setConfirmOpen(true);
  }

  // A member's menu's choice, once the menu has gone (PrayerMenuSheet waits for it).
  function pick(action: GroupMenuAction) {
    const member = menuMember;
    if (member === null) return;
    switch (action) {
      case "report":
        setReportTarget({ groupId, userId: member.userId });
        setReportOpen(true);
        return;
      case "block":
        ask({ kind: "block", member, friend: mayBeFriend(member.userId) });
        return;
      case "handOver":
        ask({ kind: "handOver", member });
        return;
      case "remove":
        ask({ kind: "removeMember", member });
        return;
      default:
    }
  }

  async function confirmNow() {
    if (confirm === null || confirmBusy) return;
    const asked = confirm;
    setConfirmBusy(true);
    const outcome = await confirmed(asked, groupId);
    setConfirmBusy(false);
    setConfirmOpen(false);
    if (outcome.kind !== "ok") {
      // No longer in the group, or the member asked about is gone: the group reads again.
      if (outcome.kind === "error" && (outcome.code === "NOT_MEMBER" || outcome.code === "NOT_FOUND")) void reload();
      setNotice(outcome.kind === "error" ? outcome.message : words.post.actionFailed);
      return;
    }
    if (asked.kind === "block") personBlocked(asked.member.userId);
    void reload();
  }

  const groupName = group?.name ?? "";
  const confirmWords = (() => {
    switch (confirm?.kind) {
      case "handOver":
        return {
          title: words.confirm.handTitle(groupName, confirm.member.displayName),
          body: "",
          label: words.confirm.hand,
          destructive: false,
        };
      case "removeMember":
        return {
          title: words.confirm.removeTitle(confirm.member.displayName),
          body: words.confirm.removeBody,
          label: words.confirm.remove,
          destructive: true,
        };
      case "block":
        return {
          title: words.block.title(confirm.member.displayName),
          body: confirm.friend ? copy.friends.confirm.blockBody : words.block.body,
          label: words.block.confirm,
          destructive: false,
        };
      default:
        return { title: "", body: "", label: "", destructive: false };
    }
  })();

  let body;
  if (space.state.kind === "loading") {
    body = (
      <View className="gap-3" accessible accessibilityLabel={copy.bible.a11y.loading}>
        <Skeleton height={72} radius={16} />
        <Skeleton height={72} radius={16} />
        <Skeleton height={72} radius={16} />
      </View>
    );
  } else if (ready === null || group === null) {
    // Offline with nothing loaded in this session, the server did not answer, or the person is no longer in the group.
    const gone = space.state.kind === "gone";
    const message =
      space.state.kind === "gone"
        ? space.state.message
        : space.state.kind === "offline"
          ? words.group.offline
          : words.group.failed;
    body = (
      <View className="items-center gap-4 pt-10">
        <Text accessibilityLiveRegion="polite" className="text-center text-body text-ink">
          {message}
        </Text>
        {gone ? (
          <PrimaryButton label={copy.reading.a11y.back} tone="ghost" onPress={() => navigation.goBack()} />
        ) : (
          <PrimaryButton label={copy.reading.state.tryAgain} tone="ghost" onPress={() => void reload()} />
        )}
      </View>
    );
  } else {
    const current = ready.members.filter((member) => member.leftAt === null);
    // The members the person encouraged in the last 24 hours (prompt 48).
    const encouraged = new Set(
      ready.sent.filter((item) => clock.now - Date.parse(item.sentAt) < GROUP_ENCOURAGEMENT_SHOWN_MS).map((item) => item.userId),
    );
    // What a member shares: "Read today" on the viewer's own date, and the days read from one on.
    const factsOf = (member: GroupMember): string | null => {
      const readToday = member.finishedOn === clock.today ? words.facts.readToday : null;
      const days = member.daysRead !== null && member.daysRead >= 1 ? words.facts.daysRead(member.daysRead) : null;
      return readToday !== null && days !== null ? words.facts.both(readToday, days) : (readToday ?? days);
    };
    const shownRequests = readsRequests ? requests : [];
    body = (
      <>
        {shownRequests.length > 0 ? (
          <View className="gap-2">
            <Text accessibilityRole="header" className="eyebrow">
              {words.find.asking}
            </Text>
            <View className="card px-4 py-1">
              {shownRequests.map((request, index) => {
                const busy = answering !== null;
                return (
                  <View key={request.requestId}>
                    {index > 0 ? <View className="divider" /> : null}
                    <View className="list-row">
                      <MemberAvatar name={request.displayName} pictureUrl={request.pictureUrl} size={40} />
                      <View className="flex-1">
                        <Text className="text-label-lg text-ink">{request.displayName}</Text>
                        <View className="flex-row flex-wrap gap-x-2">
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={words.a11y.welcome(request.displayName)}
                            accessibilityState={{ disabled: busy, busy: answering === request.requestId }}
                            disabled={busy}
                            onPress={() => void answer(request, true)}
                            style={({ pressed }) => [pressed && styles.pressed, busy && styles.disabled]}
                          >
                            <View className="min-h-11 justify-center">
                              <View className="chip bg-plum">
                                <Text className="text-label-md text-white">{words.find.welcome}</Text>
                              </View>
                            </View>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={words.a11y.decline(request.displayName)}
                            accessibilityState={{ disabled: busy }}
                            disabled={busy}
                            onPress={() => void answer(request, false)}
                            style={({ pressed }) => [pressed && styles.pressed, busy && styles.disabled]}
                          >
                            <View className="min-h-11 justify-center">
                              <View className="chip bg-blush">
                                <Text className="text-label-md text-plum">{words.find.decline}</Text>
                              </View>
                            </View>
                          </Pressable>
                        </View>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}
        <View className="gap-2">
          <Text accessibilityRole="header" className="eyebrow">
            {words.group.memberCount(current.length)}
          </Text>
          <View className="card px-4 py-1">
            {current.map((member, index) => {
              const isLeader = member.userId === group.leaderId;
              const facts = factsOf(member);
              const mine = member.userId === me;
              const sentToday = !mine && encouraged.has(member.userId);
              const canEncourage = !mine && !sentToday && member.welcomesEncouragement;
              const label = words.a11y.member(member.displayName, isLeader);
              return (
                <View key={member.userId}>
                  {index > 0 ? <View className="divider" /> : null}
                  <View className="list-row">
                    <MemberAvatar name={member.displayName} pictureUrl={member.pictureUrl} size={40} />
                    <View className="flex-1">
                      <View accessible accessibilityLabel={facts === null ? label : `${label}, ${facts}`}>
                        <Text className="text-label-lg text-ink">{member.displayName}</Text>
                        {isLeader ? <Text className="text-label-md text-mauve">{words.group.leader}</Text> : null}
                        {facts !== null ? <Text className="text-label-md text-mauve">{facts}</Text> : null}
                      </View>
                      {canEncourage ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={words.a11y.encourage(member.displayName)}
                          onPress={() => {
                            setEncouraging(member);
                            setEncourageOpen(true);
                          }}
                          style={({ pressed }) => [styles.start, pressed && styles.pressed]}
                        >
                          <View className="min-h-11 justify-center">
                            <View className="chip bg-blush">
                              <Text className="text-label-md text-plum">{words.encourage.encourage}</Text>
                            </View>
                          </View>
                        </Pressable>
                      ) : sentToday ? (
                        <View
                          accessible
                          accessibilityLabel={words.a11y.encouraged(member.displayName)}
                          className="min-h-11 justify-center self-start"
                        >
                          <Text className="text-label-md text-mauve">{words.encourage.encouraged}</Text>
                        </View>
                      ) : null}
                    </View>
                    {mine ? null : (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={words.a11y.memberMenu(member.displayName)}
                        onPress={() => {
                          setMenuMember(member);
                          setMenuOpen(true);
                        }}
                        style={({ pressed }) => pressed && styles.pressed}
                      >
                        <View className="-mr-2 size-11 items-center justify-center">
                          <Icon name={icons.more} size={20} color={colors.mauve} />
                        </View>
                      </Pressable>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      </>
    );
  }

  return (
    <SafeAreaView edges={["top"]} style={[styles.screen, { backgroundColor: colors.linen }]}>
      <View className="border-b border-petal bg-linen">
        <View className="screen__content h-14 flex-row items-center">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy.reading.a11y.back}
            onPress={() => navigation.goBack()}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="-ml-3 size-11 items-center justify-center">
              <Icon name={icons.back} size={22} color={colors.ink} />
            </View>
          </Pressable>
          <Text accessibilityRole="header" numberOfLines={1} className="shrink text-section text-plum-deep">
            {words.group.members}
          </Text>
        </View>
      </View>
      <ScrollView
        scrollIndicatorInsets={{ bottom: insets.bottom }}
        contentContainerStyle={{ paddingBottom: insets.bottom + BOTTOM_AIR }}
        refreshControl={
          ready !== null ? (
            <RefreshControl refreshing={pulling} onRefresh={() => void pull()} tintColor={colors.plum} colors={[colors.plum]} />
          ) : undefined
        }
      >
        <View className="screen__content gap-5 pt-4">
          {notice !== null ? <NoticeBanner message={notice} onDismiss={() => setNotice(null)} /> : null}
          {body}
        </View>
      </ScrollView>

      <PrayerMenuSheet
        visible={menuOpen}
        caption={menuMember?.displayName ?? null}
        items={
          leader
            ? [GROUP_MENU.report, GROUP_MENU.block, GROUP_MENU.handOver, GROUP_MENU.remove]
            : [GROUP_MENU.report, GROUP_MENU.block]
        }
        onPick={pick}
        onClose={() => setMenuOpen(false)}
      />
      <GroupReportSheet
        visible={reportOpen}
        target={reportTarget}
        onReported={() => undefined}
        onClose={() => setReportOpen(false)}
      />
      <ConfirmDialog
        visible={confirmOpen}
        title={confirmWords.title}
        body={confirmWords.body}
        confirmLabel={confirmWords.label}
        cancelLabel={words.group.cancel}
        tone={confirmWords.destructive ? "destructive" : "default"}
        loading={confirmBusy}
        onConfirm={() => void confirmNow()}
        onCancel={() => setConfirmOpen(false)}
      />
      <EncourageSheet
        visible={encourageOpen}
        groupId={groupId}
        member={encouraging}
        onAnswered={() => void reload()}
        onClose={() => setEncourageOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // Encourage keeps its own width under the member's name.
  start: { alignSelf: "flex-start" },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.5 },
});
