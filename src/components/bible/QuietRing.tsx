import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View, type ViewStyle } from "react-native";

import { PLAYER_UPDATE_MS } from "@/constants/audio";
import { useColors } from "@/hooks/useColors";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import { useReadingPlayerStore } from "@/store/readingPlayerStore";

const SIZE = 56;
const STROKE = 4;

// The ring of a silence in a guided prayer (prompt 58): it fills over the silence's length, so a person who has finished, or wants a moment
// more, sees how much is left without a number. Before and after its turn it is only its track. It is two half rings, each turning out from
// behind its own half's edge, because the app has no SVG and Expo Go no Skia. It follows the player's reports, so it stops when the prayer is
// paused. Under Reduce Motion the ring of the silence is whole and still. It says nothing to a screen reader: "Take a moment" stands under it.
export function QuietRing({ ms, isNow }: { ms: number; isNow: boolean }) {
  const colors = useColors();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.ring}>
      <View style={[styles.whole, styles.circle, { borderColor: colors.petal }]} />
      {isNow ? <Fill ms={ms} /> : null}
    </View>
  );
}

function Fill({ ms }: { ms: number }) {
  const colors = useColors();
  const fill = { borderColor: colors.plum };
  const reduceMotion = useReduceMotion();
  const heardMs = useReadingPlayerStore((state) => state.positionMs);
  const [progress] = useState(() => new Animated.Value(0));
  const share = reduceMotion ? 1 : Math.min(1, heardMs / ms);
  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(1);
      return undefined;
    }
    // From report to report, so it moves evenly.
    const step = Animated.timing(progress, { toValue: share, duration: PLAYER_UPDATE_MS, easing: Easing.linear, useNativeDriver: true });
    step.start();
    return () => step.stop();
  }, [progress, share, reduceMotion]);

  // A half's own half of the silence. Before it nothing of that half shows, or a hair of it would stand at the clip's edge.
  const turnFrom = (start: number) => ({
    opacity: progress.interpolate({ inputRange: [start, start + 0.001], outputRange: [0, 1], extrapolate: "clamp" }),
    transform: [
      {
        rotate: progress.interpolate({
          inputRange: [start, start + 0.5],
          outputRange: ["-180deg", "0deg"],
          extrapolate: "clamp",
        }),
      },
    ],
  });
  return (
    <>
      <View style={styles.rightHalf}>
        <Animated.View style={[styles.wholeFromRight, turnFrom(0)]}>
          <View style={styles.rightHalf}>
            <View style={[styles.wholeFromRight, styles.circle, fill]} />
          </View>
        </Animated.View>
      </View>
      <View style={styles.leftHalf}>
        <Animated.View style={[styles.whole, turnFrom(0.5)]}>
          <View style={styles.leftHalf}>
            <View style={[styles.whole, styles.circle, fill]} />
          </View>
        </Animated.View>
      </View>
    </>
  );
}

const whole: ViewStyle = { position: "absolute", top: 0, left: 0, width: SIZE, height: SIZE };
const styles = StyleSheet.create({
  ring: { width: SIZE, height: SIZE },
  whole,
  // Inside the right half's clip the ring's centre stays its own.
  wholeFromRight: { ...whole, left: -SIZE / 2 },
  leftHalf: { ...whole, width: SIZE / 2, overflow: "hidden" },
  rightHalf: { ...whole, left: SIZE / 2, width: SIZE / 2, overflow: "hidden" },
  // One color all round, and clipped to itself: iOS then draws the border itself, smooth at every angle. A border of two colors, or one that is
  // not clipped, is a picture it turns pixel by pixel, with a jagged edge (seen on the iPhone, 2026-12-25).
  circle: { borderRadius: SIZE / 2, borderWidth: STROKE, overflow: "hidden" },
});
