import { Appearance as Native } from "react-native";
import { colorScheme } from "react-native-css";

import { type Appearance, type Scheme, useAppearanceStore } from "@/store/appearanceStore";

// The theme in front (2027-01-01, the lead). Three things follow one choice: the phone's own parts (the keyboard, a date wheel,
// the glass of the tab bar), through React Native's Appearance; every class, through react-native-css, whose dark values are in
// global.css; and what a component colours by itself, through the store's `scheme` (hooks/useColors.ts).
function show(scheme: Scheme): void {
  colorScheme.set(scheme);
  if (useAppearanceStore.getState().scheme !== scheme) useAppearanceStore.getState().setScheme(scheme);
}

const ofPhone = (): Scheme => (Native.getColorScheme() === "dark" ? "dark" : "light");

function apply(appearance: Appearance): void {
  // "unspecified" hands the choice back to the phone's own setting.
  Native.setColorScheme(appearance === "system" ? "unspecified" : appearance);
  show(appearance === "system" ? ofPhone() : appearance);
}

let started = false;

// Once, when the app's code loads and before anything is drawn: the saved choice is applied the moment the store has read it
// (its listeners run before React draws the first screen, so nobody sees a light screen turn dark), then every new choice, and
// the phone's own change while the choice is "system".
export function startAppearance(): void {
  if (started) return;
  started = true;
  useAppearanceStore.persist.onFinishHydration((state) => apply(state.appearance));
  if (useAppearanceStore.persist.hasHydrated()) apply(useAppearanceStore.getState().appearance);
  useAppearanceStore.subscribe((now, before) => {
    if (now.appearance !== before.appearance) apply(now.appearance);
  });
  Native.addChangeListener(({ colorScheme: ofThePhone }) => {
    if (useAppearanceStore.getState().appearance === "system") show(ofThePhone === "dark" ? "dark" : "light");
  });
}
