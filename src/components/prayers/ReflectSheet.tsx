import type { SymbolViewProps } from "expo-symbols";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";
import { PrimaryButton } from "@/components/PrimaryButton";
import { copy } from "@/constants/copy";
import { shadows } from "@/constants/theme";
import { useAnnounce } from "@/hooks/useAnnounce";
import { usePulse } from "@/hooks/usePulse";

const icons = {
  reflect: { android: "auto_awesome", ios: "sparkles" },
} satisfies Record<string, SymbolViewProps["name"]>;

const { reflect: text } = copy.prayers;

export type ReflectSheetProps = {
  visible: boolean;
  // The handoff of up to three seconds is running: the sheet shows its mark and cannot be closed.
  preparing: boolean;
  // The free plan's line under the question.
  free: boolean;
  onConfirm: () => void;
  onClose: () => void;
  // Once the sheet has gone (iOS): what was decided while it closed goes on (hooks/useReflectSheet.ts).
  onDismiss: () => void;
};

// What the sheet holds: the question, or the handoff's mark (New Entry's processing orb, smaller, inside the sheet).
function Body({
  preparing,
  free,
  onConfirm,
  onCancel,
}: {
  preparing: boolean;
  free: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const haloScale = usePulse(1.08, preparing);
  useAnnounce(preparing ? text.preparing : null);
  if (preparing) {
    return (
      <View accessible accessibilityLabel={text.preparing} className="items-center gap-4 py-6">
        <View className="items-center justify-center" style={styles.pulse}>
          <Animated.View style={[styles.halo, { transform: [{ scale: haloScale }] }]}>
            <View className="flex-1 rounded-full bg-plum/15" />
          </Animated.View>
          <View className="items-center justify-center rounded-full bg-plum" style={[styles.mark, shadows.orb]}>
            <Icon name={icons.reflect} size={28} color="white" />
          </View>
        </View>
        <Text className="text-center text-section text-plum-deep">{text.preparing}</Text>
      </View>
    );
  }
  return (
    <View className="gap-4">
      <Text accessibilityRole="header" className="text-headline text-plum-deep">
        {text.title}
      </Text>
      <Text className="text-body text-ink">{text.body}</Text>
      {free ? <Text className="text-body-sm text-mauve">{text.free}</Text> : null}
      <PrimaryButton label={text.confirm} onPress={onConfirm} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={text.cancel}
        className="min-h-11 items-center justify-center"
        onPress={onCancel}
      >
        <Text className="btn-text__label">{text.cancel}</Text>
      </Pressable>
    </View>
  );
}

// "Reflect on this" asks first (prompt 42), and then the same sheet holds the handoff of up to three seconds: one sheet, so no
// second Modal has to open while the first is leaving (iOS presents one at a time). Shared by Prayers and Today (prompt 44);
// hooks/useReflectSheet.ts drives it. While the handoff runs the sheet cannot be closed: Reflection, the Paywall or the screen's
// notice follows within three seconds.
export function ReflectSheet({ visible, preparing, free, onConfirm, onClose, onDismiss }: ReflectSheetProps) {
  return (
    <BottomSheet
      visible={visible}
      onClose={() => {
        if (!preparing) onClose();
      }}
      onDismiss={onDismiss}
    >
      <Body preparing={preparing} free={free} onConfirm={onConfirm} onCancel={onClose} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  pulse: { width: 96, height: 96 },
  halo: { position: "absolute", width: 96, height: 96 },
  mark: { width: 64, height: 64 },
});
