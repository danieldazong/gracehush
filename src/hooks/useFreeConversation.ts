import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";

import { readScholarFree, type FreeConversation } from "@/data/scholarRepository";

// The one free conversation of an account that is not Pro (2026-11-20), read each time the Scholar tab comes to the front: null while
// none is claimed, undefined until it is read or when it cannot be. With `read` false (Pro, or a plan not known yet) nothing is asked.
// The tab asks the server for nothing else: the conversations are behind its History button (2027-01-01).
export function useFreeConversation(read: boolean): FreeConversation | null | undefined {
  const [free, setFree] = useState<FreeConversation | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      if (!read) return undefined;
      let current = true;
      void readScholarFree().then((value) => {
        if (current) setFree(value);
      });
      return () => {
        current = false;
      };
    }, [read]),
  );

  return free;
}
