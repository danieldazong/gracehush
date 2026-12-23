import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";

import { type PlanPicture, readingPictures, type ReadingPictureKey, shortPlanPictures } from "@/constants/images";
import type { PlanArrangement, PlanSpan, ReadingPlanInfo } from "@/constants/readingPlans";
import { radii } from "@/constants/theme";

type ReadingPictureProps = {
  // One of the reading plans' paintings, or a short plan's two pictures (prompt 54): its square as a square, else its banner.
  picture: ReadingPictureKey | PlanPicture;
  height: number;
  // Rounded on every corner (a row's small square, a plan's banner) or not at all (a card's top, which the card rounds).
  shape: "square" | "top" | "banner";
};

const RADIUS = { square: 12, top: 0, banner: radii.hero } as const;
// Where a banner made from a scene of a person is held: near the scene's top, which keeps every head in the frame.
const HEADS = { top: "12%" } as const;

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

// Any plan's picture: its cover's square (PlanCover), and its page's banner.
export const planSquare = (plan: ReadingPlanInfo): ReadingPictureKey | PlanPicture =>
  plan.kind === "short" ? shortPlanPictures[plan.id] : orderPicture(plan.arrangement);
export const planBanner = (plan: ReadingPlanInfo): ReadingPictureKey | PlanPicture =>
  plan.kind === "short" ? shortPlanPictures[plan.id] : orderBanner(plan.arrangement);

// One of the reading plans' painted pictures (prompt 45), cover-cropped to its frame. Decorative: nothing is said about it.
export function ReadingPicture({ picture, height, shape }: ReadingPictureProps) {
  const own = typeof picture === "string" ? null : picture;
  const source = own === null ? readingPictures[picture as ReadingPictureKey] : shape === "square" ? own.square : own.banner;
  const position = own?.fromTop === true && shape !== "square" ? HEADS : undefined;
  const style = [styles.frame, { height, borderRadius: RADIUS[shape] }, shape === "square" && styles.square];
  return (
    <View style={style} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={source} contentFit="cover" contentPosition={position} style={StyleSheet.absoluteFill} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: "hidden", width: "100%" },
  square: { aspectRatio: 1, width: undefined },
});
