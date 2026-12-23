import { useWindowDimensions } from "react-native";

import { copy } from "@/constants/copy";
import { playerScenes } from "@/constants/images";
import { layout } from "@/constants/theme";
import { useShareSheet } from "@/hooks/useShareSheet";
import type { VerseOfDay } from "@/hooks/useVerseOfDay";
import { useWordShare } from "@/hooks/useWordShare";
import { flowVerse, quoteVerse } from "@/utils/format";
import { dayOfYear } from "@/utils/verseOfDay";

// Share on the verse of the day's card (prompt 51): the verse goes out as the word card's picture, on the painted scene of its date
// and with its reference and translation at the foot; where no picture can be made it goes as text, in GraceHush's share panel
// (`panel`, for the screen's ShareSheet). The picture is made on the phone, and nothing is sent or counted.
export function useVerseShare(verse: VerseOfDay | null) {
  const { preparing, share } = useWordShare();
  const panel = useShareSheet();
  const { width, fontScale } = useWindowDimensions();

  function shareVerse() {
    if (verse === null) return;
    const { text, reference, translation } = verse;
    const sidePadding = width < layout.narrowBreakpoint ? layout.screenPaddingNarrow : layout.screenPadding;
    void share(
      {
        headline: copy.bible.verseOfDay.pictureHeadline,
        detail: quoteVerse(flowVerse(text)),
        reference: copy.affirmationVerse.reference(reference, translation),
        scene: dayOfYear(verse.date) % playerScenes.length,
        width: width - 2 * sidePadding,
        fontScale,
      },
      () => panel.share(copy.reflection.share.message(quoteVerse(text), reference, translation)),
    );
  }

  return { share: shareVerse, preparing, panel };
}
