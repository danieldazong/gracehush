import { useFocusEffect } from "@react-navigation/native";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance, useWindowDimensions } from "react-native";

import type { VersePlace } from "@/constants/verseOfDay";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import type { BibleBlock, BibleTranslation } from "@/types";
import { passageText } from "@/utils/bible";
import { tapVerse } from "@/utils/marks";

// The blocks a verse was tapped in: a whole chapter, or a reading's verses of one.
export type TappedChapter = {
  book: string;
  chapter: number;
  blocks: readonly BibleBlock[];
  translation: BibleTranslation;
};
export type SelectedPassage = { place: VersePlace; text: string; translation: BibleTranslation };
export type VerseSelection = ReturnType<typeof useVerseSelection>;

// The tapped line's own height and a little air, kept between the finger and the bar.
const LINE_ROOM = 32;

// The verses a person has selected on a page of the Bible (prompt 52): the chapter reader's and a reading plan's day's. A tap
// selects (utils/marks.ts says what each tap does), and the bar at the foot of the screen acts on the selection
// (components/bible/SelectionBar.tsx). `page` names what is shown, chapter and translation: when it changes the selection ends,
// and so it does when the screen loses focus. Scrolling keeps it. The bar covers the foot of the page, so the page gains the
// bar's height at its end (`footRoom`), and a line that was tapped under it is scrolled up just enough to show, in the screen's
// own ScrollView (`scrollRef`, with `onScroll` on it).
export function useVerseSelection(page: string, scrollRef: RefObject<ScrollViewInstance | null>) {
  const [passage, setPassage] = useState<SelectedPassage | null>(null);
  const [shownPage, setShownPage] = useState(page);
  const [barHeight, setBarHeight] = useState(0);
  const { height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const offset = useRef(0);
  // Where the last tap was on the screen, until its line has been brought clear of the bar.
  const tappedAt = useRef<number | null>(null);

  if (shownPage !== page) {
    setShownPage(page);
    setPassage(null);
  }

  const clear = useCallback(() => setPassage(null), []);
  useFocusEffect(useCallback(() => clear, [clear]));

  // Once the bar is drawn and the page has its room at the end: the line that was tapped is brought clear of the bar, once.
  useEffect(() => {
    if (passage === null || barHeight === 0 || tappedAt.current === null) return;
    const under = tappedAt.current + LINE_ROOM - (windowHeight - barHeight);
    tappedAt.current = null;
    if (under > 0) scrollRef.current?.scrollTo({ y: offset.current + under, animated: !reduceMotion });
  }, [passage, barHeight, windowHeight, reduceMotion, scrollRef]);

  function tap(from: TappedChapter, verse: number, pageY: number) {
    const { book, chapter, blocks, translation } = from;
    let place = tapVerse(passage?.place ?? null, { book, chapter }, verse);
    let text = place === null ? null : passageText(blocks, place.first, place.last);
    if (place !== null && text === null) {
      // The verse beside it is in another reading of the same day: the selection starts again at this one.
      place = { book, chapter, first: verse, last: verse };
      text = passageText(blocks, verse, verse);
    }
    tappedAt.current = pageY;
    setPassage(place === null || text === null ? null : { place, text, translation });
  }

  // The selected verses of a chapter, for the page to draw.
  function rangeIn(book: string, chapter: number): { first: number; last: number } | null {
    return passage !== null && passage.place.book === book && passage.place.chapter === chapter ? passage.place : null;
  }

  return {
    passage,
    tap,
    clear,
    rangeIn,
    barHeight,
    onBarHeight: setBarHeight,
    footRoom: passage === null ? 0 : barHeight,
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      offset.current = event.nativeEvent.contentOffset.y;
    },
  };
}
