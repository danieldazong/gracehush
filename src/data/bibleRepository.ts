import { readBible } from "@/api/journalApi";
import { DEFAULT_BIBLE_TRANSLATION } from "@/constants/app";
import { copy } from "@/constants/copy";
import { getKnownBibleTranslation } from "@/data/journalRepository";
import { getKeptChapter, keepChapter } from "@/db/bibleChapters";
import { useBibleStore } from "@/store/bibleStore";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import type { BibleTranslation, ReadBibleRequest, ReadBibleResponse, RepoResult } from "@/types";
import { bibleBook } from "@/utils/bible";

// The Bible tab's chapters (prompt 43). A chapter's text never changes, so one kept on the phone opens at once, with no call;
// otherwise the server reads it (read-bible) and the phone keeps it. A reflection's reference always goes to the server, which
// reads it and says which verses to mark: the app has no reference parser of its own. Every word comes from the server, and
// none is written here. What fails: NETWORK (no connection, or no answer), NOT_FOUND (no such book or chapter), and UNKNOWN for
// a Bible that could not be read (BIBLE_UNAVAILABLE) or anything else.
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
// otherwise the BSB, which the server always serves.
export function bibleTranslationToRead(chosen: BibleTranslation = getKnownBibleTranslation()): BibleTranslation {
  return useBibleStore.getState().offered.includes(chosen) ? chosen : DEFAULT_BIBLE_TRANSLATION;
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

// A chapter by its book and number, in the person's translation unless another is given: the kept one at once, otherwise the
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
  let kept = null;
  try {
    kept = await getKeptChapter(keptIn, bookId, chapter);
  } catch {
    // The database cannot be read now: the server is asked instead.
  }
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

// A reflection's stored reference ("Philippians 4:6–7"), as it is, in the person's translation unless another is given: the
// server reads it, answers its chapter with the passage's verses marked (a verse number is the same place in all four), and the
// phone keeps the chapter.
export function readReference(
  reference: string,
  translation: BibleTranslation = getKnownBibleTranslation(),
): Promise<RepoResult<BibleChapter>> {
  return ask({ reference, translation });
}
