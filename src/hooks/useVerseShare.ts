import { useWindowDimensions } from "react-native";

import { VERSE_PICTURE_MAX_CHARS } from "@/constants/app";
import { copy } from "@/constants/copy";
import { layout } from "@/constants/theme";
import { useShareSheet } from "@/hooks/useShareSheet";
import { useWordShare } from "@/hooks/useWordShare";
import type { BibleTranslation } from "@/types";
import { flowVerse, quoteVerse } from "@/utils/format";

export type VerseToShare = {
  // The picture's headline: "Verse of the day", "A verse for you".
  headline: string;
  text: string;
  reference: string;
  translation: BibleTranslation;
  // An index into images.playerScenes: the painting behind the words.
  scene: number;
};

// Past this many characters the picture's words are drawn at text size 1 at most, so it stays a card and does not become a page.
const LONG_PASSAGE_CHARS = 320;

// Sharing words of the Bible: the verse of the day (prompt 51) and a selection (prompt 52). They go out as the word card's picture,
// with their reference and translation at the foot; a passage longer than VERSE_PICTURE_MAX_CHARS, and every passage where no
// picture can be made, goes as text in GraceHush's share panel (`panel`, for the screen's ShareSheet). The picture is made on
// the phone, and nothing is sent or counted.
export function useVerseShare() {
  const { preparing, share } = useWordShare();
  const panel = useShareSheet();
  const { width, fontScale } = useWindowDimensions();

  // Answers true once the iPhone's share menu has closed, and false when the passage went to the panel, which is then open.
  async function shareVerse({ headline, text, reference, translation, scene }: VerseToShare): Promise<boolean> {
    let menuClosed = true;
    const asText = () => {
      menuClosed = false;
      panel.share(copy.reflection.share.message(quoteVerse(text), reference, translation));
    };
    const words = flowVerse(text);
    if (words.length > VERSE_PICTURE_MAX_CHARS) {
      asText();
      return menuClosed;
    }
    const sidePadding = width < layout.narrowBreakpoint ? layout.screenPaddingNarrow : layout.screenPadding;
    await share(
      {
        headline,
        detail: quoteVerse(words),
        reference: copy.affirmationVerse.reference(reference, translation),
        scene,
        width: width - 2 * sidePadding,
        fontScale: words.length > LONG_PASSAGE_CHARS ? Math.min(fontScale, 1) : fontScale,
      },
      asText,
    );
    return menuClosed;
  }

  return { share: shareVerse, preparing, panel };
}
