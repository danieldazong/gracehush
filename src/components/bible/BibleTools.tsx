import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, View } from "react-native";

import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { useReaderLook } from "@/hooks/useReaderLook";
import type { RootStackParamList } from "@/navigation/types";

const icons = {
  search: { android: "search", ios: "magnifyingglass" },
  marks: { android: "bookmark", ios: "bookmark" },
} satisfies Record<string, SymbolViewProps["name"]>;

// The Bible's search and what the person highlighted or saved, in the Bible tab's header and, since 2026-12-28, a reading plan's
// day's, before the reader's gear, which ends the header since 2026-12-29. They stand on the reader's page, so they take its theme's
// colour.
export function BibleTools() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { accent } = useReaderLook();
  return (
    <View className="flex-row">
      <Tool icon={icons.search} color={accent} label={copy.bible.search.title} onPress={() => navigation.navigate("BibleSearch")} />
      <Tool icon={icons.marks} color={accent} label={copy.bible.marks.title} onPress={() => navigation.navigate("BibleMarks")} />
    </View>
  );
}

function Tool({ icon, color, label, onPress }: { icon: SymbolViewProps["name"]; color: string; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="size-11 items-center justify-center">
        <Icon name={icon} size={22} color={color} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({ pressed: { opacity: 0.6 } });
