import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import { parseChapter, tidyVerse } from "./helloao.ts";

// Real chapters from the Bible service's simplified format, trimmed to their verses (fixtures/: the BSB's at the top, the other
// translations' in a folder of their code). Since prompt 43b only the build (build_text.ts) and the sweeps parse them: the
// functions read GraceHush's own book files (store_test.ts).
const fixtureText = (name: string) => Deno.readTextFileSync(new URL(`./fixtures/${name}.simple.json`, import.meta.url));
const fixtureJson = (name: string) => JSON.parse(fixtureText(name));

Deno.test("tidyVerse repairs the spacing the simplified format gets wrong, and nothing else (real verses)", () => {
  const pairs: [string, string, string][] = [
    [
      "a word glued on after Selah (PSA 44:8)",
      "and Your name we will praise forever.Selah",
      "and Your name we will praise forever. Selah",
    ],
    ["Selah after a closing quote (PSA 3:2)", "“God will not deliver him.”Selah", "“God will not deliver him.” Selah"],
    [
      "declares after a closing quote (JER 2:19)",
      "and to have no fear of Me,”declares the Lord GOD of Hosts.",
      "and to have no fear of Me,” declares the Lord GOD of Hosts.",
    ],
    [
      "a refrain glued on (PSA 136:15)",
      "into the Red Sea.His loving devotion endures forever.",
      "into the Red Sea. His loving devotion endures forever.",
    ],
    [
      "a closing quote on its own line (GEN 3:15)",
      "and you will strike his heel.\n”",
      "and you will strike his heel.”",
    ],
    [
      "a space before a closing quote (GEN 12:7)",
      "to your offspring. ” So Abram built",
      "to your offspring.” So Abram built",
    ],
    ["a question mark on its own line (JOB 6:6)", "the white of an egg\n?", "the white of an egg?"],
    ["a closing single quote on its own line (JER 48:6)", "in the desert.\n’", "in the desert.’"],
    [
      "a lone quote between two lines (JER 49:6)",
      "from captivity,\n”\ndeclares the LORD.",
      "from captivity,”\ndeclares the LORD.",
    ],
    ["a space before a question mark (MAT 22:32)", "the God of Jacob’ ? He is not", "the God of Jacob’? He is not"],
    ["a space before a bracket (GEN 14:3)", "(that is, the Salt Sea ).", "(that is, the Salt Sea)."],
    [
      "a speaker label glued on (SNG 1:4)",
      "May the king bring me to his chambers.The Friends\nWe will rejoice and delight in you;",
      "May the king bring me to his chambers. The Friends\nWe will rejoice and delight in you;",
    ],
    // Prompt 43b: in 62 BSB verses a word runs into the next with no space, always a lowercase letter right before a capital.
    [
      "a word run into the next (JHN 3:16)",
      "For God so loved the world that He gaveHis one and only Son,",
      "For God so loved the world that He gave His one and only Son,",
    ],
    ["two words run together (REV 1:18)", "the LivingOne. I was dead,", "the Living One. I was dead,"],
  ];
  for (const [what, raw, expected] of pairs) assertEquals(tidyVerse(raw), expected, what);
});

Deno.test("tidyVerse leaves good text exactly as it is, line breaks and capitals included", () => {
  const good = [
    "Be anxious for nothing, but in everything, by prayer and petition, with thanksgiving, present your requests to God.",
    "He restores my soul;\nHe guides me in the paths of righteousness\nfor the sake of His name.",
    "God called the light “day,” and the darkness He called “night.”\nAnd there was evening, and there was morning—the first day.",
    "Am I my brother’s keeper?” “Where is your brother Abel?”",
    "In the beginning God created the heavens and the earth.",
    "The LORD is my shepherd; the Lord GOD of Hosts; O Jehovah, my God.",
  ];
  for (const text of good) assertEquals(tidyVerse(text), text);
  // Running it twice changes nothing more.
  for (const raw of ["peace.Selah", "heel.\n”", "offspring. ”", "gaveHis"]) {
    assertEquals(tidyVerse(tidyVerse(raw)), tidyVerse(raw));
  }
});

Deno.test("tidyVerse never changes a letter or a mark", () => {
  const strip = (text: string) => text.replace(/\s+/g, "");
  const raw = "Me,”declares the LORD.\n?Selah heel.\n” offspring. ” Sea ).His love gaveHis";
  assertEquals(strip(tidyVerse(raw)), strip(raw));
});

Deno.test("parseChapter reads the verses of a real chapter, and whether each is poetry", () => {
  const prose = parseChapter(fixtureJson("PHP_4"), "BSB", "PHP", 4);
  assert(prose !== null);
  assertEquals(prose.size, 23);
  assertEquals(
    prose.get(6),
    {
      text:
        "Be anxious for nothing, but in everything, by prayer and petition, with thanksgiving, present your requests to God.",
      poetic: false,
    },
  );
  const psalm = parseChapter(fixtureJson("PSA_23"), "BSB", "PSA", 23);
  assert(psalm !== null);
  assertEquals(psalm.size, 6);
  assertEquals(psalm.get(1), { text: "The LORD is my shepherd;\nI shall not want.", poetic: true });
});

Deno.test("parseChapter refuses a reply that is not the chapter that was asked for", () => {
  const good = fixtureJson("PHP_4");
  assertEquals(parseChapter(good, "BSB", "PHP", 3), null, "another chapter");
  assertEquals(parseChapter(good, "BSB", "PHM", 4), null, "another book");
  assertEquals(parseChapter(good, "eng_kjv", "PHP", 4), null, "another translation asked for");
  assertEquals(
    parseChapter({ ...good, translation: { id: "KJV" } }, "BSB", "PHP", 4),
    null,
    "another translation served",
  );
  assertEquals(parseChapter({ ...good, translation: {} }, "BSB", "PHP", 4), null);
  assertEquals(parseChapter({ ...good, chapter: { number: 4 } }, "BSB", "PHP", 4), null, "no content");
  assertEquals(parseChapter({ ...good, chapter: { number: 4, content: [] } }, "BSB", "PHP", 4), null, "no verses");
  for (const bad of [null, "text", 7, [], {}]) assertEquals(parseChapter(bad, "BSB", "PHP", 4), null);
  const doubled = { ...good, chapter: { number: 4, content: [...good.chapter.content, good.chapter.content[0]] } };
  assertEquals(parseChapter(doubled, "BSB", "PHP", 4), null, "a verse listed twice");
  const oddNumber = { ...good, chapter: { number: 4, content: [{ type: "verse", number: 0, text: "x" }] } };
  assertEquals(parseChapter(oddNumber, "BSB", "PHP", 4), null, "verse number 0");
});

Deno.test("parseChapter treats a verse with no text as absent, and skips what is not a verse", () => {
  const reply = {
    translation: { id: "BSB" },
    book: { id: "PHP" },
    chapter: {
      number: 4,
      content: [
        { type: "heading", text: "Rejoice in the Lord" },
        { type: "line_break" },
        { type: "verse", number: 1, text: "First verse." },
        { type: "verse", number: 2, text: "   " },
        { type: "verse", number: 3, text: "Third verse." },
      ],
    },
  };
  const verses = parseChapter(reply, "BSB", "PHP", 4);
  assert(verses !== null);
  assertEquals([...verses.keys()], [1, 3]);
});

Deno.test("parseChapter reads the other three translations by their service ids, and drops the KJV's paragraph sign", () => {
  const kjv = parseChapter(fixtureJson("KJV/JHN_3"), "eng_kjv", "JHN", 3);
  assert(kjv !== null);
  assertEquals(kjv.size, 36);
  const sixteen = kjv.get(16)?.text ?? "";
  assert(sixteen.startsWith("For God so loved the world"), sixteen.slice(0, 40));
  assert(![...kjv.values()].some((verse) => verse.text.includes("¶")), "no paragraph sign is left");
  assertEquals(parseChapter(fixtureJson("WEB/JHN_3"), "ENGWEBP", "JHN", 3)?.size, 36);
  assertEquals(parseChapter(fixtureJson("ASV/PSA_23"), "eng_asv", "PSA", 23)?.size, 6);
  // The WEB numbers Romans 16:25 but leaves it empty, and has no 16:26 or 16:27: none of them is a verse here.
  const romans = parseChapter(fixtureJson("WEB/ROM_16"), "ENGWEBP", "ROM", 16);
  assert(romans !== null);
  assertEquals([romans.has(24), romans.has(25), romans.has(26)], [true, false, false]);
  // A file read under another translation's id is refused.
  assertEquals(parseChapter(fixtureJson("KJV/JHN_3"), "BSB", "JHN", 3), null);
});
