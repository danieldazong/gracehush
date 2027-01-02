import type { SymbolViewProps } from "expo-symbols";
import { Linking, Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { useColors } from "@/hooks/useColors";
import { formatTime12 } from "@/utils/format";

const bell = { android: "notifications", ios: "bell" } satisfies SymbolViewProps["name"];

type ReminderRowProps = {
  on: boolean;
  // "HH:mm".
  time: string;
  onToggle: (on: boolean) => void;
  // Opens the app's time picker (the caller knows the platform's way).
  onChangeTime: () => void;
  // Notifications are off for GraceHush: the switch stays off and the line under it opens the phone's Settings.
  denied: boolean;
};

// "Remind me each day" with its time (prompt 45), on the wizard's last step and the plan's screen. The row is the switch's touch
// target, as the trial reminder's row is (the native Switch alone is 31 tall), so the Switch is only a picture of the state; the
// time is a button of its own.
export function ReminderRow({ on, time, onToggle, onChangeTime, denied }: ReminderRowProps) {
  const colors = useColors();
  const words = copy.reading;
  return (
    <View className="card gap-3 p-3.5">
      <View className="flex-row items-center gap-3">
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: on }}
          accessibilityLabel={words.a11y.reminder(on)}
          onPress={() => onToggle(!on)}
          style={({ pressed }) => [styles.grow, pressed && styles.pressed]}
        >
          <View className="min-h-11 flex-row items-center gap-3">
            <View className="size-9 items-center justify-center rounded-full bg-blush">
              <Icon name={bell} size={20} color={colors.plum} />
            </View>
            <Text className="flex-1 text-label-lg text-ink">{words.wizard.remind}</Text>
            <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Switch
                value={on}
                trackColor={{ false: colors.petal, true: colors.plumFill }}
                thumbColor={colors.white}
                ios_backgroundColor={colors.petal}
              />
            </View>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={words.a11y.reminderTime(formatTime12(time))}
          onPress={onChangeTime}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="min-h-11 min-w-[72px] items-center justify-center rounded-full bg-linen-deep px-3">
            <Text className="text-label-lg text-plum">{formatTime12(time)}</Text>
          </View>
        </Pressable>
      </View>
      {denied ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={words.notice.allowNotifications}
          accessibilityHint={words.a11y.settingsHint}
          onPress={() => void Linking.openSettings()}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <Text className="text-body-sm text-plum underline">{words.notice.allowNotifications}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  pressed: { opacity: 0.7 },
});
