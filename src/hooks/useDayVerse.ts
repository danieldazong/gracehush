import { copy } from "@/constants/copy";
import { playerScenes } from "@/constants/images";
import { saveVerses } from "@/data/marksRepository";
import { useChapterMarks } from "@/hooks/useChapterMarks";
import { useVerseListen } from "@/hooks/useVerseListen";
import { useVerseOfDay } from "@/hooks/useVerseOfDay";
import { useVerseShare } from "@/hooks/useVerseShare";
import { useVerseSheet } from "@/hooks/useVerseSheet";
import { passageMark } from "@/utils/marks";
import { dayOfYear } from "@/utils/verseOfDay";

// The verse of the day on Today (prompt 51; on the Bible tab until 2026-12-28), as what its card, its sheet, its share panel and its
// notice take: its words from the server, its voice, its picture, and whether the person saved it.
export function useDayVerse() {
  const { state, retry } = useVerseOfDay();
  const verse = state.status === "ready" ? state.verse : null;
  const listen = useVerseListen(verse);
  const { share, preparing, panel } = useVerseShare();
  const sheet = useVerseSheet();
  const marks = useChapterMarks(verse?.place.book ?? null, verse?.place.chapter ?? null);
  const saved = verse !== null && passageMark(marks, verse.place).saved;

  function sharePicture() {
    if (verse === null) return;
    const { text, reference, translation, date } = verse;
    const scene = dayOfYear(date) % playerScenes.length;
    void share({ headline: copy.bible.verseOfDay.pictureHeadline, text, reference, translation, scene });
  }

  return {
    verse,
    card: {
      state,
      onRetry: retry,
      listening: listen.listening,
      onListen: listen.toggle,
      saved,
      onSave: () => {
        if (verse !== null) void saveVerses(verse.place, !saved);
      },
      onShare: sharePicture,
      sharing: preparing,
      onMore: () => {
        if (verse !== null) sheet.openPassage(verse.place);
      },
    },
    sheet: {
      visible: sheet.visible,
      content: sheet.content,
      onClose: sheet.close,
      onReadChapter: sheet.readChapter,
      onAskScholar: sheet.askScholar,
      onWrite: sheet.writeAbout,
    },
    panel: { text: panel.text, whatsApp: panel.whatsApp, onClose: panel.close },
    notice: listen.notice,
  };
}
