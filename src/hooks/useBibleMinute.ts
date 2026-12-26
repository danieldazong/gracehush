import { useFocusEffect } from "@react-navigation/native";
import { useCallback } from "react";
import { AppState } from "react-native";

import { BIBLE_MINUTE_MS } from "@/constants/app";
import { markBibleDay } from "@/data/bibleDaysRepository";

// A minute with the Bible's words on the screen makes a day with the Bible (prompt 59). The minute is the screen's, not a chapter's: it
// goes on over a change of chapter, and begins again when the words leave (`showing`), another screen covers this one or the app
// leaves the front. Every further minute marks its own date, for the person who reads past midnight.
export function useBibleMinute(showing: boolean): void {
  useFocusEffect(
    useCallback(() => {
      if (!showing) return undefined;
      let timer: ReturnType<typeof setInterval> | null = null;
      const begin = () => {
        timer ??= setInterval(() => void markBibleDay(), BIBLE_MINUTE_MS);
      };
      const end = () => {
        if (timer !== null) clearInterval(timer);
        timer = null;
      };
      if (AppState.currentState === "active") begin();
      const appState = AppState.addEventListener("change", (status) => {
        if (status === "active") begin();
        else end();
      });
      return () => {
        end();
        appState.remove();
      };
    }, [showing]),
  );
}
