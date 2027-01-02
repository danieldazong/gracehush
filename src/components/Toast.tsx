import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { layout } from "@/constants/theme";
import { useEmotionColors } from "@/hooks/useColors";
import { useAnnounce } from "@/hooks/useAnnounce";
import { useTabBarClearance } from "@/hooks/useTabScreenBottomPadding";

const FADE_MS = 200;

const icons = {
  check: { android: "check", ios: "checkmark" },
} satisfies Record<string, SymbolViewProps["name"]>;

type ToastProps = {
  message: string;
  visible: boolean;
  // "done" confirms something, in sage with a check. "note" (prompt 51) says plainly that something could not be done: white,
  // with no check, which would read as done.
  tone?: "done" | "note";
  // How far above the foot of the screen it floats, on a screen with no tab bar and no dock (the Bible's chapter, prompt 52).
  bottom?: number;
};

// A short line that floats above the input dock, a confirmation most often. The screen owns the timer that keeps
// `visible` true. It disappears on its own, so it announces itself: a live region on Android and
// announceForAccessibility on iOS.
export function Toast({ message, visible, tone = "done", bottom }: ToastProps) {
  const emotionColors = useEmotionColors();
  const [opacity] = useState(() => new Animated.Value(0));
  // Mounted from the moment `visible` turns true until the fade-out ends. An Android live region
  // announces content that appears, not an opacity change, so nothing is rendered the rest of the time.
  const [mounted, setMounted] = useState(visible);

  if (visible && !mounted) {
    setMounted(true);
  }

  useAnnounce(visible ? message : null);
  // The floating tab bar covers the end of the scene, and the dock sits above the bar.
  const barClearance = useTabBarClearance();

  useEffect(() => {
    if (!mounted) {
      return;
    }
    Animated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration: FADE_MS,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !visible) {
        setMounted(false);
      }
    });
  }, [mounted, visible, opacity]);

  if (!mounted) {
    return null;
  }

  return (
    <View
      pointerEvents="none"
      style={[styles.anchor, { bottom: bottom ?? barClearance + layout.dockOffset + layout.dockHeight + 12 }]}
    >
      <Animated.View
        accessible
        accessibilityLabel={message}
        accessibilityLiveRegion="polite"
        style={{ opacity }}
      >
        {tone === "note" ? (
          <View className="mx-screen rounded-hero border border-petal bg-card px-4 py-2.5">
            <Text className="text-center text-label-md text-ink">{message}</Text>
          </View>
        ) : (
          <View className="flex-row items-center gap-2 rounded-full border border-sage/30 bg-grateful-bg px-4 py-2.5">
            <Icon name={icons.check} size={14} color={emotionColors.grateful.fg} />
            <Text className="text-label-md text-grateful-fg">{message}</Text>
          </View>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Clears the dock: its top edge is dockOffset + dockHeight above the floating bar, and the anchor adds 12 (the bottom
  // offset is set where the bar's clearance is known).
  anchor: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
  },
});
