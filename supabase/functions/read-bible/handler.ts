import { readAuthConfig, verifyClerkRequest } from "../_shared/auth.ts";
import { type BibleBook, bookById, resolveBook } from "../_shared/bible/books.ts";
import { parseChapterRange } from "../_shared/bible/reference.ts";
import { readBlocks, signBooks } from "../_shared/bible/store.ts";
import { isBibleTranslation, offeredTranslations, servedTranslation } from "../_shared/bible/translations.ts";
import { corsHeaders, preflightResponse } from "../_shared/cors.ts";
import { AppError, errorResponse, jsonResponse } from "../_shared/errors.ts";
import { blankLogLine, shortHash, writeLog } from "../_shared/log.ts";
import type { BibleTranslation, ReadBibleResponse, WholeBibleResponse } from "../process-entry/contracts.ts";
import { readJsonBody } from "../process-entry/validate.ts";

// The Bible tab (prompt 43): one chapter, read from the Bible GraceHush keeps in its private bible-text bucket (prompt 43b,
// _shared/bible/store.ts), for a signed-in account, in the translation asked for: one of the four, the BSB when none is asked
// (every build before 1.6), and the BSB whatever is asked while the server's switch is off. The answer says which translation
// it served and which the server offers. Every word of scripture the app shows comes from here or from a reflection: the app
// never ships a verse, and nothing reads an outside Bible service. It calls no model and touches no table, and it has no count
// or limit. What a person reads is theirs: the log never names a book, a chapter, a reference or a word of the text.
//
// Since prompt 53 it also answers { whole: true }: a link to each of the 66 books of the translation it would serve, so the
// phone can keep the whole Bible and search it there. The log says "whole", and never which translation.

// The largest body this function reads. A request is a book id and a number, or one short reference.
const MAX_BODY_BYTES = 1_024;
// "Song of Solomon 2:10–12" is 23 characters; nothing the app sends comes near this.
const MAX_REFERENCE_LENGTH = 64;
// A book, a chapter and, when a passage was asked for, its verses: "Psalm 23", "Philippians 4:6–7", "John 3:16".
const REFERENCE_SHAPE = /^(.+?)\s+(\d{1,3})(:\d{1,3}(?:\s*[–-]\s*\d{1,3})?)?$/;

type Wanted = { book: BibleBook; chapter: number; highlight: ReadBibleResponse["highlight"] };

type Context = {
  requestId: string;
  startedAt: number;
  userHash: string | null;
  authMs: number;
  bibleMs: number;
  // "cached" or "fetched": whether this instance already held the chapter's book, or read it from the bucket now. Never which
  // chapter it was. "whole": the whole Bible was asked for.
  source: "cached" | "fetched" | "whole" | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await readJsonBody(req, MAX_BODY_BYTES);
  } catch (error) {
    // Nothing this function accepts is anywhere near the size limit, so a body that is too big is just a bad request.
    if (error instanceof AppError && error.code === "PAYLOAD_TOO_LARGE") {
      throw new AppError("INVALID_REQUEST", "body_size");
    }
    throw error;
  }
  if (!isRecord(body)) throw new AppError("INVALID_REQUEST", "body_shape");
  return body;
}

function inBook(book: BibleBook | null, chapter: number): book is BibleBook {
  return book !== null && chapter >= 1 && chapter <= book.chapters;
}

// The translation a request asks for: absent is the BSB (a build before 1.6), and a code that is not one of the four is
// INVALID_REQUEST.
function askedTranslation(body: Record<string, unknown>): BibleTranslation {
  if (body.translation === undefined) return "BSB";
  if (!isBibleTranslation(body.translation)) throw new AppError("INVALID_REQUEST", "translation");
  return body.translation;
}

// Whether a request asks for the whole Bible. It is asked for alone, with a translation at most: `whole` beside a book, a chapter
// or a reference, or with any other value, is INVALID_REQUEST.
function wantsWhole(body: Record<string, unknown>): boolean {
  if (body.whole === undefined) return false;
  const alone = body.bookId === undefined && body.chapter === undefined && body.reference === undefined;
  if (body.whole !== true || !alone) throw new AppError("INVALID_REQUEST", "body_shape");
  return true;
}

// The chapter a request names. A request that is not a book and a chapter, or one short reference, is INVALID_REQUEST; one
// that names a book or a chapter the Bible does not have is NOT_FOUND, before the store is read.
function locate(body: Record<string, unknown>): Wanted {
  const { bookId, chapter, reference } = body;
  if (bookId !== undefined && reference !== undefined) throw new AppError("INVALID_REQUEST", "body_shape");

  if (bookId !== undefined) {
    if (typeof bookId !== "string" || typeof chapter !== "number" || !Number.isInteger(chapter)) {
      throw new AppError("INVALID_REQUEST", "chapter");
    }
    const book = bookById(bookId);
    if (!inBook(book, chapter)) throw new AppError("NOT_FOUND", "no_chapter");
    return { book, chapter, highlight: null };
  }

  if (typeof reference !== "string" || reference.length > MAX_REFERENCE_LENGTH) {
    throw new AppError("INVALID_REQUEST", "reference");
  }
  const text = reference.trim();
  const match = REFERENCE_SHAPE.exec(text);
  if (!match) throw new AppError("INVALID_REQUEST", "reference");
  const book = resolveBook(match[1]);
  const number = Number(match[2]);
  if (!inBook(book, number)) throw new AppError("NOT_FOUND", "no_chapter");
  if (match[3] === undefined) return { book, chapter: number, highlight: null };
  // The verses are read by the parser that reads a reflection's stored reference (no second parser), at any length: what a person
  // opens may be longer than the six verses a model chooses.
  const passage = parseChapterRange(text);
  if (!passage) throw new AppError("INVALID_REQUEST", "reference");
  return { book, chapter: number, highlight: { start: passage.verseStart, end: passage.verseEnd } };
}

// The links to the whole Bible in one translation. A bucket that cannot give all 66 is BIBLE_UNAVAILABLE.
async function answerWhole(translation: BibleTranslation, context: Context): Promise<Response> {
  const started = Date.now();
  const books = await signBooks(translation);
  context.bibleMs = Date.now() - started;
  if (books === null) throw new AppError("BIBLE_UNAVAILABLE", "whole");
  context.source = "whole";
  const answer: WholeBibleResponse = { translation, translations: offeredTranslations(), books };
  return jsonResponse(200, answer, corsHeaders);
}

async function run(req: Request, context: Context): Promise<Response> {
  if (req.method !== "POST") throw new AppError("METHOD_NOT_ALLOWED");

  const authStarted = Date.now();
  const user = await verifyClerkRequest(req, readAuthConfig()).finally(() => {
    context.authMs = Date.now() - authStarted;
  });
  context.userHash = await shortHash(user.userId);
  const body = await readBody(req);
  const translation = servedTranslation(askedTranslation(body));
  if (wantsWhole(body)) return await answerWhole(translation, context);
  const wanted = locate(body);

  const bibleStarted = Date.now();
  const result = await readBlocks(translation, wanted.book.id, wanted.chapter);
  context.bibleMs = Date.now() - bibleStarted;
  if (!result.ok) {
    if (result.kind === "NOT_FOUND") throw new AppError("NOT_FOUND", "no_chapter");
    throw new AppError("BIBLE_UNAVAILABLE", "bible_unavailable");
  }
  context.source = result.cached ? "cached" : "fetched";

  const answer: ReadBibleResponse = {
    bookId: wanted.book.id,
    bookName: wanted.book.name,
    chapter: wanted.chapter,
    chapters: wanted.book.chapters,
    blocks: result.blocks,
    highlight: wanted.highlight,
    translation,
    translations: offeredTranslations(),
  };
  return jsonResponse(200, answer, corsHeaders);
}

export async function handle(req: Request): Promise<Response> {
  const context: Context = {
    requestId: crypto.randomUUID(),
    startedAt: Date.now(),
    userHash: null,
    authMs: 0,
    bibleMs: 0,
    source: null,
  };
  let status = 200;
  let failure: AppError | null = null;
  try {
    if (req.method === "OPTIONS") {
      status = 204;
      return preflightResponse();
    }
    const response = await run(req, context);
    status = response.status;
    return response;
  } catch (error) {
    failure = error instanceof AppError
      ? error
      : new AppError("INTERNAL", `unhandled:${error instanceof Error ? error.name : "unknown"}`);
    status = failure.status;
    return errorResponse(failure, context.requestId, corsHeaders);
  } finally {
    // The allow-listed line (_shared/log.ts): who asked (hashed), how it went and how long it took, and whether the chapter
    // came from this instance's cache. Never the book, the chapter, the reference or the text.
    writeLog(blankLogLine({
      requestId: context.requestId,
      status,
      code: failure?.code ?? null,
      reason: failure?.reason ?? context.source,
      user: context.userHash,
      authMs: context.authMs,
      bibleMs: context.bibleMs,
      totalMs: Date.now() - context.startedAt,
    }));
  }
}
