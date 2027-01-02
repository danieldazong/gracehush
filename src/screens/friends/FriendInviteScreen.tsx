import type { SymbolViewProps } from "expo-symbols";
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { FriendNameField, FriendNameSheets } from "@/components/friends/FriendName";
import { GroupRules } from "@/components/groups/GroupRules";
import { GroupTextField } from "@/components/groups/GroupTextField";
import { MemberAvatar } from "@/components/groups/MemberAvatar";
import { Icon } from "@/components/Icon";
import { InvitationCard } from "@/components/InvitationCard";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { addFriend, previewFriend } from "@/data/friendRepository";
import { useColors } from "@/hooks/useColors";
import { useFriendName } from "@/hooks/useFriendName";
import type { RootStackScreenProps } from "@/navigation/types";
import { useFriendStore } from "@/store/friendStore";
import type { FriendPreviewResponse } from "@/types";
import { readInviteCode } from "@/utils/groupCode";

const words = copy.friends.add;
const back = { android: "chevron_left", ios: "chevron.left" } satisfies SymbolViewProps["name"];
const BOTTOM_AIR = 16;

type Preview =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ready"; code: string; person: FriendPreviewResponse }
  // A link that brings nobody: its line, and whether trying again could change it (offline, a failure).
  | { kind: "closed"; message: string; retry: boolean };

// The server's answers that trying again will not change.
const KNOWN_REFUSALS = new Set(["FRIENDS_OFF", "BARRED", "INVITE_INVALID"]);

// Add a friend (prompt 55, Decision 5): from an invitation link (its code), or from "Have a code?" on the Friends view, where a field
// takes the code. Whose it is first, with their picture. A link's button is "Accept {name} as a friend" (2026-12-31): sending the link
// was their yes, so accepting makes the two friends at once, and the link is used up. A person's own code has "Add {name} as a friend",
// which asks them. Opening either makes nobody friends. Someone who is not in Friends yet has the name friends will see and the group rules on
// the same screen, and the one button saves the name first. A code nobody has, a block either way and a barred person say the same.
// A link's invitation is a card over the screen the person was on (2026-12-30, InvitationCard); a code typed here stays this screen.
export function FriendInviteScreen({ navigation, route }: RootStackScreenProps<"FriendInvite">) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const joined = useFriendStore((state) => state.joined);
  // Each link has its own screen (getId in RootNavigator), so the code never changes under this one.
  const linked = route.params?.code ?? null;
  const [typed, setTyped] = useState("");
  const [preview, setPreview] = useState<Preview>(linked === null ? { kind: "idle" } : { kind: "loading" });
  const [adding, setAdding] = useState(false);
  const name = useFriendName(() => void add());
  const { setNotice } = name;

  // Whose code it is. A link's refused or failed look shows its line in place of the person; a typed code's shows above the field, so
  // another can be typed.
  const settle = useCallback(
    (outcome: Awaited<ReturnType<typeof previewFriend>>, code: string, from: "link" | "typed") => {
      if (outcome.kind === "ok") {
        setPreview({ kind: "ready", code, person: outcome.data });
        return;
      }
      const message = outcome.kind === "error" ? outcome.message : copy.groups.post.actionFailed;
      if (from === "typed") {
        setPreview({ kind: "idle" });
        setNotice(message);
        return;
      }
      setPreview({ kind: "closed", message, retry: outcome.kind === "error" && !KNOWN_REFUSALS.has(outcome.code) });
    },
    [setNotice],
  );
  useEffect(() => {
    if (linked !== null) void previewFriend(linked).then((outcome) => settle(outcome, linked, "link"));
  }, [linked, settle]);

  function look(code: string, from: "link" | "typed") {
    setPreview({ kind: "loading" });
    setNotice(null);
    void previewFriend(code).then((outcome) => settle(outcome, code, from));
  }

  function find() {
    const code = readInviteCode(typed);
    if (code === null) {
      setNotice(words.invalid);
      return;
    }
    look(code, "typed");
  }

  async function add() {
    if (preview.kind !== "ready" || adding) return;
    setAdding(true);
    setNotice(null);
    const outcome = await addFriend({ code: preview.code });
    setAdding(false);
    if (outcome.kind === "ok") {
      const state = outcome.data === "friends" ? "friends" : "waiting";
      setPreview({ ...preview, person: { ...preview.person, state } });
    } else if (outcome.kind === "error") {
      setNotice(outcome.message);
    }
  }

  let body;
  let footer = null;
  if (preview.kind === "idle") {
    body = <GroupTextField label={words.codeLabel} value={typed} onChange={setTyped} maxLength={16} code />;
    footer = <PrimaryButton label={words.find} disabled={typed.trim() === ""} onPress={find} />;
  } else if (preview.kind === "loading") {
    body = (
      <View className="card items-center gap-3" accessible accessibilityLabel={copy.bible.a11y.loading}>
        <Skeleton height={64} width={64} radius={32} />
        <Skeleton height={24} width="50%" radius={6} />
      </View>
    );
  } else if (preview.kind === "closed") {
    body = (
      <View className="gap-4">
        <Text accessibilityLiveRegion="polite" className="text-body text-ink">
          {preview.message}
        </Text>
        {preview.retry && linked !== null ? (
          <PrimaryButton label={copy.reading.state.tryAgain} tone="ghost" onPress={() => look(linked, "link")} />
        ) : null}
      </View>
    );
  } else {
    const { displayName, pictureUrl, state, invited } = preview.person;
    const said = {
      self: words.own,
      friends: words.friends(displayName),
      waiting: words.asked(displayName),
      none: null,
    }[state];
    body = (
      <View className="gap-5">
        <View className="card items-center gap-3">
          <MemberAvatar name={displayName} pictureUrl={pictureUrl} size={64} />
          <Text accessibilityRole="header" className="text-center text-headline text-plum-deep">
            {displayName}
          </Text>
        </View>
        {said !== null ? (
          <Text accessibilityLiveRegion="polite" className="text-center text-body text-ink">
            {said}
          </Text>
        ) : joined ? null : (
          <FriendNameField name={name} />
        )}
      </View>
    );
    if (said === null) {
      footer = (
        <>
          {joined ? null : <GroupRules line={copy.friends.setup.rules} />}
          <PrimaryButton
            label={invited ? words.accept(displayName) : words.add(displayName)}
            disabled={!joined && name.empty}
            loading={name.saving || adding}
            onPress={() => (joined ? void add() : name.save())}
          />
        </>
      );
    }
  }

  const noticed = name.notice !== null ? <NoticeBanner message={name.notice} onDismiss={() => setNotice(null)} /> : null;

  if (linked !== null) {
    return (
      <InvitationCard
        title={words.title}
        onClose={() => navigation.goBack()}
        footer={footer}
        over={<FriendNameSheets name={name} />}
      >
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
            <Icon name={back} size={22} color={colors.ink} />
          </View>
        </Pressable>
        <Text accessibilityRole="header" className="shrink text-section text-plum-deep">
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
      <FriendNameSheets name={name} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingBottom: 24 },
  pressed: { opacity: 0.7 },
});
