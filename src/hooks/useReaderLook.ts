import { READER_LINE_SPACINGS } from "@/constants/app";
import { colors } from "@/constants/theme";
import { useReaderStore } from "@/store/readerStore";

// The colours of the Bible's page in each theme (2026-12-28, the lead: "Dark mode changes the Bible screen to Black while the
// Text remains White"). Each class is written whole: Tailwind finds a class by its text. A verse on a highlight, or in a
// reflection's passage, stands on a pale colour in both themes, so its words stay ink there.
type PageLook = {
  dark: boolean;
  screen: string;
  icon: string;
  accent: string;
  quiet: string;
  bar: string;
  card: string;
  title: string;
  label: string;
  eyebrow: string;
  words: string;
  link: string;
  verse: string;
  number: string;
  selected: string;
  saved: string;
  ofJesus: string;
  loading: string;
};

const LIGHT: PageLook = {
  dark: false,
  // The screen behind the page, an icon on it, and an icon that is an accent (a control, a tick).
  screen: colors.linen,
  icon: colors.ink,
  accent: colors.plum,
  quiet: colors.mauve,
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
  // A verse: its words, its number, the line under a selected one, the bookmark of a saved one, and Jesus' words.
  verse: "text-ink",
  number: "text-rosewood",
  selected: colors.plum,
  saved: colors.rosewood,
  ofJesus: colors.wordsOfJesus,
  // Soft bars while a page loads.
  loading: "",
};

const DARK: PageLook = {
  dark: true,
  screen: colors.night,
  icon: colors.card,
  accent: colors.rose,
  quiet: colors.rose,
  bar: "border-b border-white/15 bg-night",
  card: "rounded-card border border-white/15 bg-night-raised",
  title: "text-white",
  label: "text-white/70",
  eyebrow: "font-dm-bold text-[11px] uppercase leading-[16px] tracking-[0.8px] text-rose",
  words: "text-white/70",
  link: "text-rose",
  verse: "text-white",
  number: "text-rose",
  selected: colors.rose,
  saved: colors.rose,
  ofJesus: colors.wordsOfJesusNight,
  loading: "opacity-20",
};

export type ReaderLook = PageLook & {
  // The size of a verse's words and the height of its lines, and the size of its number.
  text: { fontSize: number; lineHeight: number };
  numberSize: number;
  // Whether Jesus' words are red.
  wordsOfJesus: boolean;
};

// How the Bible's page looks now: the person's settings (store/readerStore.ts) as colours and sizes. `reading` false is a page
// that is not the Bible's text (the books to choose from), which is always light.
export function useReaderLook(reading = true): ReaderLook {
  const theme = useReaderStore((state) => state.theme);
  const textSize = useReaderStore((state) => state.textSize);
  const spacing = useReaderStore((state) => state.spacing);
  const wordsOfJesus = useReaderStore((state) => state.wordsOfJesus);
  return {
    ...(theme === "dark" && reading ? DARK : LIGHT),
    text: { fontSize: textSize, lineHeight: Math.round(textSize * READER_LINE_SPACINGS[spacing]) },
    numberSize: Math.round(textSize * 0.7),
    wordsOfJesus,
  };
}
