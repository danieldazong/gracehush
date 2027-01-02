import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";

import { planSquare, ReadingPicture } from "@/components/reading/ReadingPicture";
import { copy } from "@/constants/copy";
import type { ReadingPlanInfo } from "@/constants/readingPlans";
import { colors, coverInk, coverTints, fonts, radii } from "@/constants/theme";
import {
  COVER_DESCENT,
  COVER_MARGIN,
  COVER_TRACKING,
  coverFade,
  coverLayout,
  type CoverWords,
} from "@/utils/coverLayout";

// A plan of the catalog, or the whole Bible's card, which opens the wizard.
export type CoverPlan = ReadingPlanInfo | "whole";

// A short plan's own words, or how long a whole-Bible plan takes: its painting says the order, and the row's title both.
function wordsOf(plan: CoverPlan): CoverWords {
  if (plan === "whole") return copy.reading.find.wholeBible.cover;
  return plan.kind === "short" ? copy.reading.find.plans[plan.id].cover : { word: copy.reading.names.span[plan.span] };
}

function tintOf(plan: CoverPlan): string {
  return plan !== "whole" && plan.kind === "short" ? coverTints[plan.season ?? plan.group] : colors.plumDeepFill;
}

// Room under a line's box, in points: iOS cuts text at its box, and the foot of an italic g reaches the very edge of it.
const SPARE = 2;

type PlanCoverProps = { plan: CoverPlan; size: number };

// A plan's cover (2026-12-23, the owner's request: every plan a look of its own, with its word on it): the painting, melting at its
// foot into the colour of its group or its season, and over it the plan's key word, one size on every cover, with a small line above
// it on a cover big enough to read one (utils/coverLayout.ts). It names what a plan leads to ("Peace"), never in large
// letters what a person carries, and never puts "God" alone over a person. The words are part of the picture: they keep their size
// when the phone's text grows, and a screen reader hears the title beside the cover instead.
export function PlanCover({ plan, size }: PlanCoverProps) {
  const { lines, fade } = coverLayout(wordsOf(plan), size);
  return (
    <View
      style={[styles.cover, { height: size, width: size }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <ReadingPicture picture={plan === "whole" ? "hero" : planSquare(plan)} height={size} shape="square" />
      <LinearGradient pointerEvents="none" colors={coverFade(tintOf(plan))} locations={fade} style={StyleSheet.absoluteFill} />
      {lines.map((line) => (
        <Text
          key={line.text}
          allowFontScaling={false}
          numberOfLines={1}
          style={[
            styles.line,
            line.small ? styles.small : styles.word,
            {
              bottom: (line.baseline - COVER_DESCENT * line.size) * size - SPARE,
              fontSize: line.size * size,
              left: COVER_MARGIN * size,
              letterSpacing: line.small ? 0 : COVER_TRACKING * line.size * size,
            },
          ]}
        >
          {line.text}
        </Text>
      ))}
      <View pointerEvents="none" style={styles.rim} />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { borderRadius: radii.input, overflow: "hidden" },
  line: { includeFontPadding: false, paddingBottom: SPARE, position: "absolute" },
  word: { color: coverInk.word, fontFamily: fonts.frauncesSemibold },
  small: { color: coverInk.line, fontFamily: fonts.frauncesItalic },
  // A hair of light around the picture, so a pale painting keeps its edge on the linen.
  rim: { ...StyleSheet.absoluteFill, borderColor: `${colors.white}1A`, borderRadius: radii.input, borderWidth: 1 },
});
