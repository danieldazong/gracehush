import { useEffect, useState } from "react";

import { BibleTools } from "@/components/bible/BibleTools";
import { BIBLE_FIRST_CHAPTER } from "@/constants/app";
import { useTabBarClearance } from "@/hooks/useTabScreenBottomPadding";
import { useBringWholeBible } from "@/hooks/useWholeBible";
import type { MainTabScreenProps } from "@/navigation/types";
import { ChapterView } from "@/screens/bible/ChapterView";
import { useBibleStore } from "@/store/bibleStore";

// The Bible tab (2026-12-28, the lead: one place for each thing): the Bible itself and nothing else, open at the chapter the person
// stopped at, John 1 the first time. The reading plans, on this tab until then, have a tab of their own, and the verse of the day is on
// Today. At the top, beside the translation, are the search and what the person highlighted or saved. While verses are selected their
// actions take the tab bar's place (the bar itself follows the app's theme since 2027-01-01). The whole Bible comes to the phone from
// here (prompt 53), so the search is ready when it opens.
export function BibleScreen({ navigation }: MainTabScreenProps<"Bible">) {
  useBringWholeBible();
  const last = useBibleStore((state) => state.last);
  const setLast = useBibleStore((state) => state.setLast);
  const bottom = useTabBarClearance();
  const [selecting, setSelecting] = useState(false);
  useEffect(() => {
    navigation.setOptions({ tabBarStyle: selecting ? AWAY : undefined });
  }, [navigation, selecting]);
  return (
    <ChapterView
      params={last ?? BIBLE_FIRST_CHAPTER}
      onOpen={setLast}
      onClose={null}
      bottom={bottom}
      onSelecting={setSelecting}
      actions={<BibleTools />}
    />
  );
}

// React Navigation's own way to take the tab bar away for a while.
const AWAY = { display: "none" } as const;
