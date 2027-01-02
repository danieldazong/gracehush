import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ReadingPicture } from "@/components/reading/ReadingPicture";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import type { PlanPicture, ReadingPictureKey } from "@/constants/images";
import { gradients } from "@/constants/theme";

type HeroPicture = ReadingPictureKey | PlanPicture | null;

type ReadingHeroFrameProps = {
  children: ReactNode;
  // The painting across its top: the hero's, the finish's on the finish card (prompt 49), a plan's own on its card (2026-12-28), or
  // none, the plain plum, while no plan is known yet.
  picture?: HeroPicture;
};

const PICTURE_HEIGHT = 180;

// The reading plans' hero card (2026-12-18, the owner's redesign: art first, as Spotify's pages open, in GraceHush's own look): a
// plum-deep card like Scholar's hero, the reading plans' painting across its top, 180 high, melting into the plum as the word
// card's scene does (gradients.readingHeroFade), and the words and the actions over the painting's foot. They start 56 above
// it, where the fade is already dark enough for white text, and a long title grows down into the plain plum, never up into the
// clear picture. A plan's card on My plans, the invitation to start a plan, their loading state, the finish card (prompt 49) and
// the whole Bible's card on Find (2026-12-23) share it.
// The painting is decorative.
export function ReadingHeroFrame({ children, picture = "hero" }: ReadingHeroFrameProps) {
  return (
    <View className="overflow-hidden rounded-hero bg-plum-deep">
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {picture !== null ? <ReadingPicture picture={picture} height={PICTURE_HEIGHT} shape="top" /> : <View style={styles.noPicture} />}
        <LinearGradient
          pointerEvents="none"
          colors={gradients.readingHeroFade.colors}
          locations={gradients.readingHeroFade.locations}
          style={StyleSheet.absoluteFill}
        />
      </View>
      <View className="-mt-14 px-4 pb-4">{children}</View>
    </View>
  );
}

// The hero while the plans, or the lead plan's file, load: the same card, with soft bars where the words will be. It draws the plan's
// painting once the plan is known, and none before, so one painting never flashes in another's place.
export function ReadingHeroLoading({ picture = null }: { picture?: HeroPicture }) {
  return (
    <View accessible accessibilityLabel={copy.bible.a11y.loading}>
      <ReadingHeroFrame picture={picture}>
        <View className="gap-3 opacity-20">
          <Skeleton height={12} width="35%" radius={6} />
          <Skeleton height={24} width="70%" radius={8} />
          <Skeleton height={48} width="60%" radius={24} />
        </View>
      </ReadingHeroFrame>
    </View>
  );
}

type HeroPillProps = {
  label: string;
  // White with plum-deep words on the plum-deep hero (Scholar's hero button); plum with white words on a white card.
  tone: "dark" | "light";
  // A real button with these; without them a picture of what the whole card does, which is the button.
  onPress?: () => void;
  hint?: string;
};

// A reading card's action, 48 high so it sits level with the round play button beside it.
export function HeroPill({ label, tone, onPress, hint }: HeroPillProps) {
  const pill = (
    <View
      className={
        tone === "dark"
          ? "keep-light min-h-12 justify-center rounded-full bg-white px-5"
          : "min-h-12 justify-center rounded-full bg-plum px-5"
      }
    >
      <Text className={tone === "dark" ? "text-label-lg text-plum-deep" : "text-label-lg text-white"}>{label}</Text>
    </View>
  );
  if (onPress === undefined) return <View className="shrink">{pill}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [styles.shrink, pressed && styles.pressed]}
    >
      {pill}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  noPicture: { height: PICTURE_HEIGHT },
  shrink: { flexShrink: 1 },
  pressed: { opacity: 0.85 },
});
