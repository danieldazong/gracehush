import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";

import { BIBLE_YEAR_QUIET_DAYS } from "@/constants/app";
import { readBibleDays, refreshBibleDays, subscribeBibleDays } from "@/data/bibleDaysRepository";
import { hadHeavyMomentSince } from "@/data/journalRepository";
import { getDeviceTimezone } from "@/data/mappers";
import { todayCalendar } from "@/hooks/useReadingPlans";
import { useOfflineStore } from "@/store/offlineStore";
import { type BibleYear, bibleYear, type PlanRead } from "@/utils/bibleYear";
import type { CalendarDay } from "@/utils/zonedTime";

const DAY_MS = 86_400_000;
// While the days are being read there is no row.
const NOTHING: BibleYear = { count: null, fresh: null, milestones: [] };

// The count of the year for the Bible home (prompt 59), from the days on this phone and the person's plans. The days are read when the home
// takes focus, when the app returns to the front and whenever one is added; the server's are asked for on the first two, at most
// once a minute. Whether there was a heavy moment in the last days is read from this phone with them, and goes nowhere else.
export function useBibleYear(plans: readonly PlanRead[]): BibleYear {
  const dbReady = useOfflineStore((state) => state.dbReady);
  // True while mounted: an answer that arrives after the component is gone is dropped.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [loaded, setLoaded] = useState<{ days: string[]; today: CalendarDay; quiet: boolean } | null>(null);

  const load = useCallback(async () => {
    if (!dbReady) return;
    const [days, quiet] = await Promise.all([
      readBibleDays(),
      hadHeavyMomentSince(new Date(Date.now() - BIBLE_YEAR_QUIET_DAYS * DAY_MS)),
    ]);
    if (mounted.current) setLoaded({ days, today: todayCalendar(), quiet });
  }, [dbReady]);

  useEffect(() => subscribeBibleDays(() => void load()), [load]);

  useFocusEffect(
    useCallback(() => {
      const look = () => {
        void load();
        void refreshBibleDays();
      };
      look();
      const appState = AppState.addEventListener("change", (status) => {
        if (status === "active") look();
      });
      return () => appState.remove();
    }, [load]),
  );

  return useMemo(
    () => (loaded === null ? NOTHING : bibleYear(loaded.days, plans, loaded.today, getDeviceTimezone(), loaded.quiet)),
    [loaded, plans],
  );
}
