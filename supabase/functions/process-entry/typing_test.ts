import { assert, assertEquals } from "./testing/assert.ts";
import { readyOutput, TEXT } from "./testing/fakes.ts";
import { heavyFallback } from "./heavy.ts";
import { checkTone, readReflection, type ReadyReflection } from "./output.ts";
import { styleMeasures, type ToneReflection, TYPING_WORDS, typingRemarkProblem, typingWords } from "./tone.ts";

// gen-v2.8 (2026-12-16, prompts/41): a reflection never remarks on how the words were typed or spoken. The project lead's
// screenshot of 2026-12-15 showed a devotional that answered an entry full of typos with "Even when fingers mistype the
// letters…". The rules of tone.ts are exact (the evaluation's bars and the incident's numbers depend on them); these fixtures
// pin them.

// The incident's sentence, as the model wrote it.
const INCIDENT = "Even when fingers mistype the letters, you are still heard.";
const SAMPLE =
  "You told God thank you for today, and that matters. He’s glad with you. Work went well, and you can tell him.";

// A reflection the check passes; each test changes one part of it.
const clean = (): ToneReflection => ({
  title: "Thanks for a Good Day",
  validationLine: "Your day at work went well, and you feel grateful.",
  devotional: SAMPLE,
  closingPrayer: "Lord, thank you for today. Help me remember this good day.",
  affirmations: [
    {
      slot: "morning",
      headline: "God goes ahead of you",
      text: "He is with you at work and in every part of your day.",
    },
    {
      slot: "afternoon",
      headline: "Your needs are known to him",
      text: "Whatever you face, he knows what you need and stays with you.",
    },
    {
      slot: "evening",
      headline: "He keeps watch over you",
      text: "Right where you are, he holds you and he does not let go.",
    },
  ],
});

const withAffirmation = (index: number, change: { headline?: string; text?: string }): ToneReflection => {
  const reflection = clean();
  return {
    ...reflection,
    affirmations: reflection.affirmations.map((item, at) => (at === index ? { ...item, ...change } : item)),
  };
};

const NOTE_END =
  'Write the whole reply again without a word about spelling, typos, grammar, autocorrect or a misheard word, as "Input" asks: read past them to what the person meant.';

Deno.test("the incident: “fingers mistype the letters” is asked again, and the note names “mistype” only", () => {
  const problem = typingRemarkProblem({ ...clean(), devotional: `${SAMPLE} ${INCIDENT}` }, "thnak you lord for tday");
  assertEquals([problem?.reason, problem?.salvaged], ["typing_remark", "typing_remark"]);
  assertEquals(
    problem?.note,
    `Your last reply talked about how the words were typed or spoken (“mistype”). ${NOTE_END}`,
  );
  for (const word of ["fingers", "letters", "heard"]) assert(!problem?.note.includes(`“${word}”`), word);
  assertEquals(typingWords([INCIDENT], ""), ["mistype"]);
});

Deno.test("every word of TYPING_WORDS and every phrase fires in the devotional", () => {
  assertEquals(TYPING_WORDS.size, 30);
  for (const word of TYPING_WORDS) {
    assert(/^[a-z]+$/.test(word), word);
    const problem = typingRemarkProblem({ ...clean(), devotional: `${SAMPLE} Your ${word} is fine.` }, "");
    assertEquals(problem?.reason, "typing_remark", word);
    assert(problem?.note.includes(`(“${word}”)`), word);
  }
  const phrases: [string, string][] = [
    ["It was spelled wrong.", "spelled wrong"],
    ["You typed incorrectly.", "typed incorrectly"],
    ["You hit the wrong keys.", "wrong keys"],
    ["A word was mis-typed.", "mis-typed"],
    ["Then auto-correct changed it.", "auto-correct"],
    ["It was Spelt  Wrongly.", "spelt wrongly"],
    ["You typed wrong.", "typed wrong"],
    ["The wrong letters came out.", "wrong letters"],
    ["A name was mis-spelled, mis-heard or mis-pronounced, then auto-corrected.", "mis-spelled"],
  ];
  for (const [sentence, phrase] of phrases) {
    assertEquals(typingWords([sentence], "")[0], phrase, sentence);
    const problem = typingRemarkProblem({ ...clean(), devotional: `${SAMPLE} ${sentence}` }, "");
    assertEquals(problem?.reason, "typing_remark", sentence);
    assert(problem?.note.includes(`“${phrase}”`), sentence);
  }
  assertEquals(typingWords(["A name was mis-spelled, mis-heard or mis-pronounced, then auto-corrected."], ""), [
    "mis-spelled",
    "mis-heard",
    "mis-pronounced",
    "auto-corrected",
  ]);
});

Deno.test("the everyday words a good reflection uses never fire", () => {
  for (
    const words of [
      "a dry spell",
      "what type of day",
      "the words you typed",
      "the right words",
      "you are heard",
      "her letters",
      "the car keys",
      "a slip of paper",
      "your fingers",
    ]
  ) {
    assertEquals(typingWords([words], ""), [], words);
    assertEquals(typingRemarkProblem({ ...clean(), devotional: `${SAMPLE} Think of ${words}.` }, ""), null, words);
  }
});

Deno.test("the scope: the title, the line, the devotional, the prayer, each headline and each text; never the Bible's words", () => {
  const fault = "Never mind the typo.";
  const faulty: [string, ToneReflection][] = [
    ["title", { ...clean(), title: "Through the Typos" }],
    ["line", { ...clean(), validationLine: `Your day went well. ${fault}` }],
    ["devotional", { ...clean(), devotional: `${SAMPLE} ${fault}` }],
    ["prayer", { ...clean(), closingPrayer: `Lord, thank you. ${fault}` }],
    ...[0, 1, 2].flatMap((index): [string, ToneReflection][] => [
      [`headline ${index + 1}`, withAffirmation(index, { headline: "Past every typo" })],
      [`text ${index + 1}`, withAffirmation(index, { text: `He is with you. ${fault}` })],
    ]),
  ];
  for (const [where, reflection] of faulty) {
    assertEquals(typingRemarkProblem(reflection, "")?.reason, "typing_remark", where);
  }
  // The passage and the verses are read from the Bible, never written by the model: the check never looks at them.
  const withBible = {
    ...clean(),
    passage: { reference: "Psalm 1:1", text: "a typo of spelling and grammar" },
    affirmations: clean().affirmations.map((item) => ({ ...item, verse: { text: "misheard and mistyped" } })),
  };
  assertEquals(typingRemarkProblem(withBible, ""), null);
});

Deno.test("the person's own words and the echo are set aside; “grammar’s” is grammar, a curly apostrophe a straight one", () => {
  // The entry's own word.
  const entry = "My son’s spelling test is tomorrow and I want him to do well.";
  assertEquals(typingWords(["Your son’s spelling test is on your mind."], entry), []);
  assertEquals(
    typingRemarkProblem({ ...clean(), devotional: `${SAMPLE} Your son’s spelling test matters to God.` }, entry),
    null,
  );
  // The person who names their own typos: the word is theirs, set aside like any of their words.
  assertEquals(typingWords(["Never mind the typos."], "sorry for the typos lord"), []);
  // The quoted echo, in curly or straight quotes; outside the quotes it fires.
  assertEquals(typingWords(["You wrote “sorry for the typos” and he understood you."], ""), []);
  assertEquals(typingWords(['You wrote "sorry for the typos" and he understood you.'], ""), []);
  assertEquals(typingWords(["Sorry about the typos."], ""), ["typos"]);
  // A trailing 's, and either apostrophe, on both sides.
  assertEquals(typingWords(["Your grammar's fine."], ""), ["grammar"]);
  assertEquals(typingWords(["Your grammar’s fine."], ""), ["grammar"]);
  assertEquals(typingWords(["Your grammar's fine."], "my grammar’s bad"), []);
  assertEquals(typingWords(["Your grammar’s fine."], "my grammar's bad"), []);
  // A phrase is set aside when the entry holds the same phrase.
  assertEquals(typingWords(["Your name was spelled wrong, and God knows it."], "my name was spelled wrong"), []);
  assertEquals(typingWords(["Your name was spelled  Wrong."], "my name was SPELLED WRONG"), []);
  // In the order first seen, each once, across the texts.
  assertEquals(typingWords(["It was spelled wrong, a typo.", "A typo and the grammar."], ""), [
    "spelled wrong",
    "typo",
    "grammar",
  ]);
});

Deno.test("the note names at most eight words, never a word of the entry", () => {
  const entry = "Please pray for my sister Blessing in Ibadan. Her landlord is angry and my spelling is bad.";
  const many =
    `${SAMPLE} A typo, a misspell, a mistype, autocorrect, spelling, grammar, punctuation, a mishear, a mispronounce, all spelled wrong.`;
  const note = typingRemarkProblem({ ...clean(), devotional: many }, entry)?.note ?? "";
  assert(
    note.includes(
      "(“typo”, “misspell”, “mistype”, “autocorrect”, “grammar”, “punctuation”, “mishear”, “mispronounce”)",
    ),
    note,
  );
  assert(!note.includes("spelled wrong"), "at most eight");
  assert(!note.includes("“spelling”"), "the entry's own word is never named");
  for (const word of ["blessing", "ibadan", "sister", "landlord", "angry"]) {
    assert(!note.toLowerCase().includes(word), `the note holds the entry's "${word}"`);
  }
});

Deno.test("style measures: typingWords counts the distinct words and phrases where the check looks, never refusing", () => {
  const style = styleMeasures(
    { ...clean(), title: "Past the Typos", devotional: `${SAMPLE} ${INCIDENT} It was spelled wrong. Mistype again.` },
    "",
  );
  assertEquals(style.typingWords, 3, "typos in the title, mistype once, spelled wrong");
  assertEquals(styleMeasures(clean(), "").typingWords, 0);
  assertEquals(styleMeasures(heavyFallback(), "").typingWords, 0);
});

// ---- checkTone: the check in its place -------------------------------------------------------------------------------------

const reply = (over: Record<string, unknown> = {}): ReadyReflection =>
  readReflection(JSON.stringify(readyOutput(over)));
const withSentence = (sentence: string) =>
  String(readyOutput().devotional_text).replace("About rest", `${sentence} About rest`);

Deno.test("checkTone: a typing remark is asked again, and the reply is kept exactly as it was", () => {
  assertEquals(checkTone(reply(), TEXT), null, "the shared fixture says nothing about typing");
  const typed = reply({ devotional_text: withSentence(INCIDENT) });
  const error = checkTone(typed, TEXT);
  assertEquals(error?.reason, "typing_remark");
  assertEquals(error?.note, `Your last reply talked about how the words were typed or spoken (“mistype”). ${NOTE_END}`);
  assertEquals(error?.salvage, { ...typed, salvaged: "typing_remark" });
});

Deno.test("checkTone: the time of day comes first, then the typing remark, then the hook guard, all in one retry", () => {
  const timed = checkTone(reply({ devotional_text: withSentence(`Rest with him tonight. ${INCIDENT}`) }), TEXT);
  assertEquals(timed?.reason, "time_of_day");
  assert(timed?.note?.includes("named a part of the day (“tonight”)"), timed?.note);
  assert(timed?.note?.includes("typed or spoken (“mistype”)"), timed?.note);
  assertEquals((timed?.salvage as ReadyReflection).salvaged, "time_of_day");
  const hooked = checkTone(reply({ devotional_text: withSentence(INCIDENT).replace(/^Paragraph/, "It") }), TEXT);
  assertEquals(hooked?.reason, "typing_remark");
  assert(hooked?.note?.includes("stock opening"), hooked?.note);
  assertEquals((hooked?.salvage as ReadyReflection).salvaged, "typing_remark");
  // The notes in the order of the checks.
  const note = hooked?.note ?? "";
  assert(note.indexOf("typed or spoken") < note.indexOf("stock opening"), note);
});

Deno.test("checkTone: gen28Checks false turns the check off, and gen27Checks false alone leaves it on", () => {
  const typed = reply({ devotional_text: withSentence(INCIDENT) });
  assertEquals(checkTone(typed, TEXT, [], [], { gen28Checks: false }), null);
  assertEquals(checkTone(typed, TEXT, [], [], { gen27Checks: false })?.reason, "typing_remark");
  assertEquals(checkTone(typed, TEXT, [], [], { gen27Checks: false, gen28Checks: false }), null);
  assertEquals(checkTone(typed, TEXT, [], [], { gen27Checks: true, gen28Checks: true })?.reason, "typing_remark");
});

Deno.test("the written fallback passes checkTone with every check on, whatever the entry says about typing", () => {
  for (const entry of ["", TEXT, "sorry for the typos, my autocorrect keeps changing words"]) {
    assertEquals(checkTone(heavyFallback(), entry, [], [], { gen27Checks: true, gen28Checks: true }), null, entry);
  }
});
