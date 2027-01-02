import { StyleSheet } from "react-native";

import type { PlanGroup, PlanSeason } from "@/constants/readingPlans";
import type { EmotionKey, MarkColor } from "@/types";

export const colors = {
  plum: "#5B3A5E",
  plumDeep: "#3E2741",
  rose: "#D4A5A5",
  rosewood: "#96555D", // darkened from the design's #9E5A62 for AA contrast on blush
  terracotta: "#C4704F",
  sage: "#8FA58A",
  linen: "#FBF7F2",
  linenDeep: "#F1EDE8",
  blush: "#F5ECE8",
  card: "#FFFFFF",
  ink: "#2E2A33",
  mauve: "#6E636D", // darkened from the design's #8A7F88 for AA contrast
  petal: "#EADFDB",
  crisis: "#B4443A",
  // The floating tab bar's glass tint (step 08b follow-up): the Hopeful badge's background, under the name of its
  // role, so the tab bar code does not read as an emotion.
  glass: "#F7E9DF",
  // The Bible reader's own look (2026-12-28, the lead): the black page of its dark theme, and the red of Jesus' words on a light
  // page (4.5:1 or better on linen, blush and every highlight) and on the black one (9:1).
  night: "#000000",
  // A pane on the black page: a card set in it, the floating player's capsule, and the tint of the tab bar's dark glass.
  nightRaised: "#1C1C1E",
  wordsOfJesus: "#A8281F",
  wordsOfJesusNight: "#FF8A7A",
  // White on a plum or a red fill, in both themes (2027-01-01; `card` stood for it while the app was light alone).
  white: "#FFFFFF",
  // A fill, where the dark theme gives the words of the same name another colour. In the light theme each is the colour itself.
  plumFill: "#5B3A5E",
  plumDeepFill: "#3E2741",
  crisisFill: "#B4443A",
} as const;

// The colours by name, in whichever theme: what `useColors()` gives (hooks/useColors.ts). `colors` above is the light theme, and
// also what never changes with the theme: the inks on a painting, the picture a person shares.
export type Palette = Readonly<Record<keyof typeof colors, string>>;

// The light theme by its own name, for an island that stays light inside the dark theme (a verse on a pale highlight).
export const lightColors: Palette = colors;

// The dark theme (2027-01-01, the lead), name for name with the dark values of global.css. The page is black; a card, a tinted
// pane and a chip are each a shade lighter, in a grey that carries a little plum; words are a soft white. Plum, plum-deep,
// rosewood, terracotta and crisis are here the colour of WORDS AND ICONS, which is light on black (a class does the same:
// `text-plum`); the fill of the same name is `plumFill`, `plumDeepFill` and `crisisFill` (`bg-plum`).
export const darkColors: Palette = {
  plum: "#DDB9E0",
  plumDeep: "#FFFFFF",
  rose: "#D4A5A5",
  rosewood: "#E2AAAD",
  terracotta: "#E39572",
  sage: "#8FA58A",
  linen: "#000000",
  linenDeep: "#2E2730",
  blush: "#241E24",
  card: "#1C181D",
  ink: "#F2EDE8",
  mauve: "#A99EA8",
  petal: "#383039",
  crisis: "#F3796D",
  glass: "#F7E9DF",
  night: "#000000",
  nightRaised: "#1C181D",
  wordsOfJesus: "#FF8A7A",
  wordsOfJesusNight: "#FF8A7A",
  white: "#FFFFFF",
  plumFill: "#86598B",
  plumDeepFill: "#3E2741",
  crisisFill: "#B4443A",
};

export type EmotionColors = { bg: string; fg: string };

export const emotionColors: Record<EmotionKey, EmotionColors> = {
  anxious: { bg: "#F3E6EE", fg: "#5B3A5E" },
  weary: { bg: "#F0EAE6", fg: "#6B5D57" },
  grateful: { bg: "#E8EFE6", fg: "#4F6B4A" },
  grieving: { bg: "#ECE6F0", fg: "#4A3B5C" },
  hopeful: { bg: "#F7E9DF", fg: "#9A4F31" },
};

// The same in the dark theme: a deep tint with a light word on it (global.css's dark --color-*-bg and --color-*-fg).
export const darkEmotionColors: Record<EmotionKey, EmotionColors> = {
  anxious: { bg: "#2F2231", fg: "#E3C1E2" },
  weary: { bg: "#2C2724", fg: "#D2C4BC" },
  grateful: { bg: "#222C21", fg: "#B9D4B2" },
  grieving: { bg: "#2A2436", fg: "#CDBFE6" },
  hopeful: { bg: "#33261D", fg: "#EEB291" },
};

function isEmotionKey(value: string): value is EmotionKey {
  return Object.prototype.hasOwnProperty.call(emotionColors, value);
}

export function getEmotionColors(emotion: string, dark = false): EmotionColors {
  const key = emotion.toLowerCase();
  return (dark ? darkEmotionColors : emotionColors)[isEmotionKey(key) ? key : "weary"];
}

// The background of a highlighted verse, by its color (prompt 52; the colors themselves are global.css's --color-mark-*). Each class
// is written whole: Tailwind finds a class by its text.
export const markClasses: Readonly<Record<MarkColor, string>> = {
  rose: "bg-mark-rose",
  gold: "bg-mark-gold",
  sage: "bg-mark-sage",
  lavender: "bg-mark-lavender",
};

// A plan's cover (2026-12-23, PlanCover): the deep colour its painting melts into under its words, one for each group Find lists
// and one for each season, after the colours the seasons have in church (violet for Advent, green for Christmas, ash for Lent, red
// for Holy Week, gold for Easter), and the two inks of the words. A plan through the whole Bible has plum-deep. The words read at
// 4.5:1 or better on any painting, even a white one (supabase/tests/reading-plans/covers.cjs).
export const coverTints: Readonly<Record<PlanGroup | PlanSeason, string>> = {
  feelings: colors.plumDeep,
  life: "#4E2530",
  faith: "#2A372C",
  books: "#472A20",
  seasons: colors.plumDeep,
  advent: "#402551",
  christmas: "#22382E",
  new_year: "#5A3145",
  lent: "#3B3145",
  holy_week: "#571E2B",
  easter: "#5E3B15",
};
export const coverInk = { word: colors.linen, line: "#F6DFC9" } as const;

export const fonts = {
  fraunces: "Fraunces_400Regular",
  frauncesMedium: "Fraunces_500Medium",
  frauncesSemibold: "Fraunces_600SemiBold",
  frauncesItalic: "Fraunces_400Regular_Italic",
  dm: "DMSans_400Regular",
  dmMedium: "DMSans_500Medium",
  dmSemibold: "DMSans_600SemiBold",
  dmBold: "DMSans_700Bold",
} as const;

export const radii = {
  sm: 4,
  DEFAULT: 8,
  input: 12,
  card: 16,
  hero: 24,
  sheet: 24,
  // The person’s bubble in a Scholar conversation: round on three corners, a small one at the sender’s bottom corner.
  bubble: 20,
  bubbleTail: 6,
  full: 9999,
} as const;

export const spacing = {
  screen: 20,
  screenNarrow: 16,
  spaceXl: 40,
} as const;

export const layout = {
  screenPadding: spacing.screen,
  screenPaddingNarrow: spacing.screenNarrow,
  narrowBreakpoint: 360,
  minTouch: 44,
  buttonHeight: 48,
  recordOrb: 84,
  recordHalo: 124,
  // The floating tab bar (step 08b): a capsule as wide as the cards, tabBarHeight tall, that sits tabBarBottom above
  // the bottom inset. The tabs share its width inside tabPillPadding at each end, and the lens over the active tab
  // sits tabLensInset inside the capsule's edges, so it never leaves the capsule.
  tabBarHeight: 64,
  tabBarBottom: 12,
  tabPillPadding: 6,
  tabLensInset: 4,
  // The input dock, dockOffset above the capsule: a column of two dockOrb buttons, the pen above the mic, 8 apart, so
  // dockHeight tall (the fifth step 08b follow-up; until the fourth the pen was 44 and beside the mic). A tab screen's
  // content ends dockClearance above the capsule: the offset, the column and 36 of air.
  dockOffset: 20,
  dockOrb: 56,
  dockHeight: 120,
  dockClearance: 176,
  // Scholar's ask bar (step 38), dockOffset above the capsule in place of the dock: askBarHeight tall, and the Scholar tab's
  // content ends askBarClearance above the capsule (the offset, the bar and 36 of air).
  askBarHeight: 56,
  askBarClearance: 112,
} as const;

// Each gradient in one theme's colours. What melts into the page (linen) follows the theme; what melts into a plum card keeps the
// card's own plum in both, and a shine is white in both.
const makeGradients = (colors: Palette) => ({
  brand: { colors: [colors.plumFill, colors.rose], locations: [0, 1] },
  // The Welcome scene's soft edges (2026-11-01): linen over the scene's top, where the status bar and the progress row
  // sit (95% at the edge, 65% halfway, so plum pills read on a dark roof as well as a pale sky), and linen under it,
  // where the lockup and the headline begin, so the picture has no hard edge on either side.
  sceneTop: {
    colors: [`${colors.linen}F2`, `${colors.linen}A6`, `${colors.linen}00`],
    locations: [0, 0.5, 1],
  },
  sceneBottom: {
    colors: [`${colors.linen}00`, `${colors.linen}B3`, colors.linen],
    locations: [0, 0.5, 1],
  },
  // The live talk's captions (2026-11-16): Scholar's older lines fade into the linen as they go up out of the window.
  captionTop: {
    colors: [colors.linen, `${colors.linen}00`],
    locations: [0, 1],
  },
  // The Scholar tab (2026-11-16): the plum-deep the hero's painted scene melts into on its left (solid at the scene's edge, 60%
  // a third of the way in, gone by two thirds, so the faces and the lamp stay clear), and the linen the list dissolves into
  // behind the ask bar and the tab bar, so two glass pills never sit over a row of words.
  scholarHeroFade: {
    colors: [colors.plumDeepFill, `${colors.plumDeepFill}99`, `${colors.plumDeepFill}00`],
    locations: [0, 0.35, 0.65],
  },
  askFade: {
    colors: [`${colors.linen}00`, `${colors.linen}E6`],
    locations: [0, 1],
  },
  // The Today tab's word card (2026-11-16): the hour's painted scene shows clear in the top quarter and melts into plum-deep
  // behind the headline and the verse (72% at 40% of the height, 92% at 54%, 96% at the foot). Worked out against all four player
  // scenes with the real fonts: the headline stays at 4.4:1 or better on the brightest pixel under it, the verse (90% white) at 8.3:1.
  // The sixteen scenes of 2026-11-20, measured the same way: the usual card (one headline line) at 9.7:1 or better on the
  // brightest pixel, the verse at 8.9:1 and the reference at 8.8:1; a two-line headline over a four-line verse reaches the
  // light part of the fade, 2.8:1 on the brightest pixel and 4.3:1 on the 95th percentile, as the first four do (2.9:1).
  wordFade: {
    colors: [
      `${colors.plumDeepFill}00`,
      `${colors.plumDeepFill}00`,
      `${colors.plumDeepFill}B8`,
      `${colors.plumDeepFill}EB`,
      `${colors.plumDeepFill}F5`,
    ],
    locations: [0, 0.26, 0.4, 0.54, 1],
  },
  // The reading plans' hero (2026-12-18): the reading plans' painting shows clear in its top 40% and melts into the card's plum-deep
  // (85% at 69% of the height, solid at the foot, so the picture runs into the card with no edge). Measured on the shipped pictures
  // (the three orders' too, 2026-12-28) at 288 to 408 wide: the eyebrow (70% white) at 5.1:1 or better on the brightest pixel under
  // it, the title at 10.2:1. White paint would leave the eyebrow at 5.1:1, so any painting is safe here.
  readingHeroFade: {
    colors: [`${colors.plumDeepFill}00`, `${colors.plumDeepFill}00`, `${colors.plumDeepFill}D9`, colors.plumDeepFill],
    locations: [0, 0.4, 0.69, 1],
  },
  // The plan tag on the profile picture (2026-11-19, PlanTag): a body lit from above (plum to plum-deep for Pro and a trial,
  // blush to petal for Free) and a white shine over its top 60%, which with the rim and the drop shadow make the pill read as a
  // raised, glossy chip.
  planTagPro: { colors: [colors.plumFill, colors.plumDeepFill], locations: [0, 1] },
  planTagFree: { colors: [colors.blush, colors.petal], locations: [0, 1] },
  planTagShinePro: { colors: [`${colors.white}47`, `${colors.white}00`], locations: [0, 0.6] },
  planTagShineFree: { colors: [`${colors.white}BF`, `${colors.white}00`], locations: [0, 0.6] },
}) as const;

// The light theme's, and what never changes with the theme; `useGradients()` gives the ones of the theme the app is in.
export const gradients = makeGradients(colors);
export const darkGradients = makeGradients(darkColors);

// iOS shadowRadius is half the CSS blur. iOS has no spread and Android has no offset, so both approximate the CSS shadow.
export const shadows = StyleSheet.create({
  card: {
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 9,
    elevation: 1,
  },
  sheet: {
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.07,
    shadowRadius: 15,
    elevation: 8,
  },
  orb: {
    shadowColor: colors.plum,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  // The two below are React Native's own boxShadow (0.76 and later, New Architecture), which draws the same shadow
  // on both platforms and can draw an inset one. `glass` lifts the floating tab bar on every side: a soft halo
  // (ink at 16%, about 7% at the bar's top edge and 9% at its bottom edge once the blur spreads it) and a tight
  // contact edge (ink at 8%). A fainter halo (12%, 4 down, blur 28) left about 5% at the top edge, which linen hid.
  // `lens` is the inset highlight (top) and shade (bottom) that make the lens over the active tab read as a thick
  // curved drop.
  glass: {
    boxShadow: [
      { offsetX: 0, offsetY: 2, blurRadius: 20, color: `${colors.ink}29` },
      { offsetX: 0, offsetY: 1, blurRadius: 3, color: `${colors.ink}14` },
    ],
  },
  lens: {
    boxShadow: [
      { offsetX: 0, offsetY: 2, blurRadius: 4, color: `${colors.card}F2`, inset: true },
      { offsetX: 0, offsetY: -3, blurRadius: 6, color: `${colors.ink}14`, inset: true },
    ],
  },
  // The plan tag's lift (2026-11-19): a tight contact shadow and a softer one under it, stronger under the dark Pro pill than
  // under the pale Free one, so both stand off the picture by the same amount.
  planTagPro: {
    boxShadow: [
      { offsetX: 0, offsetY: 1, blurRadius: 2, color: `${colors.ink}59` },
      { offsetX: 0, offsetY: 2, blurRadius: 5, color: `${colors.ink}26` },
    ],
  },
  planTagFree: {
    boxShadow: [
      { offsetX: 0, offsetY: 1, blurRadius: 2, color: `${colors.ink}38` },
      { offsetX: 0, offsetY: 2, blurRadius: 5, color: `${colors.ink}1A` },
    ],
  },
  // Each card of the Today tab's deck (2026-11-20): a soft shadow (ink at 14%, 6 down, blur 16) and a tight contact edge (ink at
  // 22%, 1 down, blur 4), so the top card lies on the one behind it. It reaches about 10 above a card and 22 under it, inside the
  // room the deck's scroll view keeps (12 and 24).
  deckCard: {
    boxShadow: [
      { offsetX: 0, offsetY: 6, blurRadius: 16, color: `${colors.ink}24` },
      { offsetX: 0, offsetY: 1, blurRadius: 4, color: `${colors.ink}38` },
    ],
  },
});
