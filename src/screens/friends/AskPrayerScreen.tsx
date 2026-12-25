import type { SymbolViewProps } from "expo-symbols";
import { useState } from "react";
import { Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { GroupHeavySheet } from "@/components/groups/GroupHeavySheet";
import { GroupTextField } from "@/components/groups/GroupTextField";
import { MemberAvatar } from "@/components/groups/MemberAvatar";
import { Icon } from "@/components/Icon";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ChoiceCard } from "@/components/reading/ChoiceCard";
import { MIN_TEXT_LENGTH, PRAYER_REQUEST_MAX_LENGTH, PRIVACY_POLICY_URL } from "@/constants/app";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";
import { dropDraft, keepDraft, readDraft, shareRequest, type PrayerDraft } from "@/data/friendPrayerRepository";
import { useAiPermission } from "@/hooks/useAiPermission";
import { useFriends } from "@/hooks/useFriends";
import type { RootStackScreenProps } from "@/navigation/types";
import { AiPermissionSheet } from "@/screens/journal/AiPermissionSheet";
import { openLegalPage } from "@/services/externalLinks";
import { useFriendStore } from "@/store/friendStore";
import type { HelpKind } from "@/types";

const words = copy.friends.prayer;
const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  check: { android: "check", ios: "checkmark" },
} satisfies Record<string, SymbolViewProps["name"]>;

// "Ask friends to pray" (prompt 56): the person's own words, who sees them, and whether a copy stays in their Prayers. The words go to
// Google's AI to be screened, so its permission comes first; the server then screens them before anything else. Heavy ones are shared
// with nobody and kept nowhere: this screen opens the private sheet and does nothing else, no event, haptic, sound, notice or log
// line, and the words stay in the field. The check takes a few seconds and nothing covers the screen: what is typed is kept for the
// session, and someone who has left hears the answer on the Friends view.
export function AskPrayerScreen({ navigation }: RootStackScreenProps<"AskPrayer">) {
  const { allowed, setAllowed } = useAiPermission();
  const friends = useFriends().home?.friends ?? [];
  const sharing = useFriendStore((state) => state.sharing);
  const [draft, setDraft] = useState(readDraft);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [heavy, setHeavy] = useState<HelpKind | null>(null);

  const text = draft.words.trim();
  const ready = [...text].length >= MIN_TEXT_LENGTH;
  // The friends ticked who still are friends, or null for all of them.
  const chosen = draft.friends?.filter((id) => friends.some((friend) => friend.userId === id)) ?? null;

  function change(next: Partial<PrayerDraft>) {
    if (sharing) return;
    const whole = { ...draft, ...next };
    keepDraft(whole);
    setDraft(whole);
  }

  // `permitted` is true right after "Allow": until the screen draws again, `allowed` still holds the answer from before the tap.
  async function share(permitted = allowed) {
    // Read from the store itself: a second tap in the same moment still holds this drawing's answer.
    if (!ready || useFriendStore.getState().sharing) return;
    Keyboard.dismiss();
    if (chosen !== null && chosen.length === 0) {
      setNotice(words.errors.nobody);
      return;
    }
    if (!permitted) {
      setAsking(true);
      return;
    }
    change({ friends: chosen });
    setNotice(null);
    const outcome = await shareRequest();
    setDraft(readDraft());
    const here = navigation.isFocused();
    if (outcome.kind === "ok" && outcome.data.kept) {
      if (here) navigation.goBack();
    } else if (outcome.kind === "heavy") {
      const { helpKind } = outcome;
      if (here) setHeavy(helpKind);
      else useFriendStore.getState().setLeftShare({ kind: "heavy", helpKind, words: text });
    } else {
      const message =
        outcome.kind === "ok" ? words.notKept : outcome.kind === "refused" ? words.refused : outcome.message;
      if (here) setNotice(message);
      else useFriendStore.getState().setLeftShare({ kind: "notice", message });
    }
  }

  // "Keep it in my journal": the words move into a private entry, whose own path screens them again.
  function keepInJournal() {
    setHeavy(null);
    setDraft(dropDraft());
    navigation.navigate("NewEntry", { mode: "write", origin: "today", words: text, returnTo: "back" });
  }

  return (
    <SafeAreaView edges={["top", "bottom"]} style={styles.screen}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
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
          <Text accessibilityRole="header" className="shrink text-section text-plum-deep">
            {words.ask}
          </Text>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" style={styles.flex} contentContainerStyle={styles.content}>
          <View className="screen__content gap-6 pt-5">
            {notice !== null ? <NoticeBanner message={notice} onDismiss={() => setNotice(null)} /> : null}
            <GroupTextField
              label={words.field}
              value={draft.words}
              onChange={(value) => change({ words: value })}
              maxLength={PRAYER_REQUEST_MAX_LENGTH}
              editable={!sharing}
              multiline
            />
            <View className="gap-3">
              <Text accessibilityRole="header" className="text-label-md text-ink">
                {words.who}
              </Text>
              <ChoiceCard
                picture={null}
                title={words.all}
                body={null}
                chosen={chosen === null}
                disabledLine={null}
                onPress={() => change({ friends: null })}
              />
              <ChoiceCard
                picture={null}
                title={words.choose}
                body={null}
                chosen={chosen !== null}
                disabledLine={null}
                onPress={() => change({ friends: chosen ?? [] })}
              />
              {chosen !== null ? (
                <View className="card px-3 py-1">
                  {friends.map((friend, index) => {
                    const ticked = chosen.includes(friend.userId);
                    return (
                      <View key={friend.userId}>
                        {index > 0 ? <View className="divider" /> : null}
                        <Pressable
                          accessibilityRole="checkbox"
                          accessibilityLabel={friend.displayName}
                          accessibilityState={{ checked: ticked }}
                          onPress={() =>
                            change({
                              friends: ticked ? chosen.filter((id) => id !== friend.userId) : [...chosen, friend.userId],
                            })
                          }
                          style={({ pressed }) => pressed && styles.pressed}
                        >
                          <View className="list-row">
                            <MemberAvatar name={friend.displayName} pictureUrl={friend.pictureUrl} size={32} />
                            <Text className="flex-1 text-body text-ink">{friend.displayName}</Text>
                            <View
                              className={`size-6 items-center justify-center rounded ${ticked ? "bg-plum" : "border border-petal"}`}
                            >
                              {ticked ? <Icon name={icons.check} size={14} color={colors.card} /> : null}
                            </View>
                          </View>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              ) : null}
            </View>
            {/* The row is the switch's touch target, as the reading reminder's is: the Switch is only a picture of the state. */}
            <Pressable
              accessibilityRole="switch"
              accessibilityLabel={words.keep}
              accessibilityState={{ checked: draft.keep }}
              onPress={() => change({ keep: !draft.keep })}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="card flex-row items-center gap-3 p-3">
                <Text className="flex-1 text-label-lg text-ink">{words.keep}</Text>
                <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <Switch
                    value={draft.keep}
                    trackColor={{ false: colors.petal, true: colors.plum }}
                    thumbColor={colors.card}
                    ios_backgroundColor={colors.petal}
                  />
                </View>
              </View>
            </Pressable>
          </View>
        </ScrollView>
        <View className="screen__content gap-3 border-t border-petal bg-linen pb-4 pt-3">
          <Text className="text-center text-body-sm text-mauve">{words.days}</Text>
          <PrimaryButton label={words.share} disabled={!ready} loading={sharing} onPress={() => void share()} />
        </View>
      </KeyboardAvoidingView>

      <GroupHeavySheet
        helpKind={heavy}
        line={words.heavy}
        onKeep={keepInJournal}
        onClose={() => setHeavy(null)}
      />
      {asking ? (
        <AiPermissionSheet
          onAllow={() => {
            setAllowed(true);
            setAsking(false);
            void share(true);
          }}
          onNotNow={() => setAsking(false)}
          onOpenPrivacy={() => void openLegalPage(PRIVACY_POLICY_URL)}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.linen },
  flex: { flex: 1 },
  content: { paddingBottom: 24 },
  pressed: { opacity: 0.7 },
});
