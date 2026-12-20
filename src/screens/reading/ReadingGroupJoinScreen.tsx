import type { SymbolViewProps } from "expo-symbols";
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { GroupHeavySheet } from "@/components/groups/GroupHeavySheet";
import { GroupRules } from "@/components/groups/GroupRules";
import { GroupTextField } from "@/components/groups/GroupTextField";
import { Icon } from "@/components/Icon";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Skeleton } from "@/components/Skeleton";
import { GROUP_DISPLAY_NAME_MAX_LENGTH, PRIVACY_POLICY_URL } from "@/constants/app";
import { copy } from "@/constants/copy";
import { planById } from "@/constants/readingPlans";
import { colors } from "@/constants/theme";
import { joinGroup, previewGroup } from "@/data/groupRepository";
import { useAiPermission } from "@/hooks/useAiPermission";
import { useDefaultGroupName } from "@/hooks/useReadingGroups";
import { todayCalendar, useReadingPlans } from "@/hooks/useReadingPlans";
import type { RootStackScreenProps } from "@/navigation/types";
import { openLegalPage } from "@/services/externalLinks";
import type { HelpKind, ReadingGroupPreviewResponse } from "@/types";
import { readInviteCode } from "@/utils/groupCode";
import { planName } from "@/utils/planName";

import { AiPermissionSheet } from "../journal/AiPermissionSheet";
import { replaceWithGroup } from "./ReadingGroupCreateScreen";

const words = copy.groups.join;
const back = { android: "chevron_left", ios: "chevron.left" } satisfies SymbolViewProps["name"];
const BOTTOM_AIR = 16;

type Preview =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ready"; group: ReadingGroupPreviewResponse }
  // The invitation cannot be used: its line, and whether trying again could change it (offline, a failure).
  | { kind: "closed"; message: string; retry: boolean };

// Join a group (prompt 47, Decision 4): from an invitation link (its code) or from "Join a group" on the Bible tab, where a field
// takes the code. The preview first (the group's name, its plan and its member count, nothing more), then what joining shares,
// the name the person will appear as (Decision 6), the group rules and "Join the group" (the AI permission first, Decision 10).
// A person already in the group lands in it. The server says why a join cannot be done (a code no longer valid, a full group,
// the person's own plan from another year or in another group, three plans running), and the line shows here.
export function ReadingGroupJoinScreen({ navigation, route }: RootStackScreenProps<"ReadingGroupJoin">) {
  const { setLead } = useReadingPlans();
  const { allowed, setAllowed } = useAiPermission();
  const defaultName = useDefaultGroupName();
  const insets = useSafeAreaInsets();
  const linked = route.params?.code ?? null;
  const linkedCode = linked === null ? null : readInviteCode(linked);
  const [code, setCode] = useState<string | null>(linkedCode);
  const [typed, setTyped] = useState("");
  // A link's malformed code is an invitation that is not valid.
  const [preview, setPreview] = useState<Preview>(
    linked === null
      ? { kind: "idle" }
      : linkedCode === null
        ? { kind: "closed", message: words.invalid, retry: false }
        : { kind: "loading" },
  );
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [heavy, setHeavy] = useState<HelpKind | null>(null);
  const shownName = displayName ?? defaultName;

  // What a lookup answers. A link's refused or failed lookup shows its line in place of the preview; a typed code's shows above
  // the field, so another code can be typed.
  const settlePreview = useCallback(
    (outcome: Awaited<ReturnType<typeof previewGroup>>, fromLink: boolean) => {
      if (outcome.kind === "ok") {
        // Already a member: the group itself (Decision 4), unless the person has left this screen meanwhile.
        if (outcome.data.groupId !== null) {
          if (navigation.isFocused()) replaceWithGroup(navigation, outcome.data.groupId);
          return;
        }
        setPreview({ kind: "ready", group: outcome.data });
        return;
      }
      const message = outcome.kind === "error" ? outcome.message : words.failed;
      if (!fromLink) {
        setPreview({ kind: "idle" });
        setNotice(message);
        return;
      }
      const retry = outcome.kind === "error" && (outcome.code === "NETWORK" || !KNOWN_REFUSALS.has(outcome.code));
      setPreview({ kind: "closed", message, retry });
    },
    [navigation],
  );

  function look(wanted: string, fromLink: boolean) {
    setPreview({ kind: "loading" });
    setNotice(null);
    void previewGroup(wanted).then((outcome) => settlePreview(outcome, fromLink));
  }

  // A link's code is looked up at once. Each invitation link has its own screen (getId in RootNavigator), so the code never
  // changes under this one.
  useEffect(() => {
    if (linkedCode !== null) void previewGroup(linkedCode).then((outcome) => settlePreview(outcome, true));
  }, [linkedCode, settlePreview]);

  function find() {
    const wanted = readInviteCode(typed);
    if (wanted === null) {
      setNotice(words.invalid);
      return;
    }
    setCode(wanted);
    look(wanted, false);
  }

  // `permitted` is true right after "Allow": until the screen draws again, `allowed` still holds the answer from before the tap.
  async function join(permitted = allowed) {
    if (code === null || preview.kind !== "ready" || joining || shownName.trim() === "") return;
    if (!permitted) {
      setAsking(true);
      return;
    }
    setJoining(true);
    setNotice(null);
    const outcome = await joinGroup(code, shownName.trim(), todayCalendar());
    setJoining(false);
    if (outcome.kind === "heavy") {
      setHeavy(outcome.helpKind);
      return;
    }
    if (outcome.kind === "refused") {
      setNotice(copy.groups.post.refused);
      return;
    }
    if (outcome.kind === "error") {
      setNotice(outcome.message);
      return;
    }
    setLead(outcome.data.journey.id);
    replaceWithGroup(navigation, outcome.data.groupId);
  }

  function allow() {
    setAllowed(true);
    setAsking(false);
    void join(true);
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
        {preview.retry && code !== null ? (
          <PrimaryButton label={copy.reading.state.tryAgain} tone="ghost" onPress={() => look(code, true)} />
        ) : null}
      </View>
    );
  } else {
    const plan = planById(preview.group.planId);
    body = (
      <View className="gap-5">
        <View className="card gap-1">
          <Text accessibilityRole="header" className="text-headline text-plum-deep">
            {preview.group.name}
          </Text>
          <Text className="text-body-sm text-mauve">
            {copy.groups.group.heading(
              copy.groups.group.memberCount(preview.group.members),
              plan === null ? "" : planName(plan),
            )}
          </Text>
        </View>
        <Text className="text-body text-ink">{words.sharing}</Text>
        <GroupTextField
          label={copy.groups.create.appearAs}
          value={shownName}
          onChange={setDisplayName}
          maxLength={GROUP_DISPLAY_NAME_MAX_LENGTH}
        />
      </View>
    );
  }

  const footer =
    preview.kind === "idle" ? (
      <PrimaryButton label={words.find} disabled={typed.trim() === ""} onPress={find} />
    ) : preview.kind === "ready" ? (
      <>
        <GroupRules />
        <PrimaryButton
          label={words.joinGroup}
          disabled={shownName.trim() === ""}
          loading={joining}
          onPress={() => void join()}
        />
      </>
    ) : null;

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
      <View className="min-h-14 flex-row items-center gap-1 border-b border-petal px-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.reading.a11y.back}
          onPress={() => navigation.goBack()}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="size-11 items-center justify-center">
            <Icon name={back} size={22} color={colors.ink} />
          </View>
        </Pressable>
        <Text accessibilityRole="header" numberOfLines={1} className="shrink text-section text-plum-deep">
          {words.title}
        </Text>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View className="screen__content gap-5 pt-5">
          {notice !== null ? <NoticeBanner message={notice} onDismiss={() => setNotice(null)} /> : null}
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
      <GroupHeavySheet helpKind={heavy} onKeep={keep} onClose={() => setHeavy(null)} />
      {asking ? (
        <AiPermissionSheet
          onAllow={allow}
          onNotNow={() => setAsking(false)}
          onOpenPrivacy={() => void openLegalPage(PRIVACY_POLICY_URL)}
        />
      ) : null}
    </SafeAreaView>
  );
}

// The server's answers that trying again will not change.
const KNOWN_REFUSALS = new Set(["GROUPS_OFF", "BARRED", "INVITE_INVALID", "GROUP_FULL"]);

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.linen },
  content: { paddingBottom: 24 },
  pressed: { opacity: 0.7 },
});
