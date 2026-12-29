import { type RefObject, useEffect, useRef } from "react";
import { AppState, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from "react-native";

import { FOLLOW_ANCHOR, FOLLOW_EASE_MS, FOLLOW_FRAME_MS, FOLLOW_JUMP_MS, FOLLOW_JUMP_PX, FOLLOW_RESUME_MS } from "@/constants/app";
import type { ReadingOnPage } from "@/hooks/useListenCarry";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import { listenPoint, listenTranslation } from "@/services/readingPlayer";
import { useReadingPlayerStore } from "@/store/readingPlayerStore";
import type { BibleBlock } from "@/types";
import { type ReadingPart, readingParts, spotAt } from "@/utils/readingParts";

// What a page gives its ScrollView and its readings so that it can move with the voice.
export type VoiceFollow = {
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onScrollBeginDrag: () => void;
  onScrollEndDrag: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
  onContentSizeChange: (width: number, height: number) => void;
  // Where a reading's verses stand in the view that holds its blocks (ChapterBlocks' onVerseLayout).
  verses: (position: number) => (verse: number, y: number, height: number) => void;
  // Where a view around a reading's blocks stands in the one around it, for every view between the blocks and the page's top.
  within: (position: number, view: string) => (event: LayoutChangeEvent) => void;
};

// What is known of one page: how far down it is, and where its readings and their verses stand.
type Stood = {
  page: string | null;
  offset: number;
  verses: Map<number, Map<number, { y: number; height: number }>>;
  within: Map<number, Map<string, number>>;
};
const unknown = (page: string | null): Stood => ({ page, offset: 0, verses: new Map(), within: new Map() });

// The share of the way still to go that the page is moved each time.
const EASE = 1 - Math.exp(-FOLLOW_FRAME_MS / FOLLOW_EASE_MS);
// The page is not moved for less than this: a part of a pixel no screen shows.
const LEAST_MOVE = 0.25;

// A page of the Bible moves with the voice that reads it (2026-12-29, the lead: "scroll down gradually scrolling smoothly
// automatically as the voice read the bible"), a chapter and a reading plan's day alike. The voice says the part it reads and how
// far it is into it (listenPoint); the words say which verse that is and how far through it (utils/readingParts.ts, the estimate
// that keeps a listen's place: no measuring, no cost); the page says where that verse stands and how tall it is. So the line being
// read has a place on the page, and the page is moved a little, many times a second, to keep that line FOLLOW_ANCHOR of the way
// down its window: at a reading's start it stays at its top until the voice has read that far, and at the end it stops with the
// page.
//
// It is the person's page first. A finger on it stops the moving, which goes on FOLLOW_RESUME_MS after the finger has left; a
// place that is then far off is gone to in one move. It moves only while the voice is heard, the page's words are the voice's own
// (while another translation is on its way the page keeps its place: hooks/useKeptPlace.ts) and the app is in front. Under Reduce
// Motion nothing glides: the page steps to each verse as the voice reaches it.
//
// `page` says which page it is (null while there is none). `mine`: the listen loaded is this page's, the page is the one in front
// and nothing is selected on it. `readings`: what the page shows.
export function useVoiceFollow(
  scrollRef: RefObject<ScrollViewInstance | null>,
  page: string | null,
  mine: boolean,
  readings: readonly ReadingOnPage[],
): VoiceFollow {
  const speaking = useReadingPlayerStore((state) => state.status === "playing" && !state.isBuffering);
  const reduceMotion = useReduceMotion();
  const given = useRef({ page, readings, reduceMotion });
  useEffect(() => {
    given.current = { page, readings, reduceMotion };
  });
  // What is known of the page it was told of: another page begins at its top, with no verse placed.
  const stood = useRef<Stood>(unknown(page));
  const standing = (of: string | null): Stood => {
    if (stood.current.page !== of) stood.current = unknown(of);
    return stood.current;
  };
  // How tall the page's window and its words are.
  const seen = useRef({ height: 0, content: 0 });
  const held = useRef({ finger: false, until: 0 });
  // Where the moving has the page (finer than a pixel), what it last asked for, the verse last stepped to under Reduce Motion, and
  // until when a move over a long way is left to finish.
  const moved = useRef<{ at: number | null; asked: number | null; step: string | null; restUntil: number }>({
    at: null,
    asked: null,
    step: null,
    restUntil: 0,
  });
  const cuts = useRef(new WeakMap<readonly BibleBlock[], ReadingPart[] | null>());

  useEffect(() => {
    const state = moved.current;
    state.at = null;
    state.asked = null;
    if (!mine || !speaking) return undefined;
    const move = () => {
      const now = Date.now();
      if (held.current.finger || now < held.current.until) {
        state.at = null;
        state.asked = null;
        return;
      }
      if (now < state.restUntil) return;
      const { page: shown, readings: all, reduceMotion: still } = given.current;
      const { position } = useReadingPlayerStore.getState();
      const reading = all.find((each) => each.position === position);
      const point = listenPoint();
      const words = reading?.words ?? null;
      // The page's words are the voice's own and the voice says where it is, or the page stays where it is.
      if (reading === undefined || words === null || point === null || point.position !== position || listenTranslation() !== words.translation) {
        state.at = null;
        state.asked = null;
        return;
      }
      let cut = cuts.current.get(words.blocks);
      if (cut === undefined) {
        cut = readingParts(words.blocks, reading.place);
        cuts.current.set(words.blocks, cut);
      }
      const spot = cut === null ? null : spotAt(cut, point.part, point.at);
      const where = standing(shown);
      const verse = spot === null ? undefined : where.verses.get(position)?.get(spot.verse);
      const scroller = scrollRef.current;
      const { offset } = where;
      const { height, content } = seen.current;
      if (spot === null || verse === undefined || scroller === null || height <= 0) return;
      let top = verse.y;
      for (const y of where.within.get(position)?.values() ?? []) top += y;
      const line = top + (still ? 0 : spot.into * verse.height);
      const target = Math.min(Math.max(0, content - height), Math.max(0, line - height * FOLLOW_ANCHOR));
      if (still) {
        const step = `${position}:${spot.verse}`;
        if (state.step === step) return;
        state.step = step;
        if (Math.abs(target - offset) >= 1) scroller.scrollTo({ y: target, animated: false });
        return;
      }
      const from = state.at ?? offset;
      if (Math.abs(target - from) > FOLLOW_JUMP_PX) {
        state.at = target;
        state.asked = target;
        state.restUntil = now + FOLLOW_JUMP_MS;
        scroller.scrollTo({ y: target, animated: true });
        return;
      }
      const next = from + (target - from) * EASE;
      state.at = next;
      if (Math.abs(next - (state.asked ?? offset)) < LEAST_MOVE) return;
      state.asked = next;
      scroller.scrollTo({ y: next, animated: false });
    };
    let timer: ReturnType<typeof setInterval> | null = null;
    const begin = () => {
      timer ??= setInterval(move, FOLLOW_FRAME_MS);
    };
    const end = () => {
      if (timer !== null) clearInterval(timer);
      timer = null;
      state.at = null;
      state.asked = null;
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
  }, [mine, speaking, scrollRef]);

  return {
    onScroll: (event) => {
      standing(page).offset = event.nativeEvent.contentOffset.y;
    },
    onScrollBeginDrag: () => {
      held.current.finger = true;
    },
    onScrollEndDrag: () => {
      held.current = { finger: false, until: Date.now() + FOLLOW_RESUME_MS };
    },
    onLayout: (event) => {
      seen.current.height = event.nativeEvent.layout.height;
    },
    onContentSizeChange: (_width, height) => {
      seen.current.content = height;
    },
    verses: (position) => (verse, y, height) => {
      const { verses } = standing(page);
      const ofReading = verses.get(position) ?? new Map<number, { y: number; height: number }>();
      ofReading.set(verse, { y, height });
      verses.set(position, ofReading);
    },
    within: (position, view) => (event) => {
      const { within } = standing(page);
      const ofReading = within.get(position) ?? new Map<string, number>();
      ofReading.set(view, event.nativeEvent.layout.y);
      within.set(position, ofReading);
    },
  };
}
