import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";

import { getKnownBibleTranslation } from "@/data/journalRepository";
import type { BibleTranslation } from "@/types";

// The translation the person reads the Bible in (prompt 43b), and a way to show another at once. The setting is read again whenever the
// screen comes to the front, because it can have been changed elsewhere meanwhile: the Bible tab and the search stay open under a chapter.
export function useKnownTranslation(): [BibleTranslation, (next: BibleTranslation) => void] {
  const [chosen, setChosen] = useState<BibleTranslation>(getKnownBibleTranslation);
  useFocusEffect(useCallback(() => setChosen(getKnownBibleTranslation()), []));
  return [chosen, setChosen];
}
