import { colors, darkColors, darkEmotionColors, darkGradients, emotionColors, gradients, type Palette } from "@/constants/theme";
import { useAppearanceStore } from "@/store/appearanceStore";

// Whether the app is in its dark theme now (2027-01-01, the lead; store/appearanceStore.ts).
export function useDark(): boolean {
  return useAppearanceStore((state) => state.scheme) === "dark";
}

// The colours of the theme the app is in, for what a class cannot colour: an icon, a gradient, a style React Native takes as a
// value. A class needs none of this: `bg-linen` and `text-ink` change by themselves (global.css). Import `colors` from the theme
// itself only for what stays the same in both themes.
export function useColors(): Palette {
  return useDark() ? darkColors : colors;
}

export function useGradients(): typeof gradients {
  return useDark() ? darkGradients : gradients;
}

// The feelings' pairs (a badge's ground and its word) in the theme the app is in.
export function useEmotionColors(): typeof emotionColors {
  return useDark() ? darkEmotionColors : emotionColors;
}
