import { useNavigation } from "@react-navigation/native";
import { useState } from "react";

import type { VerseSheetContent } from "@/components/bible/VerseSheet";
import { copy } from "@/constants/copy";
import { readScholarFree } from "@/data/scholarRepository";
import { useEntitlement } from "@/hooks/useEntitlement";
import type { RootStackScreenProps } from "@/navigation/types";
import { verseReference } from "@/utils/bible";

// The verse sheet's state (prompt 43; a hook since prompt 45, for the chapter screen and a reading plan's day): a tapped verse
// opens the sheet with its reference, and "Pro" shows as Scholar's own button shows it: not while the account's free conversation
// is not had yet (null), and otherwise, also when it cannot be read. "Ask Scholar about this" opens a new conversation with the
// question in the composer, not sent: Scholar's plan rules, the AI permission and the screening apply there as they always do.
export function useVerseSheet() {
  const navigation = useNavigation<RootStackScreenProps<"BibleChapter">["navigation"]>();
  const [content, setContent] = useState<VerseSheetContent | null>(null);
  const [visible, setVisible] = useState(false);
  const { tier, known } = useEntitlement();
  const notPro = known && tier !== "pro";

  function openVerse(bookId: string, chapter: number, verse: number) {
    const reference = verseReference(bookId, chapter, verse);
    setContent({ reference, showPro: notPro });
    setVisible(true);
    if (!notPro) return;
    void readScholarFree().then((free) => {
      setContent((shown) => (shown?.reference === reference ? { ...shown, showPro: free !== null } : shown));
    });
  }

  function askScholar() {
    if (content === null) return;
    setVisible(false);
    navigation.navigate("Conversation", { compose: "type", prefill: copy.bible.askPrefill(content.reference) });
  }

  return { content, visible, openVerse, askScholar, close: () => setVisible(false) };
}
