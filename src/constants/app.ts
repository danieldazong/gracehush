import type { AcquisitionSource, AmbientSound, BibleTranslation, MarkColor, PlaybackRate, TimeSlot } from "@/types";

// Keep in sync with supabase/functions/_shared/limits/constants.ts (step 22).
export const FREE_DEVOTIONALS_PER_WEEK = 3;
export const WEEK_STARTS_ON = 1; // Monday

// "HH:mm", 24-hour. Copy it (`{ ...DEFAULT_REMINDERS }`) so nothing shares the reference.
export const DEFAULT_REMINDERS: Record<TimeSlot, string> = {
  morning: "08:00",
  afternoon: "13:00",
  evening: "20:00",
};

// The Android notification channel for the three daily affirmations (step 28 reuses it).
export const AFFIRMATION_CHANNEL_ID = "affirmations";
// The affirmation notifications (step 28): the days the phone schedules ahead (refilled whenever the app comes to the front),
// the least time before a notification that one can still be scheduled (iOS refuses a time that has passed), and how long
// requests to plan again are gathered into one run.
export const AFFIRMATION_DAYS_AHEAD = 7;
export const AFFIRMATION_MIN_LEAD_MS = 10_000;
export const AFFIRMATION_RESCHEDULE_DEBOUNCE_MS = 500;
// The trial-end reminder (2026-11-18): a person who starts a free trial may switch on one local notification, at TRIAL_REMINDER_AT
// local time, TRIAL_REMINDER_DAYS_BEFORE calendar days before the day the trial ends (38 to 62 hours before it, an hour more or
// less where the clocks change), which leaves Apple's 24-hour cancellation window a day to spare. It is made only for a trial of
// at least TRIAL_REMINDER_MIN_TRIAL_DAYS days, and only while it is still TRIAL_REMINDER_MIN_LEAD_MS ahead.
export const TRIAL_REMINDER_DAYS_BEFORE = 2;
export const TRIAL_REMINDER_AT = "10:00";
export const TRIAL_REMINDER_MIN_LEAD_MS = 10_000;
export const TRIAL_REMINDER_MIN_TRIAL_DAYS = 3;
// A reflection has at most this many affirmations (2026-11-09): the three made with it, and up to seven more the person adds one
// at a time from Reflection. Keep in sync with AFFIRMATION_LIMIT in supabase/functions/process-entry/constants.ts.
export const MAX_AFFIRMATIONS = 10;
// The Word Deck (2026-11-17): which words the three daily reminders carry. The deck draws from the finished reflections of the last
// WORD_DECK_WEEK_DAYS local days, at most WORD_DECK_WEEK_MAX of them, newest first; a week with fewer than WORD_DECK_MIN_REFLECTIONS
// is topped up with older reflections to that many, so a week of 21 reminders has seven reflections' best words to draw from and
// does not repeat. The cache is read for its WORD_DECK_LOOKBACK newest entries to find them. The calendar (the local table
// word_calendar: what each reminder carried) is kept WORD_CALENDAR_KEEP_DAYS days. Today's card shows the word of the reminder that
// fired last, when that was within WORD_CURRENT_MAX_AGE_MS (a reminder days old is not today's).
export const WORD_DECK_WEEK_DAYS = 7;
export const WORD_DECK_WEEK_MAX = 14;
export const WORD_DECK_MIN_REFLECTIONS = 7;
export const WORD_DECK_LOOKBACK = 40;
export const WORD_CALENDAR_KEEP_DAYS = 14;
export const WORD_CURRENT_MAX_AGE_MS = 26 * 3_600_000;

// Keep in sync with supabase/functions/process-entry/contracts.ts (step 19)
export const MAX_RECORDING_MS = 300_000;
export const MIN_RECORDING_MS = 3_000;
export const RECORDING_WARNING_MS = 270_000;
export const MAX_TEXT_LENGTH = 5_000;
export const MIN_TEXT_LENGTH = 10;
// A prayer's name (prompt 42): process-entry's LIMITS.prayerTitle.
export const MAX_PRAYER_NAME_LENGTH = 60;
export const TEXT_COUNTER_FROM = 4_500;

// The bars on the New Entry waveform. Here and not in the component, so the recorder hook (the levels it
// keeps) and the component share it without the hook importing a component.
export const WAVEFORM_BAR_COUNT = 9;

// Prayers (step 14). A gratitude note is at most this long, and its counter shows from GRATITUDE_COUNTER_FROM.
export const MAX_GRATITUDE_NOTE_LENGTH = 1_000;
export const GRATITUDE_COUNTER_FROM = 900;

// Journal data (step 25). The Journal asks the server for ENTRIES_PAGE_SIZE entries at a time and keeps the newest
// ENTRY_CACHE_LIMIT on the phone (the read cache of step 24).
export const ENTRIES_PAGE_SIZE = 30;
export const ENTRY_CACHE_LIMIT = 200;
// Today and Your Entries (2026-12-18): Today shows its TODAY_RECENT_ENTRIES newest entries and a "See all" row under them;
// Your Entries lists them all, ENTRIES_PAGE_SIZE at a time, and searches them on this phone once the typing has paused this
// long (the Conversations screen's pause).
export const TODAY_RECENT_ENTRIES = 3;
export const ENTRIES_SEARCH_DEBOUNCE_MS = 350;
// Prayers (step 29): the most prayers the screen asks the server for at once, newest first. The cache keeps every prayer
// besides its ENTRY_CACHE_LIMIT other entries.
export const PRAYERS_LIMIT = 300;
// An entry that the server still calls "processing" this long after it was last touched belongs to a request that died
// (the server's claim lapses after 3 minutes, step 19): the Journal does not list it, or it would be a card that never finishes.
export const STALE_PROCESSING_MS = 10 * 60_000;
// A reflection whose passage is not verified asks the server to read it again at most this often (confirm-scripture, step 20).
export const SCRIPTURE_RETRY_MS = 60_000;
// A reflection that a server is still preparing is read again this often, for at most REFLECTION_POLL_MAX_MS (step 25).
export const REFLECTION_POLL_MS = 5_000;
export const REFLECTION_POLL_MAX_MS = 120_000;
// New Entry's handoff (2026-11-09; three seconds since 2026-11-10). The screen waits this long for the reflection before it
// hands it to Journal, where its card shows the progress: the server takes 10 to 30 seconds, and nobody is held on a screen
// for that. Its three step cards tick on real moments, and never before their place on the screen, so they are read in turn:
// "Saved" once the reflection is in the outbox (from NEW_ENTRY_STEP_SAVED_MS), "Sent" once the request has left (from
// NEW_ENTRY_STEP_SENT_MS), and "Preparing your devotional" is in progress when the screen leaves.
export const NEW_ENTRY_WAIT_MS = 3_000;
export const NEW_ENTRY_STEP_SAVED_MS = 400;
export const NEW_ENTRY_STEP_SENT_MS = 1_200;
// A finished reflection whose spoken devotional is still being made (2026-11-09): the server answers as soon as the text is
// saved and reads it aloud behind the answer, about fifteen seconds. For this long after the text was saved, a ready entry with
// no audio and no failure mark shows "Preparing your audio"; after it, the entry counts as having none.
export const AUDIO_PENDING_MS = 120_000;
// Realtime (step 33): a message about an entry, or about its affirmations, is acted on once this long has passed without another
// one about it, so a burst of writes (a reflection being made) is read once.
export const REALTIME_COALESCE_MS = 300;
// While the channel is live the session token is checked this often (step 33). Realtime's own refresh runs only at its heartbeat,
// every 25 s, and Clerk mints the next token 17 s before the old one expires, as a background fetch, and hands back the old one
// until 5 s are left when that fetch fails or is late; either way a token could expire on the channel and the server would close
// it (seen on the phone, twice). Each check reads Clerk's cached token (no network) and pushes it only when it changed.
export const REALTIME_TOKEN_CHECK_MS = 5_000;
// A cached token with this many seconds or fewer left means Clerk's own refresh has not landed, so the check asks Clerk's server
// for a new one itself, at least 10 s before the old one expires.
export const REALTIME_TOKEN_RENEW_S = 15;
// How long a call to an Edge Function may take. process-entry stops itself at about 145 seconds (the platform stops a function at
// 150, step 22), and the sync engine's own ceiling (200 seconds, step 24) is above this one.
export const PROCESS_ENTRY_TIMEOUT_MS = 155_000;
export const CONFIRM_SCRIPTURE_TIMEOUT_MS = 15_000;
// read-bible (prompt 43) reads one chapter: a try of up to 5 seconds and one more after half a second, then the answer.
export const READ_BIBLE_TIMEOUT_MS = 15_000;
// The Bible chapters kept on the phone (prompt 43): past this many, the one read longest ago goes, across every translation
// (prompt 43b).
export const BIBLE_CHAPTERS_KEPT = 300;
// The whole Bible on the phone (prompt 53): how many of its 66 book files are on their way at once (33 bring them all in 2 seconds
// where 6 took 13, on the owner's iPhone, 2026-12-24), and how many seconds without a word from the server end the wait.
export const WHOLE_BIBLE_AT_ONCE = 33;
export const WHOLE_BIBLE_SILENCE_SECONDS = 15;
// The Bible's search: the verses it lists at most, and how long the typing has to rest before the verses are looked for.
export const BIBLE_SEARCH_LIMIT = 100;
export const BIBLE_SEARCH_DEBOUNCE_MS = 150;
// The highlights' four colors (prompt 52), in the order the selection's bar and the list of highlights show them.
export const MARK_COLORS: readonly MarkColor[] = ["rose", "gold", "sage", "lavender"];
// The days with the Bible (prompt 59). A minute with its words on the screen makes a day; none is from before BIBLE_DAYS_FROM, when there
// were no reading plans (the database's own check); and the newest BIBLE_DAYS_ASKED that the phone asks the server for hold any whole
// year. The days of a year that are a milestone, which the count's row says for BIBLE_MILESTONE_SHOWN_DAYS days: no 365, because one
// quiet day in January would put it out of reach.
export const BIBLE_MINUTE_MS = 60_000;
export const BIBLE_DAYS_FROM = "2026-12-01";
export const BIBLE_DAYS_ASKED = 400;
export const BIBLE_MILESTONE_DAYS: readonly number[] = [7, 30, 100, 200, 300];
export const BIBLE_MILESTONE_SHOWN_DAYS = 7;
// For this many days after a heavy moment the row says the number alone.
export const BIBLE_YEAR_QUIET_DAYS = 7;
// The longest passage that is shared as a picture (prompt 52), in characters: every single verse but one, and four in five
// passages of three. A longer one is shared as text.
export const VERSE_PICTURE_MAX_CHARS = 500;
// The four public-domain translations GraceHush keeps on its own server (prompt 43b), in the order the Bible tab's sheet lists
// them: the Berean Standard Bible (the default), the King James Version, the World English Bible and the American Standard
// Version of 1901. Which of them the server offers now comes with every chapter (bibleStore's `offered`).
export const BIBLE_TRANSLATIONS: readonly BibleTranslation[] = ["BSB", "KJV", "WEB", "ASV"];
export const DEFAULT_BIBLE_TRANSLATION: BibleTranslation = "BSB";
// delete-entry (step 29b) makes a few Storage and database calls from a region far from the database: up to about 10 seconds. A
// request that times out may still have succeeded, and sending it again answers NOT_FOUND, which counts as deleted.
export const DELETE_ENTRY_TIMEOUT_MS = 30_000;
// add-affirmation (2026-11-09) makes one model call (two with a correction) and reads one verse from the Bible: about 5 to 15
// seconds, and the function stops itself at 40. The person waits on the button, so the call gives up a little after the function.
export const ADD_AFFIRMATION_TIMEOUT_MS = 45_000;
// sync-subscription (step 30) reads RevenueCat (two attempts of 8 seconds at most) and writes one row. The app waits for it after
// a purchase or a restore, so this caps how long "Welcome to Gracehush Pro" can take; a sync that times out changes nothing,
// and the webhook and the next foreground catch up.
export const SYNC_SUBSCRIPTION_TIMEOUT_MS = 10_000;
// export-data and delete-account (step 31) stop themselves at the platform's 150 seconds; the app waits a little longer, so it
// never gives up on an export or a deletion that is still running.
export const EXPORT_DATA_TIMEOUT_MS = 155_000;
export const DELETE_ACCOUNT_TIMEOUT_MS = 155_000;

// The one entitlement (AGENTS.md, Subscription Rules). The server's billing module has the same constant.
export const PRO_ENTITLEMENT_ID = "pro";

// A sheet whose choice opens another Modal (a dialog, another sheet) goes on from the sheet's onDismiss on iOS, which cannot present
// one Modal while another is still on its way out. If iOS never reports the dismissal, the choice goes on after this long.
export const MODAL_HANDOFF_FALLBACK_MS = 1_000;

// The player (step 12). Back and forward skip this far; the speed chips and the ambient chips show these,
// in this order.
export const SKIP_MS = 15_000;
export const PLAYBACK_RATES: readonly PlaybackRate[] = [0.8, 1, 1.2];
export const AMBIENT_SOUNDS: readonly AmbientSound[] = [
  "off",
  "soft-rain",
  "gentle-piano",
  "morning-birds",
];

// Onboarding's "How did you hear about GraceHush?" (2026-11-20): every answer, and "skipped". The step's tiles are the
// first nine; the onboarding store keeps one of these, and analytics sends it once the person has said yes to sharing.
export const ACQUISITION_SOURCES: readonly AcquisitionSource[] = [
  "tiktok",
  "instagram",
  "facebook",
  "youtube",
  "google",
  "app_store",
  "friend_family",
  "church",
  "other",
  "skipped",
];

// Profile (step 15). Step 16 reads these three URL constants by name.
// Checked 2026-10-21: both addresses load (Apple's goes to the Apple ID sign-in, Google's to the Google sign-in).
export const MANAGE_SUBSCRIPTION_URL = {
  ios: "https://apps.apple.com/account/subscriptions",
  android: "https://play.google.com/store/account/subscriptions",
} as const; // the store's own page; RevenueCat's managementURL, when it has one, wins (externalLinks.ts)
// Apple and Google both require the two policy pages to be reachable inside the app. They are the pages built from docs/ by
// docs/site/build.cjs and hosted at gracehush.com.
export const PRIVACY_POLICY_URL = "https://gracehush.com/privacy/";
// The policy that Washington's My Health My Data Act wants behind a link of its own (2026-12-27).
export const HEALTH_DATA_POLICY_URL = "https://gracehush.com/health-data/";
export const TERMS_URL = "https://gracehush.com/terms/";
export const SUPPORT_EMAIL = "support@nouvrix.com";
// The web page where someone can ask for their account and its data to be deleted without the app (Google Play's Data safety
// form asks for it; step 31). It is not shown in the app.
export const ACCOUNT_DELETION_URL = "https://gracehush.com/delete-account/";

// Scholar (step 38). The day's limits are the server's and reach the app in each answer's `usage`: none is written here.
export const SCHOLAR_MAX_MESSAGE_LENGTH = 2_000; // the server's SCHOLAR_REQUEST.maxTextChars
export const SCHOLAR_MIN_SPOKEN_MS = 1_000; // a take under a second is discarded
export const SCHOLAR_MAX_SPOKEN_MS = 120_000; // a take stops at two minutes (the server takes up to 125 s)
export const SCHOLAR_SPOKEN_WARNING_MS = 105_000;
export const SCHOLAR_TURN_TIMEOUT_MS = 45_000; // above the server's 40 s for a typed message
export const SCHOLAR_SPOKEN_TURN_TIMEOUT_MS = 60_000; // above its 50 s for a spoken one
export const SCHOLAR_SPEAK_TIMEOUT_MS = 20_000;
export const SCHOLAR_HOME_RECENTS = 3; // conversations the Scholar tab shows; the rest are behind "See all"
export const SCHOLAR_HISTORY_PAGE = 30; // conversations the Conversations screen loads at a time
export const SCHOLAR_SEARCH_DEBOUNCE_MS = 350; // a title search waits for the typing to pause this long
export const SCHOLAR_MESSAGES_LIMIT = 200; // messages read when a conversation opens
export const SCHOLAR_PENDING_MS = 60_000; // an unanswered message younger than this is still being answered
export const SCHOLAR_PENDING_POLL_MS = 3_000;
// A Pro account's credits (2026-11-18): the line above the composer shows how much is left from this share of the allowance, and
// its countdown to the renewal moves this often. The allowance and the costs are the server's.
export const SCHOLAR_CREDITS_LOW_PERCENT = 20;
export const SCHOLAR_CREDITS_TICK_MS = 30_000;
// The free conversation (2026-11-20): with this many of its free messages left, or fewer, the line above the composer says how
// many. A threshold for the display only: how many there are is the server's, in each answer's `usage`.
export const SCHOLAR_LEFT_NOTICE_FROM = 3;
export const SCHOLAR_BREAK_NUDGE_TURNS = 20; // the break note, once a visit
// The AI reminder (2026-11-11, the public page and New York's companion law): at the start of a conversation, and again before a
// message sent this long after the last reminder.
export const SCHOLAR_AI_REMINDER_MS = 3 * 60 * 60 * 1000;

// Scholar's live talk (step 39). Every limit is the server's and reaches the app in `limits`: none is written here.
export const SCHOLAR_VOICE_START_TIMEOUT_MS = 15_000; // the token from ElevenLabs, the row and the signed session
export const SCHOLAR_VOICE_END_TIMEOUT_MS = 10_000;
export const SCHOLAR_VOICE_END_RETRIES_MS = [2_000, 5_000]; // a failed end is tried again twice; the next start closes it anyway
export const SCHOLAR_TALK_WARNING_S = 30; // "30 seconds left"
export const SCHOLAR_TALK_END_GRACE_MS = 20_000; // at the cap, Scholar finishes its sentence, or this long at most
export const SCHOLAR_TALK_LOW_S = 300; // after a talk, the line that says how much of the month is left, from this many seconds
export const SCHOLAR_TALK_CONNECT_TIMEOUT_MS = 20_000; // ElevenLabs' connection, after the token
export const SCHOLAR_TALK_REFRESH_MS = 1_500; // after an answer, the conversation is read again this long later
export const KEEP_AWAKE_TALK_TAG = "gracehush-talk";
// Hold and Resume on the Talk screen (2026-11-15) send these as typed turns. The first is one of the server's stop words
// (supabase/functions/_shared/voice/stop.ts), so Scholar stops and says its stop line with no model call and nothing saved; the
// second is an ordinary turn, which the server answers with a recap of where it was (SPOKEN_RESUME). Never shown to anyone; a
// check keeps the first in the server's list.
export const TALK_HOLD_WORDS = "Wait.";
export const TALK_RESUME_WORDS = "Okay, go on.";

// Reading plans (prompt 45). A plan's file comes from read-plan once and is kept on the phone; it is asked for again when
// the kept one is older than READING_PLAN_FILE_MAX_AGE_MS and the phone is online. The person's plans and ticks are read
// from the server at most once every READING_PLAN_REFRESH_MS (on the Plans tab, Today, a plan screen and the foreground).
// READING_PLANS_MAX_OPEN is the server's rule for the plans through the whole Bible (a trigger refuses a fourth): the app says so
// first. A short plan never counts (2026-12-26). A plan can begin today or on a day up to READING_START_DAYS_AHEAD days from now (2026-12-28). The daily reminder
// is planned READING_REMINDER_DAYS days ahead, at READING_REMINDER_DEFAULT until the person picks a time.
export const READ_PLAN_TIMEOUT_MS = 15_000;
// Listening to the readings (prompt 46): a part the server has not made yet takes the voice up to about 20 seconds, within the
// function's own 45-second deadline for the speech.
export const READ_BIBLE_AUDIO_TIMEOUT_MS = 60_000;
export const READING_PLAN_REFRESH_MS = 60_000;
export const READING_PLAN_FILE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const READING_PLANS_MAX_OPEN = 3;
export const READING_START_DAYS_AHEAD = 365;
// The Bible reader's own settings (2026-12-28, the lead): the sizes its text can have, the one it has until a person chooses, and
// how much room a line takes for each spacing, as a share of the text's size. The default size at the normal spacing is the page
// as it was before.
export const READER_TEXT_SIZES = [13, 15, 17, 19, 21, 24, 27] as const;
export const READER_TEXT_SIZE_DEFAULT = 17;
export const READER_LINE_SPACINGS = { compact: 1.35, normal: 1.53, relaxed: 1.8 } as const;
// How long a page of the Bible is still put back where it was after another translation's words have come to it (2026-12-29,
// hooks/useKeptPlace.ts): the heights settle within a frame or two, and after this the page is the person's alone again.
export const KEPT_PLACE_SETTLE_MS = 1_500;
// A voice that goes on in another translation: the part its new listen begins with is brought to the phone first, while the old voice
// reads on (the walk-through of 2026-12-29 measured 6 to 11 seconds of silence without that). Should the voice have read on into
// another part by the time it is here, that one is brought too, and no more than this many in all: after that the listen begins where
// the voice is, with a moment's wait for its part if it needs one.
export const READING_CARRY_BRINGS = 2;
// A page of the Bible moves with the voice that reads it (2026-12-29, the lead: "scroll down gradually", hooks/useVoiceFollow.ts).
// The words being read stand FOLLOW_ANCHOR of the way down the page's window. The page is moved every FOLLOW_FRAME_MS by a share of
// the way still to go (most of a gap is closed in FOLLOW_EASE_MS), so it glides at the voice's own pace and never jerks. A place
// farther off than FOLLOW_JUMP_PX is gone to in one move, which is given FOLLOW_JUMP_MS. A finger on the page stops it, and it goes
// on FOLLOW_RESUME_MS after the finger has left.
export const FOLLOW_ANCHOR = 0.3;
export const FOLLOW_FRAME_MS = 33;
export const FOLLOW_EASE_MS = 500;
export const FOLLOW_JUMP_PX = 240;
export const FOLLOW_JUMP_MS = 600;
export const FOLLOW_RESUME_MS = 5_000;
// The music under the Bible read aloud until a person chooses another sound, or none (2026-12-29, the lead: "just like that one from
// the reflection"): the sound a reflection made on this phone starts with (NEW_REFLECTION_AMBIENT in constants/audio.ts; a check holds
// the two equal).
export const READER_MUSIC_DEFAULT: AmbientSound = "gentle-piano";
// Whether the short plans (prompt 54) are offered. The lead, 2026-12-28: this version has the plans through the whole Bible alone, and
// the rest waits for a later one. While it is false no short plan can be found (Find plans, the Bible's search); one an account
// already follows goes on under My plans.
export const SHORT_PLANS_OFFERED: boolean = false;
// The Bible tab's Listen (2026-12-28) reads the open chapter and the ones after it in its book, this many at most: about what a long
// day of a plan holds on the phone (a part is 6 MB of sound). Play on the next chapter, or the player's arrow, goes on from there.
export const BIBLE_LISTEN_CHAPTERS = 10;
// Where the Bible tab opens for someone who has read nothing in it yet.
export const BIBLE_FIRST_CHAPTER = { bookId: "JHN", chapter: 1 };
// "Find a plan" under Find plans (prompt 54): how many cards its one shelf holds, and how many of them can be saved plans.
export const PLAN_SHELF_MAX = 12;
export const PLAN_SHELF_SAVED_MAX = 4;
export const READING_REMINDER_DEFAULT = "07:00";
export const READING_REMINDER_DAYS = 7;
// How many passages of a day's readings are opened at a time (a day of the balanced plans has up to four).
export const READING_PASSAGES_AT_ONCE = 2;
// How many ticks one page of the server's answer holds when the person's plans are read (PostgREST answers at most 1,000 rows).
export const READING_TICKS_PAGE_SIZE = 1000;
// The finish cards closed on Today that the phone remembers (prompt 49): the latest 50 journeys, far more than anyone finishes.
export const READING_CLOSED_FINISHES_KEPT = 50;

// Reading groups (prompt 47). The server keeps the limits (groups created and joined a day, posts a day, 50 members) and answers
// when one is reached: none is written here. A screened write (a post, a name) waits for the screening (up to 60 seconds) and
// the kindness check, so its call waits longer than the server. The Discussion reads again every GROUP_REFRESH_MS while it is in
// front, and the server’s switch is asked again once GROUPS_STATUS_MAX_AGE_MS has passed. The lengths are the database’s
// checks, for the text boxes.
export const READING_GROUP_TIMEOUT_MS = 90_000;
export const GROUP_POST_TIMEOUT_MS = 90_000;
export const GROUP_REFRESH_MS = 30_000;
// Prompt 50c: how long a post waits for the group's leader. The server ends it (the migration's own 7 days); the phone tells its
// writer by the same count.
export const GROUP_WAITING_MS = 7 * 24 * 60 * 60 * 1000;
// How many of the posts that wait the leader's list shows before "Show all".
export const GROUP_WAITING_SHOWN = 5;
export const GROUPS_STATUS_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const GROUP_POSTS_PAGE_SIZE = 200;
export const GROUP_POST_MAX_LENGTH = 1_000;
export const GROUP_NAME_MAX_LENGTH = 60;
export const GROUP_DISPLAY_NAME_MAX_LENGTH = 40;
// Groups anyone can find (prompt 50): a group's description (the database's check, for the text box), and Find's search, which
// the server reads from 2 to 40 characters: a shorter one shows every group, and a search waits GROUP_FIND_SEARCH_DELAY_MS after
// the last key. The server keeps the rest (20 a page, 200 members, the requests' limits).
export const GROUP_DESCRIPTION_MAX_LENGTH = 200;
export const GROUP_SEARCH_MIN_LENGTH = 2;
export const GROUP_SEARCH_MAX_LENGTH = 40;
export const GROUP_FIND_SEARCH_DELAY_MS = 400;
// Group notifications and sharing (prompt 48). register-push answers at once. The phone's push token (Apple's, then Expo's) is
// given up on after PUSH_TOKEN_TIMEOUT_MS (Apple may never answer offline), and sign-out waits at most PUSH_SIGN_OUT_LIMIT_MS for
// the token's removal. The phone's two facts go GROUP_FACTS_DELAY_MS after the last confirmed tick. Encouragement shows for
// GROUP_ENCOURAGEMENT_SHOWN_MS: "Encouraged" on a member the person encouraged, and the line on the group's Today. The server
// keeps the limit of one a day: none is written here.
export const REGISTER_PUSH_TIMEOUT_MS = 15_000;
export const PUSH_TOKEN_TIMEOUT_MS = 15_000;
export const PUSH_SIGN_OUT_LIMIT_MS = 5_000;
export const GROUP_FACTS_DELAY_MS = 2_000;
export const GROUP_ENCOURAGEMENT_SHOWN_MS = 24 * 60 * 60 * 1000;
// The invitation link (a universal link: apple-app-site-association on gracehush.com) and the group rules (the Terms of Use’s
// "7. Reading groups"; the id is the one docs/site/build.cjs makes from the heading).
export const GROUP_INVITE_URL = "https://gracehush.com/join/";
// The same invitation as the website's page hands it over ("Open the app", docs/site/build.cjs), on an iPhone that opened the page
// in place of the app: app.json's own scheme. A friend's page does the same.
export const GROUP_INVITE_APP_URL = "gracehush://join/";
export const GROUP_RULES_URL = "https://gracehush.com/terms/#7-reading-groups";
// Friends (prompt 55). A name for friends is screened and checked as a name in groups is, so the call waits as theirs do. A list of
// the Friends view shows FRIENDS_SHOWN rows before "Show all", and at most FRIEND_PEOPLE_MAX member rows of the person's groups are
// read for "People you may know". The server keeps every limit (friends, requests, how long one waits): none is written here. The
// link is a universal link beside the groups'.
export const FRIENDS_TIMEOUT_MS = 90_000;
export const FRIENDS_SHOWN = 5;
export const FRIEND_PEOPLE_MAX = 200;
export const FRIEND_INVITE_URL = "https://gracehush.com/friend/";
export const FRIEND_INVITE_APP_URL = "gracehush://friend/";
// What a person asks friends to pray for, and the line of its answer (prompt 56), as the server counts them. The shortest request is
// MIN_TEXT_LENGTH, so the copy kept in Prayers is never too short. FRIEND_NAMES_SHOWN: how many of the friends who prayed, or (prompt 57)
// who put a heart on what the person shared, are named before "and 4 more". TAKE_BACK_DELAYS_MS: when a request whose copy turned out heavy is taken back from friends, and tried again.
export const PRAYER_REQUEST_MAX_LENGTH = 500;
export const PRAYER_ANSWER_MAX_LENGTH = 200;
export const FRIEND_NAMES_SHOWN = 5;
export const TAKE_BACK_DELAYS_MS: readonly number[] = [0, 5_000, 30_000];
// The App Store page, for the website’s join page (docs/site/build.cjs reads it): the App Store number the owner gave on
// 2026-12-19 (prompt 47, A2).
export const APP_STORE_URL = "https://apps.apple.com/app/id6831751449";
