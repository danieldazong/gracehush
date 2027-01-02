import type { SymbolViewProps } from "expo-symbols";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { GroupHeavySheet } from "@/components/groups/GroupHeavySheet";
import { GroupReportSheet, type ReportTarget } from "@/components/groups/GroupReportSheet";
import { GroupRules } from "@/components/groups/GroupRules";
import { GroupTextField } from "@/components/groups/GroupTextField";
import { Icon } from "@/components/Icon";
import { InvitationCard } from "@/components/InvitationCard";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { orderPicture, ReadingPicture } from "@/components/reading/ReadingPicture";
import { Skeleton } from "@/components/Skeleton";
import { GROUP_DISPLAY_NAME_MAX_LENGTH, PRIVACY_POLICY_URL } from "@/constants/app";
import { copy } from "@/constants/copy";
import { calendarPlanById } from "@/constants/readingPlans";
import { askToJoin, joinGroup, joinGroupById, previewGroup, previewGroupById } from "@/data/groupRepository";
import { useAiPermission } from "@/hooks/useAiPermission";
import { useColors } from "@/hooks/useColors";
import { useDefaultGroupName, useDiscoverableOpen } from "@/hooks/useReadingGroups";
import { todayCalendar, useReadingPlans } from "@/hooks/useReadingPlans";
import type { RootStackScreenProps } from "@/navigation/types";
import { openLegalPage } from "@/services/externalLinks";
import { showHeavyAway } from "@/services/leftAnswers";
import { getSupabaseUserId } from "@/services/supabaseClient";
import type { HelpKind, ReadingGroupPreviewResponse } from "@/types";
import { readInviteCode } from "@/utils/groupCode";
import { planName } from "@/utils/planName";

import { AiPermissionSheet } from "../journal/AiPermissionSheet";
import { replaceWithGroup } from "./ReadingGroupCreateScreen";

const words = copy.groups.join;
const found = copy.groups.find;
const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  search: { android: "search", ios: "magnifyingglass" },
} satisfies Record<string, SymbolViewProps["name"]>;
const BOTTOM_AIR = 16;

type Preview =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ready"; group: ReadingGroupPreviewResponse }
  // The invitation cannot be used: its line, and whether trying again could change it (offline, a failure).
  | { kind: "closed"; message: string; retry: boolean };
// Where the preview came from: a link's code, a typed code, or a found group's page by its id (prompt 50).
type From = "link" | "typed" | "page";
// What a found group's page offers (prompt 50): the group itself to a member, a request already sent, a door closed, or a way
// in ("anyone": Join the group; "request": Ask to join). An invitation's preview always offers 47's Join the group.
type Door = "member" | "sent" | "notTaking" | "anyone" | "request" | "invitation";

// Join a group (prompt 47, Decision 4): from an invitation link (its code) or from "Join a group" on the Plans tab, where a field
// takes the code. The preview first (the group's name, its plan and its member count, nothing more), then what joining shares,
// the name the person will appear as (Decision 6), the group rules and "Join the group" (the AI permission first, Decision 10).
// A person already in the group lands in it. The server says why a join cannot be done (a code no longer valid, a full group,
// the person's own plan from another year or in another group, three plans through the whole Bible running), and the line shows here.
// Prompt 50, while groups anyone can find are open: "Find a group" under the code's button, a preview that adds "Led by
// {name}" and the description, and a found group's page (`groupId`, from Find): to a member "Open the group"; else "Join the
// group" (anyone can join) or "Ask to join" (request to join), each the AI permission first, or the line that says a request
// was sent or that the group is not taking new members; and "Report this group" under the rules. The page is kept nowhere.
// A link's invitation is a card over the screen the person was on (2026-12-30, InvitationCard), with the group shown as Find a
// group shows one, by its plan's picture; a typed code and a found group's page stay this screen.
export function ReadingGroupJoinScreen({ navigation, route }: RootStackScreenProps<"ReadingGroupJoin">) {
  const colors = useColors();
  const { setLead, journeys } = useReadingPlans();
  const { allowed, setAllowed } = useAiPermission();
  const defaultName = useDefaultGroupName();
  const discoverableOpen = useDiscoverableOpen();
  const insets = useSafeAreaInsets();
  const linked = route.params?.code ?? null;
  const carded = linked !== null;
  const centered = carded ? " text-center" : "";
  // A found group's page: by its id, never its code. Each page has its own screen (getId), so the id never changes under it.
  const pageId = linked === null ? (route.params?.groupId ?? null) : null;
  const linkedCode = linked === null ? null : readInviteCode(linked);
  const [code, setCode] = useState<string | null>(linkedCode);
  const [typed, setTyped] = useState("");
  // A link's malformed code is an invitation that is not valid.
  const [preview, setPreview] = useState<Preview>(
    pageId !== null
      ? { kind: "loading" }
      : linked === null
        ? { kind: "idle" }
        : linkedCode === null
          ? { kind: "closed", message: words.invalid, retry: false }
          : { kind: "loading" },
  );
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState<"join" | "ask" | null>(null);
  const [heavy, setHeavy] = useState<HelpKind | null>(null);
  // A found group's page after its answer: a request taken, or a door the server closed (Decision 7).
  const [answered, setAnswered] = useState<"sent" | "notTaking" | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const reportTarget = useMemo<ReportTarget | null>(
    () => (pageId === null ? null : { groupId: pageId, about: "group" }),
    [pageId],
  );
  const shownName = displayName ?? defaultName;

  // What a lookup answers. A link's refused or failed lookup shows its line in place of the preview; a typed code's shows above
  // the field, so another code can be typed. A found group's page shows "Open the group" to a member in place of landing.
  const settlePreview = useCallback(
    (outcome: Awaited<ReturnType<typeof previewGroup>>, from: From) => {
      if (outcome.kind === "ok") {
        // Already a member: the group itself (Decision 4), unless the person has left this screen meanwhile.
        if (outcome.data.groupId !== null && from !== "page") {
          if (navigation.isFocused()) replaceWithGroup(navigation, outcome.data.groupId);
          return;
        }
        setPreview({ kind: "ready", group: outcome.data });
        return;
      }
      const message = outcome.kind === "error" ? outcome.message : words.failed;
      if (from === "typed") {
        setPreview({ kind: "idle" });
        setNotice(message);
        return;
      }
      const retry = outcome.kind === "error" && (outcome.code === "NETWORK" || !KNOWN_REFUSALS.has(outcome.code));
      setPreview({ kind: "closed", message, retry });
    },
    [navigation],
  );

  function look(wanted: string, from: From) {
    setPreview({ kind: "loading" });
    setNotice(null);
    void (from === "page" ? previewGroupById(wanted) : previewGroup(wanted)).then((outcome) =>
      settlePreview(outcome, from),
    );
  }

  // A link's code, or a found group's id, is looked up at once. Each invitation link has its own screen (getId in
  // RootNavigator), so the code never changes under this one.
  useEffect(() => {
    if (linkedCode !== null) void previewGroup(linkedCode).then((outcome) => settlePreview(outcome, "link"));
  }, [linkedCode, settlePreview]);
  useEffect(() => {
    if (pageId !== null) void previewGroupById(pageId).then((outcome) => settlePreview(outcome, "page"));
  }, [pageId, settlePreview]);

  function find() {
    const wanted = readInviteCode(typed);
    if (wanted === null) {
      setNotice(words.invalid);
      return;
    }
    setCode(wanted);
    look(wanted, "typed");
  }

  // A heavy name: its private sheet here, or over the screen the person went on to while it was being checked (2026-12-30).
  function heavyName(account: string | null, helpKind: HelpKind) {
    if (navigation.isFocused()) setHeavy(helpKind);
    else showHeavyAway(account, { helpKind, line: copy.groups.heavy.line, words: shownName.trim(), post: null });
  }

  // `permitted` is true right after "Allow": until the screen draws again, `allowed` still holds the answer from before the tap.
  async function join(permitted = allowed) {
    if ((code === null && pageId === null) || preview.kind !== "ready" || joining || shownName.trim() === "") return;
    if (!permitted) {
      setAsking("join");
      return;
    }
    setJoining(true);
    setNotice(null);
    const account = getSupabaseUserId();
    const outcome =
      pageId !== null
        ? await joinGroupById(pageId, shownName.trim(), todayCalendar())
        : await joinGroup(code ?? "", shownName.trim(), todayCalendar());
    setJoining(false);
    if (outcome.kind === "heavy") {
      heavyName(account, outcome.helpKind);
      return;
    }
    if (outcome.kind === "refused") {
      setNotice(copy.groups.create.refusedName);
      return;
    }
    if (outcome.kind === "error") {
      if (pageId !== null && outcome.code === "NOT_TAKING_MEMBERS") setAnswered("notTaking");
      else setNotice(outcome.message);
      return;
    }
    setLead(outcome.data.journey.id);
    replaceWithGroup(navigation, outcome.data.groupId);
  }

  // "Ask to join" (Decision 7): the name is screened as a name is; a taken request says so here, and a person already in the
  // group lands in it.
  async function ask(permitted = allowed) {
    if (pageId === null || preview.kind !== "ready" || joining || shownName.trim() === "") return;
    if (!permitted) {
      setAsking("ask");
      return;
    }
    setJoining(true);
    setNotice(null);
    const account = getSupabaseUserId();
    const outcome = await askToJoin(pageId, shownName.trim());
    setJoining(false);
    if (outcome.kind === "heavy") {
      heavyName(account, outcome.helpKind);
      return;
    }
    if (outcome.kind === "refused") {
      setNotice(copy.groups.create.refusedName);
      return;
    }
    if (outcome.kind === "error") {
      if (outcome.code === "NOT_TAKING_MEMBERS") setAnswered("notTaking");
      else setNotice(outcome.message);
      return;
    }
    if ("groupId" in outcome.data) replaceWithGroup(navigation, outcome.data.groupId);
    else setAnswered("sent");
  }

  function allow() {
    const waiting = asking;
    setAllowed(true);
    setAsking(null);
    if (waiting === "ask") void ask(true);
    else void join(true);
  }

  // "Keep it in my journal": the name typed moves into a private entry, whose own path screens it again.
  function keep() {
    setHeavy(null);
    navigation.navigate("NewEntry", { mode: "write", origin: "today", words: shownName.trim(), returnTo: "back" });
  }

  let body;
  if (preview.kind === "idle") {
    body = (
      <View className="gap-4">
        <Text accessibilityRole="header" className="text-headline text-plum-deep">
          {words.enterTitle}
        </Text>
        <GroupTextField label={words.codeLabel} value={typed} onChange={setTyped} maxLength={16} code />
      </View>
    );
  } else if (preview.kind === "loading") {
    body = (
      <View className="card gap-3" accessible accessibilityLabel={copy.bible.a11y.loading}>
        <Skeleton height={24} width="60%" radius={6} />
        <Skeleton height={16} width="80%" radius={6} />
      </View>
    );
  } else if (preview.kind === "closed") {
    body = (
      <View className="gap-4">
        <Text accessibilityLiveRegion="polite" className="text-body text-ink">
          {preview.message}
        </Text>
        {preview.retry && (pageId !== null || code !== null) ? (
          <PrimaryButton
            label={copy.reading.state.tryAgain}
            tone="ghost"
            onPress={() => (pageId !== null ? look(pageId, "page") : look(code ?? "", "link"))}
          />
        ) : null}
      </View>
    );
  } else {
    const group = preview.group;
    const plan = calendarPlanById(group.planId);
    const withListing = pageId !== null || discoverableOpen;
    const door = doorOf(group, pageId !== null, answered);
    // The person reads this group's plan on their own: joining keeps the plan and moves it to the group's days (2026-12-30).
    const ownPlan = journeys.some((view) => !view.finished && view.journey.groupId === null && view.plan.id === group.planId);
    body = (
      <View className="gap-5">
        <View className={carded ? "card items-center gap-1" : "card gap-1"}>
          {carded ? (
            <View className="pb-2">
              <ReadingPicture picture={plan === null ? "hero" : orderPicture(plan.arrangement)} height={64} shape="square" />
            </View>
          ) : null}
          <Text accessibilityRole="header" className={`text-headline text-plum-deep${centered}`}>
            {group.name}
          </Text>
          <Text className={`text-body-sm text-mauve${centered}`}>
            {copy.groups.group.heading(copy.groups.group.memberCount(group.members), plan === null ? "" : planName(plan))}
          </Text>
          {withListing && group.leaderName !== null ? (
            <Text className={`text-body-sm text-mauve${centered}`}>{found.ledBy(group.leaderName)}</Text>
          ) : null}
          {withListing && group.description !== null ? (
            <Text className={`pt-2 text-body text-ink${centered}`}>{group.description}</Text>
          ) : null}
        </View>
        {door === "sent" || door === "notTaking" ? (
          <Text accessibilityLiveRegion="polite" className="text-body text-ink">
            {door === "sent" ? found.sent : found.notTaking}
          </Text>
        ) : door === "member" ? null : (
          <>
            <Text className="text-body text-ink">{words.sharing}</Text>
            {ownPlan ? <Text className="text-body text-ink">{words.ownPlan}</Text> : null}
            <GroupTextField
              label={copy.groups.create.appearAs}
              value={shownName}
              onChange={setDisplayName}
              maxLength={GROUP_DISPLAY_NAME_MAX_LENGTH}
            />
          </>
        )}
      </View>
    );
  }

  // "Report this group" (Decision 11), under the rules of a discoverable group's page: the group's id is known there alone.
  const reportable =
    pageId !== null && discoverableOpen && preview.kind === "ready" && preview.group.joinRule !== "invite";
  const reportLink = reportable ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={found.reportGroup}
      onPress={() => setReportOpen(true)}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="min-h-11 items-center justify-center px-3">
        <Text className="text-label-md text-mauve">{found.reportGroup}</Text>
      </View>
    </Pressable>
  ) : null;

  let footer = null;
  if (preview.kind === "idle") {
    footer = (
      <>
        <PrimaryButton label={words.find} disabled={typed.trim() === ""} onPress={find} />
        {discoverableOpen ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={found.title}
            onPress={() => navigation.navigate("ReadingGroupFind")}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="list-row justify-center">
              <Icon name={icons.search} size={18} color={colors.plum} />
              <Text className="text-label-lg text-plum">{found.title}</Text>
            </View>
          </Pressable>
        ) : null}
      </>
    );
  } else if (preview.kind === "ready") {
    const group = preview.group;
    const door = doorOf(group, pageId !== null, answered);
    if (door === "member") {
      footer = (
        <PrimaryButton
          label={found.openGroup}
          onPress={() => (group.groupId === null ? undefined : replaceWithGroup(navigation, group.groupId))}
        />
      );
    } else if (door === "sent" || door === "notTaking") {
      footer = reportLink;
    } else {
      footer = (
        <>
          <GroupRules />
          {reportLink}
          <PrimaryButton
            label={door === "request" ? found.ask : words.joinGroup}
            disabled={shownName.trim() === ""}
            loading={joining}
            onPress={() => void (door === "request" ? ask() : join())}
          />
        </>
      );
    }
  }

  const noticed = notice !== null ? <NoticeBanner icon="info" message={notice} onDismiss={() => setNotice(null)} /> : null;
  // What the screen opens over itself: the private sheet after a heavy name, a report, and the AI permission before a name is sent.
  const over = (
    <>
      <GroupHeavySheet helpKind={heavy} onKeep={keep} onClose={() => setHeavy(null)} />
      <GroupReportSheet
        visible={reportOpen}
        target={reportTarget}
        onReported={() => undefined}
        onClose={() => setReportOpen(false)}
      />
      {asking !== null ? (
        <AiPermissionSheet
          onAllow={allow}
          onNotNow={() => setAsking(null)}
          onOpenPrivacy={() => void openLegalPage(PRIVACY_POLICY_URL)}
        />
      ) : null}
    </>
  );

  if (carded) {
    return (
      <InvitationCard title={words.title} onClose={() => navigation.goBack()} footer={footer} over={over}>
        {noticed}
        {body}
      </InvitationCard>
    );
  }

  return (
    <SafeAreaView edges={["top"]} style={[styles.screen, { backgroundColor: colors.linen }]}>
      <View className="min-h-14 flex-row items-center gap-1 border-b border-petal px-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.reading.a11y.back}
          onPress={() => navigation.goBack()}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="size-11 items-center justify-center">
            <Icon name={icons.back} size={22} color={colors.ink} />
          </View>
        </Pressable>
        <Text accessibilityRole="header" numberOfLines={1} className="shrink text-section text-plum-deep">
          {words.title}
        </Text>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View className="screen__content gap-5 pt-5">
          {noticed}
          {body}
        </View>
      </ScrollView>
      {footer !== null ? (
        <View
          className="screen__content gap-2 border-t border-petal bg-linen pt-3"
          style={{ paddingBottom: insets.bottom + BOTTOM_AIR }}
        >
          {footer}
        </View>
      ) : null}
      {over}
    </SafeAreaView>
  );
}

// What a preview offers. An invitation (a link or a typed code) always offers 47's join: a request or a decline does not stand
// before it. A found group's page offers what its door says.
function doorOf(group: ReadingGroupPreviewResponse, page: boolean, answered: "sent" | "notTaking" | null): Door {
  if (!page) return "invitation";
  if (group.groupId !== null) return "member";
  if (answered !== null) return answered;
  if (group.request === "waiting") return "sent";
  if (group.request === "declined" || group.joinRule === "invite") return "notTaking";
  return group.joinRule;
}

// The server's answers that trying again will not change.
const KNOWN_REFUSALS = new Set(["GROUPS_OFF", "BARRED", "INVITE_INVALID", "GROUP_FULL", "NOT_TAKING_MEMBERS"]);

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingBottom: 24 },
  pressed: { opacity: 0.7 },
});
