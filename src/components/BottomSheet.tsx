import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { copy } from "@/constants/copy";
import { colors, radii, shadows } from "@/constants/theme";

type BottomSheetProps = {
  visible: boolean;
  onClose: () => void;
  // Called once the sheet has finished closing. iOS only (React Native reports it when the modal is gone; Android has no such
  // event). A choice made in a sheet that opens another Modal waits for it, because iOS cannot present one Modal while another is
  // still on its way out.
  onDismiss?: () => void;
  // False leaves the screen behind the sheet as it is, with no veil over it: for a sheet whose choices show there at once (the
  // Bible reader's settings). A tap beside the sheet closes it all the same.
  scrim?: boolean;
  children: ReactNode;
};

type SheetFrameProps = {
  // The room left free above the sheet: the status bar's inset.
  top: number;
  onClose: () => void;
  scrim?: boolean;
  // Held under what scrolls, so it stays on screen however tall the rest is.
  footer?: ReactNode;
  children: ReactNode;
};

// A sheet as it is drawn: the veil that closes it, the blush surface with its handle, and what it holds, which scrolls when it is taller
// than the room above the keyboard. BottomSheet presents it in a Modal; an invitation's card (InvitationCard, 2026-12-30) draws it in
// a screen that the navigator presents over the app.
export function SheetFrame({ top, onClose, scrim = true, footer, children }: SheetFrameProps) {
  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.root, { paddingTop: top }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={copy.common.close}
        className={scrim ? "absolute inset-0 bg-ink/40" : "absolute inset-0"}
        onPress={onClose}
      />
      <SafeAreaView edges={["bottom"]} style={[styles.sheet, shadows.sheet, !scrim && styles.lifted]}>
        <View style={styles.handle} />
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
        {footer}
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

export function BottomSheet({ visible, onClose, onDismiss, scrim = true, children }: BottomSheetProps) {
  const { top } = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
      onDismiss={onDismiss}
    >
      {/* A Modal is presented outside the app's root view on iOS, so a SafeAreaView in it needs a provider of its own. */}
      <SafeAreaProvider>
        <SheetFrame top={top} onClose={onClose} scrim={scrim}>
          {children}
        </SheetFrame>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  // flexShrink lets a tall sheet fit the space above the keyboard, so the ScrollView inside scrolls.
  sheet: {
    flexShrink: 1,
    backgroundColor: colors.blush,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    borderTopWidth: 1,
    borderTopColor: colors.petal,
    padding: 24,
  },
  // With no veil the sheet's own shadow is all that lifts it off the page behind.
  lifted: { shadowOpacity: 0.16, shadowRadius: 24, elevation: 16 },
  handle: {
    alignSelf: "center",
    width: 48,
    height: 6,
    borderRadius: radii.full,
    backgroundColor: colors.petal,
    marginBottom: 20,
  },
});
