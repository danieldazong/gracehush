import { useEffect, useRef, useState } from "react";

import { READING_CARRY_BRINGS } from "@/constants/app";
import { bibleTranslationToRead } from "@/data/bibleRepository";
import { bringPart, listenPoint, listenTranslation, startReadings, stopReadings } from "@/services/readingPlayer";
import { useReadingPlayerStore } from "@/store/readingPlayerStore";
import type { BibleBlock, BibleTranslation } from "@/types";
import type { DayToPlay } from "@/utils/readingAudio";
import { placeOf, readingParts, type ReadingPlace, verseAt, verseAtShare } from "@/utils/readingParts";

// The words of one reading as its page shows them: the translation they are in, and their blocks.
export type ReadingWords = { translation: BibleTranslation; blocks: readonly BibleBlock[] };
// One reading of the page: its position in the listen, its place in the Bible, its words (null while none are there), and whether the
// ones last asked for could not be had.
export type ReadingOnPage = { position: number; place: ReadingPlace; words: ReadingWords | null; failed: boolean };

// Which reading it is: by its place in the Bible too, for a page can turn to another chapter of the same number.
const keyOf = ({ position, place }: ReadingOnPage): string => `${position}:${place.book}:${place.chapter}`;

// A listen goes on in another translation from the place it was at (2026-12-29, the lead: "so i dont start allover from the
// bigining again"). One rule: while the listen loaded is this page's, the voice reads the translation the person reads, once the
// page shows it. So when the reading heard has its words on the page in the person's translation and the voice reads in another,
// the verse the voice has reached is told from the words it reads (the ones the page showed before), and the listen begins again in
// the page's translation, in the part of its sound that holds that verse (utils/readingParts.ts; the reading player begins a little
// before it). The person's translation is the setting, not what this page was last asked for: a page left open under another one
// still shows the old words, and takes nothing along until it comes to the front and reads the setting again.
//
// The old voice reads on until the new one can be heard: while the new words come to the page, and then while the part the listen
// will begin with comes to the phone (bringPart: seconds, more the first time anyone asks for it). The place is told again when
// that part is here, from where the voice is by then: should it have read on into another part, that one is brought too
// (READING_CARRY_BRINGS in all), and into another reading, the listen begins in that one. A listen that is paused waits for
// nothing: it is loaded at its place in silence, for the person to play.
//
// While nothing of the listen is in the player yet, its place is the verse it was last carried to, else what its clock says (at its
// very start, the reading's start); so it is for a reading whose old words this page never showed. When the new words of the reading
// heard cannot be had the voice stops, as it did before, and play begins the reading in the new translation; another reading of the
// page that has none stops nothing.
//
// `mine`: the listen loaded is this page's. `readings`: what the page shows. `asked`: the translation asked for. `listenIn`: this
// page's listen, as it is started in a translation.
export function useListenCarry(
  mine: boolean,
  readings: readonly ReadingOnPage[],
  asked: BibleTranslation,
  listenIn: (translation: BibleTranslation) => DayToPlay | null,
): void {
  const before = useRef(asked);
  // The words each reading of the page has been shown in, by translation: the voice's are the old ones once the page has others.
  const shown = useRef(new Map<string, Map<BibleTranslation, ReadingWords>>());
  // Another translation was asked for while the listen was this page's: its words are awaited.
  const awaited = useRef(false);
  // The verse the listen was last carried to, for one asked for again before that listen has loaded a part.
  const carried = useRef<{ position: number; verse: number } | null>(null);
  // The part on its way to the phone for a voice that reads on, and how many were brought for this change.
  const bringing = useRef<{ part: string; here: boolean } | null>(null);
  const brought = useRef(0);
  // The listen begun for this change, until the player reads in its translation: it is begun once.
  const begun = useRef<string | null>(null);
  // A part that has come is looked at as any change is: in the effect, with what the page and the player say then.
  const [, look] = useState(0);

  useEffect(() => {
    const changed = before.current !== asked;
    before.current = asked;
    const kept = new Map<string, Map<BibleTranslation, ReadingWords>>();
    for (const reading of readings) {
      const inEach = shown.current.get(keyOf(reading)) ?? new Map<BibleTranslation, ReadingWords>();
      if (reading.words !== null) inEach.set(reading.words.translation, reading.words);
      kept.set(keyOf(reading), inEach);
    }
    shown.current = kept;
    const settle = () => {
      bringing.current = null;
      brought.current = 0;
      begun.current = null;
    };
    if (!mine) {
      awaited.current = false;
      settle();
      return;
    }
    if (changed) awaited.current = true;
    const { position: heardAt, status, positionMs, durationMs } = useReadingPlayerStore.getState();
    // Once the listen says where it is, the verse it was carried to is no longer its place.
    const point = listenPoint();
    if (point !== null) carried.current = null;
    const voiceIn = listenTranslation();
    const heard = readings.find((reading) => reading.position === heardAt);
    const next = heard?.words ?? null;
    // Nothing to take along: the voice reads the person's translation, or the page does not show the reading heard in it yet.
    const want = bibleTranslationToRead();
    if (heard === undefined || next === null || voiceIn === null || voiceIn === want || next.translation !== want) {
      settle();
      if (awaited.current && heard?.failed === true) {
        awaited.current = false;
        stopReadings();
      }
      return;
    }
    const { position } = heard;
    const change = `${next.translation}:${position}`;
    if (begun.current === change) return;
    const old = kept.get(keyOf(heard))?.get(voiceIn) ?? null;
    const oldParts = old === null ? null : (readingParts(old.blocks, heard.place) ?? []);
    const nextParts = readingParts(next.blocks, heard.place) ?? [];
    const verse =
      point !== null && point.position === position && oldParts !== null
        ? verseAt(oldParts, point.part, point.at)
        : carried.current !== null && carried.current.position === position
          ? carried.current.verse
          : verseAtShare(oldParts ?? nextParts, durationMs !== null && durationMs > 0 ? positionMs / durationMs : 0);
    const to = verse === null ? null : placeOf(nextParts, verse);
    const listen = listenIn(next.translation);
    if (verse === null || to === null || listen === null) {
      awaited.current = false;
      settle();
      stopReadings();
      return;
    }
    const speaking = status === "playing" || status === "loading";
    if (speaking) {
      // The voice reads on until the part the listen begins with is on the phone.
      const part = `${change}:${to.part}`;
      const now = bringing.current;
      if (now === null || (now.part !== part && brought.current < READING_CARRY_BRINGS)) {
        const coming = { part, here: false };
        bringing.current = coming;
        brought.current += 1;
        void bringPart(listen, next.translation, { position, part: to.part }).then(() => {
          coming.here = true;
          look((count) => count + 1);
        });
        return;
      }
      if (!now.here) return;
    }
    awaited.current = false;
    settle();
    begun.current = change;
    carried.current = { position, verse };
    void startReadings(listen, { position, ...to, translation: next.translation, paused: !speaking });
  });
}
