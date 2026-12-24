import { useNavigation } from "@react-navigation/native";
import { useCallback, useState } from "react";

import { copy } from "@/constants/copy";
import { readScholarFree } from "@/data/scholarRepository";
import { useEntitlement } from "@/hooks/useEntitlement";
import type { RootStackScreenProps } from "@/navigation/types";

// "Ask Scholar about this" (prompt 43; a hook of its own since prompt 52, for the selection's bar and the verse of the day's sheet):
// it opens a new conversation with the question in the composer, not sent. Scholar's plan rules, the AI permission and the
// screening apply there as they always do. "Pro" shows as Scholar's own button shows it: when the plan is known and is not Pro,
// but not while the account's free conversation is not had yet. An account whose free conversation cannot be read shows it.
export function useAskScholar() {
  const navigation = useNavigation<RootStackScreenProps<"BibleChapter">["navigation"]>();
  const { tier, known } = useEntitlement();
  const notPro = known && tier !== "pro";
  const [freeLeft, setFreeLeft] = useState(false);

  // Read again each time the question is offered: the free conversation can have been had since.
  const refresh = useCallback(() => {
    if (!notPro) return;
    void readScholarFree().then((free) => setFreeLeft(free === null));
  }, [notPro]);

  function ask(reference: string) {
    navigation.navigate("Conversation", { compose: "type", prefill: copy.bible.askPrefill(reference) });
  }

  return { showPro: notPro && !freeLeft, refresh, ask };
}
