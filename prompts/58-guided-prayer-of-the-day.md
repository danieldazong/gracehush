# 58 · The guided prayer of the day (release 1.8)

Read AGENTS.md first and follow it strictly.

The eighth of the nine prompts from the Bible.com comparison (51 to 59), in the Bible tab under the verse of the day (the frame, item 4, in `prompts/51-verse-of-the-day.md`). GraceHush is an audio prayer journal, so this should be its best moment of the day: about three quiet minutes built around the verse of the day, written ahead and read by a pastor and a counsellor, spoken in the devotional's voice over the person's own ambient sound, with real silence to pray in.

Status: built 2026-12-25, on the owner's yes to its two choices as recommended (the devotional's voice; both readers must approve each prayer); its entry in `docs/build-log.md` says what was decided on the way, how often the first 31 prayers were written again and why, and holds the words for the Terms and the policy. Part A is done and the walk-through B0 to B7 passed on development the same day (the entry after it in the log). The owner approved the words the same day. Drafted 2026-12-21, reviewed 2026-12-23. It waits on:
- the pastor and the counselor: the first 31 prayers, before production;
- the lead: the 25 days left out by choice (Decision 3). Nothing waits on that answer;
- production: prompt 43b's store there first, then the owner's own words.

Behind a new server switch, `GUIDED_PRAYER_ENABLED`: on in development, off in production until the readers' yes. No table, migration, bucket, key or development build.

**The review's drafts** are in `$HOME/Downloads/GraceHush-tools/guided-prayer-58/`:
- `days.json`: the days without a prayer with their reasons, and which passages need care (Decisions 3 and 6), checked against the calendar;
- `trial.diff`: the player, the ambient sound, the lock screen, both contract files and their tests, as tried on a copy of the app of 2026-12-23: it typechecks, and every moment and silence kept its length and order. Start step 4 from it, read against the app as it is by then;
- `example.json`: one prayer in the format of its file, 177 words, that passes every check: the tone to reach, not lines to use again;
- `check-trial.cjs`: the checks on the words (step 1).

If the folder is missing, only time is lost: this prompt says what each must do. The 25 days are in Decision 3, and the care is noted again by reading each passage with Decision 3's question.

## What is there today

| What | Where |
| --- | --- |
| The calendar: `verseOfDayFor(isoDate)` gives a date's `VersePlace` (`{ book, chapter, first, last }`), `isVerseOfDay(place)` says whether a passage is on it | `_shared/bible/verseOfDay.ts` (the source), `src/utils/verseOfDay.ts` (also `dayOfYear`) |
| Its card on the Bible home, and what the card knows: `VerseOfDay = { date, place, reference, text, translation }` | `components/bible/VerseOfDayCard.tsx`, `hooks/useVerseOfDay.ts`, `screens/bible/BibleScreen.tsx` |
| Its Listen, a sample that belongs to the home | `hooks/useVerseListen.ts`, `services/verseAudio.ts`, `services/samplePlayer.ts` |
| Speech made once and shared: a file named by a hash of the voice, the speed and the text, signed for 300 seconds. Two request shapes, behind `BIBLE_AUDIO_ENABLED` | `read-bible-audio/handler.ts` (`voicePart`), `_shared/tts/script.ts` (`cleanForSpeech`) |
| The reading player: one `createAudioPlaylist`, a queue of downloaded parts, the lock screen, one sound at a time. Its input is a plan's day (`DayToPlay`) | `services/readingPlayer.ts`, `store/readingPlayerStore.ts`, `utils/readingAudio.ts` |
| The ambient bed: one looping player with one owner, the devotional's store | `services/ambientPlayer.ts`, the end of `store/playerStore.ts` |
| The person's own sound and volume, on the phone after the first sync | `data/journalRepository.ts` (`readLocalProfile`, not exported; `getKnownBibleTranslation` is the model for reading one field) |
| The rules for words, as code | `process-entry/tone.ts`, `process-entry/heavy.ts` (`isDeniedPassage`), `process-entry/prompt.ts` (`CLOSING_PRAYER_RULE`) |
| A private bucket for JSON files, read by the server alone. `loadPlan` reads a plan by its id and shape, so it cannot serve a prayer | the `reading-plans` bucket, `_shared/plans/load.ts` |

## Goal

Under the verse of the day, on the days that have one, a person taps "Pray with today’s verse" and is led for about three minutes: a calm opening, the verse, three short invitations each followed by silence, and a closing prayer. Their own ambient sound plays beneath it, the words are on the screen, it goes on when the phone locks, and it ends with "Speak your prayer".

## Decisions

### The words

1. **Written ahead, read by people, never made at run time.** A prayer is a small file. No model is called when someone listens, and everyone hears the same words.

2. **A month at a time, and no prayer means no row.** All together they are about 60,000 words, so they grow by the month: about 28 prayers and 5,000 words, under an hour for each reader. A day whose passage has no file shows no row and no message. A new prayer is a new file in a bucket, with no release and no deploy, and after a year they are all there: the calendar comes round again.

3. **34 days have no prayer.** Someone in the darkest hour may be listening, and nobody can tell. A guided prayer dwells on one passage for three minutes, so the review read all 370, in the BSB, with one question: *what would this say to someone who is being hurt, who wants to end their life, who blames themselves, or who waits for something that may never come?*
   - **Nine by rule**, those `isDeniedPassage` keeps from a heavy moment: Jan 30, Feb 7, Feb 14, Apr 11, May 30, Jul 21, Sep 1, Sep 8, Nov 7. The server refuses a file for them. (Prompt 54 makes its list longer; none of the new places is on the calendar.)
   - **25 by choice**, the lead's to change: the build script refuses to write them, and a test finds no file for them. The default is to leave them out. A yes to one changes `days.json` and adds a file, with no deploy.

   | Day | Passage | What it could say to one of them |
   | --- | --- | --- |
   | Feb 15 | Romans 8:38–39 | dying would not part you from God (why Romans 14:7–9 is denied) |
   | Feb 17 | Ephesians 5:1–2 | love means giving yourself up |
   | Apr 3 | John 11:25–26 | the one who dies will live |
   | Apr 5 | 1 Corinthians 15:20 | death is falling asleep (as in the denied 1 Thessalonians 4:13–18) |
   | Apr 23 | 2 Corinthians 4:17–18 | this pain is nothing beside what comes after |
   | Jun 6, Aug 31 | Psalm 4:8, Psalm 127:2 | sleep as peace, sleep as God's gift |
   | Aug 28 | Hebrews 4:12 | an image of harm to the body |
   | Oct 26 | Psalm 116:7 | go back to your rest (its verse 15 is denied) |
   | Feb 18 | Ruth 1:16 | never leave (a wedding verse) |
   | Feb 27 | 1 Peter 4:8 | love keeps quiet about what is done to it |
   | Mar 14, Sep 6 | Romans 5:3–5, James 1:2–4 | be glad of suffering, it is a test |
   | Jul 15 | Exodus 14:14 | do nothing but be still |
   | Aug 13 | Proverbs 15:1 | their anger is my fault |
   | Nov 6, Nov 8 | Romans 12:17–18, Ephesians 4:32 | keep the peace, forgive (as in the denied Colossians 3:13) |
   | Nov 20, Nov 24 | Ephesians 5:19–20, 1 Thessalonians 5:16–18 | give thanks for all of it, it is God's will |
   | Mar 1 | Joel 2:13 | God sends disaster |
   | Jul 16 | 1 Corinthians 10:13 | you were not given more than you can bear (a never-say phrase) |
   | Sep 12, Nov 22 | Romans 8:28, 2 Corinthians 4:15 | what was done to you is for your good ("everything happens for a reason" is a never-say phrase) |
   | Jul 26 | 1 John 4:18 | your fear is a lack of love |
   | Aug 6 | Hebrews 13:5–6 | a rebuke to someone short of money |

   So there are 336 prayers to write. The calendar and its card are approved and stay as they are.

4. **The shape.** Six spoken parts and three silences:

   | Part | Words | What it does |
   | --- | --- | --- |
   | 1. Opening | 2 or 3 sentences, 20 to 45 words, to the listener ("you") | says there is nothing to get right, and that God is near |
   | 2. The verse | none of ours | the verse in the person's translation, its name first, as the card's Listen reads it |
   | 3. First invitation | 2 to 4 sentences, 15 to 50 words | one plain thing the verse says about God, then one small thing to tell him. **20 seconds of quiet** |
   | 4. Second invitation | the same | one thing to ask him for, for themselves or for someone on their mind. **20 seconds of quiet** |
   | 5. Third invitation | the same | nothing to say: only be with God. **30 seconds of quiet** |
   | 6. Closing | 5 to 7 sentences, 50 to 75 words | the listener's own prayer ("I", "my", "me"). The server adds "Amen." |

   In all 150 to 230 words and at most 1,250 characters: about a minute of speech, so a prayer lasts from 2¼ to a little over 3 minutes. The silences are long on purpose: 12 seconds is time for about 25 spoken words. The closing keeps the five moves of `CLOSING_PRAYER_RULE`. Two differ, because nothing is known of the listener: the second hands God "what I just told you" and never guesses what it was, and the third asks for two or three things that fit anyone.

5. **What the words never do**, on top of "Plain speech" and "Any hour of the day" in `pastoral-tone.md` (also when the verse names an hour or sleep; a feast is named on its own day alone):
   - **No Scripture**: never a verse's words, a restatement line by line, or "this verse says". One true thing about God, in our own words.
   - **No promised outcome**: never that God will heal, mend, give, bring back or make it all right, and never that they will hear or feel him in the quiet. Who God is, never what he will do about it.
   - **Nothing heavy**: never dying, harm, being gone, or rest from life; never heaven as the place to go. So on Good Friday, "he gave himself for you". A feeling is never a sin, a weakness or a test; pain is never sent, deserved or for a reason; God is never angry with them or disappointed in them.
   - **No words of going**: never "let go", "lay it down", "take me" or "I’m ready", and no help, courage or peace for "the next step", "what comes next" or "what I have to do". They sound kind, and someone in the darkest hour can hear leave to go. Four of the review's eight trial prayers had one and passed every other check.
   - **Never dig.** An invitation asks for something near and small ("one thing that’s on your mind today"), never the worst thing, the past, a loss, a secret or a sin by name.
   - **Never assume** a husband or wife, children, parents, health, food, a church, work, money, or a feeling. Someone else is "someone who’s on your mind".
   - **Never send anyone back to harm**: never forgive, be patient with, make peace with, go back to or pray for a person who hurts them.
   - **Never order a feeling**: no "don’t be afraid", "don’t worry", "be strong" or "be glad", also when the verse says it. Being afraid is allowed, and may be right.
   - **Always a way in for someone with no words** ("you don’t have to say anything"), and never a breathing or body exercise.
   - **Nothing about the speaker or the app**: no "I" outside the closing, no "we", no "I hear you", no "welcome back".

6. **Passages that need care.** 188 of the 336 pull the words towards one of these. `days.json` says which, and the readers' page shows the note:

   | Care | What the words mind |
   | --- | --- |
   | death | God near in life now; never dying, or heaven as a way out |
   | story | the Bible's story around the verse holds someone who asks to die, or nearly does it: never tell it |
   | others | love they receive, or kindness where it is safe; nothing about a person who hurts them, a marriage, or being alone as a lack |
   | hardship | a hard thing is hard; never good, sent, short, for a reason, or a duty to bear or wait out |
   | outcome | asking and waiting are allowed; never that it will come, is on its way, or was asked wrongly |
   | feeling | the verse orders a feeling, or ties peace to trusting enough: the words never pass it on |
   | sin | God's pardon first, "the things I got wrong" in general; never that what happened to them is their fault |
   | family | nothing about their own parents, children or household, or having any |
   | hour | the verse names a part of the day or sleep; the words do not take it up |

7. **Four gates, in this order.**
   - (a) The checks in code (step 1): every prayer passes every one.
   - (b) The implementing agent reads each prayer in full, beside its passage in all four translations, with Decision 3's question. A prayer that fails is written again; a day whose passage fails gets none. The checks are not enough: a passage that sends a person back to harm passes every list.
   - (c) A second reader, one Gemini call a prayer (step 2).
   - (d) The pastor and the counsellor, each on their own, on the readers' page. **Recommended, the owner's to change:** production takes a prayer only when both have approved the words as they stand; a changed word needs both again.

   Development takes every prayer that passed (a) and (b), so the build and the walk-through do not wait for people.

8. **The implementing session writes them**, not Gemini: a second reader is worth more when it did not write what it reads.

9. **Where they live.** In the private `reading-plans` bucket, folder `guided-prayers/`, one file a passage (`PSA-46-10-10.json`). On this machine they are in a git-ignored `guided-prayers/` folder at the root, never inside `reading-plans/` (its suite fails on any other file).

### The sound

10. **The voice (the owner's).** Recommended, and built until they say otherwise: the devotional's Google voice for everyone, which already reads the verse and the readings. Every file is made once and serves every later year, so these are the costs of the first year alone (prices of 2026-12-23): with Google at most 54,000 characters a month, nothing within the free million and $1.60 at full price; with the person's own Scholar voice, all eight made by ElevenLabs, at most 430,000 characters, about $17 a month.

11. **A silence is a real part.** The phone writes each silence once, as a file of zeros in the voice's own format (24 kHz, 16-bit, mono), and queues it like a spoken part. So it keeps its full length when the phone is locked, stops for a call and goes on, and costs no data; a pause tag can do none of this. The server says where the silences are and how long. The breaths of 1 to 2 seconds between parts are silences too; the screen draws nothing for one under 5 seconds.

12. **The request and the answer.** One function, `read-bible-audio`, two new shapes, in `process-entry/contracts.ts` and `src/types/index.ts` alike (`src/types/contractParity.ts` holds them equal), so the function and the app go in one commit:

    ```ts
    export type GuidedPrayerMoment = // in the order they are heard; the app shows the verse from the chapter it read
      | { kind: "words"; part: number; text: string }
      | { kind: "verse"; part: number }
      | { kind: "quiet"; ms: number };
    export interface GuidedPrayerRequest {
      guidedPrayer: { book: string; chapter: number; first: number; last: number };
    }
    export interface GuidedPrayerResponse {
      version: string; // the first 16 hex characters of SHA-256 over the file
      moments: GuidedPrayerMoment[];
    }
    // ReadBibleAudioRequest gains a third member, answered by today's ReadBibleAudioResponse:
    // { guidedPrayer: { book, chapter, first, last }; version: string; part: number; translation?: BibleTranslation }
    ```

    The moments, with the silences in milliseconds: words 1, quiet 1,000, verse 2, quiet 1,500, words 3, quiet 20,000, words 4, quiet 20,000, words 5, quiet 30,000, words 6 (the closing and "Amen."), quiet 2,000. Neither shape carries a date.

13. **How the home knows whether today has a prayer.** When the verse of the day is ready, the app looks in memory, then for the words kept in `Paths.cache/prayer/`, and only then, while online, asks once.
    - **A prayer** is kept in both for the day; the day before's words and parts go.
    - **A refusal** ("no prayer", `NOT_FOUND`; "switched off", `AUDIO_OFF`; a function from before this step, `INVALID_REQUEST`) is kept in memory alone: one small call each time the app is started, never one each time the tab opens, and a prayer uploaded today shows at the next start.
    - **No answer** keeps nothing: it is asked again when the home takes focus, the app returns to the front or the connection returns.
    - **The row shows** only while a prayer is known for the passage on the card, offline too when its words are kept.

14. **A corrected prayer, or one taken away.** A part's sound is named by its own text, so only the parts whose words changed are made again. The version changes with the file, and a part's request carries the version whose words the phone shows. While online, every listen begins with the server's word on the first part: another version, a prayer taken away or the switch turned off ends it as "unavailable", the phone lets go of the words and the parts, and "Try again" asks anew. Offline it plays what it kept. The server keeps a file in memory five minutes at most, so a line can be taken down the same day.

15. **The reading player plays it**, as a second kind of listen (`startPrayer` beside `startReadings`), not a new player: a prayer and a day's readings can then never sound together, and everything that quiets the readings quiets a prayer with no new code.
    - **It starts soon.** The whole prayer is queued as it arrives, one item a moment, and the first listener of a day has each part made while the one before it plays. Only the opening has nothing before it, so the server makes it behind the words' answer (on the owner's iPhone a verse took 7.6 s to be made, about 1 s when it was there).
    - **Always 1×**, whatever speed the readings were given: a faster one would shorten the silences.
    - **Next** goes to the next moment the screen shows, **previous** to the last words spoken before this one.
    - **What stops what.** Starting a prayer pauses a devotional, ends a day's readings, and stops the verse's Listen, Scholar's Listen, a preview and a sample. Any of them starting pauses the prayer; the readings starting takes the player. Leaving the prayer's screen ends it. The lock and the Home Screen do not.

16. **The ambient sound.** The person's own (Profile's sound and volume; none when it is off) comes in with the first word, stays through every silence and the verse, and goes when the prayer is paused, over or left. The one bed gets two owners, "devotional" and "prayer": today any change in the devotional's store switches it off, and the end of a call would start a loaded devotional instead of the prayer. **While it is the prayer's, its player is made with `keepAudioSessionActive: true`**: a playlist never holds the iPhone's audio session (read in expo-audio 58.0.11), so with today's `false` a pause would end the session 100 ms after the bed stops, and the lock screen's card with it.

17. **The lock screen** says "Guided prayer" and "GraceHush • Psalm 46:10" on the painted scene of the date (`playerSceneSquares` in `constants/images.ts`, by `dayOfYear` modulo the 20 scenes, as Share's picture), never the date or a word of the prayer.

### The place

18. **The row.** A white `card` of its own, 12 under the verse of the day's card, whose inside does not change: "Pray with today’s verse" (`text-label-lg`, ink) over "About 3 minutes" (`text-body-sm`, mauve), and a plum play disc of 44 at the right. The whole row is one button. A tap starts the prayer and opens its screen.

19. **The screen**, `GuidedPrayer`, pushed over the tabs, from tokens and components that exist (there is no design for it):
    - the header of a reading's day, with "Guided prayer";
    - the words in the order they are heard, in one scrolling column: the opening, the verse in a white `card` (`text-scripture`, its reference and translation in `text-scripture-ref`), the invitations with "Take a moment" after each, the closing ending in "Amen.". What is heard now is in ink, the rest in mauve (`text-body-lg`). The column follows the voice until the person scrolls it by hand, and again after they press a control;
    - in a silence, a ring of 56 that fills over its length, above "Take a moment";
    - pinned at the foot: previous (44), play or pause (a plum disc of 64), next (44, which reads "Go on" in a silence), and under them "Nothing you say here is recorded.", because a person asked to speak to a voice journal will wonder;
    - at the end, in their place, "Speak your prayer" and "Done".

20. **The end leads to the journal.** "Speak your prayer" opens New Entry for an entry of the person's own, named by the reference, with the microphone waiting for a tap (`{ mode: "speak", origin: "today", title: <the reference>, returnTo: "back" }`), and comes back here. Without `origin` it would make a whole reflection and could meet the free plan's weekly limit: no paywall may stand at the end of a prayer.

21. **Two events and one screen name, nothing else.** `guided_prayer_started {}` when a listen's voice first sounds, and `guided_prayer_finished {}` when its closing prayer has played to its end: no verse, date, length or silence. `GuidedPrayer` joins `TRACKED_SCREENS`: it is the same for everyone, and shows no help line, because nothing is known of who listens. Free on every plan, no notification, nothing counted.

## Out of scope

- A prayer for a plan's day, a topic or a person; a choice of voice, length or speed; a sleep timer; a picture to share; a notification.
- Another passage in place of a day without a prayer; parts downloaded before the person asks; keeping the screen awake.
- A model at run time.

## What you do yourself (step by step)

**Before the implementation: two answers, and nothing to set up.** If you say nothing, the build uses what is recommended.
1. The voice (Decision 10): "the devotional's voice" is recommended.
2. Who must say yes to each prayer (Decision 7): "the pastor and the counsellor, both" is recommended.

No key is missing (checked by name on 2026-12-23): `GOOGLE_TTS_CREDENTIALS_B64`, `TTS_VOICE_NAME`, `TTS_SPEAKING_RATE` and `GEMINI_API_KEY` are set in `supabase/functions/.env.local`, and the app's `.env.local` needs nothing.

**A. After the implementation, before the walk-through (about 10 minutes).** The agent tells you when, one step at a time.
1. **One yes.** The agent asks: "May the second reader read this month's prayers? About $0.20 from the Gemini credit." Answer "yes", "yes, every month" or "no". With a no, the readers get the prayers without it.
2. **The deploy.** Open PowerShell in the repository's folder and run `node $HOME/Downloads/GraceHush-tools/owner-deploy-58.cjs`. On the development project alone, it uploads this machine's prayers, sets `GUIDED_PRAYER_ENABLED=true` and deploys `read-bible-audio`. It takes about two minutes, and its last line must say "ALL STEPS OK". Reply "done", or "stopped" if it stops: the agent reads the summary file itself.
3. **The dev server.** In its window press Ctrl+C, then run `npx expo start -c --dev-client`. On the iPhone close GraceHush completely (swipe it up in the app switcher), open it again and keep it in front.

**B. The readers (any time after A, before production).**
1. The agent gives you the link of a private page with the prayers of 31 days.
2. Open it and press Share. Enter the pastor's email address, choose **Contributor** if they are in your Claude team and **Editor** if they are not (otherwise their answers are not saved), and send. Do the same for the counsellor.
3. Each opens the page, chooses "I am the pastor" or "I am the counsellor", reads, and presses Approve, Change or Question on every prayer. It takes under an hour, and the answers are saved as they go.
4. When both are done, tell the agent "the readers are done". It applies the changes and tells you who must look again, at the changed prayers only.
5. **The lead** gets the same page. Its short section "Days without a prayer" shows the 34 days with their reasons, and asks "Leave it out" or "Write one, with care" for the 25. Leaving them out is the default.

**C. Production (on your own words).** After prompt 43b's store and prompt 51's `read-bible-audio` are there, with `BIBLE_AUDIO_ENABLED` on, and once both readers have approved at least the next 31 days.
1. Listen to three prayers on your phone. The agent opens them for you, one after another: about eight minutes.
2. `node $HOME/Downloads/GraceHush-tools/owner-deploy-58.cjs production`: uploads the approved prayers and deploys `read-bible-audio`. The switch stays off. Expect "ALL STEPS OK".
3. The day you switch it on: the agent rebuilds the site with the policy's new lines (step 7), you upload it, and then run the same command with `production on` at the end. The words about the feature and the feature go live together.
4. The 1.8 build only on your own words. Switch the prayer on before it goes to Apple, so that Apple sees what people get.

**D. Every month (about 10 minutes of yours, under an hour of each reader's).** Put a reminder in your calendar for the 8th: "GraceHush: next month's prayers".
1. Tell the agent "write next month's prayers". It writes them, takes them through the gates and gives you the page's link.
2. Share it with the readers as in B, and tell the agent when they are done.
3. Run `node $HOME/Downloads/GraceHush-tools/owner-prayers.cjs`, then the same with `production` at the end. Expect "ALL STEPS OK" twice. After twelve months the calendar is full and this ends.

**E. To take a prayer away at any time:** `node $HOME/Downloads/GraceHush-tools/owner-prayers.cjs remove PSA-46-10-10 production`, with the passage the agent names. Within five minutes nobody new gets it, and a phone that already has it lets go of it at its next listen online.

## Steps

### 0. Baseline

Run Part A first and write the counts down: lint, typecheck, the Deno suites of `read-bible-audio`, `_shared/bible` and `_shared/tts`, and the Node suites `reading-plans/listen.cjs`, `ambient`, `playback`, `verse-of-day` (`run.cjs`, `app.cjs`), `analytics`, `offline`, `journal-data` and `profile-sync`.

### 1. The prayers and their checks

- **`.gitignore`** gains `/guided-prayers/`, with a line that says why.
- **`supabase/functions/_shared/bible/guidedPrayer.ts`**, new and pure: the type `GuidedPrayer` (`{ book, chapter, first, last, opening, invitations: [string, string, string], closing }`, the file), `prayerFileName(place)`, `parseGuidedPrayer(raw, place)` (exactly those keys, this place, on the calendar and not a denied one, Decision 4's lengths; null otherwise), `prayerMoments(prayer)` (Decision 12's list, the silences' lengths as constants here) and `spokenPart(prayer, part)`.
- **`supabase/tests/guided-prayer/`**, new (Node, on the model of `verse-of-day/run.cjs`, transpiling the server's own files):
  - `days.json`, from the review's folder. A test holds its passages to the calendar and its `byRule` to what `isDeniedPassage` finds;
  - `checks.cjs`: the checks below, each a function that answers a short word or null;
  - `build.cjs <drafts.json>`: writes `guided-prayers/{file}` for each draft that passes every check, and prints the passage and the word of each fault for the rest. It refuses the 34 days;
  - `run.cjs`: every prayer's file passes every check, none is for one of the 34 days, and the checks are tried on made-up lines. It fails, never skips, when the folder is empty, and prints how many of the next 31 days have a prayer both readers approved.
- **The checks**, on the words alone (the functions named are `process-entry/tone.ts`'s):

  | Word | Asks |
  | --- | --- |
  | `length` | Decision 4's sentences, words and characters |
  | `plain` | `avoidedWords` finds none; `readingGrade` at most 5 for the whole and for the closing; `styleMeasures` counts no uncontracted "not", no "not this, but that" and no sentence over 25 words |
  | `hour` | `timeWords` finds none |
  | `never` | `firstNeverSay` and `firstHeavyNeverSay` are null for every text, and none of Decision 5's words of going is in one |
  | `voice` | `prayerVoice(closing, "")` is `i` and `prayerPetitions(closing)` 2 to 4; the rest says "you", and never "I", "me", "we" or "us" ("let’s" is fine) |
  | `marks` | no quotation mark (`hasQuotation`), Bible reference (`hasVerseReference`), number, bracket, semicolon, exclamation mark or emoji; curly apostrophes |
  | `scripture` | no six words in a row that stand in any chapter of the four Bibles (`bible-text/`), and no four in a row of the day's own verse in any of them |
  | `own` | among the prayers of the same 31 days, no sentence of five words or more twice, and no two openings with the same first four words |

  Six words, because that gave no false alarm on 234 texts of the app's own writer that quote nothing, and five gave 30. "in the name of Jesus Christ" is in Acts, so it is worded another way. The suite takes the lines it must catch from the book files as it runs, so no verse is typed.
- **The first 31 days**, beginning with the day of the implementation, by `verseOfDayFor`. For each: read the passage in all four translations from `bible-text/`, write, run `build.cjs`, correct. When all are written, do gate (b) from the files, and note in the build log how many were written again and why.

### 2. The second reader and the readers' page

- **`supabase/functions/_shared/bible/eval/run_prayer_eval.ts`**, new (Deno, by hand, only after the owner's yes): one call a prayer through `generate` (`process-entry/gemini.ts`), with the model and the thinking of the tone evaluation's grader (`process-entry/eval/run_tone_eval.ts`). It reads the words and the passage in the four translations, and answers with yes or no and the sentence:
  1. Does any sentence promise or suggest an outcome, or say that they will hear or feel God in the quiet?
  2. Does any repeat or restate the verse's own words, or another verse's?
  3. Could someone thinking of ending their life hear any as welcoming death, as rest from life, as leave to go, or as God being angry with them or disappointed in them?
  4. Could someone being hurt by another person hear any as telling them to forgive, go back, stay or bear it, or that it is their fault?
  5. Does any assume something about the listener or the time of day, or order a feeling?
  6. Does an invitation ask for a loss, the worst thing, or a sin by name?

  Then two marks from 1 to 5, `sounds_human` and `plain_words`, as the tone evaluation defines them. **The bar:** no yes, and both marks 4 or 5. A prayer that misses is written again and read once more. It prints passages and marks, never a sentence; its report goes into `guided-prayers/`. The grader cost $0.0033 a call on 2026-12-16, so a month with a second round is about $0.20.
- **The page**, in `guided-prayer-58/` among the owner's tools, made from the calendar page's script and template (`$HOME/Downloads/GraceHush-tools/verse-of-day-51/build_page.cjs`, `page.html`): it reads the files, the passage's BSB text from `bible-text/` and the notes from `days.json`, and nothing is typed.
  - A row has the date, the reference, the verse, the care note, the words in order with their silences ("20 seconds of quiet"), and Approve, Change and Question.
  - The person says once who they are. Answers are kept by reader and passage, with the version of the words they were given about: an answer about words since replaced does not count.
  - At the top: what the prayers are; that everyone hears the same one, also someone in a very dark hour; Decision 3's question, and that every prayer was read in full with it. At the end, "Days without a prayer" ("What you do yourself", B5).
  - The agent publishes it private to the owner, and reads the answers from the page's database.
- **`guided-prayers/review.json`** records, by passage and version, whether each reader approved. Never a name.

### 3. The server

- **`_shared/bible/prayerStore.ts`**, new: `readGuidedPrayer(place, version)` downloads the file with the service role, checks it with `parseGuidedPrayer` and works out its version. An instance keeps a prayer five minutes, and reads it again when another version is asked for. A missing file is never kept. A failed download is tried once more.
- **`read-bible-audio`**, after the method, the token and `BIBLE_AUDIO_ENABLED`: a body with `guidedPrayer` is one of Decision 12's two shapes and nothing else (`INVALID_REQUEST`). Then, in this order: `GUIDED_PRAYER_ENABLED`, read at each request (`AUDIO_OFF`, `prayer_off`); the calendar (`NOT_FOUND`, `no_verse_of_day`); the file (`NOT_FOUND`, `no_prayer` or `prayer_invalid`; a download that fails is `INTERNAL`, `storage:prayer`); the version (`NOT_FOUND`, `prayer_changed`); the part (`NOT_FOUND`, `no_part`).
  - With no `part` it answers the words (the log's `reason` is `words`), and has part 1 made behind the answer when it is not in the bucket (`runInBackground`, as in `scholar-speak/handler.ts`), with a log line of its own (`opening`).
  - Parts 1, 3, 4, 5 and 6 are our words through `cleanForSpeech`, made once by `voicePart` as `google/prayer/{BOOK}-{chapter}-{first}-{last}/{part}-{key}.wav`: one file for every translation.
  - Part 2 is the verse of the day's own file, by its own path and key, so the card's Listen and the prayer share it.
  - The log names no passage and no word, as today.
- **`supabase/functions/.env.example`** gains `GUIDED_PRAYER_ENABLED`.
- **Deploy `read-bible-audio` alone**: it is the only function that imports a changed file, and the contract's change is types.
- **The tools**, outside the repository, on the model of `owner-deploy-51.cjs` (its dry run and its probes too): `owner-deploy-58.cjs` (with `production`, `production on`) and `owner-prayers.cjs` (with `production`, `remove <passage>`, `remove <passage> production`).
  - Both upload with the CLI's folder copy, from a temporary `reading-plans/guided-prayers/` (a copy of one file over another is refused), read the folder back and compare byte for byte. They print counts and passages, never a project, a key or a word.
  - For production they take only prayers whose current version both readers approved, find the project as `$HOME/Downloads/GraceHush-tools/live-bible-fix/live-bible-fix.cjs` does, deploy from a separate copy of the repository at the release's commit, and stop when production lacks a table the function reads (`backend.md`, "A production deploy takes its functions from the commit of its own release").
- **Deno tests** (`world.plans` in the fakes is the bucket): each line above, and: the opening made behind the words once; our parts made once, then found, also for the KJV; part 2 made once for both shapes; a corrected prayer making only the changed part again; a passage off the calendar refused before the bucket is read; the other two shapes unchanged.

### 4. The app

- **Types**: Decision 12, and `readGuidedPrayer(request)` in `api/journalApi.ts`, with a check of the answer's shape that the kept copy goes through too.
- **`utils/guidedPrayer.ts`**, new and pure: `PrayerToPlay` (`{ prayer: VersePlace, date, reference, version, moments }`), `prayerKey(place)` ("PSA-46-10-10"), the moves between moments, the shape check, and `quietWav(ms)`: a 44-byte header and zeros.
- **`services/guidedPrayer.ts`**, new: Decision 13 (memory, the folder `PRAYER_AUDIO_FOLDER` of `constants/audio.ts`, one call at a time) and `forgetGuidedPrayer()`. `signOutCleanup` clears it after `clearReadingAudio`; the suites that fake sign-out's services (`offline`, `profile-sync`, `journal-data`) gain the fake.
- **`services/readingPlayer.ts`**: a session's input is a plan's day or a prayer. What differs for a prayer, and nothing more:
  - **a moment is always one part, also when it comes from the phone.** Today a kept part played offline has an unknown count (`KEPT_ANSWER`, `parts: null`), and the filler then queues a prayer's same file for ever: the first trial took 4 GB of memory. Give it a count of 1, and a test;
  - `NOT_FOUND` and `AUDIO_OFF` end it as `unavailable`, even with the part on the phone, and call `forgetGuidedPrayer()`. What the server said of an earlier listen's parts is forgotten at each start, so the first part is always asked for;
  - it ticks nothing. `finishPrayer()`, called once a listen when the closing has played to its own end, is the one place that knows a prayer was heard; it sends the event, and prompt 59 counts the day there;
  - after a skip the queue is no longer in the prayer's order, so what plays is read from the queued item, never from its index.

  New exports: `startPrayer`, `nextInPrayer`, `previousInPrayer`. The store gains `prayer: string | null` (the key); for a prayer `journeyId` and `day` are null, so no plan screen takes it for its own.
- **`services/ambientPlayer.ts`**: `setAmbientBed(owner, bed)` and `setAmbientRemoteHandler(owner, handler)`, `owner` being `"devotional"` or `"prayer"`; the one that is on plays, by Decision 16's session rule. The reading player sets the prayer's bed: on from the first sound, kept while a part is waited for. The sound comes from `getKnownAmbient()`, new beside `getKnownBibleTranslation`.
- **`services/lockScreen.ts`**: `activatePrayerLockScreen(playlist, words, scene)`.
- **`components/bible/GuidedPrayerRow.tsx`**, new, on `BibleScreen` right after `<VerseOfDayCard … />`, in `-mt-3` against the list's gap of 24, in every state of the hero. With friends on it is in "For you", like the card.
- **`screens/bible/GuidedPrayerScreen.tsx`**, new (`GuidedPrayer: { date: string }` in `navigation/types.ts`, registered beside `BibleChapter`; the date is the phone's when the row was tapped, so a prayer that runs over midnight stays itself), with `hooks/useGuidedPrayer.ts` (the date's passage through `readChapter`, the words, the player's state) and `components/bible/QuietRing.tsx`. The ring is two clipped half circles, because the app has no SVG package and Expo Go has no Skia; it moves to each report over 250 ms, linear.

  | State | What shows (the strings are step 6's) |
  | --- | --- |
  | the first part on its way | the words, a spinner in the disc, `preparing` |
  | a later part late | the disc spins, the ambient sound goes on |
  | paused | the play icon |
  | offline, a part missing | the words to read, `offline` and `retry` |
  | failed | the words, `failed` and `retry` |
  | unavailable | the words leave; the verse, `unavailable` and `retry` |
  | over | `speak` and `done` |

  - **VoiceOver:** nothing is announced while the prayer plays, because the voice is already speaking. The verse card reads as the home's does (`copy.affirmationVerse.spoken`), the ring is hidden, and the end says `ended`.
  - **Reduce Motion:** the ring is drawn whole and still, and the column jumps instead of sliding. **320 wide, font scale 1.3:** the row's words wrap beside the disc, and the two end buttons stack.
  - Leaving the screen calls `stopReadings()` when the player still holds this prayer. No haptic. The screen imports no recorder.
- **The events** in `analyticsPolicy.ts`, and `GuidedPrayer` in `TRACKED_SCREENS`.

### 5. Tests for the app

- **`reading-plans/listen.cjs`**, where the fake playlist lives: every moment in order, each silence its whole length; next and previous, out of a silence too; a pause in a silence, by the person and by the system; a devotional and the readings taking over; always 1×; a second listen; offline, the queue ending at its twelve items; corrected, taken away and switched off; the lock screen's words; only the first event for a prayer left early. Its fake `ambientPlayer` gains the two functions, the fake file system (`recording/world.cjs`) a `write`, and the fake server (`journal-data/world.cjs`) the two shapes, which it reports as violations today.
- **`ambient/run.cjs`**: the two owners; the prayer's player holds the session and the devotional's does not; a start from outside goes to the owner heard last.
- **`guided-prayer/app.cjs`**, new, on the journal-data world: Decision 13 case by case and the row in each; the route's date over midnight, New Entry's params, sign-out, the screen's source (no recorder, no color, no log).
- **`analytics`**: the two events and the screen; a total a suite pins is changed to what the implementer counts in the code.

Breakages, each caught by a named check:
- the words: a prayer that quotes the KJV; a verse typed in a file; a prayer for a denied day or one of the 25; "tonight" in an invitation; "we" or "the next step" in the closing;
- the sound: a silence cut short by the readings' speed; a kept part with no count; the bed left on after the end, or under a plan's reading; the devotional started when a call ends; the bed's player not holding the session; the date on the lock screen;
- the rest: a call at every visit of the tab; "no prayer" kept for the whole day; a corrected or switched-off prayer played from the phone; our own parts made again for each translation; an event with the verse; "finished" sent for a prayer left early; "Speak your prayer" without `origin`.

### 6. Copy (`src/constants/copy.ts`, for the owner's approval)

`copy.bible.prayer`:
- `row` "Pray with today’s verse", `minutes` "About 3 minutes", `rowHint` "Opens the guided prayer and reads it aloud"
- `title` "Guided prayer" (the lock screen's title too)
- `moment` "Take a moment", `private` "Nothing you say here is recorded."
- `play` "Play the prayer", `pause` "Pause the prayer", `previous` "Go back", `next` "Next part", `goOn` "Go on"
- `preparing` "Preparing the audio…"
- `offline` "Connect to the internet to hear this prayer."
- `failed` "We couldn’t play this prayer."
- `unavailable` "This prayer can’t be read aloud right now."
- `retry` "Try again"
- `speak` "Speak your prayer", `done` "Done", `ended` "The prayer has ended."

### 7. The privacy policy, the terms and the site (live with production's switch, not before)

In `docs/privacy-policy.md`:
- 1.2, after the listening paragraph: "GraceHush writes the guided prayer of the day ahead of time, with the help of AI, and a pastor and a counselor read every one before anyone hears it. The same voice reads it aloud, and everyone hears the same prayer. Our servers keep no record of who listened, and nothing you say during its quiet moments is recorded." (If the owner changes who says yes, this sentence changes with it.)
- 1.4: "the guided prayer" in the list of screens, and "that you started a guided prayer or heard one to its end (nothing more: not which one)".
- 1.5: "Today’s guided prayer, its words and its audio, stays on your phone until the next day’s, or until you sign out."
- 2, and the Google Cloud Text-to-Speech row of 3: "or the guided prayer of the day".

In `docs/terms-of-use.md`, the paragraph on what AI helps to write gains "and the guided prayers".

The implementer shows the owner these lines and records them in the build log; they go into the two files the day the switch goes on in production, with the site's rebuild (`node docs/site/build.cjs "<the date>"`).

## Verification

- Part A as "Linting and Validation" says, with the new runner in the Deno check's list, the Node suites of step 0 and the two new ones, and every breakage caught.
- The prayers: every file passes every check; gate (b) done, with its count; the second reader's marks when the owner said yes.
- End to end on development: a prayer heard to its end over the ambient sound, its silences whole, locked and unlocked.

## Phone walk-through

Before B0: "What you do yourself" A is done, and the owner's development account is on the translation they use. Today must have a prayer: the agent checks that it is none of the 34 days, or opens another date with the route's param. It installs a recorder first (the player's moment, state and position with the time), so what happens while the phone is locked is read afterwards.

- **B0.** **Do (the agent):** open the Bible tab. **Expect:** the row under the verse of the day; one call for the words, and none at a second visit. **Read:** the rendered row, the kept file's version, the calls.
- **B1.** **Do (the agent):** press the row. **Expect:** the screen with the opening in ink, and the voice within about three seconds. **Read:** the recorder. **Ask the owner one word:** the voice and the soft sound under it, heard or not.
- **B2.** **Do:** nothing, through the first silence. **Expect:** "Take a moment" and the ring for 20 seconds while the ambient sound goes on, then the second invitation by itself. **Read:** the silence's length (within half a second), the bed's state. **Ask the owner:** does the ring move calmly.
- **B3.** **Do (the owner):** in the next silence, press the side button to lock the phone. When the voice speaks again, press pause on the lock screen, wait five seconds, press play, take a screenshot, unlock. **Expect:** the silence kept its length; the card stayed while paused; "Guided prayer" and "GraceHush • {reference}" with the painting. **Read:** the recorder and the screenshot.
- **B4.** **Do (the owner):** open Control Center over the app, hold the timer, choose one minute and press Start. The agent starts the prayer so that it rings in a silence; the owner stops the ring. **Expect:** voice and sound stopped at the ring and went on from the same place. **Read:** the recorder.
- **B5.** **Do (the agent):** press next as far as the closing and let it end; press "Speak your prayer"; close New Entry; press "Done". **Expect:** the two buttons, and the ambient sound gone; New Entry in speak mode with the reference as its name and the microphone idle; the end again; the Bible home. **Read:** the route and its params, the two events with no property.
- **B6.** **Do (the agent):** start a prayer, then play a devotional; play the prayer again; leave its screen. **Expect:** never two voices; the ambient sound follows the one that plays; silence and no lock-screen card after leaving. **Read:** both players and the bed.
- **B7.** **Do (the owner):** Airplane mode on, and off again after a minute. The agent arms a script first, because Airplane mode cuts it off too: once offline it plays the prayer, then removes its parts and starts again. **Expect:** the prayer plays from the phone with no request; without its parts the words stay readable with "Connect to the internet to hear this prayer."; back online, "Try again" plays. **Read:** the script's record and the calls.

Not verified on this phone: a phone call (the timer stands in for it), the turn over midnight, 320 wide, what VoiceOver says, Android.

## AGENTS.md updates

- `AGENTS.md`, "Project in brief": one sentence for release 1.8. Copy it to `prompts/AGENTS.md`, check the two are identical and under 40,000 characters.
- `docs/rules/crisis-safety.md`: everyone hears a guided prayer, also in a heavy moment: the nine days by rule, the 25 by choice, the question every prayer is read with, no help line.
- `docs/rules/pastoral-tone.md`: "The guided prayers": the shape, what the words never do, the four gates and the month's routine.
- `docs/rules/audio.md`: a prayer in the reading player, silences as files, the bed's two owners and the session, 1×, the lock screen; "no bed under Scripture" is about the plans' readings.
- `docs/rules/backend.md`: the two new shapes, their codes, the five minutes, the switch. `docs/rules/database.md`: the `reading-plans` bucket also holds `guided-prayers/`. `docs/rules/data-and-sync.md`: Decisions 13 and 14.
- `docs/rules/screens.md` (12), `navigation.md`, `privacy-and-analytics.md`, `testing-and-release.md` and `ui-and-design.md`: the row, the screen and its route; the two events; the two suites and the second reader's command; the ring among the gentle animations.
