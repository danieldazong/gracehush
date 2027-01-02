import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MemberAvatar } from "@/components/groups/MemberAvatar";
import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { useColors } from "@/hooks/useColors";

const more = { android: "more_horiz", ios: "ellipsis" } satisfies SymbolViewProps["name"];

export type PersonAction = {
  label: string;
  // With the person's name: "Accept Anna".
  a11y: string;
  tone: "plum" | "blush";
  onPress: () => void;
};

type PersonRowProps = {
  name: string;
  pictureUrl: string | null;
  // Under the name: since when they are friends, the group they read in, or that they ask.
  line: string;
  // Up to two small buttons under them.
  actions?: PersonAction[];
  // In the buttons' place once it is done: "Request sent".
  note?: { label: string; a11y: string };
  // An answer is on its way: no button can be pressed.
  disabled?: boolean;
  onMenu?: () => void;
};

// One person in the Friends view (prompt 55): a friend, someone who asks, or someone from the person's groups. Laid out as a group's
// "Asking to join" rows; at large text on a narrow phone the buttons wrap under each other. A screen reader hears the name and the
// line as one, and each button with the name.
export function PersonRow({ name, pictureUrl, line, actions = [], note, disabled = false, onMenu }: PersonRowProps) {
  const colors = useColors();
  return (
    <View className="list-row py-2">
      <MemberAvatar name={name} pictureUrl={pictureUrl} size={40} />
      <View className="flex-1">
        <View accessible accessibilityLabel={copy.friends.a11y.person(name, line)}>
          <Text className="text-label-lg text-ink">{name}</Text>
          <Text className="text-label-md text-mauve">{line}</Text>
        </View>
        {actions.length > 0 ? (
          <View className="flex-row flex-wrap gap-x-2">
            {actions.map((action) => (
              <Pressable
                key={action.label}
                accessibilityRole="button"
                accessibilityLabel={action.a11y}
                accessibilityState={{ disabled }}
                disabled={disabled}
                onPress={action.onPress}
                style={({ pressed }) => [pressed && styles.pressed, disabled && styles.disabled]}
              >
                <View className="min-h-11 justify-center">
                  <View className={action.tone === "plum" ? "chip bg-plum" : "chip bg-blush"}>
                    <Text className={action.tone === "plum" ? "text-label-md text-white" : "text-label-md text-plum"}>
                      {action.label}
                    </Text>
                  </View>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}
        {note !== undefined ? (
          <View accessible accessibilityLabel={note.a11y} className="min-h-11 justify-center self-start">
            <Text className="text-label-md text-mauve">{note.label}</Text>
          </View>
        ) : null}
      </View>
      {onMenu !== undefined ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.groups.a11y.memberMenu(name)}
          onPress={onMenu}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="-mr-2 size-11 items-center justify-center">
            <Icon name={more} size={20} color={colors.mauve} />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.5 },
});
