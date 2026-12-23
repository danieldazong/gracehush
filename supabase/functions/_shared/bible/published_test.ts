import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import { BSB_BOOKS, type UsfmBookId } from "./books.ts";
import { namesIn, ownWords, parseEbible, parsePublished, type PublishedVerse, respace } from "./published.ts";

// Each translation's own text from its publisher (2026-12-23), on real verses: the Bible service's text as its files of
// 2026-12-16 and 2026-12-17 have it, and the publishers' files as they are.

// One verse as the two files give it. `tagged` is the tagged edition's text with its lines apart and its tags gone; a name it
// sets beside the verse stands in angle brackets.
function verse(plain: string, tagged: string = plain): PublishedVerse {
  const names: { at: number; text: string }[] = [];
  const lines = new Set<number>();
  let marks = "";
  for (const line of tagged.split("\n")) {
    lines.add(marks.length);
    for (const part of line.split(/(?=<)|(?<=>)/)) {
      if (part.startsWith("<")) names.push({ at: marks.length, text: part.slice(1, -1) });
      else marks += part.replace(/\s+/g, "");
    }
  }
  return { plain, marks, lines, names };
}

const strip = (text: string) => text.replace(/\s+/g, "");

Deno.test("a verse takes the spaces its publisher prints (real verses)", () => {
  const cases: [string, string, string][] = [
    [
      "two words run together (JHN 15:5)",
      "I am the vineand you are the branches.",
      "I am the vine and you are the branches.",
    ],
    [
      "a one-letter word (JHN 14:27)",
      "Ido not give to you as the world gives.",
      "I do not give to you as the world gives.",
    ],
    [
      "in the middle of a sentence (MAT 11:29)",
      "for I am gentle and humblein heart,",
      "for I am gentle and humble in heart,",
    ],
    [
      "a word the tagged edition runs together too (JER 22:24)",
      "declares the LORD, “evenif you, Coniah",
      "declares the LORD, “even if you, Coniah",
    ],
    [
      "no space before an opening quote or a bracket (MRK 7:34)",
      "and said to him,“Ephphatha!”(which means,“Be opened!”).",
      "and said to him, “Ephphatha!” (which means, “Be opened!”).",
    ],
    [
      "no space after a closing quote (ISA 37:34)",
      "and he will not enter this city,’declares the LORD.",
      "and he will not enter this city,’ declares the LORD.",
    ],
    [
      "no space before an opening quote, in the WEB (JHN 7:36)",
      "that he said,‘You will seek me, and won’t find me;’and‘Where I am, you can’t come’?”",
      "that he said, ‘You will seek me, and won’t find me;’ and ‘Where I am, you can’t come’?”",
    ],
    [
      "a space after an opening quote (LUK 19:26)",
      "He replied, ‘ I tell you that everyone who has",
      "He replied, ‘I tell you that everyone who has",
    ],
    [
      "stray spaces beside a dash (GEN 35:18)",
      "And with her last breath— for she was dying — she named him Ben-oni.",
      "And with her last breath—for she was dying—she named him Ben-oni.",
    ],
  ];
  for (const [what, service, published] of cases) {
    assertEquals(respace(service, verse(published)), published, what);
    assertEquals(respace(published, verse(published)), published, `${what}: a good verse stays as it is`);
  }
});

Deno.test("a line break stays only where the publisher begins a line", () => {
  // A footnote in the middle of a line made two lines of it (JOB 19:25).
  assertEquals(
    respace(
      "But I know that my Redeemer\nlives,\nand in the end He will stand upon the earth.",
      verse(
        "But I know that my Redeemer lives, and in the end He will stand upon the earth.",
        "But I know that my Redeemer lives,\nand in the end He will stand upon the earth.",
      ),
    ),
    "But I know that my Redeemer lives,\nand in the end He will stand upon the earth.",
  );
  // An opening quote left on a line of its own, and a tagged word's own line (MAT 21:42).
  assertEquals(
    respace(
      "Scriptures:\n‘\nThe stone the builders rejected\nhas become the cornerstone.\nThis is from\nthe Lord,",
      verse(
        "Scriptures: ‘The stone the builders rejected has become the cornerstone. This is from the Lord,",
        "Scriptures:\n‘The stone the builders rejected\nhas become the cornerstone.\nThis is from the Lord,",
      ),
    ),
    "Scriptures:\n‘The stone the builders rejected\nhas become the cornerstone.\nThis is from the Lord,",
  );
  // A dash on a line of its own goes back to the end of the line it closes (JOB 3:8).
  assertEquals(
    respace(
      "May it be cursed by those who curse the day\n—\nthose prepared to rouse Leviathan.",
      verse(
        "May it be cursed by those who curse the day—those prepared to rouse Leviathan.",
        "May it be cursed by those who curse the day —\nthose prepared to rouse Leviathan.",
      ),
    ),
    "May it be cursed by those who curse the day—\nthose prepared to rouse Leviathan.",
  );
  // The service runs a list or a refrain on, where the edition begins a line: it is left as it is.
  const refrain = "He called “night.” And there was evening";
  assertEquals(respace(refrain, verse(refrain, "He called “night.”\nAnd there was evening")), refrain);
});

Deno.test("a mark only the tagged edition prints is kept, with the spacing it has", () => {
  assertEquals(
    respace(
      "Rejoice, [O heavens, with Him,\nand let all God’s angels worship Him.]\nRejoice, O nations,",
      verse(
        "Rejoice, O heavens, with Him, and let all God’s angels worship Him. Rejoice, O nations,",
        "Rejoice, [O heavens, with Him,\nand let all God’s angels worship Him.]\nRejoice, O nations,",
      ),
    ),
    "Rejoice, [O heavens, with Him,\nand let all God’s angels worship Him.]\nRejoice, O nations,",
    "DEU 32:43",
  );
  assertEquals(
    respace(
      "their registration numbered . . . 40,500.",
      verse("their registration numbered 40,500.", "their registration numbered . . . 40,500."),
    ),
    "their registration numbered . . . 40,500.",
    "NUM 26:18",
  );
});

Deno.test("the closing quotes only the BSB's tagged edition sets, where a chapter ends inside a speech, are left out (MAT 6:34)", () => {
  const plain = "Therefore do not worry. Today has enough trouble of its own.";
  assertEquals(respace(`${plain}’’`.replace("e do", "edo"), verse(plain, `${plain}’’`)), plain);
  assertEquals(respace(`${plain}’’`, verse(`${plain}’’`)), `${plain}’’`, "quotes the plain text has too stay");
});

Deno.test("a name that was run into a verse comes out of it, and nothing else does (real verses)", () => {
  const cases: [string, string, string, string, string[]][] = [
    [
      "a letter's name at the end, in the ASV (PSA 119:8)",
      "I will observe thy statutes:\nOh forsake me not utterly.ב BETH.",
      "I will observe thy statutes: Oh forsake me not utterly.",
      "I will observe thy statutes:\nOh forsake me not utterly.\n<ב BETH.>",
      ["ב BETH."],
    ],
    [
      "a name of three words, in the WEB (PSA 119:160)",
      "Every one of your righteous ordinances endures forever.SIN AND SHIN",
      "Every one of your righteous ordinances endures forever.",
      "Every one of your righteous ordinances endures forever.\n<SIN AND SHIN>",
      ["SIN AND SHIN"],
    ],
    [
      "two speakers inside a verse (SNG 1:4)",
      "brought me into his rooms.Friends\nWe will praise your love more than wine!Beloved\nThey are right to love you.",
      "brought me into his rooms. We will praise your love more than wine! They are right to love you.",
      "brought me into his rooms.\n<Friends>We will praise your love more than wine!\n<Beloved>They are right to love you.",
      ["Friends", "Beloved"],
    ],
    [
      "a speaker on a line of its own, whose name the verse has just said (SNG 8:5)",
      "leaning on her beloved?\nBeloved\nUnder the apple tree I awakened you.",
      "leaning on her beloved? Under the apple tree I awakened you.",
      "leaning on her beloved?\n<Beloved>Under the apple tree I awakened you.",
      ["Beloved"],
    ],
    [
      "a name the service has left out itself (SNG 5:9)",
      "How is your beloved better than another beloved,\nyou fairest among women?",
      "How is your beloved better than another beloved, you fairest among women?",
      "<Friends>How is your beloved better than another beloved,\nyou fairest among women?\n<Beloved>",
      [],
    ],
  ];
  for (const [what, service, plain, tagged, names] of cases) {
    const published = verse(plain, tagged);
    const text = respace(service, published);
    assertEquals(text?.replace(/\s+/g, " "), plain, what);
    assert(
      names.every((name) => service.includes(name)) && !names.some((name) => text?.split("\n").includes(name)),
      what,
    );
    assertEquals(namesIn(service, published).map((name) => name.text), names, `${what}: the names`);
  }
  const eighth = verse("Oh forsake me not utterly.", "Oh forsake me not utterly.<ב BETH.>");
  assertEquals(respace("Oh forsake me not utterly.כ KAPH.", eighth), null, "another name of the same length");
  assertEquals(respace("Oh forsake me ב BETH. not utterly.", eighth), null, "a name in another place");
  // A verse that has the edition's letters has no name in it, whatever its words are.
  const own = verse("Eat, friends! Friends", "Eat, friends!\n<Friends>Friends");
  assertEquals([respace("Eat, friends!\nFriends", own), namesIn("Eat, friends!\nFriends", own)], [
    "Eat, friends!\nFriends",
    [],
  ]);
});

Deno.test("a verse in its publisher's own words has the plain text's spaces and the tagged edition's lines (EXO 15:16)", () => {
  const plain = "Terror and dread fall on them. By the greatness of your arm they are as still as a stone,";
  const lines = "Terror and dread fall on them.\nBy the greatness of your arm they are as still as a stone,";
  assertEquals(ownWords(verse(plain, lines)), lines);
  assertEquals(ownWords(verse(plain, lines.replace("fall on", "falls on"))), null, "the publisher's two files differ");
});

Deno.test("a verse that is not the publisher's, letter for letter, is refused", () => {
  const vine = "I am the vine and you are the branches.";
  assertEquals(respace("I am the vineand you are the branch.", verse(vine)), null, "another word");
  assertEquals(respace("I am the vine and you are.", verse(vine)), null, "words left out");
  assertEquals(respace(`${vine} Amen`, verse(vine)), null, "a word too many");
  assertEquals(respace("I am the vine and you are the branches!", verse(vine)), null, "another mark");
  assertEquals(
    respace(vine, verse("I am the vine, and you are the branches.", vine)),
    null,
    "a mark only the plain text has",
  );
  assertEquals(respace(vine, verse("I am the vine and you are.", vine)), null, "a plain text that ends early");
  assertEquals(respace(vine, verse(`${vine} Amen.`, vine)), null, "a plain text that goes on");
  assertEquals(respace(vine, verse("", vine)), null, "a verse the plain text leaves empty");
  assertEquals(respace(vine, verse(vine, "I am the vine and you are the branch.")), null, "another tagged text");
});

// The publisher's files as they are: a title line first, a tab after each reference, Windows line ends, a verse the BSB leaves
// out with nothing after its tab (the tagged edition skips its number); and books of the tagged edition with their headings,
// notes and tags.
const PLAIN = [
  "\uFEFFThe Holy Bible, Berean Standard Bible, BSB is produced in cooperation with Bible Hub.\t",
  "Verse\tBerean Standard Bible",
  "Job 19:25\tBut I know that my Redeemer lives, and in the end He will stand upon the earth.",
  "Psalm 3:1\tA Psalm of David. O LORD, how my foes have increased!",
  "John 5:4\t",
  "John 15:5\tI am the vine and you are the branches.",
  "John 15:6\tIf anyone does not remain in Me, he is like a branch.",
  "1 John 4:8\tWhoever does not love does not know God, because God is love.",
  "Song of Solomon 2:4\tHe has brought me to the house of wine.",
].join("\r\n");
const TAGGED = new Map<UsfmBookId, string>([
  [
    "JOB",
    "\\id JOB\n\\c 19\n\\s1 Job’s Reply\n\\b \n\\q1 \\v 25 But I know that my Redeemer\\f + \\fr 19:25 \\ft Or \\fqa my defender\\f* lives,\n\\q2 and in the end He will stand upon the earth.",
  ],
  [
    "PSA",
    "\\c 3\n\\s1 Deliver Me, O LORD!\n\\r (\\ref 2 Samuel 15:13–29|2SA 15:13-29\\ref*)\n\\d \\v 1 A Psalm of David.\n\\b \n\\q1 O LORD, how my foes have increased!",
  ],
  [
    "JHN",
    "\\c 15\n\\p \\v 5 \\wj I am the vine \\add and\\add* you \\add are\\add* the branches.\\wj* \\v 6 \\wj If anyone \\add does\\add* not remain in Me, \\add he is\\add* like a branch.\\wj*",
  ],
  [
    "1JN",
    "\\c 4\n\\p \\v 8 Whoever \\add does\\add* not love does not know God,\n\\lf because God is love.",
  ],
  ["SNG", "\\c 2\n\\q1 \\v 4 He has brought me to the house of wine."],
]);

Deno.test("the publisher's two files are read verse by verse", () => {
  const verses = parsePublished(PLAIN, TAGGED);
  assertEquals([...verses.keys()], ["JOB 19:25", "PSA 3:1", "JHN 15:5", "JHN 15:6", "1JN 4:8", "SNG 2:4"]);
  const job = verses.get("JOB 19:25");
  assert(job !== undefined);
  assertEquals(job.plain, "But I know that my Redeemer lives, and in the end He will stand upon the earth.");
  assertEquals(job.marks, strip(job.plain), "the note and the tags are gone");
  assertEquals([...job.lines], [strip("But I know that my Redeemer lives,").length], "the note begins no line");
  // A psalm's title is the first words of its verse 1, and the line after it is the verse's second.
  assertEquals([...(verses.get("PSA 3:1")?.lines ?? [])], [strip("A Psalm of David.").length]);
  // Two verses in one paragraph, with a tag inside the words of Jesus.
  assertEquals(verses.get("JHN 15:5")?.marks, strip("I am the vine and you are the branches."));
  assertEquals(verses.get("JHN 15:6")?.lines.size, 0);
  assertEquals([...(verses.get("1JN 4:8")?.lines ?? [])], [strip("Whoever does not love does not know God,").length]);
});

// eBible.org's files as they are. The plain one gives its own codes to some books, so it is read by the books' order and every book
// has a line here; it runs a psalm's title, and the WEB's letters and speakers, into the verses. The tagged one has a tag for each
// word, with the word's number after a bar.
const EBIBLE_CODES: Partial<Record<UsfmBookId, string>> = { SNG: "SOL", EZK: "EZE", JHN: "JOH" };
const EBIBLE_LINES: Partial<Record<UsfmBookId, string[]>> = {
  PSA: [
    "3:1 A Psalm by David. LORD, how my adversaries have increased!",
    "119:1 Blessed are those whose ways are blameless, who walk according to the LORD’s law.",
    "119:8 I will observe your statutes. Don’t utterly forsake me. BETH",
  ],
  SNG: ["1:4 The king has brought me into his rooms. Friends We will be glad and rejoice in you."],
  HAB: ["3:19 Jehovah, the Lord, is my strength. For the Chief Musician, on my stringed instruments."],
  JHN: ["1:42 He brought him to Jesus.", "3:16 ¶ For God so loved [the] world."],
  LUK: ["17:36 "],
};
const EBIBLE_PLAIN = BSB_BOOKS.flatMap(({ id }) =>
  (EBIBLE_LINES[id] ?? ["1:1 A verse."]).map((line) => `${EBIBLE_CODES[id] ?? id} ${line}`)
).join("\r\n");
const EBIBLE_TAGGED = new Map<UsfmBookId, string>([
  [
    "PSA",
    '\\id PSA 20-PSA-web.sfm\n\\ms1 BOOK 1  \n\\c 3  \n\\d \\w A|strong="H1732"\\w* \\w Psalm|strong="H4210"\\w* by \\w David|strong="H1732"\\w*.  \n\\q1\n\\v 1  \\w LORD|strong="H3068"\\w*, how my \\w adversaries|strong="H6862"\\w* have increased!  \n' +
    '\\c 119  \n\\d ALEPH  \n\\q1\n\\v 1  Blessed are those whose ways are blameless,  \n\\q2 who walk according to the \\w LORD|strong="H3068"\\w*’s law.  \n\\q1\n\\v 8  I will observe your statutes.  \n\\q2 Don’t utterly forsake me.   \n\\d BETH   \n\\q1',
  ],
  [
    "SNG",
    '\\id SNG\n\\c 1\n\\q1\n\\v 4  The king has brought me into his rooms.\\f + \\fr 1:4  \\ft Or, his \\+w chambers|strong="H1"\\+w*\\f*  \n\\sp Friends  \n\\q1 We will be glad and rejoice in you.  \n\\sp Beloved',
  ],
  [
    "HAB",
    "\\c 3\n\\q1\n\\v 19  Jehovah,\\x + \\xo 3:19 \\xt Psalm 18:33\\x* the Lord, is my strength.  \n\\d For the Chief Musician, on my stringed instruments.  ",
  ],
  [
    "JHN",
    "\\c 1\n\\p\n\\v 42 He brought him to Jesus.\n\\c 3\n\\s1 A heading\n\\p\n\\v 16 ¶ \\wj For God so loved \\add the\\add* world.\\wj*",
  ],
  ["LUK", "\\c 17\n\\p\n\\v 36 \\f + \\fr 17:36 \\ft Some manuscripts add verse 36.\\f*"],
]);

Deno.test("eBible.org's two files are read verse by verse, with the names each sets beside the words", () => {
  const verses = parseEbible(EBIBLE_PLAIN, EBIBLE_TAGGED);
  assertEquals(
    [...verses.keys()],
    ["PSA 3:1", "PSA 119:1", "PSA 119:8", "SNG 1:4", "HAB 3:19", "JHN 1:42", "JHN 3:16"],
    "the verses with words that both files have, each in its own book",
  );
  for (const [key, { plain, marks }] of verses) {
    assertEquals(marks, strip(plain), `${key}: the names, notes and tags are gone`);
  }
  const read = (key: string) => {
    const { plain, lines, names } = verses.get(key)!;
    return [plain, [...lines], names.map(({ at, text }) => [at, text])];
  };
  assertEquals(read("PSA 3:1"), ["LORD, how my adversaries have increased!", [], [[0, "A Psalm by David."]]]);
  const first = strip("Blessed are those whose ways are blameless,").length;
  assertEquals(read("PSA 119:1").slice(1), [[first, verses.get("PSA 119:1")!.marks.length], [[0, "ALEPH"]]]);
  const eighth = verses.get("PSA 119:8")!;
  assertEquals(eighth.plain, "I will observe your statutes. Don’t utterly forsake me.");
  assertEquals(eighth.names, [{ at: eighth.marks.length, text: "BETH" }]);
  const rooms = strip("The king has brought me into his rooms.").length;
  assertEquals(read("SNG 1:4"), [
    "The king has brought me into his rooms. We will be glad and rejoice in you.",
    [rooms],
    [[rooms, "Friends"], [verses.get("SNG 1:4")!.marks.length, "Beloved"]],
  ]);
  // The last line of Habakkuk has a title's tag and is words of the verse.
  assertEquals(read("HAB 3:19"), [
    "Jehovah, the Lord, is my strength. For the Chief Musician, on my stringed instruments.",
    [strip("Jehovah, the Lord, is my strength.").length],
    [],
  ]);
  assertEquals(read("JHN 3:16"), ["For God so loved the world.", [], []], "no paragraph sign and no bracket");
  assertEquals(parseEbible("not the file at all", EBIBLE_TAGGED).size, 0);
});

Deno.test("a verse that only one of the two files has is no verse to take a spacing from", () => {
  const without = new Map(TAGGED);
  without.delete("JHN");
  assertEquals([...parsePublished(PLAIN, without).keys()], ["JOB 19:25", "PSA 3:1", "1JN 4:8", "SNG 2:4"]);
  assertEquals(parsePublished("not the file at all", TAGGED).size, 0);
});
