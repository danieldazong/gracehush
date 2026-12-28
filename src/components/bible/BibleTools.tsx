import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, View } from "react-native";

import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";
import type { RootStackParamList } from "@/navigation/types";

const icons = {
  search: { android: "search", ios: "magnifyingglass" },
  marks: { android: "bookmark", ios: "bookmark" },
} satisfies Record<string, SymbolViewProps["name"]>;

// The Bible's search and what the person highlighted or saved, at the right end of the Bible tab's header and, since 2026-12-28, of a
// reading plan's day.
export function BibleTools() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  return (
    <View className="-mr-2.5 flex-row">
      <Tool icon={icons.search} label={copy.bible.search.title} onPress={() => navigation.navigate("BibleSearch")} />
      <Tool icon={icons.marks} label={copy.bible.marks.title} onPress={() => navigation.navigate("BibleMarks")} />
    </View>
  );
}

function Tool({ icon, label, onPress }: { icon: SymbolViewProps["name"]; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="size-11 items-center justify-center">
        <Icon name={icon} size={22} color={colors.plum} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({ pressed: { opacity: 0.6 } });
