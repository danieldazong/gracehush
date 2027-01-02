import type { ReactNode } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { PrimaryButton } from "@/components/PrimaryButton";
import { copy } from "@/constants/copy";
import { radii, spacing } from "@/constants/theme";
import { useColors } from "@/hooks/useColors";

const { done } = copy.onboarding.rhythm;

// iOS draws a wheel 320 wide and at the left of the room it is given, so each gets that width and stands in the middle (2026-12-31).
export const wheelStyle = { width: 320, alignSelf: "center" } as const;

type PickerSheetProps = {
  visible: boolean;
  onClose: () => void;
  // The wheel, mounted only while the sheet is open.
  children: ReactNode;
};

// iOS only: the bottom sheet under a time or a date wheel (Expo UI's spinner: the community iOS picker never reports changes under
// the new architecture), with a Done button. It is a screen-level Modal, so it is never opened from inside another Modal.
export function PickerSheet({ visible, onClose, children }: PickerSheetProps) {
  const colors = useColors();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* A Modal is presented outside the app's root view on iOS, so a SafeAreaView in it needs a provider of its own. */}
      <SafeAreaProvider>
        <View className="flex-1 justify-end bg-veil">
          <Pressable accessibilityRole="button" accessibilityLabel={done} className="flex-1" onPress={onClose} />
          <SafeAreaView edges={["bottom"]} style={[styles.sheet, { backgroundColor: colors.blush }]}>
            {visible ? children : null}
            <PrimaryButton label={done} onPress={onClose} />
          </SafeAreaView>
        </View>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    paddingHorizontal: spacing.screen,
    paddingTop: 16,
    paddingBottom: 8,
  },
});
