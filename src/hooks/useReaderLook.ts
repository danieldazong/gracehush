import { READER_LINE_SPACINGS } from "@/constants/app";
import { useColors, useDark } from "@/hooks/useColors";
import { useReaderStore } from "@/store/readerStore";

// The classes of the Bible's page. Since 2027-01-01 (the lead: one dark theme for the whole app) they are the app's own: each
// changes with the theme by itself, so the page is black with white words when the app is dark. Each class is written whole:
// Tailwind finds a class by its text.
const CLASSES = {
  // The header's bar.
  bar: "border-b border-petal bg-linen",
  // A card set in the page (the chapters before and after, a day's player).
  card: "rounded-card border border-petal bg-card",
  // A title, a small label over or under it, a section's eyebrow, a line of plain words, and a link.
  title: "text-plum-deep",
  label: "text-mauve",
  eyebrow: "eyebrow",
  words: "text-mauve",
  link: "text-plum",
  // A verse's words and its number.
  verse: "text-ink",
  number: "text-rosewood",
} as const;

export type ReaderLook = typeof CLASSES & {
  dark: boolean;
  // The screen behind the page, an icon on it, an icon that is an accent (a control, a tick), and a quiet one.
  screen: string;
  icon: string;
  accent: string;
  quiet: string;
  // The line under a selected verse, the bookmark of a saved one, and Jesus' words.
  selected: string;
  saved: string;
  ofJesus: string;
  // Soft bars while a page loads.
  loading: string;
  // The size of a verse's words and the height of its lines, and the size of its number.
  text: { fontSize: number; lineHeight: number };
  numberSize: number;
  // Whether Jesus' words are red.
  wordsOfJesus: boolean;
};

// How the Bible's page looks now: the app's theme (light or dark, 2027-01-01; the page had a dark theme of its own from 2026-12-28
// until then), and the person's settings for the text (store/readerStore.ts) as sizes.
export function useReaderLook(): ReaderLook {
  const colors = useColors();
  const dark = useDark();
  const textSize = useReaderStore((state) => state.textSize);
  const spacing = useReaderStore((state) => state.spacing);
  const wordsOfJesus = useReaderStore((state) => state.wordsOfJesus);
  return {
    ...CLASSES,
    dark,
    screen: colors.linen,
    icon: colors.ink,
    accent: colors.plum,
    quiet: colors.mauve,
    selected: colors.plum,
    saved: colors.rosewood,
    ofJesus: colors.wordsOfJesus,
    loading: dark ? "opacity-20" : "",
    text: { fontSize: textSize, lineHeight: Math.round(textSize * READER_LINE_SPACINGS[spacing]) },
    numberSize: Math.round(textSize * 0.7),
    wordsOfJesus,
  };
}
