import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { copy } from "@/constants/copy";
import { shadows } from "@/constants/theme";
import { encourage } from "@/data/groupRepository";
import { useColors } from "@/hooks/useColors";
import type { GroupEncouragementLine, GroupMember } from "@/types";

const words = copy.groups;
const LINES: readonly GroupEncouragementLine[] = ["keep_going", "praying", "together"];

type EncourageSheetProps = {
  visible: boolean;
  groupId: string;
  // Who is encouraged; kept by the caller while the sheet slides away.
  member: GroupMember | null;
  // The server answered (sent, or refused because it was already sent or is not welcome): the group reads again.
  onAnswered: () => void;
  onClose: () => void;
};

// Encourage a member (prompt 48, Decision 8): the three fixed lines, never free text. Choosing one sends it and closes the sheet;
// a refusal shows its line ("You’ve already encouraged them today.", "They aren’t receiving encouragement right now.") and the
// group reads again. No haptic, no sound.
export function EncourageSheet({ visible, groupId, member, onAnswered, onClose }: EncourageSheetProps) {
  // A new member opens on the lines again, with no line from before.
  const colors = useColors();
  const [shownFor, setShownFor] = useState<GroupMember | null>(member);
  const [sending, setSending] = useState<GroupEncouragementLine | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (shownFor !== member && member !== null) {
    setShownFor(member);
    setSending(null);
    setError(null);
  }

  async function choose(line: GroupEncouragementLine) {
    if (member === null || sending !== null) return;
    setSending(line);
    setError(null);
    const outcome = await encourage(groupId, member.userId, line);
    setSending(null);
    if (outcome.kind === "ok") {
      onAnswered();
      onClose();
      return;
    }
    setError(outcome.kind === "error" ? outcome.message : words.post.actionFailed);
    if (outcome.kind === "error" && outcome.code !== "NETWORK") onAnswered();
  }

  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <View className="gap-3">
        <Text accessibilityRole="header" className="text-center text-section text-plum-deep">
          {words.encourage.title(member?.displayName ?? "")}
        </Text>
        {error !== null ? (
          <Text accessibilityLiveRegion="polite" className="text-center text-body-sm text-ink">
            {error}
          </Text>
        ) : null}
        {/* The lines in one white card with a hairline between them, as the report's reasons are. */}
        <View className="rounded-card border border-petal bg-card" style={shadows.card}>
          <View className="overflow-hidden rounded-card">
            {LINES.map((line, index) => (
              <View key={line}>
                {index > 0 ? <View className="divider mx-4" /> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={words.a11y.encourageLine(words.encourage.lines[line])}
                  accessibilityState={{ disabled: sending !== null, busy: sending === line }}
                  disabled={sending !== null}
                  onPress={() => void choose(line)}
                  style={({ pressed }) => pressed && styles.pressed}
                >
                  <View className="list-row justify-between px-4">
                    <Text className="shrink text-body text-ink">{words.encourage.lines[line]}</Text>
                    {sending === line ? <ActivityIndicator color={colors.plum} /> : null}
                  </View>
                </Pressable>
              </View>
            ))}
          </View>
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
});
