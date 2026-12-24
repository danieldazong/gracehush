import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import { BSB_BOOKS } from "./books.ts";
import {
  formatReference,
  MAX_VERSE_SPAN,
  parseChapterRange,
  parseReference,
  type ScriptureRef,
  spokenChapter,
  spokenReference,
  validateRefShape,
} from "./reference.ts";

const ref = (
  bookId: ScriptureRef["bookId"],
  chapter: number,
  verseStart: number,
  verseEnd = verseStart,
): ScriptureRef => ({
  bookId,
  chapter,
  verseStart,
  verseEnd,
});

Deno.test("formatReference writes the reference the way the app shows it", () => {
  assertEquals(formatReference(ref("PHP", 4, 6, 7)), "Philippians 4:6–7");
  assert(formatReference(ref("PHP", 4, 6, 7)).includes("–"), "an en dash, U+2013");
  assertEquals(formatReference(ref("JHN", 3, 16)), "John 3:16");
  assertEquals(formatReference(ref("PSA", 23, 1, 3)), "Psalm 23:1–3");
  assertEquals(formatReference(ref("PSA", 127, 1, 2)), "Psalm 127:1–2");
  assertEquals(formatReference(ref("JUD", 1, 24, 25)), "Jude 1:24–25");
  assertEquals(formatReference(ref("SNG", 2, 4)), "Song of Solomon 2:4");
  assertEquals(formatReference(ref("1JN", 4, 18)), "1 John 4:18");
});

Deno.test("format then parse gives the same passage, for all 66 books", () => {
  for (const book of BSB_BOOKS) {
    for (
      const passage of [
        ref(book.id, 1, 1),
        ref(book.id, book.chapters, 2, 5),
        ref(book.id, book.chapters, 1, 1 + MAX_VERSE_SPAN),
      ]
    ) {
      assertEquals(parseReference(formatReference(passage)), passage, formatReference(passage));
    }
  }
});

Deno.test("parseReference reads the usual spellings, including what older rows hold", () => {
  assertEquals(parseReference("Song of Solomon 2:4"), ref("SNG", 2, 4));
  assertEquals(parseReference("1 John 4:18"), ref("1JN", 4, 18));
  assertEquals(parseReference("Psalm 34:18"), ref("PSA", 34, 18));
  assertEquals(parseReference("Psalms 127:1–2"), ref("PSA", 127, 1, 2));
  assertEquals(parseReference("Philippians 4:6–7"), ref("PHP", 4, 6, 7));
  assertEquals(parseReference("Phil. 4:6-7"), ref("PHP", 4, 6, 7));
  assertEquals(parseReference("  john 3:16  "), ref("JHN", 3, 16));
  assertEquals(parseReference("1john 4:18"), ref("1JN", 4, 18));
  assertEquals(parseReference("Jude 1:24 – 25"), ref("JUD", 1, 24, 25));
});

Deno.test("parseReference refuses what is not a passage", () => {
  for (
    const bad of [
      "Hezekiah 1:1",
      "John 99:1",
      "John 3:",
      "John 3",
      "John",
      "",
      "3:16",
      "John 3:16–15",
      "John 3:0",
      "John 3:1–30",
      "Psalm 23:1–2:3",
      "Psalm 151:1",
      "Obadiah 2:1",
    ]
  ) {
    assertEquals(parseReference(bad), null, JSON.stringify(bad));
  }
});

Deno.test("parseChapterRange (prompt 53) reads what parseReference reads, and a passage of any length inside its chapter", () => {
  for (
    const text of ["John 3:16", "Philippians 4:6–7", "Psalms 127:1-2", "1john 4:18", `John 3:1–${1 + MAX_VERSE_SPAN}`]
  ) {
    const passage = parseReference(text);
    assert(passage !== null, text);
    assertEquals(parseChapterRange(text), passage, text);
  }
  for (
    const [text, passage] of [
      [`John 3:1–${2 + MAX_VERSE_SPAN}`, ref("JHN", 3, 1, 2 + MAX_VERSE_SPAN)],
      ["John 3:1–21", ref("JHN", 3, 1, 21)],
      ["Psalm 119:1–176", ref("PSA", 119, 1, 176)],
    ] as const
  ) {
    assertEquals(parseChapterRange(text), passage, text);
    // A passage a model chooses keeps its six verses.
    assertEquals(parseReference(text), null, text);
  }
  for (
    const bad of [
      "Hezekiah 1:1",
      "John 99:1",
      "John 3",
      "",
      "John 3:21–1",
      "John 3:0–4",
      "Psalm 23:1–24:3",
      "Obadiah 2:1–21",
    ]
  ) {
    assertEquals(parseChapterRange(bad), null, JSON.stringify(bad));
  }
});

// The places the phone's own reader of references is held to as well (supabase/tests/bible-search), so the two never read one
// place two ways: every book's first and last chapter as formatReference writes them, long passages, and older spellings.
type SharedReference = { text: string; bookId: string; chapter: number; first: number | null; last: number | null };
const SHARED: SharedReference[] = JSON.parse(
  Deno.readTextFileSync(new URL("../../../tests/bible-search/references.json", import.meta.url)),
);

Deno.test("every passage of the shared list reads as it says, and the list holds every book as the server writes it", () => {
  const passages = SHARED.filter((item) => item.first !== null);
  for (const { text, bookId, chapter, first, last } of passages) {
    assertEquals(parseChapterRange(text), { bookId, chapter, verseStart: first, verseEnd: last }, text);
  }
  const written = new Set(SHARED.map((item) => item.text));
  for (const book of BSB_BOOKS) {
    for (
      const passage of [
        ref(book.id, 1, 1),
        ref(book.id, 1, 1, 3),
        ref(book.id, book.chapters, 2),
        ref(book.id, book.chapters, 2, 4),
      ]
    ) {
      assert(written.has(formatReference(passage)), `the list has no "${formatReference(passage)}"`);
    }
    assert(SHARED.some((item) => item.bookId === book.id && item.first === null), `${book.id}: no whole chapter`);
  }
  const long = passages.filter((item) => item.last! - item.first! > MAX_VERSE_SPAN);
  assert(long.length >= 5, "passages longer than a model's are in the list");
});

Deno.test("validateRefShape names the first thing wrong", () => {
  assertEquals(validateRefShape(ref("PHP", 4, 6, 7)), { ok: true });
  assertEquals(validateRefShape({ bookId: "XXX", chapter: 1, verseStart: 1, verseEnd: 1 }), {
    ok: false,
    reason: "UNKNOWN_BOOK",
  });
  assertEquals(validateRefShape(ref("PSA", 151, 1)), { ok: false, reason: "CHAPTER_OUT_OF_RANGE" });
  assertEquals(validateRefShape(ref("PSA", 0, 1)), { ok: false, reason: "CHAPTER_OUT_OF_RANGE" });
  assertEquals(validateRefShape(ref("OBA", 2, 1)), { ok: false, reason: "CHAPTER_OUT_OF_RANGE" });
  assertEquals(validateRefShape(ref("JHN", 3, 0, 1)), { ok: false, reason: "BAD_VERSES" });
  assertEquals(validateRefShape(ref("JHN", 3, 5, 4)), { ok: false, reason: "BAD_VERSES" });
  assertEquals(validateRefShape({ bookId: "JHN", chapter: 3, verseStart: 1.5, verseEnd: 2 }), {
    ok: false,
    reason: "BAD_VERSES",
  });
  assertEquals(validateRefShape({ bookId: "JHN", chapter: 3.2, verseStart: 1, verseEnd: 2 }), {
    ok: false,
    reason: "CHAPTER_OUT_OF_RANGE",
  });
  assertEquals(validateRefShape(ref("JHN", 3, 1, 1 + MAX_VERSE_SPAN)), { ok: true });
  assertEquals(validateRefShape(ref("JHN", 3, 1, 2 + MAX_VERSE_SPAN)), { ok: false, reason: "RANGE_TOO_LONG" });
});

Deno.test("spokenReference: how a passage is read aloud", () => {
  const spoken = (text: string) => {
    const parsed = parseReference(text);
    assert(parsed !== null, text);
    return spokenReference(parsed);
  };
  assertEquals(spoken("Philippians 4:6–7"), "Philippians chapter 4, verses 6 through 7");
  assertEquals(spoken("John 3:16"), "John chapter 3, verse 16");
  assertEquals(spoken("Psalm 23:1–3"), "Psalm 23, verses 1 through 3");
  assertEquals(spoken("Psalms 127:1-2"), "Psalm 127, verses 1 through 2");
  assertEquals(spoken("1 John 4:18"), "First John chapter 4, verse 18");
  assertEquals(spoken("2 Kings 5:14"), "Second Kings chapter 5, verse 14");
  assertEquals(spoken("1 Corinthians 13:4–7"), "First Corinthians chapter 13, verses 4 through 7");
  assertEquals(spoken("Song of Solomon 2:10–12"), "Song of Solomon chapter 2, verses 10 through 12");
  // A book with one chapter leaves the chapter out, and the numbered ones still say First, Second and Third.
  assertEquals(spoken("Jude 1:24–25"), "Jude, verses 24 through 25");
  assertEquals(spoken("3 John 1:2"), "Third John, verse 2");
  assertEquals(spoken("Philemon 1:6"), "Philemon, verse 6");
});

Deno.test("spokenChapter (prompt 46): how a whole chapter is read aloud", () => {
  assertEquals(spokenChapter("GEN", 24), "Genesis chapter 24");
  assertEquals(spokenChapter("PSA", 23), "Psalm 23");
  assertEquals(spokenChapter("2KI", 4), "Second Kings chapter 4");
  assertEquals(spokenChapter("1JN", 3), "First John chapter 3");
  assertEquals(spokenChapter("SNG", 2), "Song of Solomon chapter 2");
  // A book of one chapter is its name alone.
  assertEquals(spokenChapter("JUD", 1), "Jude");
  assertEquals(spokenChapter("3JN", 1), "Third John");
  assertEquals(spokenChapter("PHM", 1), "Philemon");
  for (const book of BSB_BOOKS) {
    const text = spokenChapter(book.id, 1);
    const tail = book.chapters === 1 ? "" : book.id === "PSA" ? " 1" : " chapter 1";
    assert(text.endsWith(tail), `${book.id}: "${text}"`);
    const name = text.slice(0, text.length - tail.length);
    assert(name.length > 0 && !/[0-9]/.test(name), `${book.id}: "${text}" keeps a digit in the book's name`);
  }
});

Deno.test("spokenReference: every book reads as words, with no digit left in its name", () => {
  const ordinal: Record<string, string> = { "1": "First", "2": "Second", "3": "Third" };
  for (const book of BSB_BOOKS) {
    const text = spokenReference({ bookId: book.id, chapter: 1, verseStart: 1, verseEnd: 2 });
    // The sentence is the name, then the chapter (not for Psalms, which just has a number, nor for a one-chapter book).
    const tail = book.chapters === 1
      ? ", verses 1 through 2"
      : book.id === "PSA"
      ? " 1, verses 1 through 2"
      : " chapter 1, verses 1 through 2";
    assert(text.endsWith(tail), `${book.id}: "${text}"`);
    const name = text.slice(0, text.length - tail.length);
    assert(!/[0-9]/.test(name), `${book.id}: "${text}" keeps a digit in the book's name`);
    // The numbered books (1 Samuel, 2 Kings, 3 John...) start with their ordinal word.
    const first = /^([123]) /.exec(book.name);
    if (first) assert(name.startsWith(`${ordinal[first[1]]} `), `${book.id}: "${text}"`);
  }
});
