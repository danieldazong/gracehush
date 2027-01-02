import { useUser } from "@clerk/expo";
import { useFocusEffect, useNavigation, useScrollToTop } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import {
  type LayoutChangeEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FriendShares } from "@/components/friends/FriendShares";
import { PersonRow } from "@/components/friends/PersonRow";
import { PrayerRequests } from "@/components/friends/PrayerRequests";
import type { SharedThing } from "@/components/friends/SharedCard";
import { GroupHeavySheet } from "@/components/groups/GroupHeavySheet";
import { GroupNameSheet } from "@/components/groups/GroupNameSheet";
import { GroupNotifySheet } from "@/components/groups/GroupNotifySheet";
import { GroupReportSheet, type ReportTarget } from "@/components/groups/GroupReportSheet";
import { MemberAvatar } from "@/components/groups/MemberAvatar";
import { Icon } from "@/components/Icon";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrayerMenuSheet } from "@/components/prayers/PrayerMenuSheet";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Skeleton } from "@/components/Skeleton";
import {
  FRIENDS_SHOWN,
  GROUP_DISPLAY_NAME_MAX_LENGTH,
  MODAL_HANDOFF_FALLBACK_MS,
  PRAYER_ANSWER_MAX_LENGTH,
} from "@/constants/app";
import { copy } from "@/constants/copy";
import { bellLines, heartShare, isNewLine, removeShare } from "@/data/friendFeedRepository";
import { answerRequest, dropDraft, prayFor, removeRequest, reportRequest } from "@/data/friendPrayerRepository";
import {
  addFriend,
  answerFriend,
  blockFriend,
  leaveFriends,
  inviteFriend,
  inviteSent,
  newFriendCode,
  refreshFriendPicture,
  refreshFriends,
  removeFriend,
  reportFriend,
  saveFriendName,
  setFriendNotifications,
} from "@/data/friendRepository";
import type { GroupOutcome } from "@/data/groupRepository";
import { useAiPermission } from "@/hooks/useAiPermission";
import { useColors } from "@/hooks/useColors";
import { useFriends } from "@/hooks/useFriends";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import { useTabBarClearance } from "@/hooks/useTabScreenBottomPadding";
import type { MainTabScreenProps } from "@/navigation/types";
import { openSystemShare } from "@/services/externalLinks";
import { allowPushNotifications } from "@/services/pushRegistration";
import { useFriendStore, type FriendPart } from "@/store/friendStore";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import type { FriendPrayer, FriendShare, FriendsHomeResponse, HelpKind, OwnPrayerRequest } from "@/types";
import { passageReference } from "@/utils/bible";
import { formatMonthYear } from "@/utils/format";
import { friendLink } from "@/utils/groupCode";
import type { PrayerMenuItem } from "@/utils/prayerMenu";

const words = copy.friends;
const more = { android: "more_horiz", ios: "ellipsis" } satisfies SymbolViewProps["name"];
const bellIcon = { android: "notifications", ios: "bell" } satisfies SymbolViewProps["name"];
// The air under the last control, as on the tab's other side.
const BOTTOM_AIR = 36;
// How long everything must have kept its place before the view scrolls to a part of it, and the air it leaves above that part.
const SETTLE_MS = 150;
const PART_AIR = 12;

type Person = { userId: string; displayName: string };
type MenuAction =
  | "changeName"
  | "newLink"
  | "notificationsOff"
  | "notificationsOn"
  | "leave"
  | "remove"
  | "block"
  | "report"
  | "removeRequest"
  | "removeShare";
// Whose menu is open: the person's own options, a friend's, someone's who asks, (prompt 56) a friend's prayer request or one's own, or
// (prompt 57) something a friend shared, whose "Report" is about the friend, or one's own. Kept while the sheet slides away, so its choice
// still knows.
type Menu =
  | { kind: "me" }
  | { kind: "friend" | "asker" | "shared"; person: Person }
  | { kind: "prayer"; person: Person; prayer: FriendPrayer }
  | { kind: "own"; request: OwnPrayerRequest }
  | { kind: "ownShare"; share: FriendShare };
type Confirm =
  | { kind: "remove"; person: Person }
  | { kind: "block"; person: Person; friend: boolean }
  | { kind: "newLink" }
  | { kind: "leave" }
  | { kind: "removeRequest"; request: OwnPrayerRequest }
  | { kind: "removeShare"; share: FriendShare };

const labels = { ...words.list, removeRequest: words.prayer.remove, removeShare: words.feed.remove };
const item = (
  action: MenuAction,
  icon: SymbolViewProps["name"],
  destructive = false,
): PrayerMenuItem<MenuAction> => ({ action, label: labels[action], icon, destructive });
const ITEMS: Record<MenuAction, PrayerMenuItem<MenuAction>> = {
  changeName: item("changeName", { android: "badge", ios: "person.text.rectangle" }),
  newLink: item("newLink", { android: "refresh", ios: "arrow.clockwise" }),
  notificationsOff: item("notificationsOff", { android: "notifications_off", ios: "bell.slash" }),
  notificationsOn: item("notificationsOn", { android: "notifications", ios: "bell" }),
  leave: item("leave", { android: "logout", ios: "rectangle.portrait.and.arrow.right" }, true),
  remove: item("remove", { android: "remove_circle", ios: "minus.circle" }, true),
  block: item("block", { android: "block", ios: "hand.raised" }),
  report: item("report", { android: "flag", ios: "flag" }),
  removeRequest: item("removeRequest", { android: "delete", ios: "trash" }, true),
  removeShare: item("removeShare", { android: "delete", ios: "trash" }, true),
};

function menuItems(menu: Menu, notificationsOn: boolean): PrayerMenuItem<MenuAction>[] {
  switch (menu.kind) {
    case "me":
      return [ITEMS.changeName, ITEMS.newLink, notificationsOn ? ITEMS.notificationsOff : ITEMS.notificationsOn, ITEMS.leave];
    case "friend":
      return [ITEMS.remove, ITEMS.block, ITEMS.report];
    case "asker":
      return [ITEMS.block, ITEMS.report];
    case "prayer":
    case "shared":
      return [ITEMS.report];
    case "own":
      return [ITEMS.removeRequest];
    case "ownShare":
      return [ITEMS.removeShare];
  }
}

function confirmed(confirm: Confirm): Promise<GroupOutcome<true>> {
  switch (confirm.kind) {
    case "remove":
      return removeFriend(confirm.person.userId);
    case "block":
      return blockFriend(confirm.person.userId);
    case "newLink":
      return newFriendCode();
    case "leave":
      return leaveFriends();
    case "removeRequest":
      return removeRequest(confirm.request.requestId);
    case "removeShare":
      return removeShare(confirm.share.shareId);
  }
}

// What a confirmation asks before it is done. Someone who only asked has no friendship to end, so a block says the groups' own words.
function confirmWords(confirm: Confirm): { title: string; body: string; label: string; destructive: boolean } {
  const { confirm: asks, list, prayer, feed } = words;
  switch (confirm.kind) {
    case "remove":
      return { title: asks.removeTitle(confirm.person.displayName), body: asks.removeBody, label: list.remove, destructive: true };
    case "block":
      return {
        title: asks.blockTitle(confirm.person.displayName),
        body: confirm.friend ? asks.blockBody : copy.groups.block.body,
        label: list.block,
        destructive: false,
      };
    case "newLink":
      return { title: asks.newLinkTitle, body: "", label: list.newLink, destructive: false };
    case "leave":
      return { title: asks.leaveTitle, body: asks.leaveBody, label: list.leave, destructive: true };
    case "removeRequest":
      return { title: prayer.removeTitle, body: prayer.removeBody, label: prayer.remove, destructive: true };
    case "removeShare":
      return { title: feed.removeTitle, body: feed.removeBody, label: feed.remove, destructive: true };
  }
}

// The Plans tab's "Friends" (prompt 55): the person's own name with the bell and their options, who asks to be their friend, what friends ask
// prayer for and what the person asked them (prompt 56), what friends shared (prompt 57), their friends, the people in their groups, and the
// way to invite someone; the invitation comes first while there is no friend yet. A tap on a notification or on a line of the bell opens the
// view at the part it is about. Someone who is not in Friends
// sees one card, with how many people wait and "Get started". Everything here is read from the friends function and held in memory for
// the session; offline, what this session loaded still shows, and every action says it needs the internet. Nobody is told that they
// were passed over, removed, blocked or reported.
export function FriendsView({ onOpenPlan }: { onOpenPlan: (planId: string) => void }) {
  const colors = useColors();
  const navigation = useNavigation<MainTabScreenProps<"Bible">["navigation"]>();
  const { user } = useUser();
  const { allowed } = useAiPermission();
  const canSend = useOfflineStore(selectCanSend);
  const joined = useFriendStore((state) => state.joined);
  const askNotifications = useFriendStore((state) => state.askNotifications);
  const leftShare = useFriendStore((state) => state.leftShare);
  const { home, fellows, problem } = useFriends();
  const me = home?.me ?? null;

  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [menu, setMenu] = useState<Menu>({ kind: "me" });
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>({ kind: "newLink" });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [nameOpen, setNameOpen] = useState(false);
  // Words that carried a heavy moment: a name, or (prompt 56) the line of an answer. `line` is what the private sheet says first.
  const [heavy, setHeavy] = useState<{ helpKind: HelpKind; words: string; line: string } | null>(null);
  const [answering, setAnswering] = useState<OwnPrayerRequest | null>(null);
  const [answerOpen, setAnswerOpen] = useState(false);

  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTop(scrollRef);
  const barClearance = useTabBarClearance();

  // Where each part begins, and the part a tap was about: the view goes there once it has been read and everything has its place (a card
  // that has just come pushes the rest down), and then forgets it. A part that is no longer there leaves the view where it is.
  const [places, setPlaces] = useState<Partial<Record<FriendPart, number>>>({});
  const place = (at: FriendPart) => (event: LayoutChangeEvent) => {
    const { y } = event.nativeEvent.layout;
    setPlaces((now) => (now[at] === y ? now : { ...now, [at]: y }));
  };
  const part = useFriendStore((state) => state.part);
  const reduceMotion = useReduceMotion();
  const partThere = home !== null && part !== null && isThere(part, home);
  const top = part === null ? undefined : places[part];
  const loaded = home !== null;
  useEffect(() => {
    if (part === null || !loaded || (partThere && top === undefined)) return undefined;
    const timer = setTimeout(() => {
      if (partThere && top !== undefined) {
        scrollRef.current?.scrollTo({ y: Math.max(0, top - PART_AIR), animated: !reduceMotion });
      }
      useFriendStore.getState().setPart(null);
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [part, loaded, partThere, top, reduceMotion]);
  useEffect(() => () => useFriendStore.getState().setPart(null), []);

  // The notification question is a Modal, and iOS drops one asked for while the setup screen is still sliding away: it waits a moment
  // after this view has come to the front.
  const [settled, setSettled] = useState(false);
  useFocusEffect(
    useCallback(() => {
      const timer = setTimeout(() => setSettled(true), MODAL_HANDOFF_FALLBACK_MS);
      return () => {
        clearTimeout(timer);
        setSettled(false);
      };
    }, []),
  );

  // A prayer request answered after its screen was left (prompt 56) is told here, once this view is in front. Its words are still the
  // draft of that screen, until they are kept in the journal.
  const left = settled ? leftShare : null;
  const heavyShown =
    heavy ??
    (left?.kind === "heavy" ? { helpKind: left.helpKind, words: left.words, line: words.prayer.heavy } : null);
  function closeHeavy() {
    setHeavy(null);
    if (left?.kind === "heavy") useFriendStore.getState().setLeftShare(null);
  }

  // The person's own picture is read again from their account when it is not the one they have now, once each time the view opens.
  const pictureChecked = useRef(false);
  const accountPicture = user?.hasImage ? user.imageUrl : null;
  const userKnown = user !== undefined && user !== null;
  useEffect(() => {
    if (pictureChecked.current || me === null || !userKnown) return;
    pictureChecked.current = true;
    if (me.pictureUrl !== accountPicture) void refreshFriendPicture();
  }, [me, userKnown, accountPicture]);

  async function pull() {
    setPulling(true);
    setNotice(null);
    await refreshFriends(true);
    setPulling(false);
  }

  // One answer at a time; what went wrong is said above the list.
  async function act(work: () => Promise<GroupOutcome<unknown>>) {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    const outcome = await work();
    setBusy(false);
    if (outcome.kind === "error") setNotice(outcome.message);
  }

  // "Share my link": a link of its own each time, made by the server first. A person who has left meanwhile finds it at the next tap.
  async function invite() {
    setInviting(true);
    setNotice(null);
    const outcome = await inviteFriend();
    setInviting(false);
    if (outcome.kind === "error") setNotice(outcome.message);
    if (outcome.kind !== "ok" || !navigation.isFocused()) return;
    if (await openSystemShare(words.invite.message(friendLink(outcome.data), outcome.data))) inviteSent();
  }

  // A heart is shown at once and holds no other button; only one that could not be sent is said.
  async function heart(share: FriendShare) {
    const outcome = await heartShare(share.shareId, !share.hearted);
    if (outcome.kind === "error") setNotice(outcome.message);
  }

  function openShared(what: SharedThing) {
    if (what.kind === "plan") {
      onOpenPlan(what.plan.id);
      return;
    }
    const { book, chapter, first, last } = what.verse;
    navigation.navigate("BibleChapter", { reference: passageReference(book, chapter, first, last) });
  }

  function openMenu(next: Menu) {
    setMenu(next);
    setMenuOpen(true);
  }

  function ask(next: Confirm) {
    setConfirm(next);
    setConfirmOpen(true);
  }

  // A menu's choice, once the menu has gone (PrayerMenuSheet waits for it).
  function pick(action: MenuAction) {
    switch (action) {
      case "changeName":
        // A name is screened by Google's AI. The permission sheet belongs to a whole screen (the tab bar floats over this one), so
        // without it the name is changed on the setup screen.
        if (allowed) setNameOpen(true);
        else navigation.navigate("FriendSetup");
        return;
      case "newLink":
      case "leave":
        ask({ kind: action });
        return;
      case "notificationsOff":
      case "notificationsOn":
        void act(() => setFriendNotifications(action === "notificationsOn"));
        return;
      case "remove":
        if ("person" in menu) ask({ kind: "remove", person: menu.person });
        return;
      case "block":
        if ("person" in menu) ask({ kind: "block", person: menu.person, friend: menu.kind === "friend" });
        return;
      case "removeRequest":
        if (menu.kind === "own") ask({ kind: "removeRequest", request: menu.request });
        return;
      case "removeShare":
        if (menu.kind === "ownShare") ask({ kind: "removeShare", share: menu.share });
        return;
      case "report": {
        if (!("person" in menu)) return;
        if (menu.kind === "prayer") {
          const { requestId } = menu.prayer;
          setReportTarget({ send: (reason) => reportRequest(requestId, reason) });
          setReportOpen(true);
          return;
        }
        const { userId, displayName } = menu.person;
        const line = menu.kind === "asker" ? words.report.askerLine(displayName) : words.report.line(displayName);
        setReportTarget({ line, send: (reason) => reportFriend(userId, reason) });
        setReportOpen(true);
        return;
      }
    }
  }

  async function confirmNow() {
    if (confirmBusy) return;
    setConfirmBusy(true);
    setNotice(null);
    const outcome = await confirmed(confirm);
    setConfirmBusy(false);
    setConfirmOpen(false);
    if (outcome.kind === "error") setNotice(outcome.message);
  }

  let body;
  if (!joined) {
    body = <StartCard onStart={() => navigation.navigate("FriendSetup")} />;
  } else if (home === null || me === null) {
    const told = canSend ? problem : { message: words.errors.offline, retry: true };
    body =
      told === null ? (
        <View className="gap-3" accessible accessibilityLabel={copy.bible.a11y.loading}>
          <Skeleton height={56} />
          <Skeleton height={72} />
          <Skeleton height={72} />
        </View>
      ) : (
        <View className="items-center gap-4 pt-6">
          <Text accessibilityLiveRegion="polite" className="text-center text-body text-ink">
            {told.message}
          </Text>
          {told.retry ? (
            <PrimaryButton label={copy.reading.state.tryAgain} tone="ghost" onPress={() => void refreshFriends(true)} />
          ) : null}
        </View>
      );
  } else {
    const { friends, requests } = home;
    const something = bellLines(home).some((line) => isNewLine(line, home.inbox.seenAt));
    const shown = new Set([...friends, ...requests].map((person) => person.userId));
    const mayKnow = fellows.filter((fellow) => !shown.has(fellow.userId));
    const asked = new Set(home.asked);
    const inviteCard = (
      <InviteCard
        code={me.code}
        sharing={inviting}
        onShare={() => void invite()}
        onHaveCode={() => navigation.navigate("FriendInvite")}
      />
    );
    body = (
      <>
        <View className="flex-row items-center gap-3">
          <MemberAvatar name={me.displayName} pictureUrl={me.pictureUrl} size={40} />
          <Text className="flex-1 text-label-lg text-ink">{words.list.seenAs(me.displayName)}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={words.feed.a11y.bell(something)}
            onPress={() => navigation.navigate("FriendInbox")}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="-mr-3 size-11 items-center justify-center">
              <Icon name={bellIcon} size={22} color={colors.ink} />
              {something ? <View className="absolute right-2.5 top-2.5 size-2.5 rounded-full border border-linen bg-rosewood" /> : null}
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={words.list.options}
            onPress={() => openMenu({ kind: "me" })}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="-mr-3 size-11 items-center justify-center">
              <Icon name={more} size={22} color={colors.ink} />
            </View>
          </Pressable>
        </View>
        <PeopleCard
          title={null}
          people={requests}
          onLayout={place("requests")}
          row={(asker) => (
            <PersonRow
              name={asker.displayName}
              pictureUrl={asker.pictureUrl}
              line={words.requests.line}
              disabled={busy}
              actions={[
                {
                  label: words.requests.accept,
                  a11y: words.a11y.accept(asker.displayName),
                  tone: "plum",
                  onPress: () => void act(() => answerFriend(asker, true)),
                },
                {
                  label: words.requests.notNow,
                  a11y: words.a11y.notNow(asker.displayName),
                  tone: "blush",
                  onPress: () => void act(() => answerFriend(asker, false)),
                },
              ]}
              onMenu={() => openMenu({ kind: "asker", person: asker })}
            />
          )}
        />
        <PrayerRequests
          prayers={home.prayers}
          friends={friends}
          busy={busy}
          onAsk={() => navigation.navigate("AskPrayer")}
          onPray={(prayer, today) => void act(() => prayFor(prayer.requestId, today))}
          onAskedMenu={(prayer, person) => openMenu({ kind: "prayer", person, prayer })}
          onAnswer={(request) => {
            setAnswering(request);
            setAnswerOpen(true);
          }}
          onOwnMenu={(request) => openMenu({ kind: "own", request })}
          onPlace={place}
        />
        <FriendShares
          shares={home.shares}
          me={me}
          friends={friends}
          onOpen={openShared}
          onHeart={(share) => void heart(share)}
          onMenu={(share, friend) => openMenu(friend === null ? { kind: "ownShare", share } : { kind: "shared", person: friend })}
          onLayout={place("shared")}
        />
        {friends.length === 0 ? inviteCard : null}
        <PeopleCard
          title={words.list.title}
          people={friends}
          onLayout={place("friends")}
          row={(friend) => (
            <PersonRow
              name={friend.displayName}
              pictureUrl={friend.pictureUrl}
              line={words.list.since(formatMonthYear(friend.since))}
              onMenu={() => openMenu({ kind: "friend", person: friend })}
            />
          )}
        />
        <PeopleCard
          title={words.people.title}
          people={mayKnow}
          row={(fellow) => {
            const waits = asked.has(fellow.userId);
            return (
              <PersonRow
                name={fellow.displayName}
                pictureUrl={fellow.pictureUrl}
                line={words.people.line(fellow.groupName)}
                disabled={busy}
                note={waits ? { label: words.people.asked, a11y: words.a11y.asked(fellow.displayName) } : undefined}
                actions={
                  waits
                    ? []
                    : [
                        {
                          label: words.people.add,
                          a11y: words.a11y.add(fellow.displayName),
                          tone: "blush",
                          onPress: () => void act(() => addFriend({ userId: fellow.userId })),
                        },
                      ]
                }
              />
            );
          }}
        />
        {friends.length > 0 ? inviteCard : null}
      </>
    );
  }

  const asks = confirmWords(confirm);
  return (
    <>
      {notice !== null ? (
        <View className="screen__content pt-4">
          <NoticeBanner message={notice} onDismiss={() => setNotice(null)} />
        </View>
      ) : null}
      {left?.kind === "notice" ? (
        <View className="screen__content pt-4">
          <NoticeBanner message={left.message} onDismiss={() => useFriendStore.getState().setLeftShare(null)} />
        </View>
      ) : null}
      <ScrollView
        ref={scrollRef}
        scrollIndicatorInsets={{ bottom: barClearance }}
        contentContainerStyle={{ paddingBottom: barClearance + BOTTOM_AIR }}
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={() => void pull()}
            tintColor={colors.plum}
            colors={[colors.plum]}
          />
        }
      >
        <View className="screen__content gap-6 pt-5">{body}</View>
      </ScrollView>

      <PrayerMenuSheet
        visible={menuOpen}
        caption={menu.kind === "me" ? words.list.options : "person" in menu ? menu.person.displayName : null}
        items={menuItems(menu, me?.notificationsOn ?? true)}
        onPick={pick}
        onClose={() => setMenuOpen(false)}
      />
      <ConfirmDialog
        visible={confirmOpen}
        title={asks.title}
        body={asks.body}
        confirmLabel={asks.label}
        cancelLabel={copy.groups.group.cancel}
        tone={asks.destructive ? "destructive" : "default"}
        loading={confirmBusy}
        onConfirm={() => void confirmNow()}
        onCancel={() => setConfirmOpen(false)}
      />
      <GroupReportSheet
        visible={reportOpen}
        target={reportTarget}
        onReported={() => undefined}
        onClose={() => setReportOpen(false)}
      />
      <GroupNameSheet
        visible={nameOpen}
        title={words.list.changeName}
        label={words.setup.label}
        initial={me?.displayName ?? ""}
        maxLength={GROUP_DISPLAY_NAME_MAX_LENGTH}
        refused={words.setup.refused}
        onSave={saveFriendName}
        onSaved={() => undefined}
        onHeavy={(helpKind, name) => setHeavy({ helpKind, words: name, line: words.heavy })}
        onClose={() => setNameOpen(false)}
      />
      <GroupNameSheet
        visible={answerOpen}
        title={words.prayer.markAnswered}
        label={words.prayer.answerLine}
        initial=""
        maxLength={PRAYER_ANSWER_MAX_LENGTH}
        refused={words.prayer.refused}
        saveLabel={words.prayer.markAnswered}
        optional
        onSave={(line) => answerRequest(answering?.requestId ?? "", line === "" ? null : line)}
        onSaved={() => undefined}
        onHeavy={(helpKind, line) => setHeavy({ helpKind, words: line, line: words.prayer.heavy })}
        onClose={() => setAnswerOpen(false)}
      />
      <GroupHeavySheet
        helpKind={heavyShown?.helpKind ?? null}
        line={heavyShown?.line}
        onKeep={() => {
          if (heavyShown === null) return;
          if (heavy === null) dropDraft();
          closeHeavy();
          navigation.navigate("NewEntry", { mode: "write", origin: "today", words: heavyShown.words, returnTo: "back" });
        }}
        onClose={closeHeavy}
      />
      <GroupNotifySheet
        visible={
          settled &&
          joined &&
          askNotifications &&
          heavyShown === null &&
          !menuOpen &&
          !confirmOpen &&
          !reportOpen &&
          !nameOpen &&
          !answerOpen
        }
        line={words.notify}
        onAllow={() => void allowPushNotifications()}
        onNotNow={() => useFriendStore.getState().setAskNotifications(false)}
      />
    </>
  );
}

// Whether a part of the view shows anything now.
function isThere(part: FriendPart, { requests, prayers, shares, friends }: FriendsHomeResponse): boolean {
  switch (part) {
    case "requests":
      return requests.length > 0;
    case "asked":
      return prayers.asked.length > 0;
    case "mine":
      return prayers.mine.length > 0;
    case "shared":
      return shares.length > 0;
    case "friends":
      return friends.length > 0;
  }
}

// Someone who is not in Friends yet: what it is, who waits for them, and the way in.
function StartCard({ onStart }: { onStart: () => void }) {
  const waiting = useFriendStore((state) => state.waiting);
  return (
    <View className="card gap-3">
      <Text accessibilityRole="header" className="text-headline text-plum-deep">
        {words.start.title}
      </Text>
      <Text className="text-body text-ink">{words.start.body}</Text>
      {waiting > 0 ? <Text className="text-label-lg text-plum">{words.start.waiting(waiting)}</Text> : null}
      <PrimaryButton label={words.start.begin} onPress={onStart} />
    </View>
  );
}

// A link to share, the person's code, and the field for someone else's.
type InviteCardProps = { code: string; sharing: boolean; onShare: () => void; onHaveCode: () => void };
function InviteCard({ code, sharing, onShare, onHaveCode }: InviteCardProps) {
  return (
    <View className="card gap-3">
      <Text accessibilityRole="header" className="text-section text-plum-deep">
        {words.invite.title}
      </Text>
      <Text className="text-body text-ink">{words.invite.body}</Text>
      <PrimaryButton label={words.invite.share} loading={sharing} onPress={onShare} />
      <View className="flex-row flex-wrap items-center justify-between gap-x-4">
        <Text selectable accessibilityLabel={words.a11y.code(code)} className="text-body-sm text-mauve">
          {words.invite.code(code)}
        </Text>
        <TextLink label={words.invite.haveCode} onPress={onHaveCode} />
      </View>
    </View>
  );
}

// One list of people in a white card with a hairline between them, or nothing when there is nobody: FRIENDS_SHOWN of them, then
// "Show all", so the view stays short.
function PeopleCard<T extends { userId: string }>({
  title,
  people,
  row,
  onLayout,
}: {
  title: string | null;
  people: T[];
  row: (person: T) => ReactElement;
  // Where the list begins in the view.
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const [all, setAll] = useState(false);
  if (people.length === 0) return null;
  const shown = all ? people : people.slice(0, FRIENDS_SHOWN);
  return (
    <View className="gap-3" onLayout={onLayout}>
      {title !== null ? (
        <Text accessibilityRole="header" className="text-section text-plum-deep">
          {title}
        </Text>
      ) : null}
      <View className="card px-4 py-1">
        {shown.map((person, index) => (
          <View key={person.userId}>
            {index > 0 ? <View className="divider" /> : null}
            {row(person)}
          </View>
        ))}
      </View>
      {shown.length < people.length ? (
        <View className="self-start">
          <TextLink label={words.people.showAll} onPress={() => setAll(true)} />
        </View>
      ) : null}
    </View>
  );
}

function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="min-h-11 justify-center">
        <Text className="text-label-md text-plum">{label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
});
