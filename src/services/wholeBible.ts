import { readWholeBible } from "@/api/journalApi";
import { WHOLE_BIBLE_AT_ONCE, WHOLE_BIBLE_SILENCE_SECONDS } from "@/constants/app";
import { BIBLE_BOOKS } from "@/constants/bibleBooks";
import { keepBook, keptBooks } from "@/db/bibleText";
import { useBibleStore } from "@/store/bibleStore";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import { useWholeBibleStore } from "@/store/wholeBibleStore";
import type { BibleTranslation, WholeBibleResponse } from "@/types";
import { bibleBook } from "@/utils/bible";

// The whole Bible, brought to the phone (prompt 53): the 66 book files of one translation, the very ones the server reads, by links
// read-bible signs, 33 at a time, each stored as it arrives (db/bibleText.ts). It holds nobody: reading goes on, the search answers
// from the books that are there, and what is stored stays. It begins when the Bible tab or the search opens, so it is ready before
// it is asked for (the owner's word, 2026-12-24), or when the person asks for it in the books. The books still missing at the end,
// for a link that has expired or a connection that dropped, are asked for again, four times in all; a round ends when nothing is
// heard for 15 seconds, and one in which nothing was heard is the last. The next opening goes on from there. Once in each run of
// the app the versions are asked for again and a book whose words were repaired is replaced alone; until then the old words
// serve. The public text of the Bible is all that moves here: nothing of the person's, and nothing is logged.

const ALL_BOOKS = BIBLE_BOOKS.length;
const ROUNDS = 4;

type Run = { translation: BibleTranslation; stop: AbortController; done: Promise<void> };
let current: Run | null = null;
// The translations whose versions were asked for in this run of the app.
const checked = new Set<BibleTranslation>();

const online = (): boolean => selectCanSend(useOfflineStore.getState());
const { say, forget } = useWholeBibleStore.getState();

type Book = WholeBibleResponse["books"][number];

// Psalms first, then the New Testament, then the rest: on a slow connection the search answers from the books that are there.
const turnOf = ({ bookId }: Book): number => (bookId === "PSA" ? 0 : bibleBook(bookId)?.testament === "new" ? 1 : 2);

// One book's file as text, or null: a link that has expired, or no connection. `heard` is told of every sign of the server.
async function download(url: string, stop: AbortSignal, heard: () => void): Promise<string | null> {
  try {
    const answer = await fetch(url, { signal: stop });
    heard();
    return answer.ok ? await answer.text() : null;
  } catch {
    return null;
  }
}

// Brings the books and stores each as it arrives, until all were asked for or nothing is heard any more. Answers whether anything was.
async function storeBooks(
  translation: BibleTranslation,
  books: readonly Book[],
  stop: AbortSignal,
  onStored: () => void,
): Promise<boolean> {
  const waiting = [...books].sort((a, b) => turnOf(a) - turnOf(b));
  const round = new AbortController();
  const end = () => round.abort();
  stop.addEventListener("abort", end);
  // Counted in seconds the app is awake, so a run that slept in the background is not given up on as it wakes.
  let silent = 0;
  let answered = false;
  const heard = () => {
    silent = 0;
    answered = true;
  };
  const watch = setInterval(() => {
    silent += 1;
    if (silent === WHOLE_BIBLE_SILENCE_SECONDS) end();
  }, 1_000);
  async function bringOneByOne(): Promise<void> {
    for (let book = waiting.shift(); book !== undefined && !round.signal.aborted && online(); book = waiting.shift()) {
      const json = await download(book.url, round.signal, heard);
      if (json === null || stop.aborted) continue;
      try {
        await keepBook(translation, book.bookId, book.version, json);
        onStored();
      } catch {
        // Not this book's file, or no room on the phone: it is still missing.
      }
      heard();
    }
  }
  await Promise.all(Array.from({ length: WHOLE_BIBLE_AT_ONCE }, bringOneByOne));
  clearInterval(watch);
  stop.removeEventListener("abort", end);
  return answered;
}

async function bring(asked: BibleTranslation, stop: AbortSignal): Promise<void> {
  let served = asked;
  // Said before the links are asked for, so nobody is shown a Bible that waits to be asked for while it is on its way.
  const before = await keptBooks(asked);
  if (stop.aborted) return;
  if (before.size < ALL_BOOKS) say(asked, { phase: "getting", stored: before.size });
  for (let round = 0; round < ROUNDS && !stop.aborted && online(); round += 1) {
    const links = await readWholeBible({ whole: true, translation: asked });
    if (stop.aborted) return;
    if (!links.ok) break;
    const { translation, translations, books } = links.data;
    if (translation !== served) say(served, { phase: "none" });
    served = translation;
    useBibleStore.getState().setOffered(translations);
    const kept = await keptBooks(translation);
    const missing = books.filter((book) => kept.get(book.bookId) !== book.version);
    if (stop.aborted) return;
    if (missing.length === 0) {
      checked.add(translation);
      break;
    }
    // With every book there, only words that were repaired are on their way: the old ones serve, and nothing is said of it.
    const quiet = kept.size === ALL_BOOKS;
    let stored = ALL_BOOKS - missing.length;
    if (!quiet) say(translation, { phase: "getting", stored });
    const answered = await storeBooks(translation, missing, stop, () => {
      stored += 1;
      if (!quiet && !stop.aborted) say(translation, { phase: "getting", stored });
    });
    if (stored === ALL_BOOKS) checked.add(translation);
    if (stored === ALL_BOOKS || !answered) break;
  }
  if (stop.aborted) return;
  const all = (await keptBooks(served)).size === ALL_BOOKS;
  if (!stop.aborted) say(served, { phase: all ? "kept" : "failed" });
}

// Brings what is missing of the whole Bible in a translation. One at a time: another translation takes over, and what the first had
// stored stays.
export function getWholeBible(translation: BibleTranslation): Promise<void> {
  if (current?.translation === translation) return current.done;
  if (current !== null) {
    current.stop.abort();
    say(current.translation, { phase: "none" });
  }
  const stop = new AbortController();
  const run: Run = { translation, stop, done: Promise.resolve() };
  current = run;
  run.done = bring(translation, stop.signal).finally(() => {
    if (current === run) current = null;
  });
  return run.done;
}

// The Bible tab, the search or the books opened, or came back to the front, in this translation: says what the phone keeps, and goes
// on with what was begun. `start` (the tab and the search) begins it too when nothing is kept.
export async function openWholeBible(translation: BibleTranslation, start: boolean): Promise<void> {
  if (current?.translation === translation) return;
  const kept = await keptBooks(translation);
  if (current?.translation === translation) return;
  const all = kept.size === ALL_BOOKS;
  // The versions wait while another translation is on its way; a Bible not begun waits for the tab, the search or a tap.
  const goesOn = online() && (all ? !checked.has(translation) && current === null : start || kept.size > 0);
  if (all || !goesOn) say(translation, { phase: all ? "kept" : "none" });
  if (goesOn) await getWholeBible(translation);
}

// Sign-out and account deletion, before the files go (db/bibleText.ts, clearBibleText).
export function stopWholeBible(): void {
  current?.stop.abort();
  current = null;
  checked.clear();
  forget();
}
