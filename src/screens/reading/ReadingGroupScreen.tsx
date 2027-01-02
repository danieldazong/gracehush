import { useAuth, useUser } from "@clerk/expo";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { GroupHeavySheet } from "@/components/groups/GroupHeavySheet";
import { GroupListingSheet } from "@/components/groups/GroupListingSheet";
import { GroupNameSheet } from "@/components/groups/GroupNameSheet";
import { GroupNotifySheet } from "@/components/groups/GroupNotifySheet";
import { GroupPostCard, type PostWriter } from "@/components/groups/GroupPostCard";
import { GroupReportSheet, type ReportTarget } from "@/components/groups/GroupReportSheet";
import { MemberAvatar } from "@/components/groups/MemberAvatar";
import { OwnWaitingCard, WaitingPostCard } from "@/components/groups/WaitingPostCard";
import { Icon } from "@/components/Icon";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrayerMenuSheet } from "@/components/prayers/PrayerMenuSheet";
import { PrimaryButton } from "@/components/PrimaryButton";
import { EarlierReadings } from "@/components/reading/EarlierReadings";
import { PlanProgress } from "@/components/reading/PlanProgress";
import { PlanReminderSheet } from "@/components/reading/PlanReminderSheet";
import { ReadingHeroCard } from "@/components/reading/ReadingHeroCard";
import { ReadingHeroFrame } from "@/components/reading/ReadingHeroFrame";
import { orderBanner } from "@/components/reading/ReadingPicture";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Skeleton } from "@/components/Skeleton";
import {
  GROUP_DISPLAY_NAME_MAX_LENGTH,
  GROUP_ENCOURAGEMENT_SHOWN_MS,
  GROUP_NAME_MAX_LENGTH,
  GROUP_POST_MAX_LENGTH,
  GROUP_WAITING_MS,
  GROUP_WAITING_SHOWN,
  PRIVACY_POLICY_URL,
} from "@/constants/app";
import { copy } from "@/constants/copy";
import { calendarPlanById } from "@/constants/readingPlans";
import { mayBeFriend, personBlocked } from "@/data/friendRepository";
import {
  answerPost,
  blockMember,
  changeGroup,
  deleteGroup,
  deletePost,
  deleteWaitingPost,
  leaveGroup,
  newInviteCode,
  readJoinRequests,
  refreshMyPicture,
  sendPost,
  setHeart,
  type GroupOutcome,
} from "@/data/groupRepository";
import { useAiPermission } from "@/hooks/useAiPermission";
import { useColors, useDark } from "@/hooks/useColors";
import {
  useDiscoverableOpen,
  useGroupSpace,
  useGroupThread,
  useMyGroups,
  useWaitingPosts,
} from "@/hooks/useReadingGroups";
import { listenToDay, usePlanFile, useReadingPlans } from "@/hooks/useReadingPlans";
import type { RootStackScreenProps } from "@/navigation/types";
import { AiPermissionSheet } from "@/screens/journal/AiPermissionSheet";
import { openLegalPage, openSystemShare } from "@/services/externalLinks";
import { leaveComment } from "@/services/leftAnswers";
import { allowPushNotifications } from "@/services/pushRegistration";
import { useGroupStore } from "@/store/groupStore";
import { type LeftPost, useLeftAnswerStore } from "@/store/leftAnswerStore";
import { useReadingStore } from "@/store/readingStore";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import type { GroupMember, GroupThreadPost, GroupWaitingPost, HelpKind } from "@/types";
import { formatCalendarDate, formatTime12 } from "@/utils/format";
import { inviteLink } from "@/utils/groupCode";
import { GROUP_MENU, type GroupMenuAction } from "@/utils/groupMenu";
import { dayOn, dayTitle, parseIsoDate } from "@/utils/planCalendar";
import { planAbout, planName, planReadLine } from "@/utils/planName";
import type { PrayerMenuItem } from "@/utils/prayerMenu";

const words = copy.groups;
const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  forward: { android: "chevron_right", ios: "chevron.right" },
  more: { android: "more_horiz", ios: "ellipsis" },
  send: { android: "arrow_upward", ios: "arrow.up" },
} satisfies Record<string, SymbolViewProps["name"]>;
// The air under the last line: above the composer, and at the foot of a page with none.
const COMPOSER_AIR = 24;
const BOTTOM_AIR = 36;

type Segment = "today" | "discussion";
// Whose menu is open: the group's or a post's. Kept while the sheet slides away, so its choice still knows.
type Menu =
  | { kind: "group" }
  | { kind: "post"; post: GroupThreadPost; writer: PostWriter }
  | { kind: "waiting"; post: GroupWaitingPost; writer: PostWriter };
// What a confirmation asks before it is done.
type Confirm =
  | { kind: "leave" }
  // "Stop this plan" (2026-12-31): the plan goes with its ticks, and the person leaves the group.
  | { kind: "stopPlan" }
  | { kind: "deleteGroup" }
  | { kind: "newCode" }
  | { kind: "deletePost"; post: GroupThreadPost; own: boolean }
  | { kind: "deleteWaiting"; post: GroupWaitingPost }
  | { kind: "approval"; on: boolean }
  // Prompt 55: `friend` when the block may end a friendship too, and the question says so.
  | { kind: "block"; userId: string; name: string; friend: boolean };
type NameEdit = "set-name" | "rename";
// What waits for the AI permission: a post, or a name (both are screened by Google's AI).
type Asking = { kind: "post" } | { kind: "name"; edit: NameEdit };
// A post, a name or (prompt 50) a description that carried a heavy moment: the private sheet's help line and the words, for
// "Keep it in my journal".
type Heavy = { helpKind: HelpKind; words: string; from: "post" | "name" | "listing" };

// What the group's own menu depends on.
type GroupMenuFacts = {
  me: string | null;
  leader: boolean;
  discoverable: boolean;
  approving: boolean;
  // Whether the person's plan with the group runs: only then is there a plan to stop.
  reads: boolean;
  // The daily reminder's time while it is on, null while it is off: its row says so.
  remindsAt: string | null;
  // How many people ask to join, for the leader: the Members row says so.
  asking: number;
};

// The rows of a menu (Decisions 11, 12, 14; utils/groupMenu.ts). The group's: Members first since 2026-12-31 (the lead: its page,
// in place of the third tab; the leader's row says how many ask to join), Invite, Sharing and notifications since prompt 48,
// Change my name in groups, Leave the group, since 2026-12-31 "Stop this plan" (the plan's own page had it, and the group's screen
// is that page now), and the leader's Rename, New invitation code, Hand over (it opens Members, where each member's menu hands
// the group over) and Delete the group. A post's: Report and Block on another's post, Delete on one's own, Remove for the leader.
// Prompt 50, while groups anyone can find are open: the leader's "Who can find this group", and every other member's "Report this
// group" (a leader reporting their own group would only take it out of Find). Since 2026-12-31 (the lead) "Remind me each day", while the
// person's plan runs: it stood on Today, and opens a sheet of its own. Prompt 50c: the leader's "Approve posts first" (or,
// while it is on, "Stop approving posts"), and Delete on one's own post that waits.
function menuItems(menu: Menu, facts: GroupMenuFacts): PrayerMenuItem<GroupMenuAction>[] {
  const { me, leader, discoverable, approving, reads, remindsAt, asking } = facts;
  switch (menu.kind) {
    case "group": {
      const members = asking > 0 ? { ...GROUP_MENU.members, label: words.group.membersAsking(asking) } : GROUP_MENU.members;
      const stop = reads ? [GROUP_MENU.stopPlan] : [];
      const at = remindsAt === null ? GROUP_MENU.reminder : { ...GROUP_MENU.reminder, label: words.group.remindAt(formatTime12(remindsAt)) };
      const reminder = reads ? [at] : [];
      return leader
        ? [
            members,
            GROUP_MENU.invite,
            ...(discoverable ? [GROUP_MENU.listing] : []),
            GROUP_MENU.sharing,
            ...reminder,
            GROUP_MENU.changeName,
            GROUP_MENU.leave,
            ...stop,
            GROUP_MENU.rename,
            approving ? GROUP_MENU.approvalOff : GROUP_MENU.approvalOn,
            GROUP_MENU.newCode,
            GROUP_MENU.handOver,
            GROUP_MENU.deleteGroup,
          ]
        : [
            members,
            GROUP_MENU.invite,
            GROUP_MENU.sharing,
            ...reminder,
            GROUP_MENU.changeName,
            ...(discoverable ? [GROUP_MENU.reportGroup] : []),
            GROUP_MENU.leave,
            ...stop,
          ];
    }
    case "post":
      if (menu.post.userId === me) return [GROUP_MENU.delete];
      return leader ? [GROUP_MENU.report, GROUP_MENU.block, GROUP_MENU.remove] : [GROUP_MENU.report, GROUP_MENU.block];
    case "waiting":
      return [GROUP_MENU.delete];
  }
}

function confirmed(confirm: Confirm, groupId: string): Promise<GroupOutcome<unknown>> {
  switch (confirm.kind) {
    case "leave":
      return leaveGroup(groupId, false);
    case "stopPlan":
      return leaveGroup(groupId, true);
    case "deleteGroup":
      return deleteGroup(groupId);
    case "newCode":
      return newInviteCode(groupId);
    case "deletePost":
      return deletePost(confirm.post.id);
    case "deleteWaiting":
      return deleteWaitingPost(groupId, confirm.post.id);
    case "approval":
      return changeGroup({ action: "set-approval", groupId, on: confirm.on });
    case "block":
      return blockMember(groupId, confirm.userId);
  }
}

const NO_MEMBERS: GroupMember[] = [];

// A reading group's own space (prompt 47, draft 08 without its tab bar): a row with the back chevron and the group's menu, the
// order's painting with the group's name and "{n} members · {plan}", then Today and Discussion (one thread a reading day, oldest
// first, with hearts, replies one level deep, the post menus and the composer). Everyone is on the group's day, from the group's
// start. Opening it makes the member's journey on the group's plan the plan opened last. The members and the posts are held in
// memory for the session only (data/groupRepository.ts); offline, what this session loaded still shows, and every action says it
// needs the internet. A heavy post or name is answered by the private sheet alone: no haptic, no sound, no event, no notice and
// no log line.
// 2026-12-31 (the lead): the group is its plan's page. A plan read with a group opens here, on Today, from every place that opened
// the plan's own page, and Today holds what that page held: where the plan stands, today's reading, the earlier readings, the
// reminder and what the plan is; "Stop this plan" is in the menu. Today is drawn from the phone's own copy (the group's name, plan
// and start, and the person's journey), so it is there at once and offline too, as the plan's page was; the Discussion and the
// menu wait for the server. The members are a page of their own (GroupMembers), the menu's first row; for the leader, while someone
// asks to join, the menu's button carries a dot and that row says how many.
// Prompt 48: the menu opens Sharing and notifications; Today shows the encouragement received in the last 24 hours; after a
// create or a join the notification question waits here; a tapped notification opens a section (and a reply's day), followed
// when it changes while the screen is open (one group is one screen).
// Prompt 50, while groups anyone can find are open: the leader's menu opens "Who can find this group" (the listing sheet), and
// every other member's "Report this group".
// Prompt 50c: the leader's menu turns on reading posts before the group does. The posts that wait stand at the top of their
// Discussion, whatever day they are about, each with Approve and Decline, and the Discussion's tab carries their number; a member's
// own that waits, or was not shared, stands at the end of its day, seen by nobody else; and while the switch is on every member but
// the leader is told so under the composer. GraceHush's own checks come first and nothing about them changes here: a heavy post
// still opens the private sheet alone, and the leader never learns of it.
export function ReadingGroupScreen({ navigation, route }: RootStackScreenProps<"ReadingGroup">) {
  const colors = useColors();
  const { groupId } = route.params;
  const { userId } = useAuth();
  const { user } = useUser();
  const me = userId ?? null;
  const { allowed, setAllowed } = useAiPermission();
  const insets = useSafeAreaInsets();
  const canSend = useOfflineStore(selectCanSend);
  const discoverableOpen = useDiscoverableOpen();
  const space = useGroupSpace(groupId);
  const reload = space.reload;
  const { journeys, today, setLead, retryFile } = useReadingPlans();
  const ready = space.state.kind === "ready" ? space.state : null;
  const group = ready?.group ?? null;
  const members = ready?.members ?? NO_MEMBERS;
  // The phone's own copy of the group (its name, plan and start), there before the server answers and offline too: the banner and
  // Today are drawn from it, as the plan's own page was drawn from the phone (2026-12-31).
  const kept = useMyGroups().get(groupId) ?? null;
  const shell = group ?? kept;
  const plan = shell === null ? null : calendarPlanById(shell.planId);
  const { state: fileState } = usePlanFile(plan?.id ?? null);
  const leader = group !== null && me !== null && group.leaderId === me;

  // Today first (2026-12-31, the lead): the group is its plan's page. A notification and a day's "Comment" name the Discussion.
  const [segment, setSegment] = useState<Segment>(route.params.section ?? "today");
  // The Discussion's day: null follows the group's day; an earlier one is chosen with the chevrons (or a tapped reply's).
  const [pickedDay, setPickedDay] = useState<number | null>(
    route.params.section === "discussion" ? (route.params.day ?? null) : null,
  );
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<GroupThreadPost | null>(null);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pulling, setPulling] = useState(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [heavy, setHeavy] = useState<Heavy | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [nameEdit, setNameEdit] = useState<NameEdit | null>(null);
  const [nameOpen, setNameOpen] = useState(false);
  const [listingOpen, setListingOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const remindsAt = useReadingStore((state) => (state.reminderOn ? state.reminderTime : null));
  // How many people ask to join, for the leader (prompt 50): the menu's button carries a dot and its Members row says so. Their
  // names are the Members page's.
  const [requestCount, setRequestCount] = useState(0);
  const askNotifications = useGroupStore((state) => state.askNotifications);
  // The notification question is a Modal, and iOS drops one asked for while the screen is still sliding in (a create or a
  // join replaces its screen with this one at the moment the question is raised): it waits until this screen has arrived.
  const [arrived, setArrived] = useState(false);
  useEffect(
    () =>
      navigation.addListener("transitionEnd", (event) => {
        if (!event.data.closing) setArrived(true);
      }),
    [navigation],
  );
  const hearting = useRef(new Set<string>());

  // A tapped notification (prompt 48) reaches a group already open with new params: its section, and a reply's day.
  const [followed, setFollowed] = useState(route.params);
  if (followed !== route.params) {
    setFollowed(route.params);
    if (route.params.section !== undefined) {
      setSegment(route.params.section);
      setPickedDay(route.params.section === "discussion" ? (route.params.day ?? null) : null);
      setReplyTo(null);
    }
  }

  // The times say "Today" and "Yesterday": now is read again whenever the screen comes to the front.
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(
    useCallback(() => {
      setNow(new Date());
    }, []),
  );

  // The group's day, the same for every member: counted from the group's start, its day 1 (2026-12-30). Before the start the
  // Discussion gathers on day 1's thread.
  const groupStart = shell?.startsOn ?? null;
  const calendar = useMemo(() => {
    if (groupStart === null || plan === null) return null;
    const state = dayOn(plan, parseIsoDate(groupStart), today);
    return state.kind === "day" ? { begun: true, current: state.day } : { begun: false, current: 1 };
  }, [groupStart, plan, today]);
  const currentDay = calendar?.current ?? null;
  // The Discussion's day: the group's, or the one asked for. A day's own page asks for its day ("Comment", 2026-12-30), also one
  // read ahead of the group: a comment stays with its reading, and the others find it when they come to it.
  const shownDay =
    currentDay === null || plan === null ? null : pickedDay === null ? currentDay : Math.min(pickedDay, plan.totalDays);
  const thread = useGroupThread(groupId, shownDay, segment === "discussion" && ready !== null);
  // A comment of this day that was not shared, whose answer came after its writer had left this page (services/leftAnswers.ts): once
  // the page is in front, its words are back in the box with the line that says why. Until then the day's own page says it, and a
  // heavy moment's sheet over this one may still take them to the journal.
  const inFront = useIsFocused();
  const left = useLeftAnswerStore(
    (state) => state.posts.find((post) => post.groupId === groupId && post.day === shownDay) ?? null,
  );
  const [taken, setTaken] = useState<LeftPost | null>(null);
  if (inFront && left !== null && left !== taken && draft === "" && !sending) {
    setTaken(left);
    setDraft(left.words);
    setReplyTo(left.replyTo);
    setNotice(left.line);
  }
  useEffect(() => {
    if (taken !== null) useLeftAnswerStore.getState().dropPost(taken);
  }, [taken]);
  // The posts that wait (prompt 50c): the leader's to answer, and one's own.
  const approving = group?.approvePosts ?? false;
  const waiting = useWaitingPosts(
    groupId,
    group === null ? null : `${group.leaderId}:${group.approvePosts}`,
    segment === "discussion",
  );
  const [allWaiting, setAllWaiting] = useState(false);
  const [answeringPost, setAnsweringPost] = useState<{ id: string; approve: boolean } | null>(null);
  const stillWaits = (post: GroupWaitingPost) =>
    post.declinedAt === null && now.getTime() - Date.parse(post.createdAt) < GROUP_WAITING_MS;
  const forLeader = leader ? waiting.posts.filter(stillWaits) : [];

  // The member's journey on the group's plan: the one that runs, else the finished one.
  const groupJourney = useMemo(() => {
    const mine = journeys.filter((view) => view.journey.groupId === groupId);
    return mine.find((view) => !view.finished) ?? mine[0] ?? null;
  }, [journeys, groupId]);
  const runningJourneyId = groupJourney !== null && !groupJourney.finished ? groupJourney.journey.id : null;
  useEffect(() => {
    if (runningJourneyId !== null) setLead(runningJourneyId);
  }, [runningJourneyId, setLead]);

  // The person's own picture in the group is read again from their account when it is not the one they have now (Decision 6),
  // once each time the group opens.
  const pictureChecked = useRef(false);
  const myRow = members.find((member) => member.userId === me) ?? null;
  const accountPicture = user?.hasImage ? user.imageUrl : null;
  const userKnown = user !== undefined && user !== null;
  useEffect(() => {
    if (pictureChecked.current || myRow === null || !userKnown) return;
    pictureChecked.current = true;
    if (myRow.pictureUrl !== accountPicture) void refreshMyPicture().then(reload);
  }, [myRow, userKnown, accountPicture, reload]);

  const byId = useMemo(() => new Map(members.map((member) => [member.userId, member])), [members]);
  const writerOf = useCallback(
    (writerId: string): PostWriter => {
      const member = byId.get(writerId);
      return member === undefined
        ? { name: words.group.former, pictureUrl: null, former: false }
        : { name: member.displayName, pictureUrl: member.pictureUrl, former: member.leftAt !== null };
    },
    [byId],
  );

  function titleOf(day: number): string {
    const planDay = fileState.status === "ready" ? fileState.file.days[day - 1] : undefined;
    if (planDay !== undefined) return dayTitle(planDay);
    return copy.reading.numbers.dayOf(day, plan?.totalDays ?? day);
  }

  // The day a post that waits is about: "Day 12: Genesis 24" (its number alone until the plan's file is there).
  function dayLine(day: number): string {
    return fileState.status === "ready" ? words.group.dayReading(day, titleOf(day)) : titleOf(day);
  }

  // Whom a reply that waits answers: null for a post of its own, or when that post cannot be read.
  const repliedTo = (post: GroupWaitingPost) => (post.parentUserId === null ? null : writerOf(post.parentUserId).name);

  function changeDay(day: number) {
    if (currentDay === null) return;
    setPickedDay(day >= currentDay ? null : Math.max(1, day));
    setReplyTo(null);
  }

  // The leader's requests, while groups anyone can find are open: counted each time the group comes to the front (back from
  // Members too, where they are answered) and on pull, for the dot on the menu and the number in its Members row.
  const countsRequests = leader && discoverableOpen;
  useFocusEffect(
    useCallback(() => {
      if (!countsRequests) return undefined;
      let live = true;
      void readJoinRequests(groupId).then((outcome) => {
        if (live && outcome.kind === "ok") setRequestCount(outcome.data.length);
      });
      return () => {
        live = false;
      };
    }, [countsRequests, groupId]),
  );
  const askingToJoin = countsRequests ? requestCount : 0;

  async function countRequestsNow() {
    const outcome = await readJoinRequests(groupId);
    if (outcome.kind === "ok") setRequestCount(outcome.data.length);
  }

  async function pull() {
    setPulling(true);
    await Promise.all([
      reload(),
      segment === "discussion" && ready !== null ? thread.refresh() : Promise.resolve(),
      waiting.refresh(),
      countsRequests ? countRequestsNow() : Promise.resolve(),
    ]);
    setPulling(false);
  }

  // The leader's yes or no to a post that waits (prompt 50c), one at a time. Approved, it joins its day as the newest. One that is not
  // waiting any more (its writer deleted it or left, or it was answered on another phone) leaves the list, with the line that says so.
  async function answerWaiting(post: GroupWaitingPost, approve: boolean) {
    if (answeringPost !== null) return;
    setAnsweringPost({ id: post.id, approve });
    setNotice(null);
    const outcome = await answerPost(groupId, post.id, approve);
    setAnsweringPost(null);
    if (outcome.kind === "ok") {
      waiting.update((posts) => posts.filter((item) => item.id !== post.id));
      if (approve && post.day === shownDay) void thread.refresh();
      return;
    }
    if (outcome.kind === "error" && outcome.code === "NOT_FOUND") {
      setNotice(words.approval.gone);
      void waiting.refresh();
      void thread.refresh();
      void reload();
      return;
    }
    setNotice(outcome.kind === "error" ? outcome.message : words.post.actionFailed);
  }

  // A post that was not shared, into a private New Entry (prompt 50c). It stays here until its writer deletes it.
  function keepWaitingInJournal(post: GroupWaitingPost) {
    navigation.navigate("NewEntry", { mode: "write", origin: "today", words: post.body, returnTo: "back" });
  }

  // Send: the AI permission first (Decision 10), then the server screens the words before anything else (Decision 8).
  async function send(permitted = allowed) {
    const body = draft.trim();
    if (body.length === 0 || sending || shownDay === null) return;
    if (!permitted) {
      setAsking({ kind: "post" });
      return;
    }
    setSending(true);
    setNotice(null);
    const outcome = await sendPost(groupId, shownDay, body, replyTo?.id ?? null);
    setSending(false);
    // The person went back while it was being checked (2026-12-30): a comment that was not shared follows them.
    if (outcome.kind !== "ok" && outcome.kind !== "waiting" && !navigation.isFocused()) {
      setDraft("");
      setReplyTo(null);
      const line = outcome.kind === "heavy" ? null : outcome.kind === "refused" ? words.post.refused : outcome.message;
      const helpKind = outcome.kind === "heavy" ? outcome.helpKind : null;
      leaveComment(me, { groupId, day: shownDay, words: body, replyTo, line }, helpKind);
      return;
    }
    if (outcome.kind === "ok") {
      const sent = outcome.data;
      thread.update((posts) => [...posts.filter((post) => post.id !== sent.id), sent]);
      setDraft("");
      setReplyTo(null);
    } else if (outcome.kind === "waiting") {
      // It waits for the leader (prompt 50c), at the end of its day. A switch turned on meanwhile is read with the group again.
      const { post } = outcome;
      waiting.update((posts) => [...posts.filter((item) => item.id !== post.id), post]);
      setDraft("");
      setReplyTo(null);
      if (!approving) void reload();
    } else if (outcome.kind === "heavy") {
      // The private sheet, and nothing else: no haptic, no sound, no event, no notice, no log line. The words stay.
      setHeavy({ helpKind: outcome.helpKind, words: body, from: "post" });
    } else if (outcome.kind === "refused") {
      setNotice(words.post.refused);
    } else {
      setNotice(outcome.message);
      if (outcome.code === "NOT_MEMBER" || outcome.code === "NOT_FOUND") void reload();
    }
  }

  // "Keep it in my journal": the words move into a private New Entry, whose own path screens them again. The sheet calls this
  // once it has gone (iOS presents one thing at a time).
  function keepInJournal() {
    if (heavy === null) return;
    const kept = heavy.words;
    const fromPost = heavy.from === "post";
    setHeavy(null);
    navigation.navigate("NewEntry", { mode: "write", origin: "today", words: kept, returnTo: "back" });
    if (fromPost) {
      setDraft("");
      setReplyTo(null);
    }
  }

  async function toggleHeart(post: GroupThreadPost) {
    if (hearting.current.has(post.id)) return;
    hearting.current.add(post.id);
    const on = !post.hearted;
    const flip = (hearted: boolean) => (posts: GroupThreadPost[]) =>
      posts.map((item) =>
        item.id === post.id ? { ...item, hearted, hearts: Math.max(0, item.hearts + (hearted ? 1 : -1)) } : item,
      );
    thread.update(flip(on));
    const ok = await setHeart(post.id, on);
    hearting.current.delete(post.id);
    if (!ok) {
      thread.update(flip(!on));
      setNotice(canSend ? words.post.actionFailed : words.post.actionOffline);
    }
  }

  function startReply(post: GroupThreadPost) {
    setReplyTo(post);
  }

  function openMenu(next: Menu) {
    setMenu(next);
    setMenuOpen(true);
  }

  function ask(next: Confirm) {
    setConfirm(next);
    setConfirmOpen(true);
  }

  function askBlock(personId: string, name: string) {
    ask({ kind: "block", userId: personId, name, friend: mayBeFriend(personId) });
  }

  function openReport(target: ReportTarget) {
    setReportTarget(target);
    setReportOpen(true);
  }

  // A reported post leaves the reporter's thread at once, with its replies.
  function reported(target: ReportTarget) {
    if ("postId" in target) {
      thread.update((posts) => posts.filter((post) => post.id !== target.postId && post.parentId !== target.postId));
    }
  }

  // A name is screened too (Decision 6): the AI permission first.
  function editName(edit: NameEdit) {
    if (!allowed) {
      setAsking({ kind: "name", edit });
      return;
    }
    setNameEdit(edit);
    setNameOpen(true);
  }

  // A menu's choice, once the menu has gone (PrayerMenuSheet waits for it).
  function pick(action: GroupMenuAction) {
    if (menu === null || group === null) return;
    switch (action) {
      case "members":
      // "Hand over" opens Members too: each member's menu there hands the group over.
      case "handOver":
        navigation.navigate("GroupMembers", { groupId });
        return;
      case "invite":
        void openSystemShare(words.group.inviteMessage(inviteLink(group.inviteCode), group.inviteCode));
        return;
      case "sharing":
        navigation.navigate("GroupSharing", { groupId });
        return;
      case "reminder":
        setReminderOpen(true);
        return;
      case "changeName":
        editName("set-name");
        return;
      case "rename":
        editName("rename");
        return;
      case "leave":
        ask({ kind: "leave" });
        return;
      case "stopPlan":
        ask({ kind: "stopPlan" });
        return;
      case "newCode":
        ask({ kind: "newCode" });
        return;
      case "deleteGroup":
        ask({ kind: "deleteGroup" });
        return;
      case "report":
        if (menu.kind === "post") openReport({ groupId, postId: menu.post.id });
        return;
      case "block":
        if (menu.kind === "post") askBlock(menu.post.userId, menu.writer.name);
        return;
      case "delete":
        if (menu.kind === "post") ask({ kind: "deletePost", post: menu.post, own: true });
        else if (menu.kind === "waiting") ask({ kind: "deleteWaiting", post: menu.post });
        return;
      case "remove":
        if (menu.kind === "post") ask({ kind: "deletePost", post: menu.post, own: false });
        return;
      case "listing":
        setListingOpen(true);
        return;
      case "reportGroup":
        openReport({ groupId, about: "group" });
        return;
      case "approvalOn":
      case "approvalOff":
        ask({ kind: "approval", on: action === "approvalOn" });
        return;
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
      // One's own post that waited is not there any more: the leader answered it meanwhile (prompt 50c).
      if (asked.kind === "deleteWaiting" && outcome.kind === "error" && outcome.code === "NOT_FOUND") {
        void waiting.refresh();
        void thread.refresh();
        setNotice(words.approval.gone);
        return;
      }
      // No longer in the group: the group reads again (a leave answers ok either way).
      if (outcome.kind === "error" && (outcome.code === "NOT_MEMBER" || outcome.code === "NOT_FOUND")) void reload();
      setNotice(outcome.kind === "error" ? outcome.message : words.post.actionFailed);
      return;
    }
    switch (asked.kind) {
      case "leave":
      case "stopPlan":
      case "deleteGroup":
        navigation.goBack();
        return;
      case "deletePost":
        thread.update((posts) => posts.filter((post) => post.id !== asked.post.id && post.parentId !== asked.post.id));
        return;
      case "deleteWaiting":
        waiting.update((posts) => posts.filter((post) => post.id !== asked.post.id));
        return;
      case "block":
        personBlocked(asked.userId);
        void reload();
        void thread.refresh();
        void waiting.refresh();
        return;
      default:
        void reload();
    }
  }

  const groupName = group?.name ?? "";
  const confirmWords = (() => {
    const cancel = words.group.cancel;
    switch (confirm?.kind) {
      case "leave":
        return {
          title: words.confirm.leaveTitle(groupName),
          body: leader ? `${words.confirm.leaveBody} ${words.confirm.leaveLeaderBody}` : words.confirm.leaveBody,
          label: words.confirm.leave,
          cancel,
          destructive: false,
        };
      case "deleteGroup":
        return {
          title: words.confirm.deleteTitle(groupName),
          body: words.confirm.deleteBody,
          label: words.confirm.delete,
          cancel,
          destructive: true,
        };
      case "newCode":
        return { title: words.confirm.newCodeTitle, body: "", label: words.confirm.newCode, cancel, destructive: false };
      case "stopPlan": {
        // The plan's own page asked the same (ReadingPlanScreen), with what a leader's leaving means for the group.
        const leaving = copy.reading.plan.stopGroupBody(groupName);
        return {
          title: copy.reading.plan.stopTitle(plan === null ? groupName : planName(plan)),
          body: leader ? `${leaving} ${words.confirm.leaveLeaderBody}` : leaving,
          label: copy.reading.plan.stopConfirm,
          cancel: copy.reading.plan.keepReading,
          destructive: true,
        };
      }
      case "deletePost":
        return {
          title: confirm.own ? words.confirm.deletePostTitle : words.confirm.removePostTitle,
          body: "",
          label: confirm.own ? words.confirm.deletePost : words.confirm.remove,
          cancel: words.confirm.keep,
          destructive: true,
        };
      case "deleteWaiting":
        return {
          title: words.confirm.deletePostTitle,
          body: "",
          label: words.confirm.deletePost,
          cancel: words.confirm.keep,
          destructive: true,
        };
      case "approval":
        return confirm.on
          ? {
              title: words.approval.onTitle,
              body: words.approval.onBody,
              label: words.approval.on,
              cancel: words.approval.notNow,
              destructive: false,
            }
          : {
              title: words.approval.offTitle,
              body: words.approval.offBody,
              label: words.approval.off,
              cancel: words.approval.keepOn,
              destructive: false,
            };
      case "block":
        return {
          title: words.block.title(confirm.name),
          body: confirm.friend ? copy.friends.confirm.blockBody : words.block.body,
          label: words.block.confirm,
          cancel,
          destructive: false,
        };
      default:
        return { title: "", body: "", label: "", cancel, destructive: false };
    }
  })();

  const noticeView = notice !== null ? <NoticeBanner message={notice} onDismiss={() => setNotice(null)} /> : null;

  let body;
  if (space.state.kind === "gone") {
    // The person is no longer in the group, or the group was deleted.
    body = (
      <View className="items-center gap-4 pt-10">
        <Text accessibilityLiveRegion="polite" className="text-center text-body text-ink">
          {space.state.message}
        </Text>
        <PrimaryButton label={copy.reading.a11y.back} tone="ghost" onPress={() => navigation.goBack()} />
      </View>
    );
  } else if (shell === null || calendar === null || shownDay === null || currentDay === null) {
    // Nothing of the group is on this phone (or it names a plan this app does not know): its page waits for the server, and says
    // so when the server cannot be had.
    body =
      space.state.kind === "loading" ? (
        <View className="gap-4" accessible accessibilityLabel={copy.bible.a11y.loading}>
          <Skeleton height={180} radius={24} />
          <Skeleton height={44} radius={22} />
          <Skeleton height={96} radius={16} />
        </View>
      ) : (
        <View className="items-center gap-4 pt-10">
          <Text accessibilityLiveRegion="polite" className="text-center text-body text-ink">
            {space.state.kind === "offline" ? words.group.offline : words.group.failed}
          </Text>
          <PrimaryButton label={copy.reading.state.tryAgain} tone="ghost" onPress={() => void reload()} />
        </View>
      );
  } else {
    const current = members.filter((member) => member.leftAt === null);
    const currentIds = new Set(current.map((member) => member.userId));
    // The encouragement received in the last 24 hours from current members (prompt 48).
    const cheers = (ready?.received ?? []).filter(
      (item) => now.getTime() - Date.parse(item.sentAt) < GROUP_ENCOURAGEMENT_SHOWN_MS && currentIds.has(item.userId),
    );
    const cheerViews = cheers.map((item) => {
      const from = byId.get(item.userId);
      const line = words.encourage.from(from?.displayName ?? "", words.encourage.lines[item.line]);
      return (
        <View key={`${item.userId}:${item.sentAt}`} className="card card--blush flex-row items-center gap-3">
          <MemberAvatar name={from?.displayName ?? ""} pictureUrl={from?.pictureUrl ?? null} size={32} />
          <Text className="flex-1 text-body text-ink">{line}</Text>
        </View>
      );
    });
    // "3 members · Traditional order · 1 year": the plan alone until the server has said who is in the group.
    const planTitle = plan === null ? null : planName(plan);
    const count = ready === null ? null : words.group.memberCount(current.length);
    const heading = count === null ? planTitle : planTitle === null ? count : words.group.heading(count, planTitle);
    const begins = words.group.begins(formatCalendarDate(shell.startsOn));
    const posts = thread.posts;
    const roots = (posts ?? []).filter((post) => post.parentId === null);
    // One's own posts of the shown day that wait or were not shared. A leader's own from before they led stands in their list.
    const ownWaiting = waiting.posts.filter(
      (post) => post.userId === me && post.day === shownDay && !(leader && stillWaits(post)),
    );

    let pane;
    if (segment === "today") {
      // The plan's own page, for a plan read with a group (2026-12-31): where the plan stands, then "Readings" (today first, as
      // its card, then the encouragement received, then the earlier readings), the reminder and what the plan is. All of it from
      // the phone.
      const reading = groupJourney !== null && !groupJourney.finished ? groupJourney : null;
      const dayOf =
        reading !== null && reading.today.kind === "day"
          ? copy.reading.numbers.dayOf(reading.today.day, reading.plan.totalDays)
          : null;
      const read = reading === null ? null : planReadLine(reading);
      pane = (
        <View className="gap-6">
          {reading !== null && (dayOf !== null || read !== null) ? (
            <View className="gap-2">
              {dayOf !== null ? <Text className="text-body-sm text-mauve">{dayOf}</Text> : null}
              {read !== null ? <PlanProgress line={read} percent={reading.percent} /> : null}
            </View>
          ) : null}
          <View className="gap-3">
            {!calendar.begun ? (
              <Text className="text-body text-mauve">{begins}</Text>
            ) : reading !== null ? (
              <>
                <Text accessibilityRole="header" className="text-section text-plum-deep">
                  {copy.reading.plan.readings}
                </Text>
                <ReadingHeroCard
                  view={reading}
                  variant="plan"
                  onOpenDay={(day) => navigation.navigate("ReadingDay", { journeyId: reading.journey.id, day })}
                  onOpenPlan={() => undefined}
                  onRetry={() => retryFile(reading.plan.id)}
                  onListen={(day) => {
                    listenToDay(reading, day);
                    navigation.navigate("ReadingDay", { journeyId: reading.journey.id, day });
                  }}
                />
              </>
            ) : null}
            {cheerViews}
            {calendar.begun && reading !== null ? (
              <EarlierReadings
                view={reading}
                today={today}
                onOpenDay={(day) => navigation.navigate("ReadingDay", { journeyId: reading.journey.id, day })}
              />
            ) : null}
          </View>
          {plan !== null ? (
            <View className="gap-2">
              <Text accessibilityRole="header" className="text-section text-plum-deep">
                {copy.reading.plan.about}
              </Text>
              <Text className="text-body text-mauve">{planAbout(plan)}</Text>
            </View>
          ) : null}
        </View>
      );
    } else if (ready === null) {
      // The Discussion is the server's: awaited, or it could not be had (Today above is the phone's own).
      pane =
        space.state.kind === "loading" ? (
          <View className="gap-3" accessible accessibilityLabel={copy.bible.a11y.loading}>
            <Skeleton height={96} radius={16} />
            <Skeleton height={96} radius={16} />
          </View>
        ) : (
          <View className="items-center gap-4 pt-6">
            <Text accessibilityLiveRegion="polite" className="text-center text-body text-ink">
              {space.state.kind === "offline" ? words.group.threadOffline : words.group.failed}
            </Text>
            {canSend ? (
              <PrimaryButton label={copy.reading.state.tryAgain} tone="ghost" onPress={() => void reload()} />
            ) : null}
          </View>
        );
    } else {
      const isToday = calendar.begun && shownDay === currentDay;
      const title = titleOf(shownDay);
      const dayHeading = isToday ? words.group.todaysReading(title) : words.group.dayReading(shownDay, title);
      const opensDay = calendar.begun && groupJourney !== null;
      const headingText = (
        <Text className="text-label-lg text-plum-deep" numberOfLines={3}>
          {dayHeading}
        </Text>
      );
      const listed = allWaiting ? forLeader : forLeader.slice(0, GROUP_WAITING_SHOWN);
      pane = (
        <View className="gap-4">
          {listed.length > 0 ? (
            <View className="gap-2">
              <Text accessibilityRole="header" className="eyebrow">
                {words.approval.waitingForYou}
              </Text>
              <View className="card px-4 py-1">
                {listed.map((post, index) => {
                  const mine = answeringPost?.id === post.id ? (answeringPost.approve ? "approve" : "decline") : null;
                  return (
                    <View key={post.id}>
                      {index > 0 ? <View className="divider" /> : null}
                      <View className="py-3">
                        <WaitingPostCard
                          post={post}
                          writer={writerOf(post.userId)}
                          replyTo={repliedTo(post)}
                          now={now}
                          dayTitle={dayLine(post.day)}
                          answering={mine}
                          disabled={answeringPost !== null}
                          onAnswer={(approve) => void answerWaiting(post, approve)}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
              {listed.length < forLeader.length ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={words.approval.showAll}
                  onPress={() => setAllWaiting(true)}
                  style={({ pressed }) => [styles.start, pressed && styles.pressed]}
                >
                  <View className="min-h-11 justify-center">
                    <Text className="text-label-md text-plum">{words.approval.showAll}</Text>
                  </View>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {!calendar.begun ? (
            <Text className="text-body text-mauve">{begins}</Text>
          ) : (
            <View className="flex-row items-center">
              <DayChevron
                icon={icons.back}
                label={words.a11y.earlierDay}
                disabled={shownDay <= 1}
                onPress={() => changeDay(shownDay - 1)}
              />
              {opensDay ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={dayHeading}
                  accessibilityHint={copy.reading.a11y.dayHint}
                  onPress={() => navigation.navigate("ReadingDay", { journeyId: groupJourney.journey.id, day: shownDay })}
                  style={({ pressed }) => [styles.grow, pressed && styles.pressed]}
                >
                  <View className="min-h-11 justify-center px-1">{headingText}</View>
                </Pressable>
              ) : (
                <View className="min-h-11 flex-1 justify-center px-1">{headingText}</View>
              )}
              <DayChevron
                icon={icons.forward}
                label={words.a11y.laterDay}
                disabled={shownDay >= currentDay}
                onPress={() => changeDay(shownDay + 1)}
              />
            </View>
          )}
          {posts === null ? (
            thread.loading ? (
              <View className="gap-3" accessible accessibilityLabel={copy.bible.a11y.loading}>
                <Skeleton height={96} radius={16} />
                <Skeleton height={96} radius={16} />
              </View>
            ) : (
              <Text className="text-body text-mauve">{canSend ? words.group.threadFailed : words.group.threadOffline}</Text>
            )
          ) : roots.length === 0 ? (
            ownWaiting.length > 0 ? null : <Text className="text-body text-mauve">{words.group.empty}</Text>
          ) : (
            roots.map((post) => (
              <GroupPostCard
                key={post.id}
                post={post}
                replies={posts.filter((reply) => reply.parentId === post.id)}
                writerOf={writerOf}
                now={now}
                onHeart={(item) => void toggleHeart(item)}
                onReply={startReply}
                onMenu={(item, writer) => openMenu({ kind: "post", post: item, writer })}
              />
            ))
          )}
          {ownWaiting.map((post) => {
            const writer = writerOf(post.userId);
            return (
              <OwnWaitingCard
                key={post.id}
                post={post}
                writer={writer}
                replyTo={repliedTo(post)}
                now={now}
                state={post.declinedAt !== null ? "declined" : stillWaits(post) ? "waiting" : "unanswered"}
                onKeep={() => keepWaitingInJournal(post)}
                onMenu={() => openMenu({ kind: "waiting", post, writer })}
              />
            );
          })}
        </View>
      );
    }

    body = (
      <>
        <ReadingHeroFrame picture={plan === null ? "hero" : orderBanner(plan.arrangement)}>
          <Text accessibilityRole="header" className="text-headline text-white">
            {shell.name}
          </Text>
          {heading !== null ? <Text className="mt-1 text-body-sm text-white/80">{heading}</Text> : null}
        </ReadingHeroFrame>
        <SegmentedControl
          accessibilityLabel={words.a11y.sections}
          variant="plum"
          value={segment}
          onChange={setSegment}
          items={[
            { value: "today", label: words.group.today },
            {
              value: "discussion",
              label: words.group.discussion,
              ...(forLeader.length > 0
                ? { count: forLeader.length, accessibilityLabel: words.a11y.discussionWaiting(forLeader.length) }
                : {}),
            },
          ]}
        />
        {segment === "discussion" ? null : noticeView}
        {pane}
      </>
    );
  }

  const showComposer = segment === "discussion" && ready !== null && shownDay !== null;
  const menuCaption = menu === null ? null : menu.kind === "group" ? groupName : menu.writer.name;
  const nameInitial = nameEdit === "rename" ? groupName : (myRow?.displayName ?? "");

  // The composer stands on the safe area. With none, the page runs to the screen's edge, as a plan's own page does.
  return (
    <SafeAreaView edges={showComposer ? ["top", "bottom"] : ["top"]} style={[styles.screen, { backgroundColor: colors.linen }]}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        {/* Under the permission sheet nothing here can be reached by a screen reader until the person has answered. */}
        <View
          style={styles.flex}
          accessibilityElementsHidden={asking !== null}
          importantForAccessibility={asking !== null ? "no-hide-descendants" : "auto"}
        >
          <View className="border-b border-petal bg-linen">
            <View className="screen__content h-14 flex-row items-center justify-between">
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
              {group !== null ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={askingToJoin > 0 ? words.a11y.groupMenuAsking(askingToJoin) : words.a11y.groupMenu}
                  onPress={() => openMenu({ kind: "group" })}
                  style={({ pressed }) => pressed && styles.pressed}
                >
                  <View className="-mr-3 size-11 items-center justify-center">
                    <Icon name={icons.more} size={22} color={colors.ink} />
                    {/* Someone asks to join (the leader's alone): the dot Friends' bell carries, and the label says how many. */}
                    {askingToJoin > 0 ? (
                      <View className="absolute right-2.5 top-2.5 size-2.5 rounded-full border border-linen bg-rosewood" />
                    ) : null}
                  </View>
                </Pressable>
              ) : null}
            </View>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            scrollIndicatorInsets={{ bottom: showComposer ? 0 : insets.bottom }}
            contentContainerStyle={{ paddingBottom: showComposer ? COMPOSER_AIR : insets.bottom + BOTTOM_AIR }}
            refreshControl={
              space.state.kind !== "loading" && space.state.kind !== "gone" ? (
                <RefreshControl
                  refreshing={pulling}
                  onRefresh={() => void pull()}
                  tintColor={colors.plum}
                  colors={[colors.plum]}
                />
              ) : undefined
            }
          >
            <View className="screen__content gap-5 pt-4">{body}</View>
          </ScrollView>
          {showComposer ? (
            <>
              {notice !== null ? <View className="screen__content pb-2">{noticeView}</View> : null}
              <GroupComposer
                value={draft}
                onChange={setDraft}
                replyName={replyTo === null ? null : writerOf(replyTo.userId).name}
                onCancelReply={() => setReplyTo(null)}
                sending={sending}
                note={approving && !leader ? words.approval.composer : null}
                onSend={() => void send()}
              />
            </>
          ) : null}
        </View>
      </KeyboardAvoidingView>

      <PrayerMenuSheet
        visible={menuOpen}
        caption={menuCaption}
        items={
          menu === null
            ? []
            : menuItems(menu, {
                me,
                leader,
                discoverable: discoverableOpen,
                approving,
                reads: runningJourneyId !== null,
                remindsAt,
                asking: askingToJoin,
              })
        }
        onPick={pick}
        onClose={() => setMenuOpen(false)}
      />
      <PlanReminderSheet visible={reminderOpen} onClose={() => setReminderOpen(false)} />
      <GroupReportSheet
        visible={reportOpen}
        target={reportTarget}
        onReported={reported}
        onClose={() => setReportOpen(false)}
      />
      <ConfirmDialog
        visible={confirmOpen}
        title={confirmWords.title}
        body={confirmWords.body}
        confirmLabel={confirmWords.label}
        cancelLabel={confirmWords.cancel}
        tone={confirmWords.destructive ? "destructive" : "default"}
        loading={confirmBusy}
        onConfirm={() => void confirmNow()}
        onCancel={() => setConfirmOpen(false)}
      />
      <GroupNameSheet
        visible={nameOpen}
        title={nameEdit === "rename" ? words.group.rename : words.group.changeName}
        label={nameEdit === "rename" ? words.create.nameLabel : words.create.appearAs}
        initial={nameInitial}
        maxLength={nameEdit === "rename" ? GROUP_NAME_MAX_LENGTH : GROUP_DISPLAY_NAME_MAX_LENGTH}
        onSave={(name) =>
          nameEdit === "rename"
            ? changeGroup({ action: "rename", groupId, name })
            : changeGroup({ action: "set-name", displayName: name })
        }
        onSaved={() => void reload()}
        onHeavy={(helpKind, typed) => setHeavy({ helpKind, words: typed, from: "name" })}
        onClose={() => setNameOpen(false)}
      />
      <GroupListingSheet
        visible={listingOpen}
        groupId={groupId}
        onHeavy={(helpKind, typed) => setHeavy({ helpKind, words: typed, from: "listing" })}
        onClose={() => setListingOpen(false)}
      />
      <GroupHeavySheet helpKind={heavy?.helpKind ?? null} onKeep={keepInJournal} onClose={() => setHeavy(null)} />
      {/* After a create or a join on a phone that never answered (prompt 48, Decision 9), once the screen has arrived and
          nothing else is open: iOS presents one sheet at a time, and none while a screen slides in. */}
      <GroupNotifySheet
        visible={
          arrived &&
          askNotifications &&
          ready !== null &&
          asking === null &&
          heavy === null &&
          !menuOpen &&
          !reportOpen &&
          !confirmOpen &&
          !nameOpen &&
          !listingOpen
        }
        onAllow={() => void allowPushNotifications()}
        onNotNow={() => useGroupStore.getState().setAskNotifications(false)}
      />

      {/* Nothing is sent until this account has allowed Google's AI (Decision 10): a post or a name waits for Allow, and "Not
          now" keeps the words where they are. */}
      {asking !== null ? (
        <AiPermissionSheet
          onAllow={() => {
            const waiting = asking;
            setAsking(null);
            setAllowed(true);
            if (waiting.kind === "post") void send(true);
            else {
              setNameEdit(waiting.edit);
              setNameOpen(true);
            }
          }}
          onNotNow={() => setAsking(null)}
          onOpenPrivacy={() => void openLegalPage(PRIVACY_POLICY_URL)}
        />
      ) : null}
    </SafeAreaView>
  );
}

// One of the Discussion's two chevrons: an earlier day, or back towards the group's day (never past it).
function DayChevron({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: SymbolViewProps["name"];
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [disabled && styles.disabled, pressed && styles.pressed]}
    >
      <View className="size-11 items-center justify-center">
        <Icon name={icon} size={20} color={colors.plum} />
      </View>
    </Pressable>
  );
}

type GroupComposerProps = {
  value: string;
  onChange: (value: string) => void;
  // The name of the post a reply answers, or null for a new post.
  replyName: string | null;
  onCancelReply: () => void;
  sending: boolean;
  // A line under it: that the leader reads posts before the group does (prompt 50c).
  note: string | null;
  onSend: () => void;
};

// The Discussion's composer, pinned under the thread and riding on the keyboard as the Conversation's does: a white pill and
// one plum Send circle. While a reply is written it says whom it answers, with the way back to a new post.
function GroupComposer({ value, onChange, replyName, onCancelReply, sending, note, onSend }: GroupComposerProps) {
  const dark = useDark();
  const colors = useColors();
  const disabled = sending || value.trim().length === 0;
  const placeholder = replyName === null ? words.group.composer : words.group.replyComposer(replyName);
  return (
    <View className="gap-1 border-t border-petal bg-linen px-4 pb-2 pt-2.5">
      {replyName !== null ? (
        <View className="flex-row items-center justify-between gap-2">
          <Text numberOfLines={1} className="shrink text-body-sm text-mauve">
            {placeholder}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={words.group.cancelReply}
            onPress={onCancelReply}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="min-h-11 justify-center px-2">
              <Text className="text-label-md text-plum">{words.group.cancelReply}</Text>
            </View>
          </Pressable>
        </View>
      ) : null}
      <View className="flex-row items-end gap-2">
        <View className="min-h-12 flex-1 flex-row items-end rounded-hero border border-petal bg-card px-4">
          <TextInput
            accessibilityLabel={placeholder}
            className="flex-1 text-body text-ink"
            style={styles.input}
            value={value}
            onChangeText={onChange}
            multiline
            textAlignVertical="center"
            autoCapitalize="sentences"
            autoCorrect
            maxLength={GROUP_POST_MAX_LENGTH}
            placeholder={placeholder}
            placeholderTextColor={colors.mauve}
            keyboardAppearance={dark ? "dark" : "light"}
            underlineColorAndroid="transparent"
          />
        </View>
        <View className="h-12 justify-center">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={words.group.send}
            accessibilityState={{ disabled, busy: sending }}
            disabled={disabled}
            onPress={onSend}
            style={({ pressed }) => [disabled && !sending && styles.disabled, pressed && styles.pressed]}
          >
            <View className="size-11 items-center justify-center rounded-full bg-plum">
              {sending ? <ActivityIndicator color={colors.white} /> : <Icon name={icons.send} size={20} color={colors.white} />}
            </View>
          </Pressable>
        </View>
      </View>
      {note !== null ? <Text className="px-1 pt-1 text-body-sm text-mauve">{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  grow: { flex: 1 },
  // "Show all" keeps its own width under the posts that wait.
  start: { alignSelf: "flex-start" },
  input: { minHeight: 46, maxHeight: 120, paddingTop: 12, paddingBottom: 12 },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.5 },
});
