import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MemberAvatar } from "@/components/groups/MemberAvatar";
import { Icon } from "@/components/Icon";
import { PRAYED_NAMES_SHOWN } from "@/constants/app";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";
import type { FriendPrayer, OwnPrayerRequest } from "@/types";
import { formatEntryTimestamp } from "@/utils/format";

const words = copy.friends.prayer;
const icons = {
  more: { android: "more_horiz", ios: "ellipsis" },
  pray: { android: "volunteer_activism", ios: "hands.sparkles" },
} satisfies Record<string, SymbolViewProps["name"]>;

type AskedCardProps = {
  prayer: FriendPrayer;
  // The friend who asks, by the name they have among friends.
  name: string;
  pictureUrl: string | null;
  now: Date;
  // This phone's own day, "2026-12-25".
  today: string;
  disabled: boolean;
  onPray: () => void;
  onMenu: () => void;
};

// What a friend asks prayer for (prompt 56): who, when and their words, then "I prayed", or that the person did today. Once it is
// answered, the answer. It never says who else was asked or who prayed.
export function AskedCard({ prayer, name, pictureUrl, now, today, disabled, onPray, onMenu }: AskedCardProps) {
  const time = formatEntryTimestamp(prayer.sharedAt, now);
  const prayed = prayer.prayedOn !== null && prayer.prayedOn >= today;
  return (
    <View className="card flex-row gap-3">
      <MemberAvatar name={name} pictureUrl={pictureUrl} size={40} />
      <View className="flex-1">
        <View className="flex-row items-start gap-1">
          <View className="flex-1 gap-0.5" accessible accessibilityLabel={spokenOf([name, time], prayer)}>
            <Text className="text-label-lg text-ink">{name}</Text>
            <Text className="text-label-md text-mauve">{time}</Text>
            <Text className="mt-1 text-body text-ink">{prayer.words}</Text>
            <Answer request={prayer} />
          </View>
          <MenuButton label={copy.groups.a11y.memberMenu(name)} onPress={onMenu} />
        </View>
        {prayer.answeredAt !== null ? null : prayed ? (
          <View
            accessible
            accessibilityLabel={words.a11y.prayedToday(name)}
            className="-mb-2 min-h-11 justify-center self-start"
          >
            <Text className="text-label-md text-mauve">{words.prayedToday}</Text>
          </View>
        ) : (
          <ChipButton
            label={words.pray}
            a11y={words.a11y.pray(name)}
            icon={icons.pray}
            disabled={disabled}
            onPress={onPray}
          />
        )}
      </View>
    </View>
  );
}

type OwnRequestCardProps = {
  request: OwnPrayerRequest;
  // A friend's name by their id, or null for someone the friends list does not hold.
  nameOf: (userId: string) => string | null;
  now: Date;
  disabled: boolean;
  onAnswer: () => void;
  onMenu: () => void;
};

// What the person asked their friends to pray for: when, their words, with how many friends it is shared or that they no longer see
// it, who prayed, and "Mark as answered". They alone see who prayed.
export function OwnRequestCard({ request, nameOf, now, disabled, onAnswer, onMenu }: OwnRequestCardProps) {
  const time = formatEntryTimestamp(request.sharedAt, now);
  const names = request.prayed.map(nameOf).filter((name) => name !== null);
  const named = names.slice(0, PRAYED_NAMES_SHOWN);
  const seen = request.shown && request.sharedWith > 0 ? words.sharedWith(request.sharedWith) : words.ended;
  const prayed = names.length === 0 ? null : words.prayedFor(named, names.length - named.length);
  return (
    <View className="card">
      <View className="flex-row items-start gap-1">
        <View className="flex-1 gap-0.5" accessible accessibilityLabel={spokenOf([time], request, [seen, prayed])}>
          <Text className="text-label-md text-mauve">{time}</Text>
          <Text className="text-body text-ink">{request.words}</Text>
          <Answer request={request} />
          <Text className="mt-1 text-label-md text-mauve">{seen}</Text>
          {prayed !== null ? <Text className="text-label-md text-plum">{prayed}</Text> : null}
        </View>
        <MenuButton label={words.a11y.menu} onPress={onMenu} />
      </View>
      {request.answeredAt === null ? (
        <ChipButton label={words.markAnswered} disabled={disabled} onPress={onAnswer} />
      ) : null}
    </View>
  );
}

type Asked = Pick<OwnPrayerRequest, "words" | "answeredAt" | "answerLine">;

// A card is read as one: who and when, that it is answered, the words and the answer's line, then what else it says.
function spokenOf(first: string[], { words: asked, answeredAt, answerLine }: Asked, last: (string | null)[] = []): string {
  return [...first, answeredAt === null ? null : words.answered, asked, answerLine, ...last].filter(Boolean).join(", ");
}

function Answer({ request: { answeredAt, answerLine } }: { request: Asked }) {
  if (answeredAt === null) return null;
  return (
    <View className="mt-2 gap-1 rounded-card bg-blush p-3">
      <Text className="eyebrow">{words.answered}</Text>
      {answerLine !== null ? <Text className="text-body text-ink">{answerLine}</Text> : null}
    </View>
  );
}

type ChipButtonProps = {
  label: string;
  a11y?: string;
  icon?: SymbolViewProps["name"];
  disabled: boolean;
  onPress: () => void;
};

function ChipButton({ label, a11y = label, icon, disabled, onPress }: ChipButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, pressed && styles.pressed, disabled && styles.disabled]}
    >
      {/* The touch area is 44 tall and the chip 26: the area reaches into the card's own padding, so the air under the chip is even. */}
      <View className="-mb-2 min-h-11 justify-center">
        <View className="chip gap-1.5 bg-blush">
          {icon !== undefined ? <Icon name={icon} size={16} color={colors.plum} /> : null}
          <Text className="text-label-md text-plum">{label}</Text>
        </View>
      </View>
    </Pressable>
  );
}

function MenuButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="-mr-2 -mt-2 size-11 items-center justify-center">
        <Icon name={icons.more} size={20} color={colors.mauve} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { alignSelf: "flex-start" },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.5 },
});
