import { useState, type ReactElement } from "react";
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from "react-native";

import { FRIENDS_SHOWN } from "@/constants/app";
import { copy } from "@/constants/copy";

type CardListProps<T> = {
  title: string;
  items: T[];
  keyOf: (item: T) => string;
  card: (item: T) => ReactElement | null;
  // Where the list begins in the view.
  onLayout?: (event: LayoutChangeEvent) => void;
};

// One list of the Friends view, or nothing when it is empty: its title, FRIENDS_SHOWN cards, then "Show all", as the lists of people.
export function CardList<T>({ title, items, keyOf, card, onLayout }: CardListProps<T>) {
  const [all, setAll] = useState(false);
  if (items.length === 0) return null;
  const shown = all ? items : items.slice(0, FRIENDS_SHOWN);
  return (
    <View className="gap-3" onLayout={onLayout}>
      <Text accessibilityRole="header" className="text-section text-plum-deep">
        {title}
      </Text>
      {shown.map((item) => (
        <View key={keyOf(item)}>{card(item)}</View>
      ))}
      {shown.length < items.length ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.friends.people.showAll}
          onPress={() => setAll(true)}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        >
          <View className="min-h-11 justify-center">
            <Text className="text-label-md text-plum">{copy.friends.people.showAll}</Text>
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  link: { alignSelf: "flex-start" },
  pressed: { opacity: 0.6 },
});
