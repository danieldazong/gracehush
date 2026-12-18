# 46 · Listen to the day's readings (release 1.4)

Read AGENTS.md first and follow it strictly.

The second of the lead's six reading-plan prompts (the list is at the top of prompt 45). Two of the lead's drafts show it. They are in the `screens/` folder of the lead's Bible-in-a-year material (the agent's memory says where that is on this machine; the drafts never go in the repository):
- `02-bible-tab-todays-reading-and-plans.png`: under "Read today’s Scripture", a second, lighter button with headphones, "Listen instead";
- `07-reader-audio-and-mark-complete.png`: on the reading screen, a player card with a round pause button, the passage's name, a progress bar with the time heard and the length, and a speed pill ("1x"); under "Mark as complete", the line "Listening also counts as completion".

The people GraceHush is made for often pray in the car or on a walk, so listening may be how many of them read.

This step needs one migration (a private bucket), one new Edge Function (`read-bible-audio`), a small change to `read-plan` (its plan loader moves to `_shared`), server settings, and an app build. It needs no new key and no dependency.

Status: draft, written 2026-12-17 on the owner's instruction "Go with all your recommendations and write the prompts", and reviewed the same day against prompt 45 as built (see "What the review changed"). It can be implemented now. After that, it waits on:
- the owner's yes to the migration, the deploys, the settings and the copy (step 7);
- prompt 45's server on development (its migration, its bucket's fifteen files and its three deploys, prompt 45 step 12), for the walk-through: listening reads the plan files;
- the owner's ears on a sample (B2), and the lead's yes, or a strike, to the voice (Decision 2);
- for the recorded narration only (Decision 3): its licence, in writing. Nothing else waits for it.

## What the review changed (2026-12-17)

1. A request names one of a plan's readings (the plan, the day, the position), never a free verse range. With free ranges, "made once" had no ceiling, because every possible range is a new file.
2. Smaller parts that grow (at most 400 characters, then each at most 2.5 times the one before, up to 1,800; never a cut verse), so the next part is ready in time on a first listen. Honest start times: about 2 to 3 seconds for a passage someone has heard before, and about 7 to 9 seconds for the very first listen.
3. The player is an expo-audio playlist, so on a locked iPhone the next part starts by itself. The next reading's first part is fetched early.
4. The speed is the devotional's three rates (0.8×, 1×, 1.2×), not 0.75× to 1.5×.
5. The lock screen has the devotional's controls (play, pause, 15 seconds back and forward). The previous and next reading are in the app only, and whichever player starts takes the lock screen.
6. Square brackets are dropped but their words are read (Exodus 38:28 "[of silver]", Judges 16:14 "[it]"). The devotional's passage gets the same fix.
7. The cost numbers were recomputed from the Bible text and the fifteen plan files, and the Supabase organization's quotas and spend cap were added.
8. A day completed by listening sends `reading_day_completed`, without a haptic. Nothing is ticked on a finished plan.
9. The Bible tab's hero becomes two real buttons in its "reading" state, and the tick function is named correctly (`setReadingRead`). "One sound at a time" now covers every sound maker. The recorded narration's facts are added: a 25 MiB limit, no verse timings, and the licence lead.
10. "What you do yourself": the owner's part, step by step.

## What is there today

| What | Where |
| --- | --- |
| The day's readings, each a whole chapter or a verse range, with ticks and "Mark as complete". The day-complete event is sent by the hook, not by the repository | Prompt 45: `ReadingDayScreen`, `useReadingDay` (`setRead`, `completeDay`), `readingRepository.setReadingRead` and `completeReadingDay`, `subscribeReading` |
| A plan's file, read from the private `reading-plans` bucket, checked, and kept per instance | `read-plan/handler.ts` (`loadPlan`), `_shared/plans/catalog.ts` and `validate.ts` |
| The devotional's voice: Google Text-to-Speech, Chirp 3 HD, the secrets `TTS_VOICE_NAME` (Aoede) and `TTS_SPEAKING_RATE` (0.88), signed in with a service account. It writes a WAV (`LINEAR16`, 24 kHz mono, 48,000 bytes a second, about 14.7 characters a second), from at most 4,800 bytes of text a request (`MAX_SCRIPT_BYTES`). Google took 11.9 to 20.4 seconds for 90 to 118 seconds of speech | `_shared/tts/` (`synthesize`, `script.ts`, `wavDurationMs`); "Google Cloud Text-to-Speech" in `docs/vendor-notes.md`; `audio.md` |
| How a passage is named aloud: "Matthew chapter 5, verses 1 through 26", "Psalm 23, verse 1", "Jude, verses 24 through 25", "First John …" | `_shared/bible/reference.ts` (`spokenReference`) |
| The speech cleaner removes a bracket together with the words inside it, because it is built for the model's text. 61 verses of the Berean Standard Bible hold square brackets: 59 end with "[’’]" (closing quotation marks), and two hold words, Exodus 38:28 "[of silver]" and Judges 16:14 "[it]" | `_shared/tts/script.ts` (`cleanForSpeech`; the private `wordsNotLetters` turns "LORD" into "Lord") |
| The devotional player: one track, background playback, and the lock screen (the title, "GraceHush • {reference}", 15 seconds back and forward). The lock screen is set once, in `prepare` (`playerStore.ts`, line 327), and not again in `play`. The speed chips are 0.8×, 1× and 1.2× (`PLAYBACK_RATES`) | `src/store/playerStore.ts`, `services/devotionalAudio.ts` (it downloads first, into `Paths.cache`), `services/lockScreen.ts`, `services/audioSession.ts`, `NowPlayingScreen.tsx` |
| Scholar's Listen: parts fetched one ahead, one player per part, files in `Paths.cache/scholar/`. It stops in the background and never touches the lock screen, so it is no model for listening with the phone locked | `services/scholarPlayer.ts`, `scholar-speak` |
| One sound at a time today: a live talk quiets the devotional, the ambient bed, Profile's preview, Scholar's Listen and the samples (`quietBeforeTalk`); a recording pauses the devotional and stops Scholar's Listen; Listen pauses the devotional | `services/talkAudio.ts`, `services/recorder.ts`, `services/scholarPlayer.ts` |
| expo-audio 58's playlist. On iOS it is an `AVQueuePlayer`, which moves to the next item by itself even when JavaScript is slow. `add` appends without stopping; there are `skipTo`, `seekTo`, `setPlaybackRate` and the `trackChanged` event. The lock screen shows 15-second skips or next and previous track, never both on one side, and next and previous only for a playlist | `node_modules/expo-audio` (`createAudioPlaylist`, `ios/AudioPlaylist.swift`, `ios/MediaController.swift`) |
| The Bible text as blocks, cleaned by `tidyVerse`. A psalm's title is inside verse 1's text; the 16 verses the translation leaves out are absent | `read-bible`, `_shared/bible/helloao.ts` (`parseChapterBlocks`, `fetchChapterBlocks`) |
| Recorded narration of every chapter the agent checked, by three narrators (`david`, `hays`, `souer`): one MP3 link per whole chapter, the longest 21.9 MB (Psalm 119, `david`). The timings endpoint answers empty, so there are no verse timings. The licence is not confirmed: a YouVersion listing calls the Berean Standard Bible's audio public domain, which is a lead, not a licence in writing | The HelloAO chapter answer's `thisChapterAudioLinks` (checked 2026-12-17) |

Seven of the fifteen plans read parts of chapters: the four-year plans of the Traditional and Chronological orders (741 and 743 readings), and every Balanced plan (2 readings in six months, 49 in one year, and 722, 1,667 and 2,604 in two, three and four years). A recording of a whole chapter cannot stop at a verse.

## Goal

On the Bible tab's home, "Listen instead" starts reading today's passages aloud, from the first one not yet ticked, and opens the day's readings. On the reading screen, a player card plays the day's readings in order, one after another. It has play and pause, the previous and next reading, a progress bar with the times, and the speed. It keeps playing with the phone locked or in the car, and the lock screen shows the reading. A reading heard to its end is ticked, as if read. Listening needs a connection; reading does not.

## Decisions

1. **What is read aloud is exactly what the checklist shows** (the guide): each reading, in order, from the text the server read (`parseChapterBlocks`, `tidyVerse`), never typed and never written by a model.
   - A reading begins with its name, as the devotional names a passage. A whole chapter is "Genesis chapter 24.", "Psalm 23." or "Second Kings chapter 4.", and a book of one chapter is "Jude."; a range is "Matthew chapter 5, verses 1 through 26." (`spokenReference`). Then a short pause, then the verses, without their numbers.
   - Section headings are not read: they are not Scripture. A psalm's title is read, because it is part of verse 1. The 16 verses the translation leaves out are absent, as on the screen.
   - The square brackets themselves are not read, but the words inside them are ("[of silver]" is read "of silver"). "LORD" is read "Lord", as in the devotional.
2. **The voice: the devotional's Google voice** for every reading, from the first release. It is the voice the owner chose by ear (2026-10-24), it is already signed in, and it can read any range. The audio is the devotional's WAV: the owner heard the 32 kbps MP3, the only MP3 Chirp 3 HD gives, as faintly robotic.
3. **Recorded narration, later, for days of whole chapters** (behind a server setting, off). A human narrator reads better than any synthetic voice, and an MP3 is about half the size of the WAV. So, once the owner has the narration's licence in writing:
   - a day whose readings are all whole chapters is read by the recording, and a day with any part of a chapter is read entirely by the Google voice, so a day never changes voice halfway. The server decides this from the plan's day; the phone does not ask for it;
   - the server copies a chapter's recording into GraceHush's own storage the first time it is asked for, and the phone plays only from there. The phone never fetches from the Bible service's site, which would learn the person's address and what they listen to;
   - the owner chooses the narrator by ear. If the licence asks for a credit, the player shows it.
4. **Made once, kept for everyone, and only for the plans' readings.** A request names a reading by its place in a plan (the plan, the day, the position), and the server reads that reading from the plan's file. No free range is ever spoken, so the most that can ever be made is every distinct reading of the fifteen plans, once (Decision 6). A part's audio is made the first time anyone asks for it and kept in a private bucket, `bible-audio`, shared by every account: Scripture is the same for everyone, and the file holds nothing about a person. The phone gets a signed link valid for 300 seconds, as for the devotional, and downloads the part at once.
5. **In parts, so listening starts soon and never stops to wait.** The server splits a reading's script at verse ends, never inside a verse (the longest verse is 400 characters):
   - part 1: the name and the first verse, then more whole verses while the part stays within 400 characters (about 27 seconds of speech). Only a long first verse can take it past 400 (to 436 at most);
   - every later part: whole verses, at most 2.5 times the characters of the part before it, and at most 1,800 (about 2 minutes of speech, a 5.9 MB WAV).
   - This was checked against every reading of the fifteen plans, with the devotional's measured speeds (Google takes up to 0.17 seconds per second of speech, plus the download and about 2.5 seconds for the rest), even at 1.2×: each next part is ready before the part playing ends. Fixed sizes (400, 1,000, 1,800) left about 4% of part changes late on a first listen, by up to 9 seconds. The fifteen plans' readings make 14,919 parts (3 a reading on average, at most 9). Google allows 200 Chirp 3 HD requests a minute, and a part made once is never asked of Google again.
   - The start time, honestly: about 2 to 3 seconds when someone has already heard the passage, and about 7 to 9 seconds when no one has. The plans follow the calendar, so everyone on a plan reads the same day on the same date, and the share of quick starts grows as more people listen. Nothing waits for the audio: the screen stays usable, so the person can read along, and the card says "Preparing the audio…" until the voice starts (the standing rule: show progress in place, and never hold a person on a screen).
6. **Cost** (computed from the Bible text and the fifteen plan files on 2026-12-17; Google's price read on 2026-10-23: the first million characters a month free, then $30 a million; Supabase's Pro plan read on 2026-12-17):
   - the fifteen plans hold 1,189 whole chapters (3.86 million characters) and 3,854 distinct ranges (6.02 million characters, because the plans divide chapters differently). That is 9.9 million characters: about $300 of speech at most, paid once, as each passage is first heard. Kept as WAV, it is about 32 GB;
   - a listener streams about 12 minutes a day on a one-year plan, about 35 MB. A six-month plan's day is about 24 minutes and 70 MB; a four-year plan's, about 3 minutes and 9 MB;
   - every project in the Supabase organization shares its quotas: 100 GB of storage (then $0.021 a GB a month) and 250 GB of egress a month (then $0.09 a GB). A one-year listener uses about 1 GB a month, so about 240 daily listeners would fill the egress quota alone. The spend cap is on by default. Past a quota, it stops the charge but can restrict every project of the organization: the whole app, not only listening. The owner chooses before 1.4 goes to the store. The agent recommends turning the spend cap off and reading the usage page each week for the first month: a restriction would stop people's prayers, while 500 daily listeners would cost about $25 a month;
   - the server setting `BIBLE_AUDIO_ENABLED` turns making and serving audio on and off. It is off in production until the owner's yes. There is no count per person: a passage is made only once, whoever asks, and Decision 4 bounds what can be made. Add a count if the logs ever show abuse.
7. **Listening counts.** A reading whose last part has played to its end is ticked (`setReadingRead`). The tick is offline-safe like any tick, and the screen shows it at once (`subscribeReading`). A reading skipped, or stopped before its end, is not ticked. When the tick completes the day, the player sends `reading_day_completed` (no properties), as the checklist does. There is no haptic: the phone may be in a pocket. Nothing is ticked on a finished plan, which can still be heard.
8. **One sound at a time.** Starting the readings does what `quietBeforeTalk()` does: it pauses a devotional and stops the ambient bed, Profile's preview, Scholar's Listen and any sample. The readings pause when a devotional plays, Scholar's Listen starts, a recording starts, a live talk starts, Profile's ambient preview starts, or a sample plays. No ambient bed plays under Scripture.
9. **The lock screen and the background**, as for the devotional. Playback continues with the phone locked or GraceHush in the background.
   - The lock screen shows the reading's label ("Genesis 24"), "GraceHush • {plan name}" and prompt 45's hero picture once the owner has added it (nothing until then). It has the devotional's controls: play, pause, and 15 seconds back and forward. Never a verse's words.
   - The previous and next reading are in the app only: the lock screen shows either skips or tracks, never both, and to the lock screen a "track" would be a part. Its progress bar is the part's (expo-audio reads it from the item playing); the card's bar is the reading's.
   - Whichever player starts takes the lock screen: the readings when they play, and the devotional again when it plays after them (today the devotional sets it only in `prepare`). Interruptions follow the platform, as for the devotional.
10. **Speed**: the devotional's three rates, 0.8×, 1× and 1.2× (`PLAYBACK_RATES`), as one pill on the card that moves to the next rate at each tap. It is the draft's "1x"; the draft's chevron is left out, because there is no menu. The choice is kept on the phone.
11. **Offline**, listening does not start, and the card says "Connect to the internet to listen." A part already on the phone still plays. There is no download for offline listening in this release.
12. **Analytics**: one event, `reading_listen_started`, with `{ voice: "google" | "recorded" }`, sent when the voice first starts after "Listen instead" or the card's play button (not when it resumes after a pause). Never the passage, the day or the plan.
13. **Free on every plan**, as reading is. Listening needs no AI permission: only Scripture reaches Google, never anything of the person's, as with the devotional's passage and the Bible tab.

Ask-first items:
- The migration: the `bible-audio` bucket (the owner applies it on development and production).
- One new Edge Function (`read-bible-audio`, `verify_jwt = false`), and `read-plan` again (its loader moves), both deployed by the owner. The settings `BIBLE_AUDIO_ENABLED`, `BIBLE_AUDIO_RECORDED` and `BIBLE_AUDIO_NARRATOR` are set by the owner. The Text-to-Speech secrets are reused. There is no new secret and no new key in either `.env.local`: checked by name on 2026-12-17, the app's file has every key it needs, and `supabase/functions/.env.local` has `GOOGLE_TTS_CREDENTIALS_B64`, `TTS_VOICE_NAME` and `TTS_SPEAKING_RATE`.
- The spend cap (Decision 6), the owner's choice, before 1.4 goes to the store.
- The narration's licence, before `BIBLE_AUDIO_RECORDED` is ever switched on.
- The copy (step 6). No dependency; no auth or RevenueCat change. A store build only on the owner's own instruction.

## Out of scope

- Downloading readings for offline listening; CarPlay; a sleep timer; reading along with each verse marked as it is spoken (there are no verse timings).
- A voice other than the devotional's for the Google path (Scholar's eight voices are ElevenLabs', and too costly for whole chapters).
- Listening to a chapter opened from "Browse the Bible", or starting from a reading tapped in the list: the day plays in order, from the first reading not ticked.
- A mini player on other screens: Reading Day's card and the lock screen control the readings.
- Making the plans' audio ahead of time in one batch (about $300 and 32 GB at once): the first listener of a passage makes it.
- Groups (47), push (48), the finish (49).

## What you do yourself (step by step)

Nothing is needed before the implementation: no new key, account or file. After it, once the agent's checks pass:

**A. Development (about 15 minutes).**
1. If prompt 45's server is not on development yet, do prompt 45's step 12 first (its migration, the fifteen plan files and its three deploys), because listening reads the plan files. Deploy `read-plan` from this tree, which holds this step's change to it.
2. The migration. In the Supabase dashboard, open the development project, then SQL Editor, New query. In VS Code, open `supabase/migrations/<timestamp>_bible_audio.sql` (the agent gives the exact name), select all, copy, paste it into the query and press Run. Expect "Success. No rows returned". Then run `supabase/tests/rls_selftest.sql` and `supabase/tests/preflight.sql` the same way: every check passes, and the preflight row for the `bible-audio` bucket says ok. Send the agent a screenshot of each result.
3. The settings. In VS Code's terminal, in the repository folder, run:
   `npx --yes supabase@2.121.0 secrets set BIBLE_AUDIO_ENABLED=true BIBLE_AUDIO_RECORDED=false --project-ref <dev-project-ref>`
   Then run `npx --yes supabase@2.121.0 secrets list --project-ref <dev-project-ref>`: both names are listed (with digests, never values). Also add the same two lines to `supabase/functions/.env.local`, so the local file stays the record of the settings.
4. The deploy: `npx --yes supabase@2.121.0 functions deploy read-bible-audio --project-ref <dev-project-ref> --use-api`, and `read-plan` the same way if it was deployed before this step. Tell the agent "deployed". The agent then runs the four probes itself: 401 with no token, 401 with a made-up one, 405 for a GET, 204 for the preflight.
5. The walk-through (below). Keep GraceHush open on the iPhone, in front and connected to the dev server; the agent gives you one action at a time. Your part is to listen (B2), lock the phone (B3, B4) and turn Airplane mode on and off (B6).

**B. Production (after your yes to the walk-through).**
1. The migration and the two self-tests, as in A2, in the production project.
2. `npx --yes supabase@2.121.0 secrets set BIBLE_AUDIO_ENABLED=false BIBLE_AUDIO_RECORDED=false --project-ref <prod-project-ref>`, then the deploy as in A4 with `<prod-project-ref>`. The agent probes.
3. The spend cap (Decision 6). In the Supabase dashboard, open your organization, then Billing, then the Cost Control section (the spend cap). The agent recommends switching it off before 1.4 is in the store, and opening Usage once a week for the first month.
4. Before the 1.4 build: `secrets set BIBLE_AUDIO_ENABLED=true` on production. Then the build, only on your own instruction.
5. The privacy policy. The agent rebuilds the site (`node docs/site/build.cjs "<the effective date>"`). You upload the `site` folder to Cloudflare as before: Workers & Pages, `gracehush-site`, Create deployment, drag the folder in, deploy. The agent then checks the live pages.

**C. Later, for the recorded narration.** You or the lead get the licence in writing from the Berean Bible's publisher or the narrator; the lead may know whom to ask. The agent then makes a sample of each narrator for one chapter, and you choose by ear. Then run `secrets set BIBLE_AUDIO_NARRATOR=<the narrator's key> BIBLE_AUDIO_RECORDED=true` on development first, do a short walk-through, and then do the same on production.

## Steps

### 0. Baseline

1. `git status`, `git log -1`; prompt 45 is built (in the tree, not committed). Leave unrelated changes alone.
2. Every gate, with the counts recorded, and the Node suites this step touches (`playback`, `reading-plans`, `analytics`, `offline`).
3. Read:
   - `audio.md`;
   - the services `{scholarPlayer,devotionalAudio,lockScreen,audioSession,talkAudio,recorder,ambientPlayer,samplePlayer}.ts`, and `store/playerStore.ts`;
   - on the server: `_shared/tts/`, `_shared/bible/{helloao,reference}.ts`, `read-plan/handler.ts`;
   - the reading plans: `hooks/useReadingPlans.ts`, `data/readingRepository.ts`, `components/reading/ReadingHeroCard.tsx`, `screens/reading/ReadingDayScreen.tsx`;
   - expo-audio's playlist: `node_modules/expo-audio/build/AudioModule.types.d.ts`, `ios/AudioPlaylist.swift`, `ios/MediaController.swift`.
4. Write the new tests first, and see each fail for its reason.

### 1. The migration (after the owner's yes)

`supabase/migrations/<timestamp>_bible_audio.sql`: idempotent, ending with `notify pgrst, 'reload schema';`.
- The private bucket `bible-audio`, for `audio/wav` and `audio/mpeg` only, at most 26,214,400 bytes a file (25 MiB: a part is at most about 6 MB, and the longest recording, Psalm 119, is 21.9 MB).
- No storage policy, as for `reading-plans` and `exports`: only the server reads and writes it.

Its checks follow the `reading-plans` bucket's: the self-test checks, the broken variants (the bucket public, a storage policy for `authenticated`, a wrong limit or type), and a row in `preflight.sql`.

### 2. The server: `read-bible-audio`

1. The folder is made like `read-plan`'s (its own `deno.json`), with its entry in `config.toml` (`verify_jwt = false`, with the same comment) and its place in the gate commands.
2. `read-plan`'s plan loader (`loadPlan` and its per-instance cache) moves to `_shared/plans/load.ts`, used by both functions. `read-plan`'s tests pass unchanged.
3. The contract goes in `process-entry/contracts.ts`, mirrored in `src/types/index.ts` and kept equal by `contractParity.ts`:

   ```ts
   // Listen to a plan's readings (prompt 46): one part of the speech of one reading of a plan's day. The reading is named by
   // its place in the plan, never by a verse range, so only the plans' own readings are ever spoken.
   export interface ReadBibleAudioRequest {
     planId: string;
     day: number; // 1-based, as the plan file counts
     position: number; // 0-based, as the ticks count
     part: number; // 1-based
   }
   export interface ReadBibleAudioResponse {
     part: number;
     parts: number;
     url: string; // a signed link to the part in bible-audio, valid for 300 seconds
     durationMs: number | null; // the part's length; null for a recording (the player reads it)
     readingMs: number | null; // the whole reading's length, estimated from this part's speed; null for a recording
     voice: "google" | "recorded";
   }
   export type ReadBibleAudioErrorCode =
     | "INVALID_REQUEST"
     | "UNAUTHORIZED"
     | "NOT_FOUND"
     | "METHOD_NOT_ALLOWED"
     | "AUDIO_OFF"
     | "PLAN_UNAVAILABLE"
     | "BIBLE_UNAVAILABLE"
     | "SPEECH_UNAVAILABLE"
     | "INTERNAL";
   ```

4. The handler: POST only; the Clerk token; `AUDIO_OFF` while `BIBLE_AUDIO_ENABLED` is not `true`. Then the plan from the catalog and its file: `NOT_FOUND` for an unknown plan, a day or a position the plan does not have, or a part past `parts`; `PLAN_UNAVAILABLE` as in `read-plan`. Then the chapter's blocks (`fetchChapterBlocks`; `BIBLE_UNAVAILABLE` when it cannot be read). Then:
   - **The script** (`_shared/bible/audioScript.ts`, pure). The reading's name (Decision 1; the whole-chapter form goes beside `spokenReference` in `reference.ts`), `[pause short]`, then the verses of the reading in order, without numbers or headings, each through the Scripture cleaner. It is split into parts as Decision 5 says, and the same text always gives the same parts.
   - **The Scripture cleaner** (`_shared/tts/script.ts`, exported). It removes the bracket characters and keeps the words, applies `wordsNotLetters`, then does everything else `cleanForSpeech` does. `buildSpeechScript` uses it for the devotional's passage too. That change reaches people with `process-entry`'s next deploy; there is no `process-entry` deploy in this step.
   - **The file**: `google/{BOOK}/{chapter}/{whole | first-last}/{part}-{key}.wav`. The `key` is the first 16 hex characters of the SHA-256 of the voice's name, its rate and the part's text, so a new voice, a new rate or a changed text makes new files, and the voice's name never appears in a path. When the file exists, it is signed, with no speech. Otherwise the part is synthesized with `_shared/tts/` (the devotional's voice and rate), stored (`upsert: false`; a file that another request stored first is signed instead), and signed. `durationMs` comes from `wavDurationMs`. `readingMs` is `durationMs` times the reading's characters, divided by the part's characters.
   - **Recorded**, only when `BIBLE_AUDIO_RECORDED` is `true`, every reading of that plan day is a whole chapter, and the chapter answer has a link for `BIBLE_AUDIO_NARRATOR`. The file is `recorded/{narrator}/{BOOK}/{chapter}.mp3`, copied once from the link (at most 25 MiB, with the same timeout and single retry as the chapter request), with `parts: 1` and both lengths `null`. Anything else falls back to the Google voice.
5. **The log** (`blankLogLine`, as in `read-plan`) holds:
   - who asked (hashed), the status, the code and the times;
   - `reason`: `found`, `made`, `recorded_found` or `recorded_copied`;
   - `tts` (`ok`, `off`, `bad_config:…` or `failed:…`), `ttsMs`, `ttsChars` and `bibleMs`.

   Never the plan, the book, the chapter, the range, a path or a word.
6. **Tests**:
   - the script of a whole chapter, a psalm, a book of one chapter and a range: the name; no verse numbers; no headings; a psalm's title read; a left-out verse absent; Exodus 38:28 and Judges 16:14 with their bracketed words; "Lord";
   - the part sizes: part 1 within 400 characters unless the name and the first verse alone pass it; each later part at most 2.5 times the one before and at most 1,800; at least one whole verse in each; no verse cut; the same parts twice;
   - the devotional's passage reads "[of silver]";
   - a request outside the plan gives `NOT_FOUND`;
   - a found file is signed without speech; a new one is made once; two requests at once store one file;
   - recorded falls back when it is off, when the day holds a range, or when the narration is missing;
   - `AUDIO_OFF`; the token, a GET and an oversized body; a speech failure gives `SPEECH_UNAVAILABLE`;
   - the log holds no plan, book, chapter, path or text.

### 3. The app

1. `src/api/journalApi.ts` gains `readBibleAudio(request)`.
2. **`src/services/readingPlayer.ts`**, built around one expo-audio playlist (`createAudioPlaylist`). It follows `playerStore` for the session and the lock screen, and `scholarPlayer` for the parts:
   - The queue: the day's readings in order, from the first not ticked when listening starts (from the first if all are ticked). When a reading ends, the next one not ticked plays. If that day is already playing, "Listen instead" only opens Reading Day.
   - The parts: each part is downloaded to `Paths.cache/reading/` (through a `.part` file, as for the devotional), then added to the playlist. One part is always queued ahead. The next reading's first part is fetched as soon as the current reading's last part is queued, so a short last part never leaves the queue empty. A link is used at once (it lasts 300 seconds).
   - The files: the files of the day being heard are kept until another day is played, for the previous reading and for seeking back. All are deleted at sign-out.
   - The tick: at the end of a reading's last part (the playlist moved past it or finished on it), the reading is ticked. When that completes the day, `reading_day_completed` is sent (Decision 7). At the end of the day, the player stops and the card shows "Day complete".
   - The controls: play, pause, the previous and next reading (`skipTo` that reading's first part), a seek within the parts already on the phone, and the speed (Decision 10, kept through `safeStorage`).
   - The lock screen goes through `lockScreen.ts`, which learns to serve a playlist (`updateLockScreenMetadata` when the reading changes) and to know whose the lock screen is. `playerStore.play` takes it back for the devotional. Background playback goes through `audioSession.ts` (Decision 9).
   - One sound at a time (Decision 8): it quiets the others when it starts. `playerStore.play`, `playScholarAnswer`, `startRecording`, `quietBeforeTalk`, `previewAmbient` and `playSample` pause it.
   - If the queue runs dry because the next part is late, the player waits on "Preparing the audio…" and plays on when the part arrives.
3. **`src/store/readingPlayerStore.ts`** (Zustand; only the speed is kept) holds:
   - the journey and the day playing, the reading and the part;
   - the time heard, and the reading's length (the known parts' durations, then `readingMs` for the rest);
   - the state: `idle`, `loading`, `playing`, `paused`, `offline`, `unavailable`, `failed` or `done`.
4. `signOutCleanup()` stops it, releases the playlist, clears its lock screen and deletes its files.

### 4. The screens

1. **The Bible tab's home hero** (`ReadingHeroCard`, variant `home`, state `reading`) becomes two real buttons (draft 02):
   - "Read today’s Scripture", as today;
   - under it, the lighter "Listen instead" with the headphones icon. It starts the player for that journey's day and opens Reading Day; there is no new route parameter.

   The card's words stay one element for a screen reader, followed by the two buttons. Every other state and variant stays one button.
2. **Reading Day** gains the player card under the date and the title (draft 07). It holds:
   - the round play and pause button (44 points);
   - the previous and next reading on either side of it: small icon buttons with 44-point targets. They are not in the draft, but a day holds several readings and the lock screen does not move between them;
   - the reading being heard ("Genesis 24"). The draft's "(BSB)" is left out, because the screen already names the translation;
   - the progress bar (`ProgressScrubber`, with the ScrollView held still while a finger is on it), the time heard and the reading's length;
   - the speed pill.

   Before anything plays, the card says "Listen to the day’s readings". Under "Mark as complete" comes the line "Listening to a reading to the end ticks it too.": the draft's underlined "Listening also counts as completion", as plain text, because it opens nothing.
3. While a part is being made, the button shows a soft spinner and the card says "Preparing the audio…"; the rest of the screen stays usable. The other states:
   - offline: "Connect to the internet to listen.";
   - a failure: "We couldn’t play this reading." with "Try again";
   - `AUDIO_OFF`: "Listening isn’t available right now.", with no button.
4. **Accessibility**:
   - the play button reads "Play the day’s readings" or "Pause";
   - the previous and next buttons say which they are, and are marked disabled at the ends;
   - the progress bar is adjustable in 15-second steps ("3 minutes 12 seconds of 9 minutes 40 seconds");
   - the speed pill reads "Speed, 1×";
   - the reading heard is announced when it changes;
   - the card holds up at 320 points wide and at font scale 1.3.
5. No haptic is added.

### 5. Analytics and the privacy policy

- `reading_listen_started` (Decision 12), with its exact list in `supabase/tests/analytics/run.cjs`.
- `docs/privacy-policy.md`:
  - the Google Text-to-Speech row adds "and the Bible passages you choose to hear (Scripture only, nothing about you)";
  - the analytics paragraph adds that a listening started, and which kind of voice;
  - once the recorded narration is on, the HelloAO row adds the recordings, copied once to GraceHush's storage.

  The site is rebuilt, and the owner uploads it ("What you do yourself", B5).

### 6. Copy (`src/constants/copy.ts`, under `copy.reading`, for the owner's approval)

"Listen instead"; "Listen to the day’s readings"; "Preparing the audio…"; "Connect to the internet to listen."; "We couldn’t play this reading."; "Try again" (the existing one); "Listening isn’t available right now."; "Listening to a reading to the end ticks it too."; "Play the day’s readings"; "Pause"; "Previous reading"; "Next reading"; "Speed, {rate}"; the hint "Opens today’s readings and reads them aloud."; the lock screen's "GraceHush • {plan name}"; a narrator's credit, if the licence asks for one.

### 7. Deploy order (the owner's; the commands are in "What you do yourself")

1. Development:
   - prompt 45's server, if it is not there yet;
   - the migration;
   - the settings (`BIBLE_AUDIO_ENABLED=true`, `BIBLE_AUDIO_RECORDED=false`);
   - deploy `read-bible-audio` (and `read-plan`, if it was deployed before), then the four probes;
   - restart the dev server (no native change: expo-audio is installed and background audio is already on);
   - the walk-through.
2. Production: the migration and the deploy, with `BIBLE_AUDIO_ENABLED=false` until the owner's yes after the walk-through; the spend cap; then `true`, and 1.4 on the owner's own instruction.
3. Later, with the licence in writing: the narrator chosen by ear, `BIBLE_AUDIO_NARRATOR` and `BIBLE_AUDIO_RECORDED=true`.

## Verification

Part A:
1. Every gate passes with the new counts; `read-bible-audio` is in every Deno command.
2. Its tests, the script's and the cleaner's pass; the unchanged speech and `read-plan` tests pass.
3. PGlite: the bucket's checks pass and its variants are caught.
4. The player's pure parts are tested without a device: the queue, the part ahead and the next reading's first part, the tick at the end, the day-complete event, nothing ticked on a finished plan, the time heard and the length.
5. A sweep of every plan reading through the script: every part within its size, no verse cut, no bracket character and no verse number spoken.
6. Breakages, each caught by a named test: a verse number spoken; a section heading spoken; a bracketed word dropped; a first part over 400 characters with more than one verse; a part more than 2.5 times the one before; a verse cut; a free range accepted; a recording for a day with a range; the voice's name in a path; a reading ticked when skipped; a tick on a finished plan; the passage written to the log; the event carrying a day or a plan.

## Phone walk-through

Before B0:
- **Restart**: there are new files, so `npx expo start -c --dev-client` on another port if 8081 is the owner's, and a force-quit. No new EAS build.
- **Account**: the owner's own on development, following the one-year Traditional plan of prompt 45's walk-through.
- **Cost**: Text-to-Speech for the passages heard first. A one-year day is about 10,600 characters, about $0.32 past the free million, and most likely free (the first million characters a month are).
- **The app** stays in front while the agent reads, except where a check says to lock the phone.

B0. Starting state.
- **Do:** open the development build, signed in.
- **Expect:** today's plan on the Bible tab, with "Read today’s Scripture" and "Listen instead".
- **Read:** a probe call for part 1 of today's first reading gets an answer, not `AUDIO_OFF`.

B1. Listen instead.
- **Do:** tap "Listen instead".
- **Expect:** Reading Day opens, the card says "Preparing the audio…", and the first reading not ticked starts: within about 10 seconds the first time a passage is heard, about 3 seconds after that.
- **Read:** the player's state and reading; the time from the tap to playing; `reason` in the function's log (`made` or `found`).

B2. The voice.
- **Do:** listen to the first minute.
- **Expect:** the devotional's voice; the reading's name spoken; no verse numbers and no section headings; no gap between part 1 and part 2.
- **Read:** ask the owner (it is heard); the playlist moved from part 1 to part 2 without stalling.

B3. Locked.
- **Do:** lock the phone and leave it locked for three minutes (past two part boundaries), then look at the lock screen.
- **Expect:** still playing; the lock screen shows the reading's label and "GraceHush • {plan name}", with play, pause and the two 15-second skips.
- **Read:** the position moved on through the parts; ask the owner for a screenshot of the lock screen.

B4. The next reading, the tick, the speed.
- **Do:** unlock; set the speed to 1.2×; tap the next-reading button once; then lock the phone and let that reading play to its end and into the next one.
- **Expect:** the skipped reading is not ticked; the one heard to the end is, and the next starts on its own with the phone locked.
- **Read:** the ticks on the phone and on the server; the rate 1.2; the reading boundary crossed while locked.

B5. One sound at a time.
- **Do:** while the readings play, open a reflection and play its devotional; then play the readings again.
- **Expect:** the readings pause when the devotional plays, and the devotional pauses when the readings play; the lock screen follows whichever is playing.
- **Read:** both players' states; whose the lock screen is.

B6. Offline.
- **Do:** pause; turn Airplane mode on; force-quit GraceHush and open it again; tap "Listen instead" on the Bible tab; then turn Airplane mode off.
- **Expect:** Reading Day opens, and its card says "Connect to the internet to listen."
- **Read:** the player's `offline` state.

Not verified on the phone: the recorded narration (off until the licence); a day completed by listening sending its event (checked in Part A); Android; production.

## AGENTS.md updates

The core `AGENTS.md`:
- "Project in brief" gains one sentence for release 1.4: the day's readings read aloud in the devotional's voice, also on the lock screen, with a reading heard to its end ticked.
- "The stack in brief" adds the readings' audio, made once by `read-bible-audio`, beside the reading plan files.

Copy it to `prompts/AGENTS.md`, check the two are identical, and check the size stays under 40,000 characters.

In `docs/rules/`:
1. **`audio.md`**: the reading player (the playlist; one part ahead, and the next reading's first part early; the tick at the end; one sound at a time, with its full list; the lock screen and whose it is; the files and their deletion); what is spoken; the Scripture cleaner.
2. **`backend.md`**: the `read-bible-audio` contract, the script's rules, the bucket and its paths, the settings, the log rule, the recorded narration's conditions, and `_shared/plans/load.ts`.
3. **`database.md`**: the bucket's migration and its checks.
4. **`screens.md`** (12b): the hero's two buttons and the player card; "Listen instead" leaves the "Left for later prompts" list.
5. **`privacy-and-analytics.md`**: the event and the policy's rows.
6. **`data-and-sync.md`** (Reading Plan Data Rules): a tick made by listening goes through `setReadingRead`, like any tick.
7. **`testing-and-release.md`**: `read-bible-audio` in the gate commands.
8. **`docs/vendor-notes.md`**: the playlist's facts (the iOS queue, `add`, the lock-screen options), the narration links' format, and what is known of their licence.
9. **`docs/architecture-tree.md`** and **`docs/build-log.md`**.
