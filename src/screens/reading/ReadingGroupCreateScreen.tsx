import { CommonActions } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { GroupHeavySheet } from "@/components/groups/GroupHeavySheet";
import { GroupListingChoices, type ListingDraft } from "@/components/groups/GroupListingChoices";
import { GroupRules } from "@/components/groups/GroupRules";
import { GroupTextField } from "@/components/groups/GroupTextField";
import { Icon } from "@/components/Icon";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { GROUP_DISPLAY_NAME_MAX_LENGTH, GROUP_NAME_MAX_LENGTH, PRIVACY_POLICY_URL } from "@/constants/app";
import { copy } from "@/constants/copy";
import { calendarPlanById } from "@/constants/readingPlans";
import { createGroup } from "@/data/groupRepository";
import { useAiPermission } from "@/hooks/useAiPermission";
import { useColors } from "@/hooks/useColors";
import { useDefaultGroupName, useDiscoverableOpen } from "@/hooks/useReadingGroups";
import { todayCalendar, useReadingPlans } from "@/hooks/useReadingPlans";
import type { RootStackParamList, RootStackScreenProps } from "@/navigation/types";
import { track } from "@/services/analytics";
import { openLegalPage } from "@/services/externalLinks";
import { showHeavyAway } from "@/services/leftAnswers";
import { getSupabaseUserId } from "@/services/supabaseClient";
import type { HelpKind } from "@/types";
import { isoDate, parseIsoDate } from "@/utils/planCalendar";

import { AiPermissionSheet } from "../journal/AiPermissionSheet";

const words = copy.groups.create;
const back = { android: "chevron_left", ios: "chevron.left" } satisfies SymbolViewProps["name"];
const BOTTOM_AIR = 16;

// Lands in the group's space: the wizard under this screen goes too, so back from the group returns to where the plan was
// begun (the Plans tab, or the plan's page). Only from the screen in front: an answer that comes once the person has left it
// (back, or a tap beside an invitation's card) would take the screen they went to in its place, the tabs themselves when
// nothing else is open. The group is then under Plans, where every group is.
export function replaceWithGroup(
  navigation: RootStackScreenProps<"ReadingGroupCreate" | "ReadingGroupJoin">["navigation"],
  groupId: string,
): void {
  if (!navigation.isFocused()) return;
  navigation.dispatch((state) => {
    const kept = state.routes.slice(0, -1).filter((route) => route.name !== "ReadingPlanStart");
    const group = { key: `ReadingGroup-${groupId}-${Date.now()}`, name: "ReadingGroup" as const, params: { groupId } };
    const routes = [...kept, group] as typeof state.routes;
    return CommonActions.reset({ ...state, routes, index: routes.length - 1 });
  });
}

// Create a reading group (prompt 47, draft 06 without its choices): on a plan being started in the wizard ("Read together") or
// a plan the person already follows ("Read this plan with others"). The group's name, the name the person appears as
// (Decision 6: first name and last initial by default), the privacy line and the group rules, then "Create group". Both names
// are screened on the server before anything is made; a heavy one opens the private sheet, and nothing is made. The AI
// permission first (Decision 10); online only. It lands in the group's space. Prompt 50, while groups anyone can find are open:
// draft 06's cards in place of the privacy line (Private, or Discoverable with who can join and a description, screened with
// the names); a refusal of Decision 5 shows its line above "Create group" and puts the choice back to Private.
export function ReadingGroupCreateScreen({ navigation, route }: RootStackScreenProps<"ReadingGroupCreate">) {
  const colors = useColors();
  const params: RootStackParamList["ReadingGroupCreate"] = route.params;
  const { setLead } = useReadingPlans();
  const { allowed, setAllowed } = useAiPermission();
  const defaultName = useDefaultGroupName();
  const discoverableOpen = useDiscoverableOpen();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [listing, setListing] = useState<ListingDraft>({ visibility: "private", joinRule: "request", description: "" });
  // Decision 5's refusal, above "Create group".
  const [listingLine, setListingLine] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [heavy, setHeavy] = useState<HelpKind | null>(null);
  // The account's name arrives after the first frame on a cold start: the field takes it until the person types.
  const shownName = displayName ?? defaultName;
  const ready = name.trim().length > 0 && shownName.trim().length > 0;

  // `permitted` is true right after "Allow": until the screen draws again, `allowed` still holds the answer from before the tap.
  async function create(permitted = allowed) {
    if (!ready || creating) return;
    if (!permitted) {
      setAsking(true);
      return;
    }
    setCreating(true);
    setNotice(null);
    setListingLine(null);
    const listed = discoverableOpen && listing.visibility === "discoverable";
    const input = {
      name: name.trim(),
      displayName: shownName.trim(),
      listing: listed ? { joinRule: listing.joinRule, description: listing.description } : undefined,
    };
    const account = getSupabaseUserId();
    const outcome =
      "journeyId" in params
        ? await createGroup({ ...input, journeyId: params.journeyId })
        : await createGroup({ ...input, planId: params.planId, startsOn: parseIsoDate(params.startsOn) });
    setCreating(false);
    if (outcome.kind === "heavy") {
      const { helpKind } = outcome;
      if (navigation.isFocused()) setHeavy(helpKind);
      else showHeavyAway(account, { helpKind, line: copy.groups.heavy.line, words: typedWords(), post: null });
      return;
    }
    if (outcome.kind === "refused") {
      setNotice(listed && listing.description.trim() !== "" ? copy.groups.create.refused : copy.groups.create.refusedName);
      return;
    }
    if (outcome.kind === "error") {
      if (outcome.code === "ACCOUNT_TOO_NEW" || outcome.code === "LISTING_REFUSED") {
        setListingLine(outcome.message);
        setListing((current) => ({ ...current, visibility: "private" }));
      } else {
        setNotice(outcome.message);
      }
      return;
    }
    setLead(outcome.data.journey.id);
    // A plan begun in the wizard is a plan started, as every start is (Decision 19).
    if (!("journeyId" in params)) {
      const plan = calendarPlanById(params.planId);
      if (plan !== null) {
        track("reading_plan_started", {
          arrangement: plan.arrangement,
          span: plan.span,
          start: params.startsOn === isoDate(todayCalendar()) ? "today" : "date",
        });
      }
    }
    replaceWithGroup(navigation, outcome.data.groupId);
  }

  function allow() {
    setAllowed(true);
    setAsking(false);
    void create(true);
  }

  // What was typed here, for "Keep it in my journal".
  function typedWords(): string {
    const description = discoverableOpen && listing.visibility === "discoverable" ? listing.description.trim() : "";
    return [name.trim(), shownName.trim() !== defaultName.trim() ? shownName.trim() : "", description]
      .filter(Boolean)
      .join("\n");
  }

  // "Keep it in my journal": it moves into a private entry, whose own path screens it again.
  function keep() {
    setHeavy(null);
    navigation.navigate("NewEntry", { mode: "write", origin: "today", words: typedWords(), returnTo: "back" });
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
            <Icon name={back} size={22} color={colors.ink} />
          </View>
        </Pressable>
        <Text accessibilityRole="header" numberOfLines={1} className="shrink text-section text-plum-deep">
          {words.title}
        </Text>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View className="screen__content gap-5 pt-5">
          {notice !== null ? <NoticeBanner icon="info" message={notice} onDismiss={() => setNotice(null)} /> : null}
          <GroupTextField label={words.nameLabel} value={name} onChange={setName} maxLength={GROUP_NAME_MAX_LENGTH} />
          <GroupTextField
            label={words.appearAs}
            value={shownName}
            onChange={setDisplayName}
            maxLength={GROUP_DISPLAY_NAME_MAX_LENGTH}
          />
          {discoverableOpen ? (
            <GroupListingChoices value={listing} onChange={setListing} withQuestion editable={!creating} />
          ) : (
            <Text className="text-body-sm text-mauve">{words.privacy}</Text>
          )}
        </View>
      </ScrollView>
      <View
        className="screen__content gap-2 border-t border-petal bg-linen pt-3"
        style={{ paddingBottom: insets.bottom + BOTTOM_AIR }}
      >
        <GroupRules />
        {listingLine !== null ? (
          <Text accessibilityLiveRegion="polite" className="text-center text-body-sm text-rosewood">
            {listingLine}
          </Text>
        ) : null}
        <PrimaryButton label={words.create} disabled={!ready} loading={creating} onPress={() => void create()} />
      </View>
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

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingBottom: 24 },
  pressed: { opacity: 0.7 },
});
