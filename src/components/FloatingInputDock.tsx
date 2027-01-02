import { useIsFocused, useNavigation } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { GlassSurface } from "@/components/GlassSurface";
import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { penIcon } from "@/constants/icons";
import { layout, shadows } from "@/constants/theme";
import { useColors, useDark } from "@/hooks/useColors";
import type { RootStackScreenProps } from "@/navigation/types";

const icons = {
  pen: penIcon,
  mic: { android: "mic", ios: "mic.fill" },
} satisfies Record<string, SymbolViewProps["name"]>;

// Rendered once, inside the tab bar, so it stays mounted while the tabs change. Its position is
// relative to the bar, so it follows the bar's real height and the bottom inset. Since prompt 42 it shows on Prayers alone
// (GracehushTabBar's TABS_WITHOUT_DOCK), and there it opens New Entry for an entry of the person's own, a prayer request by
// their choice (prompt 44: `origin: "prayers"`).
export function FloatingInputDock() {
  // Inside the tab bar, the navigation object is the one of the MainTabs route.
  const colors = useColors();
  const dark = useDark();
  const navigation = useNavigation<RootStackScreenProps<"MainTabs">["navigation"]>();
  const isFocused = useIsFocused();
  // Blocks a second tap before NewEntry has taken focus. It resets when the tabs are focused again.
  const opening = useRef(false);

  useEffect(() => {
    if (isFocused) {
      opening.current = false;
    }
  }, [isFocused]);

  function open(mode: "speak" | "write") {
    if (opening.current) {
      return;
    }
    opening.current = true;
    navigation.navigate("NewEntry", { mode, origin: "prayers" });
  }

  // box-none: the empty space around the two buttons stays tappable for the screen underneath.
  // The two buttons are one size with one icon style: the mic is the solid plum one, the main action, and the pen
  // wears the tab bar's glass, rim and halo. They stand in a column at the right edge, the pen above the mic, so the
  // space above the tab bar stays clear and the mic stays nearest the thumb, between the glass pen and the glass bar.
  return (
    <View pointerEvents="box-none" className="flex-col items-center gap-2" style={styles.dock}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={copy.dock.write}
        onPress={() => open("write")}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <View className="items-center justify-center" style={styles.button}>
          <GlassSurface material="bar" />
          <View
            className={dark ? "absolute inset-0 rounded-full border border-white/15" : "absolute inset-0 rounded-full border border-white/80"}
            style={shadows.glass}
          />
          <Icon name={icons.pen} size={26} color={colors.plum} />
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={copy.dock.speak}
        onPress={() => open("speak")}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <View className="items-center justify-center rounded-full bg-plum" style={[styles.button, shadows.orb]}>
          <Icon name={icons.mic} size={26} color="white" />
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: {
    position: "absolute",
    right: layout.screenPadding,
    bottom: "100%",
    marginBottom: layout.dockOffset,
  },
  button: { width: layout.dockOrb, height: layout.dockOrb },
  pressed: { transform: [{ scale: 0.96 }] },
});
