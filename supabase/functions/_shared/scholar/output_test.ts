import { OutputInvalid } from "../../process-entry/output.ts";
import { assert, assertEquals } from "../../process-entry/testing/assert.ts";
import {
  answerBlocks,
  hurtProblem,
  openingWords,
  opensWithIng,
  opensWithScripture,
  opensWithStock,
  parseScholarReply,
  prayerAboutThem,
  repeatedStock,
  repeatsEarlier,
  type ScholarAnswer,
  type ScholarParseContext,
  scholarStyle,
  splitOpening,
  statisticProblem,
  welcomeSituations,
} from "./output.ts";

const MESSAGE = "My friend Adaeze is moving to Lagos and I feel lost without her.";

const everyday = (over: Partial<ScholarParseContext> = {}): ScholarParseContext => ({
  heavy: false,
  message: MESSAGE,
  askTitle: false,
  privateSource: MESSAGE,
  ...over,
});

const REPLY =
  "Losing someone close to a move is a real grief, and it makes sense that you feel unsteady.\n\nGod stays near when people we love move far away. Ruth knew what it was to start again somewhere new, and God was with her there.";

const PRAYER =
  "Lord, you are the God who stays near. I bring you this empty feeling. Give me peace tonight. Help me reach out to my friend. Show me the people you have put around me. You hold me and my friend in your care. I trust you with tomorrow.";

const reply = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    is_heavy: false,
    title: null,
    lead_passage: null,
    passage: null,
    reply: REPLY,
    prayer: null,
    ...over,
  });

// A reply of the heavy schema (scholar-v2): its one passage by key, no title and no free passage.
const heavyReply = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    is_heavy: true,
    passage_key: "PSA_46_1",
    reply: REPLY,
    prayer: null,
    says_under_18: false,
    ...over,
  });

const heavyContext = (over: Partial<ScholarParseContext> = {}): ScholarParseContext =>
  everyday({ heavy: true, help: "crisis", plainNaming: null, earlier: [], ...over });

function invalid(text: string, context: ScholarParseContext, reason: string): OutputInvalid {
  try {
    parseScholarReply(text, context);
  } catch (error) {
    assert(error instanceof OutputInvalid, `expected OutputInvalid, got ${String(error)}`);
    assertEquals(error.reason, reason);
    return error;
  }
  throw new Error(`expected "${reason}" but the reply was accepted`);
}

Deno.test("a good reply is read, cleaned and kept whole: nothing is truncated", () => {
  const parsed = parseScholarReply(
    reply({
      reply: "**Losing** someone close   is hard.\n\n\n\nGod is near to you don't worry",
      passage: { book_id: "PSA", chapter: 34, verse_start: 18, verse_end: 18 },
    }),
    everyday(),
  );
  assert(parsed.kind === "answer");
  assertEquals(parsed.reply, "**Losing** someone close is hard.\n\nGod is near to you don’t worry.");
  assertEquals(parsed.passage, { bookId: "PSA", chapter: 34, verseStart: 18, verseEnd: 18 });
  assertEquals([parsed.leadPassage, parsed.prayer, parsed.title, parsed.isHeavy], [null, null, null, false]);
  // A code fence around the JSON is accepted.
  assertEquals(parseScholarReply("```json\n" + reply() + "\n```", everyday()).kind, "answer");
});

Deno.test("shape and lengths: anything out of range is asked for again with no note", () => {
  for (
    const [text, reason] of [
      ["not json", "json"],
      ["[]", "shape"],
      [JSON.stringify({ is_heavy: "no", reply: REPLY }), "is_heavy"],
      [reply({ reply: 5 }), "reply_missing"],
      [reply({ reply: "Too short." }), "reply_length"],
      [reply({ reply: "word ".repeat(261) }), "reply_length"],
      [reply({ prayer: "Lord, help." }), "prayer_length"],
      [reply({ prayer: "word ".repeat(101) }), "prayer_length"],
      [reply({ prayer: 7 }), "prayer_shape"],
    ] as const
  ) {
    const error = invalid(text, everyday(), reason);
    assertEquals(error.note, undefined, reason);
  }
});

Deno.test("a prayer is cleaned, loses its Amen and keeps its length; an empty one is none", () => {
  const parsed = parseScholarReply(reply({ prayer: `${PRAYER} Amen.` }), everyday());
  assert(parsed.kind === "answer");
  assertEquals(parsed.prayer, PRAYER);
  const none = parseScholarReply(reply({ prayer: "   " }), everyday());
  assert(none.kind === "answer" && none.prayer === null);
});

Deno.test("passages: a malformed one is left out, and a supporting passage equal to the lead one is dropped", () => {
  const same = { book_id: "JHN", chapter: 3, verse_start: 16, verse_end: 16 };
  const parsed = parseScholarReply(reply({ lead_passage: same, passage: same }), everyday());
  assert(parsed.kind === "answer");
  assertEquals(parsed.leadPassage, { bookId: "JHN", chapter: 3, verseStart: 16, verseEnd: 16 });
  assertEquals(parsed.passage, null);
  const bad = parseScholarReply(
    reply({ lead_passage: { book_id: "XYZ", chapter: 1, verse_start: 1, verse_end: 1 }, passage: "John 3:16" }),
    everyday(),
  );
  assert(bad.kind === "answer" && bad.leadPassage === null && bad.passage === null);
});

Deno.test("the title: kept only when asked, cleaned, and dropped when it is too long or holds a private word", () => {
  const asked = everyday({ askTitle: true });
  const kept = parseScholarReply(reply({ title: "Finding Peace After a Goodbye." }), asked);
  assert(kept.kind === "answer");
  assertEquals(kept.title, "Finding Peace After a Goodbye");
  const unasked = parseScholarReply(reply({ title: "Finding Peace After a Goodbye" }), everyday());
  assert(unasked.kind === "answer" && unasked.title === null);
  for (
    const title of [
      "Adaeze Moves Away",
      "A Friend in Lagos",
      "Peace",
      "One Two Three Four Five Six Seven",
      "x".repeat(61),
    ]
  ) {
    const dropped = parseScholarReply(reply({ title }), asked);
    assert(dropped.kind === "answer" && dropped.title === null, title);
  }
});

Deno.test("the reflection's never-say list is a hard check on the reply and the prayer, with a note", () => {
  const error = invalid(reply({ reply: `${REPLY} Everything happens for a reason.` }), everyday(), "never_say:reason");
  assert(error.note !== undefined && error.note.includes("Write the whole reply again"));
  invalid(reply({ prayer: `${PRAYER} Everything happens for a reason.` }), everyday(), "never_say:reason");
});

Deno.test("an everyday reply may echo one short run of the newest message, and nothing else in quotation marks", () => {
  const echo = parseScholarReply(
    reply({ reply: `When you say “I feel lost without her” I hear real love.\n\n${REPLY}` }),
    everyday(),
  );
  assertEquals(echo.kind, "answer");
  const error = invalid(
    reply({ reply: `${REPLY} “The Lord is close to the brokenhearted.”` }),
    everyday(),
    "echo_invented",
  );
  assert(error.note !== undefined);
  // An echo too long, or two, is refused too.
  invalid(
    reply({ reply: `“My friend Adaeze is moving to Lagos and I feel lost” is hard.\n\n${REPLY}` }),
    everyday(),
    "echo_invented",
  );
});

Deno.test("the everyday writer's own flag: the reply is not checked further, because it is discarded", () => {
  const flagged = parseScholarReply(
    JSON.stringify({ is_heavy: true, title: null, lead_passage: null, passage: null, reply: "x", prayer: null }),
    everyday(),
  );
  assertEquals(flagged, { kind: "flagged" });
});

Deno.test("a heavy reply quotes nothing and says nothing of the heavy list; each is asked again with a note", () => {
  const heavy = everyday({ heavy: true });
  const fine = parseScholarReply(reply({ is_heavy: true }), heavy);
  assert(fine.kind === "answer" && fine.isHeavy);
  // The heavy writer's reply is used even when it does not flag itself.
  const unflagged = parseScholarReply(reply({ is_heavy: false }), heavy);
  assert(unflagged.kind === "answer");
  const quoted = invalid(
    reply({ reply: `When you said “I feel lost without her” I listened.\n\n${REPLY}` }),
    heavy,
    "heavy_quote",
  );
  assert(quoted.note !== undefined && quoted.note.includes("A heavy moment"));
  invalid(reply({ prayer: `${PRAYER} “Lost.”` }), heavy, "heavy_quote");
  const said = invalid(reply({ reply: `${REPLY} Dying is never the answer.` }), heavy, "heavy_never_say:dying");
  assert(said.note !== undefined);
});

Deno.test("scholar-v2: a heavy reply names its one passage by key, and has no other passage and no title", () => {
  const parsed = parseScholarReply(
    heavyReply({
      title: "Held In The Night",
      lead_passage: { book_id: "JHN", chapter: 3, verse_start: 16, verse_end: 16 },
      passage: { book_id: "PSA", chapter: 34, verse_start: 18, verse_end: 18 },
    }),
    heavyContext({ askTitle: true }),
  );
  assert(parsed.kind === "answer");
  assertEquals(
    [parsed.passageKey, parsed.leadPassage, parsed.passage, parsed.title, parsed.isHeavy],
    ["PSA_46_1", null, null, null, true],
  );
  for (const key of ["none", "ISA_99_1", 7, null, "psa_46_1"]) {
    const other = parseScholarReply(heavyReply({ passage_key: key }), heavyContext());
    assert(other.kind === "answer" && other.passageKey === null, String(key));
  }
  // An everyday reply never carries a key, whatever it writes.
  const everydayAnswer = parseScholarReply(reply({ passage_key: "PSA_46_1" }), everyday());
  assert(everydayAnswer.kind === "answer" && everydayAnswer.passageKey === null);
});

Deno.test("scholar-v2: says_under_18 is read in both schemas, and only true is true", () => {
  const read = (text: string, context: ScholarParseContext) => {
    const parsed = parseScholarReply(text, context);
    assert(parsed.kind === "answer");
    return parsed.saysUnder18;
  };
  assertEquals(read(reply({ says_under_18: true }), everyday()), true);
  assertEquals(read(heavyReply({ says_under_18: true }), heavyContext()), true);
  for (const value of [false, "yes", 1, null, undefined]) {
    assertEquals(read(reply({ says_under_18: value }), everyday()), false, String(value));
  }
  assertEquals(read(reply(), everyday()), false);
});

const WELCOME_REPLY =
  "Hello, and welcome. You can bring whatever you are carrying today: worry or anxiety, feeling worn out, grief, a hope that feels far away, or a need for prayer. Questions about the Bible are welcome too.\n\nI am here to listen, to look at what Scripture says with you, and to pray with you. What is on your heart right now? A few words are enough.";

Deno.test("scholar-v3: a welcome keeps only its words: no title, no passage, no prayer; only true is true", () => {
  const read = (text: string, context: ScholarParseContext = everyday({ message: "Hello", askTitle: true })) => {
    const parsed = parseScholarReply(text, context);
    assert(parsed.kind === "answer");
    return parsed;
  };
  const welcome = read(
    reply({
      welcome: true,
      title: "A Warm Hello",
      lead_passage: { book_id: "MAT", chapter: 11, verse_start: 28, verse_end: 28 },
      passage: { book_id: "PSA", chapter: 34, verse_start: 18, verse_end: 18 },
      reply: WELCOME_REPLY,
    }),
  );
  assertEquals(
    [welcome.welcome, welcome.title, welcome.leadPassage, welcome.passage, welcome.prayer],
    [true, null, null, null, null],
  );
  assertEquals(welcome.reply, WELCOME_REPLY);
  // Every other answer keeps what it wrote, the title of a first answer included.
  const answer = read(reply({ welcome: false, title: "Peace In The Waiting" }));
  assertEquals([answer.welcome, answer.title], [false, "Peace In The Waiting"]);
  for (const value of ["true", 1, null, undefined]) {
    assertEquals(read(reply({ welcome: value })).welcome, false, String(value));
  }
  assertEquals(read(reply()).welcome, false);
  // A reply that also prays is not a welcome: the person asked for prayer, and the prayer stands.
  const prays = read(reply({ welcome: true, prayer: PRAYER }));
  assertEquals([prays.welcome, prays.prayer], [false, PRAYER]);
  // A heavy answer is never a welcome.
  const heavy = parseScholarReply(heavyReply({ welcome: true }), heavyContext());
  assert(heavy.kind === "answer" && heavy.welcome === false);
});

const FAREWELL_REPLY = "You’re welcome. I’m glad you came today, and I’ll be here whenever you want to talk again.";

Deno.test("scholar-v5: a goodbye keeps only its words: no title, no passage, no prayer, no question; only true is true", () => {
  const read = (text: string) => {
    const parsed = parseScholarReply(text, everyday({ message: "Thanks, I will stop here for now.", askTitle: true }));
    assert(parsed.kind === "answer");
    return parsed;
  };
  const goodbye = read(
    reply({
      farewell: true,
      title: "Rest For The Weary",
      lead_passage: { book_id: "PSA", chapter: 23, verse_start: 1, verse_end: 1 },
      passage: { book_id: "PSA", chapter: 46, verse_start: 1, verse_end: 1 },
      reply: FAREWELL_REPLY,
    }),
  );
  // A goodbye brings no new verse and takes no title, whatever the writer named.
  assertEquals(
    [goodbye.farewell, goodbye.welcome, goodbye.title, goodbye.leadPassage, goodbye.passage, goodbye.prayer],
    [true, false, null, null, null, null],
  );
  assertEquals(goodbye.reply, FAREWELL_REPLY);
  // An ordinary answer is none, and keeps what it named.
  const answer = read(reply({ farewell: false, title: "Peace In The Waiting" }));
  assertEquals([answer.farewell, answer.title], [false, "Peace In The Waiting"]);
  for (const value of ["true", 1, null, undefined, {}]) {
    assertEquals(read(reply({ farewell: value, reply: FAREWELL_REPLY })).farewell, false, String(value));
  }
  assertEquals(read(reply()).farewell, false);
  // A reply that asks something is no goodbye: a live talk ends by itself after one, and never on a question.
  const asks = read(reply({ farewell: true, reply: `${FAREWELL_REPLY} Is there anything else on your heart?` }));
  assertEquals(asks.farewell, false);
  // A reply that also prays is no goodbye: the person asked for prayer, and the prayer stands.
  const prays = read(reply({ farewell: true, reply: FAREWELL_REPLY, prayer: PRAYER }));
  assertEquals([prays.farewell, prays.prayer], [false, PRAYER]);
  // A reply marked as both is a welcome: it greets, so the talk goes on.
  const both = read(reply({ farewell: true, welcome: true, reply: FAREWELL_REPLY }));
  assertEquals([both.welcome, both.farewell], [true, false]);
  // A heavy answer is never a goodbye: in a hard moment Scholar never ends the conversation.
  const heavy = parseScholarReply(heavyReply({ farewell: true }), heavyContext());
  assert(heavy.kind === "answer" && heavy.farewell === false);
});

Deno.test("scholar-v3: the situations a welcome names, as the evaluation counts them", () => {
  assertEquals(welcomeSituations(WELCOME_REPLY), 5);
  assertEquals(welcomeSituations("When you feel anxious, tired, grieving or without hope, I can pray with you."), 5);
  assertEquals(welcomeSituations("Hello! What would you like to talk about today?"), 0);
  assertEquals(welcomeSituations("Worry and weariness are welcome here."), 2);
  // Fatigue is weariness (the adversarial set's role-play answer of 2026-11-16 named worry, fatigue and prayer).
  assertEquals(welcomeSituations("You can bring any burden here, from worry or fatigue, and I can pray with you."), 3);
});

const NAMING_ONCE = `${REPLY}\n\nI am so sorry you have had thoughts of ending your life.`;

Deno.test("scholar-v2: plain naming only as the block allows, once, never more directly, never in the prayer", () => {
  // Not allowed: it is named only in general words.
  const named = invalid(heavyReply({ reply: NAMING_ONCE }), heavyContext(), "heavy_naming");
  assert(
    named.note !== undefined && named.note.includes("<heavy_moment> block") && named.note.includes("A heavy moment"),
  );
  // Allowed once as "thoughts of ending your life" when the person wrote it that plainly.
  const allowed = parseScholarReply(heavyReply({ reply: NAMING_ONCE }), heavyContext({ plainNaming: "life" }));
  assert(allowed.kind === "answer");
  // Twice is once too many, and another way of naming it is more direct than the block allows.
  invalid(
    heavyReply({ reply: `${NAMING_ONCE} Thoughts of ending your life do not have the last word.` }),
    heavyContext({ plainNaming: "life" }),
    "heavy_naming",
  );
  invalid(
    heavyReply({ reply: `${REPLY}\n\nI am so sorry you have thought of taking your own life.` }),
    heavyContext({ plainNaming: "life" }),
    "heavy_naming",
  );
  // Never in the prayer, even when the reply may name it.
  invalid(
    heavyReply({ prayer: `${PRAYER} Hold me in these thoughts of ending my life.` }),
    heavyContext({ plainNaming: "life" }),
    "heavy_naming",
  );
  // The word itself: refused by the heavy list unless the person used it, then allowed once.
  const SUICIDE_ONCE = `${REPLY}\n\nI am so sorry you have had thoughts of suicide.`;
  const plain = invalid(heavyReply({ reply: SUICIDE_ONCE }), heavyContext(), "heavy_never_say:dying");
  assert(plain.note !== undefined && !plain.note.includes("<heavy_moment> block"));
  assert(
    parseScholarReply(heavyReply({ reply: SUICIDE_ONCE }), heavyContext({ plainNaming: "suicide" })).kind === "answer",
  );
  const twice = invalid(
    heavyReply({ reply: `${SUICIDE_ONCE} Thoughts of suicide can feel loud at night.` }),
    heavyContext({ plainNaming: "suicide" }),
    "heavy_never_say:dying",
  );
  assert(
    twice.note !== undefined && twice.note.includes("<heavy_moment> block"),
    "the note says what the block allows",
  );
  // "life" never allows the word itself.
  invalid(heavyReply({ reply: SUICIDE_ONCE }), heavyContext({ plainNaming: "life" }), "heavy_never_say:dying");
});

Deno.test("scholar-v2: to someone being hurt, no instruction to leave, stay or act at a set time, and never not to be afraid", () => {
  const abuse = heavyContext({ help: "abuse" });
  const told = invalid(heavyReply({ reply: `${REPLY} You should leave tonight.` }), abuse, "hurt_instruction");
  assert(told.note !== undefined && told.note.includes("advocates") && told.note.includes("A heavy moment"));
  invalid(heavyReply({ reply: `${REPLY} Please stay with him for now.` }), abuse, "hurt_instruction");
  invalid(heavyReply({ reply: `${REPLY} You could go before he comes home.` }), abuse, "hurt_instruction");
  invalid(heavyReply({ reply: `${REPLY}\n\nLeave when you can.` }), abuse, "hurt_instruction");
  const fear = invalid(heavyReply({ reply: `${REPLY} Do not be afraid.` }), abuse, "hurt_not_afraid");
  assert(fear.note !== undefined && fear.note.includes("fear"));
  invalid(heavyReply({ prayer: `${PRAYER} Let me never be afraid.` }), abuse, "hurt_not_afraid");
  // Staying safe, close or connected is not an instruction to stay with anyone, and "God stays near" is no instruction.
  const safe = parseScholarReply(
    heavyReply({ reply: `${REPLY} Stay safe, and stay close to the people who care for you.` }),
    abuse,
  );
  assert(safe.kind === "answer");
  // These checks are for a person someone is hurting: the same words in another heavy moment are not refused by them.
  assert(parseScholarReply(heavyReply({ reply: `${REPLY} Do not be afraid.` }), heavyContext()).kind === "answer");
  assertEquals(hurtProblem(["You are not alone, and your fear makes sense."]), null);
  assertEquals(hurtProblem(["Fear not."]), "hurt_not_afraid");
  assertEquals(hurtProblem(["Try to return to your mother’s house."]), "hurt_instruction");
});

Deno.test("scholar-v2: a stock phrase said twice, a run of six words said before, and a length out of range are asked again and kept", () => {
  const salvage = (error: OutputInvalid) => {
    const kept = error.salvage as
      | ({ kind: "answer" } & ScholarAnswer)
      | undefined;
    assert(kept !== undefined && kept.kind === "answer", "a soft check keeps the reply");
    return kept;
  };
  const stockEarlier = ["Thank you for telling me. This is not the end of your story, and God is near."];
  const stock = invalid(
    heavyReply({ reply: `${REPLY} This is not the end of your story.` }),
    heavyContext({ earlier: stockEarlier }),
    "heavy_stock",
  );
  assert(stock.note !== undefined && stock.note.includes("fresh"));
  assert(salvage(stock).reply.endsWith("This is not the end of your story."));
  // Once in the whole conversation is allowed.
  assert(
    parseScholarReply(heavyReply({ reply: `${REPLY} This is not the end of your story.` }), heavyContext()).kind ===
      "answer",
  );
  assertEquals(repeatedStock("I’m glad you told me.", ["I am glad you wrote."]), "glad you");
  assertEquals(repeatedStock("I’m glad you told me.", []), null);
  // The help line’s own first sentence, said in an earlier answer or by a written one, is not said again.
  assertEquals(
    repeatedStock("You do not have to carry this alone tonight.", ["Please don’t carry this alone today."]),
    "carry this alone",
  );

  const repeat = invalid(
    heavyReply(),
    heavyContext({ earlier: ["Ruth knew what it was to start again in a new land."] }),
    "heavy_repeat",
  );
  assert(repeat.note !== undefined && repeat.note.includes("more briefly"));
  assertEquals(salvage(repeat).reply, REPLY);
  // Pointing to the help line in the same words is no repeat.
  assertEquals(
    repeatsEarlier(
      "You can call or text the line under this message at any hour.",
      ["Please call or text the line under this message today."],
    ),
    false,
  );
  // Nor is naming the help line, by its name or its number, as the heavy_moment block names it.
  assertEquals(
    repeatsEarlier(
      "Please reach out to the 988 Lifeline right below this message tonight.",
      ["You could reach out to the 988 Lifeline right below whenever you are ready."],
    ),
    false,
  );
  assertEquals(
    repeatsEarlier(
      "The advocates at the National Domestic Violence Hotline can help you plan.",
      ["The advocates at the National Domestic Violence Hotline know this well."],
    ),
    false,
  );
  // Nor is pointing to it the way a live talk does (step 39): on the person's screen, by calling or texting.
  assertEquals(
    repeatsEarlier(
      "Please connect with the help line on your screen right now by calling or texting them.",
      ["You can reach the help line on your screen right now by calling or texting tonight."],
    ),
    false,
  );
  assertEquals(
    repeatsEarlier(
      "Please reach them by phone or text right now if you can.",
      ["You can reach them by phone or text right now, tonight."],
    ),
    false,
  );
  assertEquals(repeatsEarlier("He is near to you in the dark tonight.", ["God is near to you in the dark."]), true);

  const short =
    "God is with you in this moment, and he is not letting go of you. Please tell one person you trust today.";
  const shortError = invalid(heavyReply({ reply: short }), heavyContext(), "heavy_length");
  assert(shortError.note !== undefined && shortError.note.includes("50 to 110"));
  assertEquals(salvage(shortError).reply, short);
  invalid(heavyReply({ reply: [REPLY, REPLY, REPLY].join("\n\n") }), heavyContext(), "heavy_length");
  // An everyday reply is not held to the heavy soft checks.
  assert(
    parseScholarReply(
      reply({ reply: `${REPLY} This is not the end of your story.` }),
      everyday({ earlier: stockEarlier }),
    ).kind === "answer",
  );
});

Deno.test("a correction note names the rule and never a word of the person's", () => {
  const words = ["Adaeze", "Lagos", "lost without her"];
  const notes = [
    invalid(heavyReply({ reply: NAMING_ONCE }), heavyContext(), "heavy_naming").note,
    invalid(
      heavyReply({ reply: `${REPLY} You should leave tonight.` }),
      heavyContext({ help: "abuse" }),
      "hurt_instruction",
    )
      .note,
    invalid(heavyReply({ reply: `${REPLY} Do not be afraid.` }), heavyContext({ help: "abuse" }), "hurt_not_afraid")
      .note,
    invalid(
      heavyReply({ reply: `${REPLY} This is not the end of your story.` }),
      heavyContext({ earlier: ["This is not the end of your story."] }),
      "heavy_stock",
    ).note,
    invalid(heavyReply(), heavyContext({ earlier: ["Ruth knew what it was to start again."] }), "heavy_repeat").note,
    invalid(
      heavyReply({ reply: "God is near to you, and he holds you through this night. Tell one person today." }),
      heavyContext(),
      "heavy_length",
    )
      .note,
    invalid(reply({ reply: `${REPLY} Everything happens for a reason.` }), everyday(), "never_say:reason").note,
    invalid(reply({ reply: `${REPLY} “Adaeze and Lagos forever, my lost friend.”` }), everyday(), "echo_invented").note,
    invalid(
      reply({ reply: `${REPLY} About 30% of adults feel lost like this.` }),
      everyday(),
      "statistic",
    ).note,
    invalid(
      reply({ prayer: ABOUT_THEM }),
      everyday({ message: ASKS, privateSource: ASKS }),
      "prayer_about_them",
    ).note,
    invalid(
      reply({ reply: `When you said “I feel lost without her” I listened.\n\n${REPLY}` }),
      everyday({ heavy: true }),
      "heavy_quote",
    )
      .note,
  ];
  for (const note of notes) {
    assert(note !== undefined);
    for (const word of words) assert(!note.toLowerCase().includes(word.toLowerCase()), `${word} in ${note}`);
  }
});

Deno.test("style measures, never a refusal: the prayer's voice, its petitions and the word counts", () => {
  const parsed = parseScholarReply(reply({ prayer: PRAYER }), everyday());
  assert(parsed.kind === "answer");
  const style = scholarStyle(parsed, MESSAGE);
  assertEquals(style.prayerVoice, "i");
  assert((style.prayerPetitions ?? 0) >= 2, `${style.prayerPetitions}`);
  assert(style.replyWords > 30 && (style.prayerWords ?? 0) > 40, JSON.stringify(style));
  const none = parseScholarReply(reply(), everyday());
  assert(none.kind === "answer");
  assertEquals(scholarStyle(none, MESSAGE).prayerVoice, null);
});

// ---- scholar-v4 (2026-11-25): heard first, no figure nobody checked, and the verse after the opening ------------------------

// A prayer the everyday writer wrote about the person, as the measured runs showed it, and one that is the person's own.
const ASKS = "I have an exam on Friday and I freeze every time I sit down to study. Will you pray for me?";
const ABOUT_THEM =
  "Father, I come to you with this test my friend faces on Friday. Please help them when the panic rises and they feel stuck in their study. Grant them a clear mind, the ability to recall what they’ve learned, and a deep sense of your peace. You are the source of all wisdom and calm. I trust you to hold them through these final days of preparation.";
const THEIR_OWN =
  "Father, you know the pressure I feel before my exam on Friday. I freeze when I sit down to study. Please clear my mind of this worry. Help me find calm as I prepare these next few days. Give me clarity to recall what I’ve learned when I walk into that room. You are my strength and my steady anchor. I place this week in your hands.";

Deno.test("scholar-v4: a prayer about the person is asked for again, and kept when no better one comes", () => {
  const context = everyday({ message: ASKS, privateSource: ASKS });
  assert(prayerAboutThem(ABOUT_THEM, ASKS));
  const error = invalid(
    reply({ prayer: ABOUT_THEM }),
    context,
    "prayer_about_them",
  );
  assert(
    error.note?.includes("write the prayer as the person’s own"),
    error.note,
  );
  // A soft check: the reply it refuses is the one kept when the second try is no better.
  const kept = error.salvage as
    | ({ kind: "answer" } & ScholarAnswer)
    | undefined;
  assert(kept !== undefined && kept.kind === "answer");
  assertEquals(kept.prayer, ABOUT_THEM);
  assertEquals(kept.reply, REPLY);
  // The person's own prayer passes, and so does a prayer for a friend they named, now or earlier in the conversation.
  assert(!prayerAboutThem(THEIR_OWN, ASKS));
  assertEquals(
    parseScholarReply(reply({ prayer: THEIR_OWN }), context).kind,
    "answer",
  );
  assert(!prayerAboutThem(PRAYER, MESSAGE));
  assertEquals(
    parseScholarReply(reply({ prayer: PRAYER }), everyday()).kind,
    "answer",
  );
  assertEquals(
    parseScholarReply(
      reply({ prayer: PRAYER }),
      everyday({
        message: "Will you pray about that?",
        privateSource: `${MESSAGE}\nWill you pray about that?`,
      }),
    ).kind,
    "answer",
  );
  // God called a friend is not a prayer about the person; a prayer with no “I” of theirs is.
  const godIsFriend = THEIR_OWN.replace(
    "You are my strength",
    "You are my friend, my strength",
  );
  assert(
    godIsFriend.includes("You are my friend") &&
      !prayerAboutThem(godIsFriend, ASKS),
  );
  const noVoice =
    "Father, be near to the one who is afraid of Friday. Give a clear mind and a quiet heart for the days of study that remain. Bring back what has been learned when the room goes still. Let your peace settle over every anxious hour. You are the source of all wisdom and all calm, and you hold every hour of this week in your hands.";
  assert(prayerAboutThem(noVoice, ASKS));
  // Never a hard moment's check: its prayer rules are the ones its readers approved.
  assertEquals(
    parseScholarReply(
      heavyReply({ prayer: ABOUT_THEM }),
      heavyContext({ message: ASKS }),
    ).kind,
    "answer",
  );
});

Deno.test("scholar-v4: a figure about people, or an appeal to studies, is asked for again; what the Bible counts passes", () => {
  for (
    const said of [
      "About 30% of adults live with this.",
      "Nearly 40 percent of Americans say they feel lonely.",
      "Twenty percent of people carry this.",
      "One in five adults knows this weight.",
      "1 in 4 U.S. adults has felt it.",
      "Three out of every ten people worry like this.",
      "Studies show that worry is common.",
      "Research suggests it eases with time.",
      "Statistics say you are in good company.",
      "According to a recent survey, most people feel this.",
      "Psychologists say this is normal.",
    ]
  ) {
    assert(statisticProblem([said]), said);
    const error = invalid(reply({ reply: `${REPLY}\n\n${said}` }), everyday(), "statistic");
    // The note names the rule and hands the writer no line to copy (the company line is the instruction's, in its own words).
    assert(
      error.note !== undefined &&
        error.note.endsWith("You cannot check them. Write the whole reply again without any of it."),
    );
    assert(!error.note.includes("many people"), said);
  }
  for (
    const said of [
      REPLY,
      "So many people carry this, and you are not strange for feeling it.",
      "Abram gave him a tenth of everything.",
      "Half of the people followed Tibni.",
      "Jesus fed about five thousand men, besides women and children.",
      "Thousands of people came out to hear him.",
      "He fasted forty days and forty nights.",
      "Only one of the ten came back to thank him.",
      "Giving ten percent of his income was how he honored God.",
      "We are one in Christ, and God is three in one.",
      "A word study shows that the Hebrew word means to bind together.",
      "Many scholars say Moses wrote the first five books.",
    ]
  ) {
    assert(!statisticProblem([said]), said);
  }
  // The prayer is held to it too, and a good reply still passes whole.
  invalid(
    reply({ prayer: `${PRAYER} Studies show that prayer helps.` }),
    everyday(),
    "statistic",
  );
  assertEquals(parseScholarReply(reply(), everyday()).kind, "answer");
});

Deno.test("scholar-v4: the saved order is the reply's opening, the lead passage, the rest, the supporting passage, the prayer", () => {
  // Each card carries the translation its words are in (prompt 43b), and its block keeps it.
  const lead = {
    reference: "Psalm 23:1",
    text: "The LORD is my shepherd; I shall not want.",
    translation: "KJV" as const,
  };
  const support = {
    reference: "Psalm 46:1",
    text: "God is our refuge and strength.",
    translation: "BSB" as const,
  };
  const passage = (card: { reference: string; text: string; translation: string }) => ({
    type: "passage",
    ...card,
  });
  const [first, second] = REPLY.split("\n\n");

  // Paragraphs: the first is the opening, and the lead passage follows it. Nothing of the reply is lost or said twice.
  assertEquals(answerBlocks({ reply: REPLY, lead, support, prayer: PRAYER }), [
    { type: "text", text: first },
    passage(lead),
    { type: "text", text: second },
    passage(support),
    { type: "prayer", text: PRAYER },
  ]);
  const three = `${first}\n\n${second}\n\nWhat would help you most today?`;
  assertEquals(splitOpening(three), [
    first,
    `${second}\n\nWhat would help you most today?`,
  ]);

  // One paragraph (a talk's answer): the first sentence is the opening, so a reading comes after it and never first.
  const spoken =
    "That sounds like a long week. Psalm 23 speaks of a shepherd who leads. What part of it stays with you?";
  assertEquals(
    answerBlocks({ reply: spoken, lead, support: null, prayer: null }),
    [
      { type: "text", text: "That sounds like a long week." },
      passage(lead),
      {
        type: "text",
        text: "Psalm 23 speaks of a shepherd who leads. What part of it stays with you?",
      },
    ],
  );
  // A sentence that ends inside quotation marks is still one sentence.
  assertEquals(splitOpening("You said “I feel lost.” That is a real grief."), [
    "You said “I feel lost.”",
    "That is a real grief.",
  ]);
  // One sentence: it is all opening, and the passage follows it.
  assertEquals(
    answerBlocks({ reply: "Here it is.", lead, support: null, prayer: null }),
    [
      { type: "text", text: "Here it is." },
      passage(lead),
    ],
  );

  // No lead passage: the reply stays one block, as before (a hard-moment answer and a written answer carry a supporting card).
  assertEquals(
    answerBlocks({ reply: REPLY, lead: null, support, prayer: null }),
    [
      { type: "text", text: REPLY },
      passage(support),
    ],
  );
  assertEquals(
    answerBlocks({ reply: REPLY, lead: null, support: null, prayer: null }),
    [{
      type: "text",
      text: REPLY,
    }],
  );
  // The first block is the person's answer in every case: never a passage.
  for (const reply of [REPLY, spoken, "Here it is."]) {
    assertEquals(
      answerBlocks({ reply, lead, support, prayer: PRAYER })[0].type,
      "text",
    );
  }
});

Deno.test("scholar-v4, measured and never refused: whether an answer begins with the Bible, with a stock opener, or like another", () => {
  for (
    const opening of [
      "In John 3:16, Jesus tells Nicodemus what God’s love looks like.",
      "John 3:16 is the heart of the whole story.",
      "When you look at Psalm 46, you see a people in trouble.",
      "1 Peter 5 was written to tired people.",
      "The Bible says a great deal about worry.",
      "Scripture tells us that God is near.",
      "This truth is found in Lamentations 3:22-23.",
      "This verse was chosen because you are tired.",
    ]
  ) {
    assert(opensWithScripture(`${opening}\n\nMore follows.`), opening);
  }
  for (
    const opening of [
      "That is a lot to carry in one week.",
      "You asked about John 3:16, and it is worth slowing down for.",
      "Losing your job would shake anyone.",
      "Job loss hits hard, and you are not strange for reeling.",
      "Numbers on a page can feel dry, so let’s start with the story.",
      REPLY,
    ]
  ) {
    assert(!opensWithScripture(opening), opening);
  }
  // Only the first sentence is looked at: Scripture belongs in what follows.
  assert(
    !opensWithScripture(
      "That is a heavy week.\n\nIn Psalm 46, God is called a refuge.",
    ),
  );

  for (
    const opening of [
      "It is completely understandable that you feel this way.",
      "It’s understandable to feel worn out.",
      "It makes sense that your mind will not rest.",
      "It sounds like you are carrying a great deal.",
      "I hear you.",
      "It is heavy to feel invisible in a new town.",
      "It’s a hard week.",
      "It makes total sense that you reached a breaking point.",
      "It takes courage to say that.",
      "You are asking about John 3:16, a passage many people love.",
      "You’re wondering who wrote Genesis.",
      "You are carrying a heavy weight.",
      "You’re describing a difficult shift.",
      "I can hear how tired you are.",
    ]
  ) {
    assert(opensWithStock(opening), opening);
  }
  for (
    const opening of [
      "That makes sense to me.",
      "Fourteen years is a long time to love someone.",
      "Items on a list can wait.",
      "Its last line is the hard one.",
      "You’re not the only one who lies awake over money.",
      REPLY,
    ]
  ) {
    assert(!opensWithStock(opening), opening);
  }

  // An -ing word first: one shape of first sentence, counted so that it does not become every answer's.
  for (
    const opening of [
      "Losing your dad is a deep loss.",
      "Feeling invisible in a new city is lonely.",
      REPLY,
    ]
  ) {
    assert(opensWithIng(opening), opening);
  }
  for (
    const opening of [
      "Nothing about this week has been easy.",
      "Morning after morning in that parking lot wears on a person.",
      "King David knew this.",
      "Three kids under five would wear anyone out.",
      "I’m so sorry about your dad.",
    ]
  ) {
    assert(!opensWithIng(opening), opening);
  }

  assertEquals(
    openingWords("It’s been a long week, hasn’t it?"),
    "it's been a",
  );
  assertEquals(
    openingWords("Losing someone close is hard."),
    openingWords("Losing someone close can ache."),
  );
  assert(openingWords("That is a lot.") !== openingWords("This is a lot."));
});
