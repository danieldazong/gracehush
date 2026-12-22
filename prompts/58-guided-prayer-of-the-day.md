# 58 · The guided prayer of the day (release 1.8)

Read AGENTS.md first and follow it strictly.

The eighth of the nine prompts from the Bible.com comparison, in the Bible tab under the verse of the day (the frame, item 4, in prompt 51). Bible.com offers a daily "Guided Prayer": a few minutes of prompts and silence around a verse. GraceHush is an audio prayer journal, so this should be its best moment of the day:
- three quiet minutes built around the verse of the day;
- written once with care and read by people before anyone hears it;
- spoken in a warm voice over the person's chosen ambient sound, with real silence to pray in;
- ending with an invitation to speak their own prayer into the journal.

Status: draft, written 2026-12-21 on the owner's instruction (prompt 51). It has not been reviewed; the owner asks for the review pass before "Implement it". It needs prompt 51. After that it waits on:
- the readers' review of the prayers (step 1);
- the owner's decision on the voices (Decision 4);
- the deploys;
- the copy and the privacy policy's words.

Built behind a new server switch, `GUIDED_PRAYER_ENABLED`, off in production until the readers' yes.

## Changed by the lead's decision of 2026-12-21 (applied in the review pass)

Prompt 43b holds four translations in GraceHush's own storage. In this prompt: the `{verse}` marker is filled with the verse in the person's translation, so a prayer's audio is made per translation (at most 370 × 4 files in the Google voice, each on first request); the evaluation's typed-Scripture check runs against all four texts; the prayer's words themselves do not change with the translation.

## What is there today

| What | Where |
| --- | --- |
| The verse of the day: a calendar of 370 references, the text always the server's, heard in the devotional's voice, a card under the plan hero (prompt 51) | `_shared/bible/verseOfDay.ts`, `src/constants/verseOfDay.ts`, `VerseOfDayCard.tsx`, `read-bible-audio` |
| Speech made once on the server and shared, in parts that grow so listening starts within seconds; the private `bible-audio` bucket; signed links | `read-bible-audio`, `_shared/bible/audioScript.ts` (`FIRST_PART_CHARS`, `PART_GROWTH`), `_shared/tts/` (Chirp 3 HD, `markup` with pause tags) |
| The reading player: a queue of parts, the lock screen, the next part fetched before the one playing ends, a retry | `services/readingPlayer.ts`, `services/lockScreen.ts` |
| The ambient bed under a devotional (Gentle Piano and others, the person's choice) | `services/ambientPlayer.ts`, Audio Rules |
| Scholar's eight voices (Hannah by default), spoken by ElevenLabs for Listen on an answer | `constants/scholarVoices.ts`, `scholar-speak`, `_shared/voice/elevenlabs.ts` |
| The pastoral tone and its evaluations: plain speech a nine-year-old understands, any hour of the day, no toxic positivity, no promise of an outcome, the model never types a verse | `docs/rules/pastoral-tone.md`, the evaluation harnesses of gen-v2.7 and gen-v2.8 |
| New Entry in speak mode | `NewEntry { mode: "speak" }` |

## Goal

Under the verse of the day, a person taps "Pray with today’s verse" and is led for about three minutes:
- a calm opening;
- the verse read aloud;
- three short invitations to pray, each followed by silence;
- a closing prayer.

The ambient sound plays beneath it, it keeps playing on the lock screen, and it ends with "Speak your prayer", which opens New Entry.

## Decisions

1. **Written once, read by people, never made at run time.** One guided prayer for each of the calendar's 370 verses, held in a file like the reading plans: the private `reading-plans` bucket, served by the same loader, out of the public repo. No model is called when someone listens. The prayers are:
   - drafted in one batch by the implementing agent with a prompt written to the pastoral tone rules;
   - judged by an evaluation (step 1);
   - reviewed by the readers before the switch goes on.
2. **The shape of each prayer** (about 380 words, about three minutes with the silences), in parts:
   - opening (one or two sentences);
   - `{verse}` (a marker: the server inserts the verse's BSB text there, so no word of Scripture is ever typed);
   - three invitations, each one or two sentences, each followed by a silence of 12 seconds;
   - closing prayer (four to six sentences, in five moves like the devotional's closing prayer, gen-v2.6);
   - "Amen."

   The rules:
   - plain speech (gen-v2.7);
   - fits any hour;
   - no promise of an outcome, no "God will", no guilt;
   - nothing about death, harm or danger, since the prayer is heard by everyone, including people in a heavy moment;
   - addressed to God in the closing only.
3. **The evaluation gate first.** Before the readers see them, the batch is judged by the evaluation harness's checks: plain speech, any hour, no outcome promised, no typed Scripture, no heavy subject, length, the five moves. It also gets a listening review of 20 prayers made into audio, as for the devotionals. A prayer that fails is written again; the build log records the pass rates.
4. **The voice** (the owner's decision).
   - **Recommended for 1.8:** the devotional's Google voice for everyone, the same as the readings and the verse of the day. Each prayer is made once a day, on its first request, in growing parts like a reading. It costs about one prayer's characters a day (about 2,700) at Chirp 3 HD's price: cents a day.
   - **The alternative:** the person's chosen Scholar voice, through ElevenLabs. Each of the eight voices is made once a day on first request and shared, at ElevenLabs' price per character: up to eight times a day, a few dollars a day.

   The review measures both costs exactly; the owner chooses. Either way nothing about the person goes to the voice service: the text is the same for everyone.
5. **Silence is real.** A silence is a part of its own (a short silent WAV made once and kept), not a pause tag stretched past what the voice allows. The player shows "Take a moment" with a soft countdown ring, and Skip moves to the next part.
6. **Playing.**
   - The reading player plays the prayer's queue: its parts and silences, the lock screen ("Guided prayer · {date}"), the 15-second skips, and the next part fetched ahead.
   - It plays over the person's ambient sound at the bed's level, as under a devotional; the bed starts with the prayer and stops with it.
   - Starting it quiets every other voice; anything else that speaks stops it.
   - It is heard to its end or stopped; nothing is ticked or counted.
7. **Where.**
   - A row under the verse of the day card: "Pray with today’s verse" and "3 min", with a 44 plum play disc.
   - It opens `GuidedPrayer`, a pushed screen in the reading day's player look: the verse of the day at the top, the part being spoken shown as text ("Follow along", the prayer's own words with the verse in `text-scripture`), the controls, and at the end "Speak your prayer" (New Entry, speak mode, `returnTo: "back"`) and "Done".
8. **Offline.** Parts heard once are kept for the day (`Paths.cache/prayer/`, only today's). Offline with nothing kept: "Connect to the internet to pray with today’s verse.".
9. **No event about who prays.** `guided_prayer_started {}` and `guided_prayer_finished {}`, with no date or verse.
10. **Free on every plan.**

## Out of scope

- Guided prayers for a reading plan's day or on a topic, the person's own voice, prayers written per person, a model at run time.
- Group or friend prayer sessions (prompt 56 is how friends pray for each other).

## What you do yourself (step by step)

**Before the implementation:** choose the voice (Decision 4). "Google" is the recommendation.

**A. After the implementation (about 15 minutes).**
1. The readers review the 370 prayers in a review pack: a Claude Doc, each prayer with its verse's reference and an Approve / Change / Question choice.
2. `node $HOME/Downloads/GraceHush-tools/owner-deploy-58.cjs`: uploads the prayers' file to the bucket, deploys `read-bible-audio`, sets `GUIDED_PRAYER_ENABLED=true` on development and sends the probes. Reply with "ALL STEPS OK".
3. Keep GraceHush open on the iPhone, in front and connected.

**B. Production (on the owner's word):** the file, the deploy, the switch only after the readers' yes, and the build only on the owner's own words.

## Steps

### 0. Baseline

Run Part A first (Deno for `read-bible-audio`, `_shared/bible`, `_shared/tts`; the Node suites `listen`, `playback`, `ambient`, `verse-of-day`, `analytics`) and write the counts down.

### 1. The prayers

- **The drafting prompt** (in the scratchpad, never committed: it is a tool). It sends the verse's reference and its BSB text, read from `complete.simple.json`, to the model, with the shape and the rules of Decision 2. The model may quote no verse, so the text it returns is checked for any run of eight words from the BSB.
- **`_shared/bible/prayerScript.ts`:**
  - the file's shape (`{ version, prayers: [{ book, chapter, first, last, opening, invitations: [3], closing }] }`);
  - its checks: one prayer per calendar verse, lengths, no Scripture, no forbidden words from the evaluation's list;
  - the script builder (the parts, the silences, the verse inserted from the Bible).
- **The evaluation** (`supabase/tests/guided-prayer/eval.cjs`, on the model of the gen-v2.7 harness): the checks of Decision 3 over all 370, with pass rates. It gates the readers' pack.

### 2. The server

- **`read-bible-audio`** gains `{ guidedPrayer: { book, chapter, first, last, part } }`: only a calendar verse's prayer, only while `GUIDED_PRAYER_ENABLED` is on (`AUDIO_OFF` otherwise). Each part is made once and kept in `bible-audio` (`google/prayer/{version}/{verse}/{part}-{key}.wav`), and a silence part answers the kept silent file.
- **Deno tests:**
  - the parts in order;
  - the verse inserted from the Bible;
  - a non-calendar verse gives `NOT_FOUND`;
  - the switch;
  - made once, then found;
  - the log holds no verse.

### 3. The app

- **`services/readingPlayer.ts`** gains a prayer session (its queue, its lock screen words), or a small `prayerPlayer.ts` that uses the same parts; the review picks the smaller change.
- **The ambient bed** under it.
- **`screens/bible/GuidedPrayerScreen.tsx`** (`GuidedPrayer: undefined` in the Navigation Map) and the row under `VerseOfDayCard`.
- **The two events** in `analyticsPolicy.ts`.

### 4. Tests

`supabase/tests/guided-prayer/app.cjs` covers:
- the row with the switch on and off;
- the queue with silences;
- the bed's start and stop;
- quieting the others;
- "Speak your prayer" opening New Entry in speak mode;
- today's parts kept and yesterday's gone;
- the events with no date.

Breakages, each caught:
- the model's text quoting Scripture past the check;
- a prayer for a non-calendar verse;
- a silence made as a pause tag;
- the bed left playing after the prayer;
- an event with the date.

### 5. Copy (for the owner's approval)

`copy.bible.prayer`:
- `row` "Pray with today’s verse", `minutes` "3 min"
- `title` "Guided prayer"
- `follow` "Follow along"
- `moment` "Take a moment"
- `speak` "Speak your prayer", `done` "Done"
- `offline` "Connect to the internet to pray with today’s verse."
- `lockScreen(date)` "Guided prayer · December 21"

### 6. The privacy policy and the site

The guided prayer is the same for everyone. The prayers are written by GraceHush and reviewed by people. The audio is made by the voice service from that text alone. The two events. Rebuild the site.

## Verification

- Part A in full: the evaluation with its pass rates written to the build log, the breakages and the bundle export.
- On development: a prayer heard to its end with its silences, on the lock screen and over the bed.

## Phone walk-through

Before B0:
- `npx expo start -c --dev-client` and a force-quit.
- The owner's account.
- It costs one prayer's speech (about 2,700 characters) once.
- GraceHush stays open and in front, except where a check says otherwise.

- **B0.** **Do:** open the Bible tab. **Expect:** the row under the verse of the day; the switch on. **Read:** the probe of the switch and the rendered row.
- **B1.** **Do:** tap the row's play disc. **Expect:** the prayer starts within a few seconds over the ambient sound; `GuidedPrayer` shows the part being spoken. **Read:** the player's state with times, and one word from the owner (heard or not).
- **B2.** **Do:** wait for the first silence. **Expect:** "Take a moment" with the ring, about 12 seconds of quiet, then the next invitation. **Read:** the part's kind and the times.
- **B3.** **Do:** lock the phone, wait 20 seconds, unlock. **Expect:** it kept playing; the lock screen showed "Guided prayer". **Read:** the player's timeline (read after unlocking), and a screenshot of the lock screen.
- **B4.** **Do:** let it finish, then tap "Speak your prayer". **Expect:** New Entry in speak mode. Cancel. **Read:** the route and its params.

Not verified on this phone: another voice (Decision 4's alternative), only if the owner chose it.

## AGENTS.md updates

- `docs/rules/pastoral-tone.md`: the guided prayers' rules and their evaluation.
- `docs/rules/audio.md`: the prayer's queue, silences as parts, the bed beneath.
- `docs/rules/backend.md`: `read-bible-audio`'s third request and `GUIDED_PRAYER_ENABLED`.
- `docs/rules/screens.md`, 12: the row and `GuidedPrayer`.
- `docs/rules/privacy-and-analytics.md`: the two events.
- `docs/architecture-tree.md`. The history goes to `docs/build-log.md`.
