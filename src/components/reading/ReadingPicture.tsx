import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";

import { readingPictures, type ReadingPictureKey } from "@/constants/images";
import type { PlanArrangement, PlanSpan } from "@/constants/readingPlans";
import { radii } from "@/constants/theme";

type ReadingPictureProps = {
  picture: ReadingPictureKey;
  height: number;
  // Rounded on every corner (a row's small square, a plan's banner) or not at all (a card's top, which the card rounds).
  shape: "square" | "top" | "banner";
};

const RADIUS = { square: 12, top: 0, banner: radii.hero } as const;

// The picture an order or a pace is known by.
export const orderPicture = (arrangement: PlanArrangement): ReadingPictureKey => `order-${arrangement}`;
// The order's banner, at the top of a plan's screen (2026-12-18).
export const orderBanner = (arrangement: PlanArrangement): ReadingPictureKey => `banner-${arrangement}`;
export const pacePicture = (span: PlanSpan): ReadingPictureKey =>
  ({
    "6_months": "pace-6-months",
    "1_year": "pace-1-year",
    "2_years": "pace-2-years",
    "3_years": "pace-3-years",
    "4_years": "pace-4-years",
  })[span] as ReadingPictureKey;

// One of the reading plans' painted pictures (prompt 45), cover-cropped to its frame. Decorative: nothing is said about it.
export function ReadingPicture({ picture, height, shape }: ReadingPictureProps) {
  const style = [styles.frame, { height, borderRadius: RADIUS[shape] }, shape === "square" && styles.square];
  return (
    <View style={style} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={readingPictures[picture]} contentFit="cover" style={StyleSheet.absoluteFill} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: "hidden", width: "100%" },
  square: { aspectRatio: 1, width: undefined },
});
