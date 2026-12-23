import { useNavigation } from "@react-navigation/native";
import { useState } from "react";

import type { VerseSheetContent } from "@/components/bible/VerseSheet";
import { copy } from "@/constants/copy";
import type { VersePlace } from "@/constants/verseOfDay";
import { readScholarFree } from "@/data/scholarRepository";
import { useEntitlement } from "@/hooks/useEntitlement";
import type { RootStackScreenProps } from "@/navigation/types";
import { passageReference, verseReference } from "@/utils/bible";

// The verse sheet's state (prompt 43; a hook since prompt 45, for the chapter screen and a reading plan's day, and since prompt 51
// for the verse of the day, whose passage can be a range): a tapped verse opens the sheet with its reference, and "Pro" shows as
// Scholar's own button shows it: not while the account's free conversation is not had yet (null), and otherwise, also when it
// cannot be read. "Ask Scholar about this" opens a new conversation with the
// question in the composer, not sent: Scholar's plan rules, the AI permission and the screening apply there as they always do.
// "Read the whole chapter" opens the chapter by the reference, so the server marks the verses, and "Write about this verse" opens
// New Entry for an entry of the person's own, named by the reference, and comes back here after Save.
export function useVerseSheet() {
  const navigation = useNavigation<RootStackScreenProps<"BibleChapter">["navigation"]>();
  const [content, setContent] = useState<VerseSheetContent | null>(null);
  const [visible, setVisible] = useState(false);
  const { tier, known } = useEntitlement();
  const notPro = known && tier !== "pro";

  function open(reference: string) {
    setContent({ reference, showPro: notPro });
    setVisible(true);
    if (!notPro) return;
    void readScholarFree().then((free) => {
      setContent((shown) => (shown?.reference === reference ? { ...shown, showPro: free !== null } : shown));
    });
  }

  function readChapter() {
    if (content === null) return;
    setVisible(false);
    navigation.navigate("BibleChapter", { reference: content.reference });
  }

  function askScholar() {
    if (content === null) return;
    setVisible(false);
    navigation.navigate("Conversation", { compose: "type", prefill: copy.bible.askPrefill(content.reference) });
  }

  function writeAbout() {
    if (content === null) return;
    setVisible(false);
    navigation.navigate("NewEntry", { mode: "write", origin: "today", title: content.reference, returnTo: "back" });
  }

  return {
    content,
    visible,
    openVerse: (bookId: string, chapter: number, verse: number) => open(verseReference(bookId, chapter, verse)),
    openPassage: ({ book, chapter, first, last }: VersePlace) => open(passageReference(book, chapter, first, last)),
    readChapter,
    askScholar,
    writeAbout,
    close: () => setVisible(false),
  };
}
