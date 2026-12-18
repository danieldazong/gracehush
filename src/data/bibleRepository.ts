import { readBible } from "@/api/journalApi";
import { copy } from "@/constants/copy";
import { getKeptChapter, keepChapter } from "@/db/bibleChapters";
import { selectCanSend, useOfflineStore } from "@/store/offlineStore";
import type { ReadBibleRequest, ReadBibleResponse, RepoResult } from "@/types";
import { bibleBook } from "@/utils/bible";

// The Bible tab's chapters (prompt 43). A chapter's text never changes, so one kept on the phone opens at once, with no call;
// otherwise the server reads it (read-bible) and the phone keeps it. A reflection's reference always goes to the server, which
// reads it and says which verses to mark: the app has no reference parser of its own. Every word comes from the server, and
// none is written here. What fails: NETWORK (no connection, or no answer), NOT_FOUND (no such book or chapter), and UNKNOWN for
// a Bible that could not be read (BIBLE_UNAVAILABLE) or anything else.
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

async function ask(request: ReadBibleRequest): Promise<RepoResult<BibleChapter>> {
  if (!selectCanSend(useOfflineStore.getState())) return failure("NETWORK", copy.bible.offline);
  const result = await readBible(request);
  if (!result.ok) return fromCode(result.code);
  try {
    await keepChapter(result.data.bookId, result.data.chapter, result.data.blocks);
  } catch {
    // The database could not keep it: the chapter is still shown, and is asked for again next time.
  }
  return { ok: true, data: result.data };
}

// A chapter by its book and number: the kept one at once, otherwise the server's.
export async function readChapter(bookId: string, chapter: number): Promise<RepoResult<BibleChapter>> {
  const book = bibleBook(bookId);
  if (book === null || !Number.isInteger(chapter) || chapter < 1 || chapter > book.chapters) {
    return failure("NOT_FOUND", copy.bible.unavailable);
  }
  let kept = null;
  try {
    kept = await getKeptChapter(bookId, chapter);
  } catch {
    // The database cannot be read now: the server is asked instead.
  }
  if (kept !== null) {
    return {
      ok: true,
      data: { bookId, bookName: book.name, chapter, chapters: book.chapters, blocks: kept, highlight: null },
    };
  }
  return ask({ bookId, chapter });
}

// A reflection's stored reference ("Philippians 4:6–7"), as it is: the server reads it, answers its chapter with the passage's
// verses marked, and the phone keeps the chapter.
export function readReference(reference: string): Promise<RepoResult<BibleChapter>> {
  return ask({ reference });
}
