import { useNavigation } from "@react-navigation/native";
import { useState } from "react";

import type { VersePlace } from "@/constants/verseOfDay";
import { useAskScholar } from "@/hooks/useAskScholar";
import type { RootStackScreenProps } from "@/navigation/types";
import { passageReference } from "@/utils/bible";

// The verse sheet's state: the verse of the day's More (prompt 51). A tapped verse opened it too until prompt 52, when a tap began to
// select (hooks/useVerseSelection.ts). It opens with the passage's reference, and "Pro" beside Scholar as Scholar's own button
// shows it (useAskScholar). "Read the whole chapter" opens the chapter by the reference, so the server marks the verses, and
// "Write about this verse" opens New Entry for an entry of the person's own, named by the reference, and comes back here after
// Save.
export function useVerseSheet() {
  const navigation = useNavigation<RootStackScreenProps<"BibleChapter">["navigation"]>();
  const scholar = useAskScholar();
  const [reference, setReference] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);

  function openPassage({ book, chapter, first, last }: VersePlace) {
    setReference(passageReference(book, chapter, first, last));
    setVisible(true);
    scholar.refresh();
  }

  // The sheet closes, then the action goes on with its reference.
  function choose(action: (chosen: string) => void) {
    if (reference === null) return;
    setVisible(false);
    action(reference);
  }

  return {
    content: reference === null ? null : { reference, showPro: scholar.showPro },
    visible,
    openPassage,
    readChapter: () => choose((chosen) => navigation.navigate("BibleChapter", { reference: chosen })),
    askScholar: () => choose(scholar.ask),
    writeAbout: () =>
      choose((chosen) => navigation.navigate("NewEntry", { mode: "write", origin: "today", title: chosen, returnTo: "back" })),
    close: () => setVisible(false),
  };
}
