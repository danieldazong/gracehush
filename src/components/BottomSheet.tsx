import type { SymbolViewProps } from "expo-symbols";
import { type ReactNode, useMemo, useState } from "react";
import {
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { radii, shadows } from "@/constants/theme";
import { useColors } from "@/hooks/useColors";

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
  // An X at the top right, for a sheet that has no button of its own to leave it (the menus).
  closeButton?: boolean;
  children: ReactNode;
};

const close = { android: "close", ios: "xmark" } satisfies SymbolViewProps["name"];

// The room round what a sheet holds, and the strip at its top with the handle.
const PADDING = 24;
const HANDLE = { width: 48, height: 6 };
const STRIP = PADDING + HANDLE.height + 20;
// Let go this far past its top a sheet closes, or after a shorter flick this fast (points a millisecond).
const PULL = 56;
const FLICK = { distance: 12, speed: 0.9 };

type SheetFrameProps = {
  // The room left free above the sheet (the status bar's inset) and the home indicator's, under what it holds.
  top: number;
  bottom: number;
  onClose: () => void;
  scrim?: boolean;
  closeButton?: boolean;
  // Held under what scrolls, so it stays on screen however tall the rest is.
  footer?: ReactNode;
  children: ReactNode;
};

// A sheet as it is drawn: the veil that closes it, the blush surface with its handle, and what it holds, which scrolls when it is taller
// than the room above the keyboard. BottomSheet presents it in a Modal; an invitation's card (InvitationCard, 2026-12-30) draws it in
// a screen that the navigator presents over the app.
//
// It is swiped down to close (2026-12-31, the owner: it had a handle and no swipe). On iOS a pull goes past the top of what scrolls (the
// bounce), wherever the finger is, and the whole sheet follows it: the sheet moves down by the pull and what it holds up by as much, so
// nothing slides inside it. Let go short of PULL, or refused by `onClose`, it goes back up by itself. Android has no bounce: there the
// veil, the X and the back key close it.
export function SheetFrame({ top, bottom, onClose, scrim = true, closeButton = false, footer, children }: SheetFrameProps) {
  const colors = useColors();
  const [scrollY] = useState(() => new Animated.Value(0));
  const onScroll = useMemo(
    () => Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true }),
    [scrollY],
  );
  const pulled = useMemo(() => scrollY.interpolate({ inputRange: [-1, 0, 1], outputRange: [1, 0, 0] }), [scrollY]);
  const held = useMemo(() => scrollY.interpolate({ inputRange: [-1, 0, 1], outputRange: [-1, 0, 0] }), [scrollY]);
  // The free room at the foot scrolls with the rest, so a sheet taller than the screen runs to the screen's edge, with no empty band
  // under a row that is cut (2026-12-31). Under a footer it is the footer's.
  const foot = { paddingBottom: PADDING + bottom };
  // The sheet's own surface and the line along its top, in the theme's colours.
  const surface = { backgroundColor: colors.blush, borderTopColor: colors.petal };

  function letGo({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    // With the keyboard up nothing that is being typed goes by a pull.
    if (Keyboard.isVisible()) return;
    const past = -nativeEvent.contentOffset.y;
    const speed = -(nativeEvent.velocity?.y ?? 0);
    if (past > PULL || (past > FLICK.distance && speed > FLICK.speed)) onClose();
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.root, { paddingTop: top }]}>
      <Pressable
        accessible={!closeButton}
        accessibilityRole="button"
        accessibilityLabel={copy.common.close}
        className={scrim ? "absolute inset-0 bg-veil" : "absolute inset-0"}
        onPress={onClose}
      />
      <Animated.View
        style={[styles.sheet, surface, shadows.sheet, !scrim && styles.lifted, { transform: [{ translateY: pulled }] }]}
      >
        <Animated.ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={onScroll}
          onScrollEndDrag={letGo}
          contentContainerStyle={[styles.content, footer === undefined && foot]}
        >
          <Animated.View style={{ transform: [{ translateY: held }] }}>{children}</Animated.View>
        </Animated.ScrollView>
        {footer !== undefined ? <View style={[styles.footer, foot]}>{footer}</View> : null}
        {/* Over what scrolls, which passes under it; a pull on the strip goes through to the scroll. */}
        <View pointerEvents="box-none" style={[styles.strip, { backgroundColor: colors.blush }]}>
          <View pointerEvents="none" style={[styles.handle, { backgroundColor: colors.petal }]} />
          {closeButton ? (
            <View pointerEvents="box-none" style={styles.close}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={copy.common.close}
                onPress={onClose}
                style={({ pressed }) => pressed && styles.pressed}
              >
                {/* The circle is 36 and the touch area 44. */}
                <View className="size-11 items-center justify-center">
                  <View className="size-9 items-center justify-center rounded-full bg-linen-deep">
                    <Icon name={close} size={18} color={colors.mauve} />
                  </View>
                </View>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

export function BottomSheet({ visible, onClose, onDismiss, scrim = true, closeButton, children }: BottomSheetProps) {
  const { top, bottom } = useSafeAreaInsets();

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
      {/* A Modal is presented outside the app's root view on iOS, so a safe area read in it needs a provider of its own. */}
      <SafeAreaProvider>
        <SheetFrame top={top} bottom={bottom} onClose={onClose} scrim={scrim} closeButton={closeButton}>
          {children}
        </SheetFrame>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  // flexShrink lets a tall sheet fit the space above the keyboard, so the ScrollView inside scrolls. The sheet's room at its sides is
  // the scroll's own, so a finger on it pulls the sheet too.
  sheet: {
    flexShrink: 1,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    borderTopWidth: 1,
  },
  // With no veil the sheet's own shadow is all that lifts it off the page behind.
  lifted: { shadowOpacity: 0.16, shadowRadius: 24, elevation: 16 },
  content: { paddingTop: STRIP, paddingHorizontal: PADDING },
  footer: { paddingHorizontal: PADDING },
  strip: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: STRIP,
    alignItems: "center",
    paddingTop: PADDING,
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
  },
  handle: { ...HANDLE, borderRadius: radii.full },
  // The circle ends where the sheet's cards end, level with the handle.
  close: { position: "absolute", top: 5, right: PADDING - 4 },
  pressed: { opacity: 0.6 },
});
