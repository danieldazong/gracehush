import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { HelpLine } from "@/components/HelpLine";
import { PrimaryButton } from "@/components/PrimaryButton";
import { SUPPORT_EMAIL } from "@/constants/app";
import { copy } from "@/constants/copy";
import { shadows } from "@/constants/theme";
import { report, type GroupOutcome } from "@/data/groupRepository";
import { useColors } from "@/hooks/useColors";
import type { GroupReportReason } from "@/types";

const words = copy.groups.report;
const REASONS: readonly GroupReportReason[] = ["unkind", "inappropriate", "spam", "worried"];
// A group itself (prompt 50, Decision 11): its name, its description or what happens in it. "Worried" is about a person's words, and
// in Friends (prompt 55) nobody has written any.
const THREE_REASONS: readonly GroupReportReason[] = ["unkind", "inappropriate", "spam"];

// A post or a member, in the group it was seen in, or (prompt 50) the group itself. Or (prompt 55) someone in Friends: `line`, above
// the reasons, says what else a report does there, and `send` sends it. Or (prompt 56) a friend's prayer request, which has no line:
// they are somebody's words, so all four reasons are offered.
export type ReportTarget =
  | { groupId: string; postId: string }
  | { groupId: string; userId: string }
  | { groupId: string; about: "group" }
  | { line?: string; send: (reason: GroupReportReason) => Promise<GroupOutcome<true>> };

type GroupReportSheetProps = {
  visible: boolean;
  // What is reported; kept by the caller while the sheet slides away.
  target: ReportTarget | null;
  // A report went through: a reported post leaves the reporter's thread at once.
  onReported: (target: ReportTarget) => void;
  onClose: () => void;
};

// Report (prompt 47, Decision 11): the four reasons, then the same thanks whatever happens next, with the support address;
// since prompt 50b the thanks says reports are acted on automatically (the server answers each one at once) and promises no
// reply. "I’m worried about this person" shows the help line for the phone's region and its own thanks. Nothing is tracked or
// logged about a report.
// A report of the group itself (prompt 50), or of someone in Friends (prompt 55), offers the first three reasons.
export function GroupReportSheet({ visible, target, onReported, onClose }: GroupReportSheetProps) {
  // The thanks belongs to the target it was given for: a new target opens on the reasons again.
  const colors = useColors();
  const [shownFor, setShownFor] = useState<ReportTarget | null>(target);
  const [sent, setSent] = useState<GroupReportReason | null>(null);
  const [sending, setSending] = useState<GroupReportReason | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (shownFor !== target && target !== null) {
    setShownFor(target);
    setSent(null);
    setSending(null);
    setError(null);
  }

  async function choose(reason: GroupReportReason) {
    if (target === null || sending !== null) return;
    setSending(reason);
    setError(null);
    const outcome = await ("send" in target ? target.send(reason) : report(target, reason));
    setSending(null);
    if (outcome.kind === "ok") {
      setSent(reason);
      onReported(target);
    } else {
      setError(outcome.kind === "error" ? outcome.message : copy.groups.post.actionFailed);
    }
  }

  const line = shownFor !== null && "send" in shownFor ? (shownFor.line ?? null) : null;
  const reasons = line !== null || (shownFor !== null && "about" in shownFor) ? THREE_REASONS : REASONS;

  return (
    <BottomSheet visible={visible} onClose={onClose}>
      {sent !== null ? (
        <View className="gap-5 pb-2">
          {sent === "worried" ? <HelpLine kind="crisis" /> : null}
          <Text accessibilityLiveRegion="polite" className="text-center text-body text-ink">
            {sent === "worried" ? words.thanksWorried(SUPPORT_EMAIL) : words.thanks(SUPPORT_EMAIL)}
          </Text>
          <PrimaryButton label={words.done} onPress={onClose} />
        </View>
      ) : (
        <View className="gap-3">
          <Text accessibilityRole="header" className="text-center text-section text-plum-deep">
            {words.title}
          </Text>
          {line !== null ? <Text className="text-center text-body-sm text-ink">{line}</Text> : null}
          {error !== null ? (
            <Text accessibilityLiveRegion="polite" className="text-center text-body-sm text-ink">
              {error}
            </Text>
          ) : null}
          {/* The reasons in one white card with a hairline between them, as the menus' rows are. */}
          <View className="rounded-card border border-petal bg-card" style={shadows.card}>
            <View className="overflow-hidden rounded-card">
              {reasons.map((reason, index) => (
                <View key={reason}>
                  {index > 0 ? <View className="divider mx-4" /> : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={copy.groups.a11y.reason(words.reasons[reason])}
                    accessibilityState={{ disabled: sending !== null, busy: sending === reason }}
                    disabled={sending !== null}
                    onPress={() => void choose(reason)}
                    style={({ pressed }) => pressed && styles.pressed}
                  >
                    <View className="list-row justify-between px-4">
                      <Text className="shrink text-body text-ink">{words.reasons[reason]}</Text>
                      {sending === reason ? <ActivityIndicator color={colors.plum} /> : null}
                    </View>
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        </View>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
});
