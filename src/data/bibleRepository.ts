import { readBible } from "@/api/journalApi";
import { DEFAULT_BIBLE_TRANSLATION } from "@/constants/app";
import { copy } from "@/constants/copy";
import { getKnownBibleTranslation } from "@/data/journalRepository";
import { getKeptChapter, keepChapter } from "@/db/bibleChapters";
import { readBookChapter } from "@/db/bibleText";
import { useBibleStore } from "@/store/bibleStore";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import type { BibleBlock, BibleTranslation, ReadBibleRequest, ReadBibleResponse, RepoResult } from "@/types";
import { bibleBook, typedPlace } from "@/utils/bible";

// The Bible tab's chapters (prompt 43). A chapter is looked for in the whole Bible kept on the phone (prompt 53,
// db/bibleText.ts), then among the chapters read before (db/bibleChapters.ts), and only then asked of the server (read-bible), whose
// chapter the phone keeps: one on the phone opens at once, with no call and offline. A chapter read from the whole Bible is written
// among the chapters read too, so the ones read last stay, in their newest words, when iOS empties the caches folder. A reference (a
// reflection's, a saved verse's, the verse of the day's) is read on the phone and opens the same way; only one the phone cannot read
// goes to the server. Every word comes from the server, and none is written here. What fails: NETWORK (no connection, or no answer),
// NOT_FOUND (no such book or chapter), and UNKNOWN for a Bible that could not be read (BIBLE_UNAVAILABLE) or anything else.
//
// A chapter is read in a translation (prompt 43b). The person's setting is sent; the server answers in it while it offers it
// (otherwise in the BSB), says which it served and which it offers, and the phone keeps the chapter under the one served. A kept
// chapter is looked for in the setting while the server offers it, otherwise in the BSB, so the chapters kept while the server
// offered the BSB alone still open offline.
export type BibleChapter = ReadBibleResponse;

function failure(
  code: "NOT_FOUND" | "INVALID" | "NETWORK" | "UNAUTHORIZED" | "UNKNOWN",
  message: string,
): RepoResult<never> {
  return { ok: false, code, message };
}

function fromCode(code: string): RepoResult<never> {
  if (code === "NETWORK") return failure("NETWORK", copy.bible.offline);
  if (code === "NOT_FOUND") return failure("NOT_FOUND", copy.bible.unavailable);
  if (code === "UNAUTHORIZED") return failure("UNAUTHORIZED", copy.bible.unavailable);
  if (code === "INVALID_REQUEST") return failure("INVALID", copy.bible.unavailable);
  return failure("UNKNOWN", copy.bible.unavailable);
}

// The translation the phone shows a chapter or plays a reading in from what it keeps: the setting while the server offers it,
// otherwise the BSB, which the server always serves. A screen gives the list it follows, so it changes with it.
export function bibleTranslationToRead(
  chosen: BibleTranslation = getKnownBibleTranslation(),
  offered: readonly BibleTranslation[] = useBibleStore.getState().offered,
): BibleTranslation {
  return offered.includes(chosen) ? chosen : DEFAULT_BIBLE_TRANSLATION;
}

async function ask(request: ReadBibleRequest): Promise<RepoResult<BibleChapter>> {
  if (!selectCanSend(useOfflineStore.getState())) return failure("NETWORK", copy.bible.offline);
  const result = await readBible(request);
  if (!result.ok) return fromCode(result.code);
  const { data } = result;
  useBibleStore.getState().setOffered(data.translations);
  try {
    await keepChapter(data.translation, data.bookId, data.chapter, data.blocks);
  } catch {
    // The database could not keep it: the chapter is still shown, and is asked for again next time.
  }
  return { ok: true, data };
}

// The chapter on this phone: the whole Bible's, else the one kept when it was last read, else null.
async function onThePhone(translation: BibleTranslation, bookId: string, chapter: number): Promise<BibleBlock[] | null> {
  const whole = await readBookChapter(translation, bookId, chapter);
  if (whole !== null) {
    // Nobody waits for this one, and a database that cannot take it (sign-out) loses nothing.
    void keepChapter(translation, bookId, chapter, whole).catch(() => undefined);
    return whole;
  }
  try {
    return await getKeptChapter(translation, bookId, chapter);
  } catch {
    // The database cannot be read now: the server is asked instead.
    return null;
  }
}

// A chapter by its book and number, in the person's translation unless another is given: the phone's at once, otherwise the
// server's.
export async function readChapter(
  bookId: string,
  chapter: number,
  translation: BibleTranslation = getKnownBibleTranslation(),
): Promise<RepoResult<BibleChapter>> {
  const book = bibleBook(bookId);
  if (book === null || !Number.isInteger(chapter) || chapter < 1 || chapter > book.chapters) {
    return failure("NOT_FOUND", copy.bible.unavailable);
  }
  const keptIn = bibleTranslationToRead(translation);
  const kept = await onThePhone(keptIn, bookId, chapter);
  if (kept !== null) {
    const { offered } = useBibleStore.getState();
    return {
      ok: true,
      data: {
        bookId,
        bookName: book.name,
        chapter,
        chapters: book.chapters,
        blocks: kept,
        highlight: null,
        translation: keptIn,
        translations: offered,
      },
    };
  }
  return ask({ bookId, chapter, translation });
}

// A stored reference ("Philippians 4:6–7"), as it is, in the person's translation unless another is given: its chapter, with the
// passage's verses marked (a verse number is the same place in all four). The phone reads it (utils/bible.ts, as the server does)
// and opens its chapter as any other; a text it cannot read goes to the server.
export async function readReference(
  reference: string,
  translation: BibleTranslation = getKnownBibleTranslation(),
): Promise<RepoResult<BibleChapter>> {
  const place = typedPlace(reference);
  if (place === null) return ask({ reference, translation });
  if ("noChapter" in place) return failure("NOT_FOUND", copy.bible.unavailable);
  const { first, last } = place;
  const result = await readChapter(place.bookId, place.chapter, translation);
  if (!result.ok || first === null) return result;
  return { ok: true, data: { ...result.data, highlight: { start: first, end: last ?? first } } };
}
