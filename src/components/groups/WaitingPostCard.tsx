import type { SymbolViewProps } from "expo-symbols";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import type { PostWriter } from "@/components/groups/GroupPostCard";
import { MemberAvatar } from "@/components/groups/MemberAvatar";
import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { useColors } from "@/hooks/useColors";
import type { GroupWaitingPost } from "@/types";
import { formatEntryTimestamp } from "@/utils/format";

const words = copy.groups;
const more = { android: "more_horiz", ios: "ellipsis" } satisfies SymbolViewProps["name"];

type Shared = {
  post: GroupWaitingPost;
  writer: PostWriter;
  // The writer of the post it answers; null for a post of its own, and for a reply whose post cannot be read.
  replyTo: string | null;
  now: Date;
};

// A post that waits for the group's leader (prompt 50c), as the leader reads it: who wrote it, the day it is about, what it answers
// and its words, read as one; then Approve and Decline, as the people who ask to join have Welcome and Decline.
export function WaitingPostCard({
  post,
  writer,
  replyTo,
  now,
  dayTitle,
  answering,
  disabled,
  onAnswer,
}: Shared & {
  dayTitle: string;
  // The answer on its way for this post, and whether any is (one at a time).
  answering: "approve" | "decline" | null;
  disabled: boolean;
  onAnswer: (approve: boolean) => void;
}) {
  const time = formatEntryTimestamp(post.createdAt, now);
  const reply = replyTo === null ? null : words.approval.replyTo(replyTo);
  const spoken = [writer.name, time, dayTitle, reply, post.body].filter(Boolean).join(", ");
  return (
    <View className="flex-row gap-3">
      <MemberAvatar name={writer.name} pictureUrl={writer.pictureUrl} size={32} />
      <View className="flex-1">
        <View className="gap-0.5" accessible accessibilityLabel={spoken}>
          <Text className="text-label-lg text-ink">{writer.name}</Text>
          <Text className="text-label-md text-mauve">{time}</Text>
          <Text className="text-label-md text-mauve">{dayTitle}</Text>
          {reply !== null ? <Text className="text-label-md text-mauve">{reply}</Text> : null}
          <Text className="mt-1 text-body text-ink">{post.body}</Text>
        </View>
        <View className="mt-1 flex-row flex-wrap gap-x-2">
          <AnswerButton
            label={words.approval.approve}
            spoken={words.a11y.approvePost(writer.name)}
            strong
            busy={answering === "approve"}
            disabled={disabled}
            onPress={() => onAnswer(true)}
          />
          <AnswerButton
            label={words.approval.decline}
            spoken={words.a11y.declinePost(writer.name)}
            strong={false}
            busy={answering === "decline"}
            disabled={disabled}
            onPress={() => onAnswer(false)}
          />
        </View>
      </View>
    </View>
  );
}

type AnswerButtonProps = {
  label: string;
  spoken: string;
  strong: boolean;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
};

function AnswerButton({ label, spoken, strong, busy, disabled, onPress }: AnswerButtonProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [pressed && styles.pressed, disabled && !busy && styles.disabled]}
    >
      <View className="min-h-11 justify-center">
        <View className={strong ? "chip flex-row items-center gap-2 bg-plum" : "chip flex-row items-center gap-2 bg-blush"}>
          {busy ? <ActivityIndicator size="small" color={strong ? colors.white : colors.plum} /> : null}
          <Text className={strong ? "text-label-md text-white" : "text-label-md text-plum"}>{label}</Text>
        </View>
      </View>
    </Pressable>
  );
}

export type OwnWaiting = "waiting" | "declined" | "unanswered";

// The person's own post that waits, at the end of its day (prompt 50c): its words and where it stands. Once it was not shared, the
// way into their journal; Delete is in its menu. Nobody else sees it but the leader, while it waits.
export function OwnWaitingCard({
  post,
  writer,
  replyTo,
  now,
  state,
  onKeep,
  onMenu,
}: Shared & { state: OwnWaiting; onKeep: () => void; onMenu: () => void }) {
  const colors = useColors();
  const time = formatEntryTimestamp(post.createdAt, now);
  const reply = replyTo === null ? null : words.approval.replyTo(replyTo);
  const line = words.approval[state];
  const spoken = [writer.name, time, reply, post.body, line].filter(Boolean).join(", ");
  return (
    <View className="card flex-row gap-3">
      <MemberAvatar name={writer.name} pictureUrl={writer.pictureUrl} size={32} />
      <View className="flex-1">
        <View className="flex-row items-start gap-1">
          <View className="flex-1 gap-0.5" accessible accessibilityLabel={spoken}>
            <Text className="text-label-lg text-ink">{writer.name}</Text>
            <Text className="text-label-md text-mauve">{time}</Text>
            {reply !== null ? <Text className="text-label-md text-mauve">{reply}</Text> : null}
            <Text className="mt-1 text-body text-ink">{post.body}</Text>
            <Text className="mt-1.5 text-body-sm text-mauve">{line}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={words.a11y.postMenu(writer.name)}
            onPress={onMenu}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="-mr-2 -mt-2 size-11 items-center justify-center">
              <Icon name={more} size={20} color={colors.mauve} />
            </View>
          </Pressable>
        </View>
        {state === "waiting" ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={words.heavy.keep}
            accessibilityHint={words.heavy.keepHint}
            onPress={onKeep}
            style={({ pressed }) => [styles.start, pressed && styles.pressed]}
          >
            <View className="min-h-11 justify-center">
              <Text className="text-label-md text-plum">{words.heavy.keep}</Text>
            </View>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.5 },
  start: { alignSelf: "flex-start" },
});
