import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { CARD_GAP, SHELF_CARD_WIDTH } from "@/components/reading/PlanCard";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { layout } from "@/constants/theme";

const words = copy.reading.find;

type PlanShelfProps = {
  title: string;
  // What "See all" opens, for a screen reader: "See all plans", "See all, Faith".
  seeAllLabel: string;
  onSeeAll: () => void;
  // The shelf's cards (PlanCard, SHELF_CARD_WIDTH wide); null while they load.
  children: ReactNode;
};

// A shelf of plans (prompt 54): "Find a plan" on the Bible home, and since 2026-12-23 one for each group on Find. One heading with
// "See all", and one row of covers to swipe, which runs to the screen's edges over the page's own side padding.
export function PlanShelf({ title, seeAllLabel, onSeeAll, children }: PlanShelfProps) {
  const { width } = useWindowDimensions();
  const side = width < layout.narrowBreakpoint ? layout.screenPaddingNarrow : layout.screenPadding;
  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between gap-3">
        <Text accessibilityRole="header" className="shrink text-section text-plum-deep">
          {title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={seeAllLabel}
          onPress={onSeeAll}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="min-h-11 justify-center pl-4">
            <Text className="text-label-lg text-plum">{words.seeAll}</Text>
          </View>
        </Pressable>
      </View>
      {children === null ? (
        <View accessible accessibilityLabel={words.a11y.loading} style={[styles.row, styles.clip]}>
          {[0, 1, 2, 3].map((index) => (
            <Skeleton key={index} height={SHELF_CARD_WIDTH} width={SHELF_CARD_WIDTH} radius={12} />
          ))}
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          snapToInterval={SHELF_CARD_WIDTH + CARD_GAP}
          snapToAlignment="start"
          style={{ marginHorizontal: -side }}
          contentContainerStyle={[styles.row, { paddingHorizontal: side }]}
        >
          {children}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: CARD_GAP },
  clip: { overflow: "hidden" },
  pressed: { opacity: 0.7 },
});
