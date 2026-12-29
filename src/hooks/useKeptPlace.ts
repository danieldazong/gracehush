import { type RefObject, useEffect, useRef } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollViewInstance } from "react-native";

import { KEPT_PLACE_SETTLE_MS } from "@/constants/app";

// What a page's ScrollView is given to keep its place.
export type KeptPlace = {
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onScrollBeginDrag: () => void;
  onContentSizeChange: (width: number, height: number) => void;
};

// Keeps a page of the Bible where it was while its words are read again in another translation (2026-12-29, the lead: a new
// translation goes on from the place the one before stopped at). The same verse stands a little higher or lower in another
// translation, by how much room its words take there; what stays the same is how far down the page's words the top of the screen
// was. That share is noted when another translation is asked for, and each time the content's height then changes, as the new words
// come and settle, the page is put back as far down, at once. It ends a moment after the new words are all there
// (KEPT_PLACE_SETTLE_MS), when the person moves the page with a finger, and with another page.
//
// `page` says which page it is (null while there is none), `asked` the translation asked for, and `settled` whether the words on
// the page are in it.
export function useKeptPlace(
  scrollRef: RefObject<ScrollViewInstance | null>,
  page: string | null,
  asked: string,
  settled: boolean,
): KeptPlace {
  const offset = useRef(0);
  const height = useRef(0);
  // How far down the words the page is kept, and until when once the new words are there (null while they are awaited).
  const kept = useRef<{ share: number; until: number | null } | null>(null);
  const seen = useRef({ page, asked });

  useEffect(() => {
    const before = seen.current;
    seen.current = { page, asked };
    if (page === null || before.page !== page) kept.current = null;
    else if (before.asked !== asked && height.current > 0) kept.current = { share: offset.current / height.current, until: null };
  }, [page, asked]);

  useEffect(() => {
    if (settled && kept.current !== null && kept.current.until === null) kept.current.until = Date.now() + KEPT_PLACE_SETTLE_MS;
  }, [settled, asked]);

  return {
    onScroll: (event) => {
      offset.current = event.nativeEvent.contentOffset.y;
    },
    onScrollBeginDrag: () => {
      kept.current = null;
    },
    onContentSizeChange: (_width, next) => {
      const before = height.current;
      height.current = next;
      const place = kept.current;
      if (place === null || next <= 0 || next === before) return;
      if (place.until !== null && Date.now() > place.until) {
        kept.current = null;
        return;
      }
      scrollRef.current?.scrollTo({ y: Math.round(place.share * next), animated: false });
    },
  };
}
