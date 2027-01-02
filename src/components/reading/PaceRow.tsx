import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { pacePicture, ReadingPicture } from "@/components/reading/ReadingPicture";
import { copy } from "@/constants/copy";
import type { PlanSpan } from "@/constants/readingPlans";
import { useColors } from "@/hooks/useColors";

const chevron = { android: "chevron_right", ios: "chevron.right" } satisfies SymbolViewProps["name"];
const PICTURE = 72;

// The whole Bible at one pace, under Find plans (2026-12-28): the pace's painting, its name and its honest line, as the wizard's first
// step says them. One button.
export function PaceRow({ span, onPress }: { span: PlanSpan; onPress: () => void }) {
  const colors = useColors();
  const { title, body } = copy.reading.wizard.pace[span];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${body}`}
      accessibilityHint={copy.reading.a11y.planHint}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="card flex-row items-center gap-3 p-3">
        <View style={styles.picture}>
          <ReadingPicture picture={pacePicture(span)} height={PICTURE} shape="square" />
        </View>
        <View className="flex-1 gap-1">
          <Text className="text-label-lg text-ink">{title}</Text>
          <Text className="text-body-sm text-mauve">{body}</Text>
        </View>
        <Icon name={chevron} size={18} color={colors.mauve} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  picture: { width: PICTURE },
  pressed: { opacity: 0.7 },
});
