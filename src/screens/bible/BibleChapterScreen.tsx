import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ChapterView } from "@/screens/bible/ChapterView";
import type { RootStackScreenProps } from "@/navigation/types";
import { useBibleStore } from "@/store/bibleStore";

// A chapter over whatever is in front (prompt 45), with a way back: from a reflection's passage, the verse of the day, a plan's day, a
// search's result, a saved verse. A look at one passage leaves the person's place in the Bible tab where it was; turning to another
// chapter from here is reading on, and moves it (2026-12-28).
export function BibleChapterScreen({ navigation, route }: RootStackScreenProps<"BibleChapter">) {
  const insets = useSafeAreaInsets();
  const setLast = useBibleStore((state) => state.setLast);
  return (
    <ChapterView
      params={route.params}
      onOpen={(place) => {
        setLast(place);
        navigation.setParams({ ...place, reference: undefined });
      }}
      onClose={() => navigation.goBack()}
      bottom={insets.bottom}
    />
  );
}
