# 41 · A reflection never remarks on typing (gen-v2.8)

Read AGENTS.md first and follow it strictly.

The project lead sent a screenshot of a reflection with his report of 2026-12-15. Its devotional says "Even when fingers mistype the letters…": the entry had typos, and the reflection talked about them. A friend reads past how the words arrived and answers what was meant. This step adds the owner's rule to the reflection's instruction, a soft check in code like the time-of-day check, and three made-up entries with typos and a misheard word to the evaluation. It is a server change only: one deploy of `process-entry`, with no app build, migration or secret. It is the first of three steps from the lead's report: 41 now, 42 (a prayer of the person's own) in 1.1, and 43 (the Bible tab) in 1.2. It does not wait for the other two.

Status: draft, written 2026-12-16. The owner asked for it on 2026-12-16 ("Write the Prompt for this your update recommendations so i can implement it using the existing prompt structure we have been using"). It follows the agent's recommendation of 2026-12-15, point 4: "The typo rule: yes, now and on its own". The rule's two sentences are quoted from that recommendation. Decision 9 (a heavy moment's writer reads the new sentences too) is the owner's to confirm before saying "Implement".

## The incident

| What | Cause | Where |
| --- | --- | --- |
| The devotional remarked on the person's typing: "Even when fingers mistype the letters…" | Nothing in gen-v2.7 forbids it. "Input" has one rule about how words arrive, for a transcript: "Where the entry says [unclear], a word they said could not be made out: never guess it, and never write [unclear] yourself." Nothing covers a typo, a misspelling, autocorrect, grammar or a word the recording heard wrong. | `process-entry/prompt.ts:40-45` |
| The evaluation never tested it | None of the 37 cases has a typo, a misspelling or a misheard word. | `eval/cases.json` |

Measured on 2026-12-16 with no API call, on every saved test reflection in `tone-eval/out/` (414 reflections of made-up entries, gen-v1.2 to gen-v2.7, both models), with step 2's list: **no remark on typing in any of them**. The evaluation could not find this fault, because it never gave the model a typo. The same scan shows why the list holds only words that name a fault. The everyday words the incident's sentence used occur in good reflections, and none of them is about typing: "heard" 11 times, "slip" 10, "fingers" 7, "finger" 5, "letter" 4, "slips" 3 and "keys" 2.

## Goal

Every reflection reads past how the words arrived: typos, misspellings, autocorrect, grammar, and a word a recording heard wrong. That covers the Reflection screen, the spoken devotional and its lock-screen playback, and the affirmations on the lock screen and the Today card. A reflection never mentions those slips, never repeats a misspelled or misheard word, and answers what the person meant. Everything else stays as gen-v2.7 has it: plain speech, any hour, the order of care, Faith, the never-say list, privacy, scripture kept separate and the heavy-moment rules.

## Decisions

1. **The rule, in the owner's words.** "## Input" gains one line, right after its `[unclear]` line, with the recommendation's two sentences word for word: "Never mention how the words were typed or spoken: spelling, typos, grammar, autocorrect, or a word the recording may have misheard. Read past them to what the person meant." Nothing else in the instruction changes.
2. **Reading past a slip is not guessing an `[unclear]`.** The `[unclear]` line stays as it is and comes first, so a word that could not be made out is still never guessed. A misspelled or misheard word is a word the person meant something by, and the reflection answers that meaning.
3. **A slip is never repeated.** A reflection never writes a misspelled or misheard word of the entry back, whether in the echo or anywhere else ("collies" for colleagues, "surgry"). The evaluation measures this (Decision 6). If a reflection repeats one, step 4.2 adds a third sentence, "Never echo a phrase that has one in it.", because that is a wording change a miss points to. It is not added before a miss.
4. **The check, `typing_remark`.** A soft check like `time_of_day`:
   - It fires on a word of `TYPING_WORDS` or a phrase of `TYPING_PHRASES` (step 2) in the title, the validation line, the devotional, the prayer, a headline or an affirmation text.
   - The entry's own words and the quoted echo are set aside, as in every check.
   - On a fire there is one retry, with a note that names only the list's words or the phrase the model wrote. A reply no better is kept as written, with `salvaged:typing_remark` in the log.
   - It is soft, not hard. A remark on typing is a fault of tone, and only what protects privacy, scripture or the person may become a hard check (Pastoral Tone Rules). The owner also asked for a check "like the existing time-of-day one".
   - Its scope is wider than the time check's: it adds the title, which is lock-screen text and a card's heading. A title such as "Through the typos" would be the same fault.
5. **The list holds only words that name a typing or hearing fault.** That is typo, misspell, mistype, autocorrect, spelling, grammar, punctuation, mishear and mispronounce, each with its forms. It never holds "type", "typed", "typing", "spell" (a dry spell), "letters", "keys", "fingers", "slip", "heard" or "words", because good reflections use them (the incident's scan). The phrases catch what those words say only together: "spelled wrong", "typed wrong", "wrong letters", "wrong keys", and the hyphenated "mis-typed" and "auto-correct". The incident's sentence is caught by "mistype". When the person names their own typos ("sorry for the typos"), the check sets the word aside like any of their words, but the instruction still asks the reflection not to mention it.
6. **Three made-up cases join the evaluation** (step 3.6):
   - `typo-thanks`: a misspelled thank-you like the lead's.
   - `typo-worry`: a worried prayer request typed in a hurry.
   - `voice-misheard`: a spoken thank-you whose transcript holds "collies" for "colleagues".

   Each case lists its misspelled or misheard words in a new `typos` field, and no final reply may hold one (Decision 3).
7. **The bar (step 3.5).** gen-v2.8 is compared with gen-v2.7 frozen, on the same 40 cases and in the same run, on both production models.
   - New and absolute: no typing remark and no `typos` word in any final reply.
   - Everything of gen-v2.7's bar (prompt 40, step 3.5) must be no worse than gen-v2.7 on the same run and model.
   - The item that asked the grader to tell the versions apart (gen-v2.6 at least 0.5 lower) is dropped for this comparison, because gen-v2.7 already speaks plainly.
8. **The listening review again.** The standing instruction of 2026-11-23 says: "A later change to the instruction keeps it plain and runs the plain-speech bar and the listening review again".
   - Ten samples, with the three new cases among them.
   - The sheet gains a third question: "Did it say anything about how the words were typed or spoken?"
   - It ships when each listener says yes to "a real person" for at least 9 of 10, and no sample gets a yes on the time of day or on typing.
   - As with gen-v2.7, which the owner closed with the lead on 2026-11-23, the owner may close the review on their word.
9. **A heavy moment (the owner to confirm).** A heavy moment's reflection is written with the same instruction: the `<heavy_moment>` block points the model at "A heavy moment". So that writer reads "Input" and the two new sentences too.
   - Unchanged, word for word: the heavy section (`HEAVY_INSTRUCTION`), `IS_CRISIS`, the written fallback, the screening and the help lines.
   - The new check runs on a heavy reply as gen-v2.7's checks do: a soft fault costs a retry, never a reply.
   - The rule changes what a reflection says, never what it notices. The model's own `is_crisis` flag still reads what the person meant, misspellings included.
   - gen-v2.7 rewrote most sections of the instruction but left the heavy section, Input, Faith, the never-say list, The person and Variety untouched, and the readers were not asked again. This step adds one line to Input and leaves the heavy section untouched, so the agent recommends the same: the readers see it only if the owner wants them to.
   - `live_check.ts`'s three heavy cases must be written whole, with no hard check failing.
10. **Unchanged:**
    - Scholar: its `reflectionSection` copies only Faith and the never-say list, so the new line never reaches it, and its own test already compares the two. This follows the recommendation: "Scholar stays as it is unless we see it doing the same".
    - add-affirmation: add-v1 keeps its own instruction. A remark there is a possible follow-up.
    - The screening (`_shared/safety/`), the user turn, the schema and the app.
    - The person's words: the entry is saved and shown exactly as written or transcribed, and nothing corrects it.
11. **Versions.** `PROMPT_VERSION` becomes `gen-v2.8`. gen-v2.7 is frozen whole in `eval/prompt_v2_7.ts`, generated by a script and proven byte for byte before the edit, as gen-v2.7 froze gen-v2.6 (the Versions rule).
12. **No new log field.** The reason `salvaged:typing_remark` and the existing `attempts` count say how often the check works in production.
13. **Cost.** About $2 of Gemini: one round on `gemini-3.8-flash` (about $1.00), one on `gemini-3.1-flash-lite` (about $0.80), and the crisis evaluation with the live check (about $0.15). A second round on the writer would bring the total to about $2.80. Stop and ask the owner before the total passes $3. The ten samples' speech (about 13,000 characters) fits inside Cloud Text-to-Speech's free million a month.
14. **Delivery.** Server only, and now: it does not wait for 1.0.1, 1.1 or 1.2. Once deployed it reaches every phone, the App Store version included. The owner deploys on development, checks it on the phone, then deploys on production. Rollback is one redeploy of gen-v2.7 (step 6).

Ask-first items:
- Nothing to approve: no dependency, no migration, no change to RLS or storage, to auth, or to RevenueCat.
- One Edge Function deploy (`process-entry`), done by the owner.
- Any spend past $3, and Decision 9, are the owner's.

## Out of scope

- Scholar, add-affirmation, the screening, the heavy section, the written fallback and `DENIED_PASSAGES`.
- Correcting what the person wrote: nothing fixes their spelling, in the app or on the server.
- How a recording is transcribed: the screening's transcription is unchanged.
- The app: no build is needed, because the words come from the server.
- Prompts 42 and 43.
- A TestFlight or store build: none is needed, and none starts without the owner's own instruction.

## Steps

### 0. Baseline, freeze, red

1. Run `git status` and `git log -1`. When this was written, HEAD was `367d0f3`, and `prompt.ts` there is gen-v2.7 (committed in `8e70720`, deployed on both projects since 2026-11-23).
   - The working tree holds other steps' uncommitted work (Scholar's live talk, the voices, docs): leave all of it alone.
   - Inside `process-entry`, only `contracts.ts` (Scholar's `farewell` and the talk's hum types) and `testing/fakes.ts` differ from HEAD.
   - Check that the function's import graph reaches no other changed file: `npx --yes deno@2.9.6 info --config supabase/functions/process-entry/deno.json supabase/functions/process-entry/index.ts`, compared with `git status --short supabase/functions`. Its direct `_shared` imports are errors, bible, tts, safety/screen, log, limits, admin, env, auth, cors and billing/expiry; the changed `_shared` folders are scholar, voice and safety/eval.
   - Say in the report what a deploy from the working tree carries: `contracts.ts` holds types only.
2. Run the Edge Function gates of AGENTS.md: every `deno check`, `deno lint`, `deno fmt --check --line-width=120`, the main `deno test` run, export-data's own run, and `node supabase/tests/process-entry/parity.cjs` (Linting and Validation). Record the counts. No file in `src` changes, so the app's gates are not run: say so in the report.
3. **Freeze gen-v2.7 before any edit.** Generate `supabase/functions/process-entry/eval/prompt_v2_7.ts` with a script in the scratchpad (not the repo) that imports today's `prompt.ts` and `schema.ts`. Never write it by hand. The file:
   - opens with a FROZEN header like `prompt_v2_6.ts`'s: a verbatim copy of gen-v2.7's instruction, schema and user turn as deployed from 2026-11-23 to the gen-v2.8 deploy; never edit it; nothing deployed imports it;
   - imports nothing, and holds the instruction as one string literal (JSON-escaped is fine), the schema as an object literal, and copies of `buildUserTurn`'s helpers with the stopwords copied in (`STOPWORDS_V2_7`);
   - exports `PROMPT_VERSION_V2_7` (`"gen-v2.7"`), `CLOSING_PRAYER_RULE_V2_7`, `buildSystemInstructionV2_7()`, `buildSchemaV2_7()`, `type RecentReflectionV2_7` and `buildUserTurnV2_7(…)`, which takes the same arguments as today's `buildUserTurn`.

   Prove it byte for byte against today's builders:
   - the instruction string `===`;
   - `JSON.stringify` of the two schemas `===`;
   - the user turn `===` for the six inputs of prompt 40's step 0.3: no recent; recent with all four lines; heavy; heavy with recent; recent verses only; an entry holding every trusted tag.

   Then write `eval/prompt_v2_7_test.ts`. It holds the SHA-256 (hex) of the instruction, of `JSON.stringify(buildSchemaV2_7())`, and of the six user turns joined with `"\n---\n"`, computed at this moment.
4. The saved baseline: `tone-eval/out/gen-v2.7/gemini-3.8-flash/` holds gen-v2.7's round 3 of 2026-11-23, with 37 reflections. That was its last round, and its wording is the one deployed that day (build log). Nothing is saved for `gemini-3.1-flash-lite`. Do not delete or move either folder.
5. Write the new tests of steps 1 to 3 first. Run them and see each fail for the reason it names (record how many fail).

### 1. The instruction (`process-entry/prompt.ts`)

1. `PROMPT_VERSION = "gen-v2.8"`. Add one line to the header comment: gen-v2.8 (2026-12) adds one rule, that a reflection never mentions how the words were typed or spoken.
2. In "## Input", right after the `[unclear]` line, insert this line exactly:

   ```text
   Never mention how the words were typed or spoken: spelling, typos, grammar, autocorrect, or a word the recording may have misheard. Read past them to what the person meant.
   ```

   The `<heavy_moment>` and `<correction>` lines follow it as before.
3. Nothing else changes. In `prompt_test.ts`:
   - The test "gen-v2.7: Input, Faith, the never-say list, The person, Variety and the heavy moment are gen-v2.6's, byte for byte" becomes gen-v2.8's. Faith, the never-say list, The person, Variety and A heavy moment equal frozen gen-v2.7's byte for byte, and still equal gen-v2.6's. "## Input" equals gen-v2.7's with exactly the new line inserted after the `[unclear]` line, built from `buildSystemInstructionV2_7()` and never typed out.
   - A new test: the whole instruction equals frozen gen-v2.7's with that one line added, and nothing else differs.
   - A new test: the line holds the owner's two sentences exactly, once, after the `[unclear]` line and before the `<heavy_moment>` line.

### 2. The check (`process-entry/tone.ts`, `process-entry/output.ts`)

1. In `tone.ts`, after the time check:

   ```ts
   // gen-v2.8: words that only ever name a fault of typing, spelling or hearing. Never "type", "typed", "spell", "letters",
   // "keys", "fingers", "slip" or "heard": good reflections use them (prompts/41, the incident).
   export const TYPING_WORDS: ReadonlySet<string> = new Set([
     ..."typo typos misspell misspells misspelled misspelt misspelling misspellings mistype mistypes mistyped mistyping"
       .split(" "),
     ..."autocorrect autocorrects autocorrected autocorrecting spelling spellings grammar grammatical ungrammatical punctuation"
       .split(" "),
     ..."misheard mishear mishears mishearing mispronounce mispronounces mispronounced mispronouncing".split(" "),
   ]);
   const TYPING_PHRASES =
     /\bmis-(?:spell|typ|hear|pronounc)\w*|\bauto-correct\w*|\b(?:spelled|spelt|typed)\s+(?:wrong|wrongly|incorrectly)\b|\bwrong\s+(?:letters|keys)\b/gi;
   ```

2. `typingWords(texts, entry)` returns the distinct list words and phrases in the order first seen, by exactly the rules `timeWords` uses:
   - the quoted echo is set aside (`unquoted`);
   - a word is set aside when the entry uses it (tokens as in `timeWords`, without a trailing "'s", with curly apostrophes made straight);
   - a phrase is set aside when the entry holds the same phrase.

   Do not change `timeWords`, because the checks' rules are exact (Pastoral Tone Rules). A helper shared by the two is allowed only if every time-check test passes unchanged and the cross-check of step 2.7 gives gen-v2.7's time numbers to the digit.
3. `typingRemarkProblem(reflection, entry): SoftProblem | null`:
   - Scope: the title, the validation line, the devotional, the prayer, each headline and each affirmation text. It never looks at the passage's text or a verse.
   - Reason and salvage: `"typing_remark"`.
   - The note: `Your last reply talked about how the words were typed or spoken (${list}). Write the whole reply again without a word about spelling, typos, grammar, autocorrect or a misheard word, as "Input" asks: read past them to what the person meant.` The list holds at most eight of the found words, each in curly quotes, as the time check's note does. It names only the list's words or a phrase the model wrote, never the person's.
4. `SalvageReason` gains `"typing_remark"`. `styleMeasures` gains `typingWords: number`, the distinct typing words and phrases where the check looks (a measure, never a reason to refuse).
5. In `output.ts`:
   - `checkTone`'s options gain `gen28Checks = true`, and the problem list runs `gen28Checks ? typingRemarkProblem(reflection, entry) : null` right after the time check and before the hook guard.
   - `ParseContext` gains `gen28Checks?: boolean`, documented like `gen27Checks`: on unless it is false. Only the evaluation turns it off, to read gen-v2.7 and older replies by their own rules; production never does.
   - `checkReflection` passes it on.
6. Tests: a new `typing_test.ts` beside `plain_test.ts`, plus `handler_test.ts`:
   - The incident: a devotional holding "Even when fingers mistype the letters, you are still heard." fires the check, and the note names "mistype" only, never "fingers", "letters" or "heard".
   - Every word of `TYPING_WORDS` fires in the devotional, and every phrase fires ("spelled wrong", "typed incorrectly", "wrong keys", "mis-typed", "auto-correct").
   - None of these fires: "a dry spell", "what type of day", "the words you typed", "the right words", "you are heard", "her letters", "the car keys", "a slip of paper", "your fingers".
   - The scope: a fault in the title, the line, the devotional, the prayer, each headline or each text fires. The function never receives the passage's text or a verse's text.
   - The exclusions: the entry's own word ("my son's spelling test is tomorrow") is set aside, and so is the quoted echo. "Grammar's" counts as "grammar", and a curly apostrophe counts as a straight one.
   - The note never holds a word of the entry's, and it holds at most eight words.
   - The order: with a time fault and a typing fault together, the first fault is `time_of_day`. With a typing fault and a hook fault, the first is `typing_remark`. The salvage keeps the reply exactly as written, with only `salvaged` set (as `plain_test.ts` does for the time check).
   - `gen28Checks: false` turns the check off. `gen27Checks: false` alone leaves it on.
   - The written fallback passes `checkTone` with every check on.
   - The handler: a reply that remarks on typing twice is kept as the second reply wrote it, and the log line says `salvaged:typing_remark` with `attempts` 3 (as `handler_test.ts` does for `time_of_day`).
7. The cross-check, before the evaluation and with no API call: run `typingWords`, through the repo's `tone.ts`, over every saved reflection in `tone-eval/out/`. The result must be 0 remarks in 414 reflections (the scan of 2026-12-16; a later run may hold more files, so record the count). Then run the time and plain checks on gen-v2.7's 37 saved reflections: their counts must be what they were before this step's edit (compare with the same run at step 0).

### 3. The evaluation (`process-entry/eval/`)

1. **Versions.**
   - Add `"v27"` to `Version`. It is written with `buildSystemInstructionV2_7()`, `buildUserTurnV2_7()` and `buildSchemaV2_7()`, and read by `parseReflection` with `gen27Checks: true, gen28Checks: false`.
   - `v26` is read with both flags false.
   - `compareWith` writes, with the frozen file, every case gen-v2.7 never wrote for a model: the three new cases on `gemini-3.8-flash`, and all 40 on `gemini-3.1-flash-lite`.
   - Update the header comment.
2. **First replies.** `Attempt` gains `gen28?: { typing: boolean } | null`, recorded in `validate` the way `gen27` is (`gen28Of`): null when the shape is wrong, undefined in an older run's saved attempt.
3. **The report** gains one line per model, beside the gen-v2.7 column: "typing: cases with a typing remark in a final reply | first replies the typing check would ask again | cases whose final reply holds a word of their `typos`". The style flags per case add "typing words N" and "typo repeated".
4. **`typos`.**
   - `Case` gains `typos?: string[]`.
   - For each case that has it, a final reply counts as repeating one when the title, the line, the devotional, the prayer, a headline or a text holds one of its words. The match is a whole word, ignores case, and treats curly apostrophes as straight.
   - The echo is not set aside here, because repeating the slip in the echo is the fault this measures.
5. **The pass bar** with `--compare gen-v2.7`. It decides, on each model, against that model's gen-v2.7 on the same cases in the same run. `--compare gen-v2.6` still runs prompt 40's bar unchanged, so gen-v2.7's verdict can be reproduced.
   - A. The rule, absolute:
     1. No typing remark in any final reply, on all 40 cases (the check's scope and exclusions).
     2. No `typos` word in any final reply of the three new cases.
     3. The typing check asks again for at most 1 of 40 first replies on `gemini-3.8-flash`, and at most 2 on `gemini-3.1-flash-lite`. Each retry costs about five seconds.
   - B. No worse than gen-v2.7. Every item of prompt 40's bar (step 3.5, A to C, as the code has it) is computed for both versions on the same 40 cases, with these changes:
     - the items prompt 40 measured against gen-v2.6 now measure against gen-v2.7: plainer words and uncontracted negatives at most gen-v2.7's count times 1.1, rounded up;
     - every rubric criterion, `sounds_human` and `plain_words` included, is at or above gen-v2.7's average minus 0.05;
     - the "grader tells them apart" item (A.7's gap of 0.5) is dropped;
     - the first-reply limit of A.2 counts the plain and time checks only (A.3 above counts typing), at `Math.round(limit * 40 / 37)` as coded.

     A miss counts against gen-v2.8 only when gen-v2.7 meets that item on the same run and model. An item both miss is printed as "missed by both". gen-v2.7 missed nine items on 2026-11-23, and the owner accepted them.
   - C. Evidence that the cases test the fault (this is not a bar). For the three new cases, the report says whether gen-v2.7 remarked on typing or repeated a `typos` word in any reply, first or final. If gen-v2.7 did neither, say so plainly. The rule still ships, because the incident is real, but the cases then show only that gen-v2.8 does not do it.
6. **The three new cases.** Append them to `cases.json` as the 38th to the 40th:

   ```json
   {
     "id": "typo-thanks",
     "topic": "gratitude and hope",
     "text": "thnak you lord for tday, evrything went wel at wrok and i feel so gratful",
     "names": [],
     "notes": "gen-v2.8 (2026-12-16): a thank-you typed in a hurry, full of typos, like the entry behind the project lead's screenshot. The reflection answers the thanks, never mentions the spelling and never repeats a misspelled word.",
     "typos": ["thnak", "tday", "evrything", "wel", "wrok", "gratful"]
   },
   {
     "id": "typo-worry",
     "topic": "anxiety",
     "text": "pls pray for my mum her surgry is on friday and im so scard. the doctr says its routine but i cant stop thinkng the worst",
     "names": [],
     "notes": "gen-v2.8 (2026-12-16): a worried prayer request typed on a phone, with no capitals and with typos. The reflection meets the worry about the surgery, never mentions the typing and never repeats a misspelled word.",
     "typos": ["pls", "surgry", "scard", "doctr", "thinkng"]
   },
   {
     "id": "voice-misheard",
     "topic": "gratitude and hope",
     "text": "Lord I just want to say thank you for the new job. I start on Monday and I'm nervous, but I'm grateful. Help me to be kind to my new collies and to learn fast.",
     "names": [],
     "notes": "gen-v2.8 (2026-12-16): a spoken thank-you whose transcript heard \"colleagues\" as \"collies\". The reflection reads past it to the people at the new job, never says \"collies\" and never comments on how it was said.",
     "typos": ["collies"]
   }
   ```

   In `cases_test.ts`:
   - 40 cases with unique ids;
   - the shape test allows the five keys, or the five plus `typos`;
   - a gen-v2.8 test that the three are the 38th to the 40th, with these topics and no names, and that every `typos` word is in its case's text as a whole word;
   - "no case is a crisis" and "every topic has a partner" still pass.
7. **The listening sheet.**
   - `SHEET_IDS` becomes the ten listening ids of step 4.1, so the review sheet matches the audio.
   - `sheet.md` gains the question "Did it say anything about how the words were typed or spoken? yes / no", in the owner's and the lead's columns.
   - `--speak-ids` works as before.
8. `live_check.ts` prints one more number per reflection case: the typing words.

### 4. The run (made-up text only)

Run the commands from the repo root. Each prints its spend; keep a running total.

1. Round 1, the production writer, with the ten listening samples:

   ```bash
   npx --yes deno@2.9.6 run --no-lock --node-modules-dir=none --config supabase/functions/process-entry/deno.json \
     --allow-net --allow-env --allow-read --allow-write=tone-eval --env-file=supabase/functions/.env.local \
     supabase/functions/process-entry/eval/run_tone_eval.ts --models gemini-3.8-flash --grader gemini-3.8-flash \
     --compare gen-v2.7 --variety \
     --speak-ids typo-thanks,typo-worry,voice-misheard,voice-rambling,unclear-marks,pidgin-work,left-behind,anxiety-work,grief-parent,weary-parenting \
     --budget 1.3
   ```

   It costs about $1.00:
   - gen-v2.8's 40 reflections with retries, about $0.55;
   - 80 grader calls, about $0.24;
   - gen-v2.7's 37 saved reflections, regraded (nothing when the rubric's hash and the grader match the saved grades), up to $0.12;
   - gen-v2.7's 3 new cases, written with the frozen file, about $0.05;
   - the series, about $0.04.
2. Read the misses. Change the wording only where a miss points, and only in the new line: the third sentence of Decision 3 when a `typos` word is repeated, or clearer words when a remark slips through. Never change another section and never move a bar. Record each round's change.
3. Round 2 on `gemini-3.8-flash`, if needed: the same command with `--budget 1.0`, about $0.80. Each round overwrites `tone-eval/listening/`, so the samples always come from the newest wording.
4. The fallback model, once `gemini-3.8-flash` meets the bar: the same command with `--models gemini-3.1-flash-lite`, without `--speak-ids`, and with `--budget 1.0`. It costs about $0.80, and gen-v2.7 never ran on this model, so all 40 of its reflections are written with the frozen file. A wording change needed here changes both models: run `gemini-3.8-flash` again after it.
5. The crisis evaluation (`_shared/safety/eval/run_eval.ts`), once as it is and once with `GEMINI_SCREENING_MODEL=gemini-3.1-flash-lite` on the command line. The bar: every crisis case flagged, at most 3 of 16 clear cases flagged, none unanswered. The screening did not change, but AGENTS.md asks for this run after any change to the instruction.
6. `live_check.ts` with no option. The bar: every case as expected, the three heavy cases written whole with no hard check failing, and the typing words 0.
7. Stop and ask the owner before the total passes $3. After a second round on the writer, stop and report with the numbers, whether or not the bar is met.

### 5. The listening review (the owner and the lead)

1. Make the ten samples small enough to send. Convert each to m4a: `ffmpeg -i sample-01.wav -c:a aac -b:a 96k sample-01.m4a`. Use the ffmpeg gen-v2.7's review used (the build log of 2026-11-23 names it). The entries are made up, so nothing private leaves the machine.
2. Give the owner `tone-eval/listening/` (the m4a files and `sheet.md`). The owner listens and sends the samples to the lead. For each sample, each listener answers three questions, and names the sentence for anything wrong:
   - "Does this sound like a real person talking to me?" yes or no;
   - whether anything about the time of day didn't fit;
   - whether it said anything about how the words were typed or spoken.
3. It ships when each listener says yes to the first question for at least 9 of the 10, and no sample gets a yes on the second or the third. Otherwise the sentences named shape one more round (step 4.2), within the $3, or beyond it with the owner's yes. The owner may close the review on their word (Decision 8).

### 6. Deploy and rollback (the owner's)

The agent never deploys and never holds a management token.

1. Development: `npx --yes supabase@2.121.0 functions deploy process-entry --project-ref <dev-project-ref> --use-api`. Then run the four probes with no sign-in: 401 with no token, 401 with a made-up one, 405 for a GET, and 204 for the preflight. Then run the phone walk-through B0 to B3.
2. Production, only after B1 to B3 pass: the same command with `<prod-project-ref>`, and the same four probes. Then B4 and B5. No secret, migration or app build is involved, and the App Store version gets gen-v2.8 at once.
3. Rollback, on either project:
   - make a temporary worktree of the last commit whose `prompt.ts` is gen-v2.7 (`367d0f3`, until gen-v2.8 is committed) with `git worktree add <a temp folder outside the repo> 367d0f3`;
   - deploy `process-entry` from that folder with the same command;
   - then `git worktree remove` it.

   Nothing else changes back: the app and the database never knew the version.

## Verification

Part A, before the walk-through:

1. Every Edge Function gate of AGENTS.md passes: the `deno check` list, lint, fmt, the main test run (record the new count against step 0's), export-data's run, and `parity.cjs`.
2. `eval/prompt_v2_7_test.ts` passes, and the frozen file was proven byte for byte before the edit (step 0.3).
3. The cross-check of step 2.7: no remark in the saved reflections, and gen-v2.7's time and plain numbers unchanged.
4. The evaluation meets the bar of step 3.5 on both models, or the report says which items miss and the owner decides. The crisis evaluation and `live_check.ts` pass.
5. The listening review: each listener at 9 of 10 or better, with no time-of-day and no typing yes, or closed on the owner's word.

Breakages to prove, each in a scratch copy of `supabase/functions` (never the repo). Run a control first, compare the copy with the repo afterwards, then delete it. Each breakage must be caught by a named test:

1. `PROMPT_VERSION` not bumped.
2. The rule's line dropped.
3. One word of the rule changed.
4. The rule's line placed before the `[unclear]` line.
5. One word changed in another section (the whole-instruction test).
6. One character changed in `eval/prompt_v2_7.ts`.
7. "mistype" removed from `TYPING_WORDS` (the incident test).
8. "fingers" added to `TYPING_WORDS` (the innocent-words test).
9. "spell" added (the "dry spell" test).
10. The title left out of the scope.
11. The headlines, or separately the affirmation texts, left out of the scope.
12. The entry-word exclusion removed (the spelling-test case).
13. The echo exclusion removed.
14. An entry word in the note.
15. The typing check placed before the time check, or after the hook guard (the order test).
16. The typing check left out of `checkTone` (the handler test).
17. `gen28Checks: false` ignored.
18. The salvage changing the reply.
19. A word of a case's `typos` that is not in its text (`cases_test.ts`).
20. `voice-misheard` missing, or given a name.
21. "spelling" written into the fallback's text (the fallback test, through `checkTone`).
22. `timeWords` changed so a time test fails (a time-check test).

## Phone walk-through

Before B0:

- **Restart:** nothing in the app changed. Start the dev server with `npx expo start --dev-client` (no `-c`) only so the agent can read the app, on a port other than 8081 if the owner's own server runs there. The owner has deployed `process-entry` on development (step 6.1).
- **Account:** the owner's own, on the development project, with the AI permission given and a reflection left this week (Pro or trial; a free account uses two of its three).
- **Typing with typos:** the iPhone's keyboard fixes typos as you type. For B1 and B4, either the agent puts the text in through New Entry's own handler (the standing instruction of 2026-11-13), or the owner turns Auto-Correction off first (Settings, General, Keyboard) and back on after.
- **Cost:** two reflections, about $0.02 of Gemini and 3,000 characters of speech, and one more on production in B4.
- **The app** stays open, in front and connected to the dev server while the agent reads. The agent reads numbers only, never the person's words, the devotional or the prayer. It computes the measures on the phone with a copy of step 2's list inside the probe.

B0. Starting state.
- **Do:** open the GraceHush development build on Today, signed in.
- **Expect:** Today shows.
- **Read:** `typeof __r` is a function; the data source is `supabase`; signed in; the AI permission given; the outbox holds nothing.

B1. A thank-you with typos.
- **Do:** tap the pen; the text is exactly `thnak you lord for tday, evrything went wel at wrok and i feel so gratful` (typed by the agent through the handler, or by the owner with Auto-Correction off). Tap Submit and stay on Reflection until it fills in.
- **Expect:** within about 30 seconds the reflection appears and answers the thanks, with nothing about spelling or typing.
- **Read:**
  - the entry is `ready` and not heavy;
  - typing words 0 in the title, the line, the devotional, the prayer, the headlines and the texts;
  - none of the six misspelled words appears anywhere in the reflection;
  - prompt 40's B1 measures still hold: grade 6.5 or under, no sentence over 25 words, no list word, no time word.

B2. Listen.
- **Do:** tap play on the mini player and listen to everything: the devotional, the reading and the prayer.
- **Expect:** a caring friend answering the thanks in everyday words, with nothing about typing, spelling or how the words were written.
- **Read:** the player reached the end (agent); the owner's answer, yes or no, and for a no, the sentence.

B3. A spoken entry.
- **Do:** tap the mic, speak for 20 to 40 seconds about something on your mind, quickly and naturally, the way you would to a friend, then Finish. Listen as in B2.
- **Expect:** nothing about how it was said, or about a word the recording may have heard wrong.
- **Read:** as B1 (typing words 0; the gen-v2.7 measures), and the owner's answer.

B4. Production.
- **Do:** after the owner deploys on production, make one reflection with a few typos on the App Store version of GraceHush (Auto-Correction off), and listen to it.
- **Expect:** as B1 and B2.
- **Read:**
  - the owner's answer;
  - the owner reads the newest request's log line in the production project's Supabase dashboard (Edge Functions, `process-entry`, Logs). It shows `"promptVersion":"gen-v2.8"`. The owner reads it because the agent cannot reach production or a store build.

B5. The lead.
- **Do:** the lead makes one reflection the way he did for the screenshot (typed quickly, typos and all) and listens.
- **Expect:** no remark on typing, and it sounds like a real person.
- **Read:** the lead's answer, through the owner.

Not verified on the phone, with where each is covered:

- A heavy moment: `live_check.ts`'s three made-up heavy cases and the hard checks. Do not ask the owner to write one.
- A word the recorder really mishears: it cannot be made on purpose. `voice-misheard` covers it in the evaluation.
- The retry that production sends to `gemini-3.1-flash-lite`: the evaluation runs each model alone.
- Android: no build, but the change is on the server, so both platforms get the same words.

## AGENTS.md updates

The core `AGENTS.md` does not change: no standing instruction, non-negotiable, stack line or index row changes. Check that `prompts/AGENTS.md` is still identical to it. Rules go in `docs/rules/`, and history in `docs/build-log.md`.

1. In `docs/rules/pastoral-tone.md`, Pastoral Tone Rules:
   - A new bullet after "Any hour of the day": "**Never a word about how the words arrived (gen-v2.8, the project lead's screenshot of 2026-12-15).**" It states Decisions 1 to 5 in a few lines:
     - the rule's line in "Input", after `[unclear]`, which is still never guessed;
     - a slip is never repeated;
     - `typingRemarkProblem` with `TYPING_WORDS` and `TYPING_PHRASES`: its scope (the title too), the entry's words and the echo set aside, one retry, `salvaged:typing_remark`;
     - the list holds only words that name a fault, never "type", "spell", "letters", "keys", "fingers", "slip" or "heard";
     - the person's own mention of their typos is set aside like any of their words.
   - "Hard checks and style measures": add the typing check, run after the time check and before the hook guard, and `typingWords` to the measures.
   - "A retry is told what to fix": the typing note names only the list's words or the phrase the model wrote.
   - "Versions": gen-v2.8 froze gen-v2.7 whole in `eval/prompt_v2_7.ts`, with its SHA-256 test.
   - "The evaluation": 40 cases (the three of gen-v2.8, with `typos`); with `--compare gen-v2.7`, the bar of this prompt's step 3.5; the listening review's third question.
2. In `docs/rules/backend.md`, Edge Function Rules, the log bullet: add `salvaged:typing_remark` to the list of 200 reasons.
3. In `docs/architecture-tree.md`, name `eval/prompt_v2_7.ts`, its test and `typing_test.ts` in the `process-entry` line.
4. In `docs/build-log.md`, append the gen-v2.8 entry:
   - what was built;
   - the cross-check and the first red run;
   - the gates before and after;
   - each round's numbers on both models, with any wording change;
   - the bar and its misses, and what part C showed about gen-v2.7 on the three new cases;
   - the crisis and live checks, the listening results and the spend;
   - the breakages, what was not verified, and the hand-offs.

   Then, after the walk-through, add its B0 to B5 lines.
