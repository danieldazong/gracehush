import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";

import { copy } from "@/constants/copy";
import { images } from "@/constants/images";

type WordmarkProps = {
  // The spoken form of the lockup. The tab header passes "GraceHush, Journal" with the header role; the two cover
  // screens (Welcome, Sign In) pass nothing, so the wordmark reads as its own text.
  accessibilityLabel?: string;
  accessibilityRole?: "header";
};

// The brand lockup: the mark beside the two-tone "GraceHush" wordmark (Fraunces SemiBold 22, Grace in plum-deep and
// Hush in rosewood). The tab header, the Welcome step and Sign In all draw it, so the brand the person meets on the
// first screen is the one they see every day (2026-11-01). Since 2026-12-31 the mark is the app's own icon as the phone draws
// it (the lead: one logo everywhere). At 34 it stands a little over the name above and below, so it anchors the name instead
// of trailing it. The row stays 40 tall: the two covers count on it where the lockup overlaps their scene. Beside a header's
// buttons on a narrow phone the name is drawn smaller, never cut and never under them (2027-01-01).
export function Wordmark({ accessibilityLabel, accessibilityRole }: WordmarkProps) {
  return (
    <View className="h-10 flex-row items-center gap-2.5">
      <Image source={images.logoMark} contentFit="contain" style={styles.emblem} />
      <Text
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel}
        maxFontSizeMultiplier={1.3}
        numberOfLines={1}
        adjustsFontSizeToFit
        className="shrink font-fraunces-semibold text-[22px] leading-[26px] tracking-[-0.55px] text-plum-deep"
      >
        {copy.header.wordmark.grace}
        <Text className="text-rosewood">{copy.header.wordmark.hush}</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  emblem: { width: 34, height: 34 },
});
