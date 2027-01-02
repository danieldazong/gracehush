import type { BibleTestament } from "@/constants/bibleBooks";
import type { ShortPlanId } from "@/constants/readingPlans";
import type { AmbientSound, BibleTranslation, MarkColor, OutboxStatus, PlaybackError, PlaybackRate, TimeSlot } from "@/types";
import type { CoverWords } from "@/utils/coverLayout";

// "1 day", "7 days". The paywall's trial lines and disclosures share it.
const daysLabel = (days: number) => (days === 1 ? "1 day" : `${days} days`);

// "Good evening," before a name, "Good evening" alone (the Journal greeting draws the name in its own colour).
const greetingPrefix = (period: TimeSlot, withName: boolean) => (withName ? `Good ${period},` : `Good ${period}`);

// "Anna, Ben and Carol", and after the ones named, "and 4 more": the friends who prayed (prompt 56) or put a heart (prompt 57).
const namesAnd = (names: string[], more: number) => {
  const last = more > 0 ? `${more} more` : names.at(-1);
  const first = more > 0 ? names : names.slice(0, -1);
  return `${first.length === 0 ? "" : `${first.join(", ")} and `}${last}`;
};

// A clock time ("8:00 AM") keeps its digits and its AM or PM on one line (step 34b: the Permissions card and the Sign In
// subtitle name the three reminder times).
const unbreakable = (time: string) => time.replace(" ", "\u00A0");

// What the mini player and Now Playing say when a devotional's audio could not be had (step 26). Tapping play tries again.
const playbackErrors = {
  offline: "Audio needs a connection.",
  unavailable: "We couldn’t load the audio. Tap play to try again.",
} satisfies Record<PlaybackError, string>;

export const copy = {
  // The permission sheet New Entry puts over the screen until this account has answered (Apple's guideline 5.1.2(i)). Since
  // 2026-11-07 it is one short question: the face says what is sent, to whom, and that nothing goes before Allow, and answers the
  // training worry in plain words, as Apple's guidance on AI asks. "We don't train AI" is what the Privacy Policy and the Terms say,
  // and the sentence about Google's terms is theirs, in Google's words. What Google keeps, why it is asked and where to change it are
  // behind "Learn more". Google's paid Gemini terms and its Cloud Text-to-Speech page were read on 2026-11-03: read them again before
  // changing the sentence about them or "What Google keeps".
  aiPermission: {
    // The words name Scholar beside the devotionals since step 38 (AI_WORDING 2 in profilePrefsStore). Drafted for the owner's
    // approval; a lawyer confirms them before launch.
    title: "Allow Google’s AI to write for you?",
    body: "Your recordings and words go to Google’s Gemini AI, and what it writes for you to Google’s text-to-speech.",
    trust: "We don’t train AI on them, and Google’s paid terms say it doesn’t use them to improve its products.",
    caption: "Nothing is sent until you tap Allow.",
    allow: "Allow",
    notNow: "Not now",
    learnMore: "Learn more",
    showLess: "Show less",
    privacy: "Privacy Policy",
    details: [
      {
        label: "Why we ask",
        body: "To write your devotionals and Scholar’s answers and read them aloud, with extra care when your words carry something very heavy.",
      },
      { label: "What Google keeps", body: "Google can keep your words for a limited time to check for misuse." },
      {
        label: "Your choice",
        body: "You can change this anytime in Profile. Without it, GraceHush can’t prepare a reflection or answer in Scholar.",
      },
    ],
  },
  // Scholar's live talk (step 39): the one-time sheet before the first talk names ElevenLabs (Apple's guideline 5.1.2(i)). Nothing
  // is sent and no microphone opens before Allow. Drafted for the owner and the lawyer: what ElevenLabs keeps until GraceHush
  // deletes a talk there (its words and a summary its own model writes) is said on the face (decision 35). Since 2026-11-19 it also
  // covers Listen in the chosen voice: ElevenLabs reads an answer aloud and GraceHush deletes the reading it keeps right after. The
  // chat's voice sheet asks it too, before a voice is chosen there.
  voicePermission: {
    title: "Allow ElevenLabs to hear and speak for Scholar?",
    body: "ElevenLabs speaks Scholar’s answers in the voice you choose: in a live talk, where it also turns your voice into text, and when you tap Listen. Google’s AI still writes the answers, as it does when you type.",
    trust: "ElevenLabs keeps no recording of your voice, and its use of what GraceHush sends to train its models is switched off. It holds a talk’s words and a short summary, and each answer it reads aloud, until GraceHush deletes them there soon after.",
    caption: "Nothing is sent until you tap Allow.",
    allow: "Allow",
    notNow: "Not now",
    privacy: "Privacy Policy",
  },
  // The eight voices of a live talk (step 39): one Scholar, eight voices. Since 2026-11-19 (the owner's request) each has a
  // Christian name and a painted portrait (images.voiceAvatars), and the line under the name says how it sounds; until then each
  // was named for its sound ("Warm", "Storyteller"). The names are the owner's to change: none is God's, Jesus's, an angel's or
  // the name of a central figure of the Bible, because Scholar never speaks as one, and every voice says it is an AI. Since
  // 2026-11-26 a talk's greeting says the voice's name, so the server holds the names too (a Node check holds them equal to
  // these). The keys are constants/scholarVoices.ts's.
  scholarVoice: {
    title: "Choose Scholar’s voice",
    start: "Start talking",
    changeLater: "You can change this in the chat or in Profile.",
    preview: "Preview",
    stop: "Stop",
    // The chat's voice sheet (2026-11-19): the portrait in the conversation's header opens it, under `title`, after the ElevenLabs
    // permission (voicePermission) when the account has not allowed it.
    sheet: {
      body: "The voice Scholar speaks with when you talk out loud and when it reads an answer aloud. Every voice is Scholar, an AI.",
      done: "Done",
    },
    voices: {
      warm: { name: "Hannah", description: "A woman’s voice · American · warm and reassuring" },
      bright: { name: "Phoebe", description: "A woman’s voice · American · bright and gentle" },
      clear: { name: "Lydia", description: "A woman’s voice · British · clear and calm" },
      soft: { name: "Selah", description: "A woman’s voice · British · soft and velvety" },
      storyteller: { name: "Nathan", description: "A man’s voice · British · a warm storyteller" },
      deep: { name: "Gideon", description: "A man’s voice · American · deep and comforting" },
      steady: { name: "Caleb", description: "A man’s voice · American · smooth and steady" },
      wise: { name: "Ezra", description: "A man’s voice · American · mature and wise" },
    },
    a11y: {
      // The middle dots are read aloud as words, so the spoken line uses commas.
      voice: (name: string, description: string) => `${name}, ${description.split(" · ").join(", ")}`,
      voices: "Scholar’s voices",
      preview: (name: string) => `Preview ${name}’s voice`,
      stop: "Stop the preview",
      // The chat's header button, the chosen voice's portrait.
      change: (name: string) => `Scholar’s voice, ${name}`,
      changeHint: "Shows the voices",
      // A voice an account that is not subscribed cannot choose (2026-11-20): its row carries a Pro chip and opens the plans.
      // Its Preview stays free.
      locked: (name: string, description: string) => `${name}, ${description.split(" · ").join(", ")}, Pro`,
      lockedHint: "Opens GraceHush Pro",
    },
    // The chip on a voice that is part of Pro (2026-11-20): Hannah is the free voice, every other is Pro.
    pro: "Pro",
  },
  onboarding: {
    stepCounter: (step: number, total: number) => `${step} of ${total}`,
    stepLabel: (step: number, total: number) => `Step ${step} of ${total}`,
    welcome: {
      title: "A quiet place for your heart.",
      // The cover's lead and the three things one prayer gives (2026-11-01, round 2: a list the eye can scan in place of
      // a paragraph; round 4: written for what the person is carrying, not as a specification; round 5: one line each at
      // 375 and 390 wide, measured with the font files, because two-line rows read as long). Every claim is the app's
      // own: one short entry is enough (10 characters, or 3 seconds), spoken or typed; the devotional is made from the
      // entry; the passage is word-for-word Scripture chosen for it; three affirmations a day on the lock screen.
      subtitle: "One broken sentence is enough, in the car or late at night. Speak or write it, and you’ll have:",
      gets: {
        devotional: "A spoken devotional from your words",
        passage: "Scripture chosen for what you shared",
        affirmations: "Three affirmations on your lock screen",
      },
      primary: "Begin Your Quiet Time",
      signIn: "I already have an account",
      // The 20-second sample under the rows (2026-11-01, round 8): a short devotional written for the Welcome in the voice
      // the prompt asks for, read by the app's real voice with the Gentle Piano under it, so a person hears what they will
      // get before they sign in. The hint is what a screen reader adds to the label.
      sample: {
        play: "Hear a 20-second sample",
        stop: "Stop the sample",
        hint: "A short devotional in the app’s own voice, with the Gentle Piano under it",
      },
    },
    // The second step (2026-11-20): "How did you hear about GraceHush?", so the team can see which places bring people who
    // stay. One tap, no typing; Skip is always there. The answer stays on the phone and reaches analytics only once the
    // person has said yes to sharing usage data: the switch over Continue (`share`, 2026-12-30, when the question left the Home
    // tab), off until they turn it on, or Profile's.
    source: {
      eyebrow: "One quick question",
      title: "How did you hear about GraceHush?",
      subtitle: "Your answer helps us reach more people who need a quiet place to pray.",
      groupLabel: "How you heard about GraceHush",
      options: {
        tiktok: "TikTok",
        instagram: "Instagram",
        facebook: "Facebook",
        youtube: "YouTube",
        google: "Google",
        app_store: "App Store",
        friend_family: "Friend or family",
        church: "My church",
        other: "Something else",
      },
      share: {
        title: "Share my answer and usage data",
        body: "Never your words, prayers or recordings.",
      },
      primary: "Continue",
      primaryHint: "Choose an answer first, or skip",
      skip: "Skip",
    },
    rhythm: {
      eyebrow: "Your rhythm",
      title: "When would you like a gentle word?",
      subtitle: "Three gentle affirmations drawn from your own prayers, waiting on your lock screen at the times you choose.",
      slots: {
        morning: { name: "Morning", descriptor: "Dawn stillness & focus" },
        afternoon: { name: "Afternoon", descriptor: "Midday breather & peace" },
        evening: { name: "Evening", descriptor: "Rest & surrender" },
      },
      helper: "You can change these anytime in Settings.",
      // The sample lock-screen word under the three cards (2026-11-01, round 2): the afternoon slot's title as the
      // notification's own builder writes it, marked as a sample, over a headline the model really wrote (step 34b, B4).
      // Step 37: the sample is the new form, the headline in bold over a verse of the Berean Standard Bible and its reference.
      // The verse is Psalm 23:1's own words (a check in supabase/tests/notifications compares it with the Bible's chapter) and
      // the headline is written from it, by the rules the model follows. The app's name here is the one the phone shows under the
      // icon and in Settings (app.json's CFBundleDisplayName), since a sample shows what the phone will show (2026-12-30).
      sample: {
        tag: "Sample",
        app: "Bible",
        headline: "Your shepherd knows what you need",
        verse: { reference: "Psalm 23:1", text: "The LORD is my shepherd;\nI shall not want." },
        a11y: (time: string, headline: string, verse: string) => `Sample affirmation at ${time}: ${headline}. ${verse}`,
      },
      primary: "Save My Daily Rhythm",
      back: "Back",
      done: "Done",
      changeTime: (slot: string, time: string) => `${slot} reminder, ${time}, change time`,
    },
    permissions: {
      eyebrow: "Your voice & rhythm",
      title: "Let GraceHush hear you and remind you.",
      subtitle: "We’ll only ask once. You can change these in your device settings.",
      microphone: {
        title: "Microphone",
        body: "So you can pray out loud in the car, on a walk or late at night. Your recording is used only to create your reflection.",
      },
      // The three times are the Rhythm step's, as "8:00 AM" (step 34b).
      notifications: {
        title: "Notifications",
        body: (morning: string, afternoon: string, evening: string) =>
          `Delivers your ${unbreakable(morning)}, ${unbreakable(afternoon)} and ${unbreakable(evening)} affirmations. Never ads or streak guilt.`,
      },
      privacy: "Your words stay private. Export or permanently delete everything anytime.",
      primary: "Allow & Continue",
      later: "Ask me later",
    },
  },
  // GraceHush's share panel (2026-11-16): Scholar's answers and Reflection's verse. WhatsApp and Messages open the app itself,
  // so the person lands in the chat they pick; More is the iPhone's share menu.
  share: {
    title: "Share to",
    whatsApp: "WhatsApp",
    whatsAppHint: "Opens WhatsApp so you can choose a chat",
    messages: "Messages",
    messagesHint: "Opens Messages so you can choose who to send it to",
    more: "More",
    moreLabel: "More ways to share",
    moreHint: "Opens your phone’s share options",
  },
  common: {
    close: "Close",
    // The quiet way out of an invitation's card while it can still be taken (InvitationCard).
    notNow: "Not now",
    dismiss: "Dismiss",
    today: "Today",
    yesterday: "Yesterday",
    defaultDevotionalTitle: "Your devotional",
  },
  // The app's theme (2027-01-01, the lead): the whole app light or dark, chosen in Profile and nowhere else (2027-01-02), as three
  // small pages. "Automatic" is an iPhone's own word for following the phone's setting.
  appearance: {
    title: "Appearance",
    // The letters a theme's small page is drawn with.
    sample: "Aa",
    choices: { light: "Light", dark: "Dark", system: "Automatic" },
    note: "Automatic follows your phone’s setting.",
    // Said for the third page, whose picture is half of each.
    systemHint: "Follows your phone’s setting",
  },
  tabs: {
    // The first tab (route "Journal"): it opens on the hero, the day's word and the history. Called Today from 2026-11-16, and Home
    // since 2026-12-29 (the lead); the code and the rules go on calling the screen Today. A line that names it says "Home", or "your
    // Home tab" where "Home" alone could be taken for the phone's own Home Screen.
    today: "Home",
    scholar: "Scholar",
    prayers: "Prayers",
    // The second tab (prompt 43): the Bible, chapter by chapter (in four public-domain translations since prompt 43b).
    bible: "Bible",
    // The third (2026-12-28): the reading plans, on the Bible tab until then.
    plans: "Plans",
    // Profile's title: since prompt 43 a screen opened from the profile picture, no longer a tab.
    profile: "Profile",
    // iOS only: with the new architecture React Native speaks no role for a tab, so the label says it.
    a11yLabel: (name: string, position: number, total: number) => `${name}, tab, ${position} of ${total}`,
  },
  header: {
    // The wordmark is two spans, so the header colours Grace and Hush apart; a screen reader hears one name
    // and the screen it is on ("GraceHush, Home"). The screen name itself is no longer drawn.
    wordmark: { grace: "Grace", hush: "Hush" },
    a11y: (screen: string) => `GraceHush, ${screen}`,
    openProfile: "Open profile",
    // The picture's button says the plan its tag shows (2026-11-19): "Open profile, Pro plan".
    openProfileWithPlan: (plan: string) => `Open profile, ${plan}`,
  },
  // The plan tag on the profile picture (2026-11-19, PlanTag): one short word on the pill, and how the header's button names it.
  // A trial reads Trial, because the free trial does not include Scholar.
  planTag: {
    label: { free: "Free", trial: "Trial", pro: "Pro" },
    a11y: { free: "Free plan", trial: "free trial", pro: "Pro plan" },
  },
  // The floating pen and mic show on Prayers alone since prompt 42, and there they open New Entry for an entry of the person's
  // own (prompt 44); Today's orb and pen say the same words.
  dock: {
    write: "Write an entry",
    speak: "Speak an entry",
  },
  auth: {
    back: "Go back",
    // The sign-in that ends onboarding on a phone that has never signed in carries the flow's last step (step 34b); every
    // other sign-in (after a sign-out, or "I already have an account") is a return.
    finalStep: "Final step",
    welcomeBack: "Welcome back",
    title: "Your sanctuary is waiting.",
    subtitle: "Sign in to keep your reflections safe and synced across your devices.",
    fresh: {
      title: "Save your rhythm and sanctuary.",
      // One line under the title (2026-11-01, the Sign In cover; the hook is the user's request the same day): a pain most
      // people feel at once, the one small thing asked of them, and the payoff the app really gives, with no promised
      // outcome (the app's own voice keeps the Pastoral Tone Rules too). The three benefit rows that stood here from
      // round 3 went with the cover, and the free-plan line that followed them went with the hook.
      hook: "Tired of carrying it alone? Say it once. A devotional written for you is minutes away.",
    },
    apple: "Continue with Apple",
    google: "Continue with Google",
    email: "Continue with email",
    or: "or",
    privacy: {
      title: "Private prayers, real Scripture",
      // Two lines at 375 and 390 wide (round 8 of 2026-11-01); the export line is the Permissions step's, and the
      // translation's name is on the Welcome's rows and the Reflection's card.
      body: "AI writes your devotional from your words. Scripture is never AI-generated.",
    },
    sheet: {
      emailTitle: "Continue with email",
      emailBody: "We’ll send a 6-digit code. No password needed.",
      emailLabel: "Email address",
      emailPlaceholder: "you@example.com",
      send: "Send code",
      codeTitle: "Check your inbox",
      codeBodyBefore: "Enter the 6-digit code we sent to ",
      codeBodyAfter: ".",
      codeLabel: "Verification code, 6 digits",
      verifying: "Verifying…",
      resend: "Resend code",
      resendIn: (seconds: number) => `Resend in 0:${String(seconds).padStart(2, "0")}`,
      changeEmail: "Use a different email",
    },
    errors: {
      invalidEmail: "That email address doesn’t look right. Please check it and try again.",
      invalidCode: "That code didn’t work. Please try again.",
      network: "We couldn’t connect. Please check your internet and try again.",
      unknown: "Something went wrong. Please try again.",
      extraVerification: "We couldn’t finish signing you in. Please try another way to continue.",
      providerUnavailable: "That sign-in option isn’t available right now. Please try another way to continue.",
      codeExpired: "That code has expired. Please request a new one.",
      rateLimited: "Please wait a moment before trying again.",
    },
  },
  notifications: {
    // The Android channel name, shown in the system notification settings.
    channelName: "Daily affirmations",
    // An affirmation notification's title, the same words as the Journal card's eyebrow: "Morning affirmation". Its body is
    // the affirmation's headline (step 28): the lock screen shows nothing else.
    affirmationTitle: (slotName: string) => `${slotName} affirmation`,
    // Step 37: an affirmation with a verse is its headline in bold (the title) over the verse, in curly quotes as one line,
    // and its reference: “God is our refuge and strength, an ever-present help in times of trouble.” Psalm 46:1 BSB. Since
    // prompt 43b the code is the verse's own translation (“Psalm 46:1 KJV”).
    affirmationVerse: (quotedVerse: string, reference: string, translation: BibleTranslation) =>
      `${quotedVerse} ${reference} ${translation}`,
    // The trial-end reminder (2026-11-18, reworded the same day): one notification, about two days before a free trial ends. It leads
    // with what the person keeps (unlimited devotionals) and what opens when the plan begins (Scholar, which the trial does not
    // include), says plainly what happens after the trial (the plan continues at the price the store showed: the store's own string
    // and the billing period of the package that was bought, never typed here) and where to manage it. It carries no cancel deadline
    // and no store's name: the Paywall's disclosure says that where the person buys, and a tap opens Profile, whose Manage
    // subscription opens the store. The same words serve both platforms. The weekday is the phone's own, built by
    // utils/trialReminder.ts.
    trialEnding: {
      title: (weekday: string) => `Your GraceHush trial ends ${weekday}`,
      body: (price: string, period: string) =>
        `Keep unlimited devotionals, and Scholar opens when your plan begins. After your trial, Pro continues at ${price} per ${period}. Tap to manage your plan.`,
    },
    // The reading plans' daily reminder (prompt 45): one a day at the person's time, about the plan opened last. Its body is the
    // day's title ("Genesis 1–3"), a place in the Bible and never a word of it.
    readingReminder: { title: "Today’s reading" },
  },
  // Step 37: the verse under an affirmation in the app (the Journal card, Reflection's Affirmations tab).
  // Prompt 43b: the verse's own translation, its code here and its name to a screen reader.
  affirmationVerse: {
    reference: (reference: string, translation: BibleTranslation) => `${reference} · ${translation}`,
    // For a row that is one element to a screen reader.
    spoken: (quotedVerse: string, reference: string, translationName: string) =>
      `${quotedVerse} ${reference}, ${translationName}.`,
  },
  // The Today tab (2026-11-16; the first tab, route "Journal"): the hero card, the row that plays the latest devotional, and
  // the heading over the day's affirmation.
  today: {
    hero: {
      title: "What’s on your heart today?",
      // What a person gets, in three icons: the three things the Welcome step lists.
      gets: { scripture: "Scripture", devotional: "Spoken devotional", affirmations: "Affirmations" },
      speak: "Tap to speak",
      // Since 2026-12-16 the orb and the pen open New Entry, like the dock on Prayers (the owner: one gesture, one meaning);
      // since prompt 44 an entry of the person's own, which the server places on Prayers when it asks for something.
      speakLabel: "Speak an entry",
      speakHint: "Opens a new entry",
      write: "or write it",
      writeLabel: "Write an entry",
      writeHint: "Opens a new entry",
    },
    listenAgain: {
      eyebrow: "Listen again",
      meta: (reference: string | null, duration: string) => (reference ? `${reference} · ${duration}` : duration),
      label: (title: string, spoken: string) => `Listen again: ${title}. ${spoken}.`,
      hint: "Plays the devotional and opens the reflection",
    },
    word: {
      title: "Your word for today",
      // One accessible element: the headline, then the verse (or the affirmation's own words), then where it goes.
      openLabel: (headline: string, detail: string) => `${headline}. ${detail}`,
      openHint: "Opens the reflection",
      share: "Share this verse",
      shareHint: "Opens sharing options",
      // The deck (2026-11-20): today's word lies on a card for each earlier reflection, and a swipe turns them. The heading over
      // an earlier card says which day it is from ("From Tuesday, Nov 12"), its foot says what it is tied to when its affirmation
      // has no verse, a link brings today's word back, and a screen reader turns the cards with two actions.
      from: (day: string) => `From ${day}`,
      tiedTo: (source: string) => `Tied to ${source}`,
      today: "Today",
      todayLabel: "Back to today’s word",
      next: "Next reflection",
      previous: "Previous reflection",
    },
  },
  journal: {
    // The greeting is drawn in two spans, the name in rosewood (2026-11-01, the Daily Calm cue); `greeting` is the
    // whole line, for the spoken label.
    greetingPrefix,
    greeting: (period: TimeSlot, name: string | null) =>
      name ? `${greetingPrefix(period, true)} ${name}` : greetingPrefix(period, false),
    affirmation: {
      eyebrow: (slotName: string) => `${slotName} affirmation`,
      save: "Save affirmation",
      unsave: "Remove from saved",
      // Shown under the card when saving the heart failed and the heart went back (step 25).
      saveError: "We couldn’t save that. Please try again.",
      footer: (time: string, source: string | null) => (source ? `${time} • Tied to ${source}` : time),
      sourceToday: "today’s prayer",
      sourceYesterday: "yesterday’s prayer",
      sourceOn: (date: string) => `your ${date} prayer`,
    },
    // Today's newest entries (2026-12-18: three, with "See all" under them when there are more, which says the whole count), and
    // the Filter of Your Entries, which lists them all.
    section: {
      title: "Recent entries",
      seeAll: (count: number) => `See all ${count} entries`,
      seeAllHint: "Opens Your Entries",
      filter: "Filter",
      filterOn: "Filter · 1",
    },
    // The Your Entries screen (2026-12-18), behind Today's "See all": every entry, under its day, searched on this phone. The
    // headings are the History screen's (Scholar's).
    entries: {
      title: "Your Entries",
      back: "Back",
      search: "Search your entries",
      searchField: "Search your entries by their words or name",
      clearSearch: "Clear search",
      noResults: (query: string) => `No entries match “${query}”.`,
      moreFailed: "We couldn’t load more entries.",
      retry: "Try again",
    },
    filter: {
      title: "Filter entries",
      showing: (name: string) => `Filter entries, showing ${name}`,
      chips: {
        all: "All",
        anxious: "Anxious",
        weary: "Weary",
        grateful: "Grateful",
        grieving: "Grieving",
        hopeful: "Hopeful",
        prayers: "Prayer requests",
      },
      show: (count: number) => (count === 1 ? "Show 1 entry" : `Show ${count} entries`),
      reset: "Reset",
    },
    card: {
      // Curly quotes around the transcript excerpt.
      quote: (text: string) => `“${text}”`,
      voiceReflection: "Voice reflection",
      textOnly: "Text only",
      preparing: "Preparing your devotional…",
      saving: "Saving your reflection…",
      // A finished reflection whose spoken devotional is still being made (2026-11-09): the chip where the play pill will be.
      audioPending: "Preparing audio",
      waiting: "Waiting to sync",
      failed: "We couldn’t finish this one.",
      tryAgain: "Try again",
      // A reflection that is only on this phone never shows its words.
      writtenReflection: "Written reflection",
      review: "Review",
      reviewLabel: "Review this reflection",
      seePlans: "See plans",
      seePlansLabel: "See plans to prepare this reflection",
      // The screen-reader action of a card with a play pill (step 26). The pill is not a stop of its own: the card is the one
      // element, and this is an action on it.
      playAction: "Play devotional",
      // A reflection that is saved here while the person has taken back their permission for Google's AI: nothing is being sent.
      pendingPermission: "Saved · Waiting for your permission in Profile",
      // The status line of a reflection that is saved on this phone and has not been prepared yet (step 24). The card shows
      // it and a screen reader speaks it. `resetDay` is the day the free limit's week ends, as a date ("Monday, Nov 9").
      pendingLine: (status: OutboxStatus, online: boolean | null, resetDay: string | null) => {
        switch (status) {
          case "queued":
            return online === false ? "Saved on this phone · Waiting to connect" : "Preparing your reflection…";
          case "sending":
            return "Preparing your reflection…";
          case "needs_action":
            return "We couldn’t finish this one.";
          case "limit_reached":
            return resetDay ? `Saved · Unlocks with Pro or on ${resetDay}` : "Saved · Unlocks with Pro";
          case "paused_auth":
            return "Saved · Sign in to continue";
        }
      },
      // The parts of a card's spoken summary. The transcript is never part of it.
      a11y: {
        from: (timestamp: string) => `Reflection from ${timestamp}`,
        emotion: (emotion: string) => `Emotion: ${emotion}`,
        devotional: (spoken: string) => `Devotional ${spoken}`,
        devotionalAudio: "Devotional audio",
        audioPending: "Audio being prepared",
        preparing: "Preparing your devotional",
        saving: "Saving your reflection",
        failed: "We couldn’t finish this one",
      },
    },
    offline: {
      title: "Offline mode",
      body: (unsynced: number) =>
        unsynced === 0
          ? "You’re offline. New entries will be saved on this device."
          : unsynced === 1
            ? "You’re offline. 1 entry is saved and will be sent when you reconnect."
            : `You’re offline. ${unsynced} entries are saved and will be sent when you reconnect.`,
    },
    // What "Review" on a refused reflection offers (one ConfirmDialog with two steps).
    review: {
      title: "We couldn’t finish this one",
      edit: "Edit and resend",
      deleteAction: "Delete",
      close: "Close",
      delete: {
        title: "Delete this reflection?",
        bodyText: "It will be deleted from this phone.",
        bodyAudio: "The recording will be deleted from this phone.",
        confirm: "Delete",
        cancel: "Keep",
      },
    },
    // The calm line New Entry leaves on Journal after it saved something offline, or after the person said "Not now" to the
    // AI permission. It stays until it is dismissed or the list is refreshed, never on a timer. A reflection handed over while
    // it is being prepared opens its own screen (2026-11-10) and leaves no note.
    notes: {
      offline: "Saved. We’ll prepare your reflection when you’re back online.",
      permission: "Nothing was sent. You can allow Google’s AI anytime in Profile, or the next time you start a reflection.",
    },
    // What Today says under the greeting about an entry of the person's own (prompt 44). `saved` and `savedTracked` come from
    // the sync engine once the server has saved an entry from here (on Prayers too when it asks for something); the rest follow
    // a choice in an entry's menu. The banner stays until it is dismissed or the list is refreshed, never on a timer.
    entryNotice: {
      saved: "Saved.",
      savedTracked: "Saved and added to Prayers.",
      added: "Added to Prayers.",
      removed: "Removed from Prayers.",
      deleted: "Entry deleted.",
      failed: "We couldn’t save that change.",
      deleteOffline: "Connect to the internet to delete an entry.",
      reflectFailed: "We couldn’t make the reflection. Your entry is still here.",
    },
    // Delete entry… (prompt 44), for an entry with no reflection, from its card on Today. A typed entry has no recording to name.
    deleteEntry: {
      title: "Delete this entry?",
      body: "This permanently deletes the entry and its recording. This can’t be undone.",
      bodyText: "This permanently deletes the entry. This can’t be undone.",
      confirm: "Delete Entry",
      cancel: "Cancel",
      failed: "We couldn’t delete this entry. Please try again.",
    },
    synced: "All entries synced",
    // The hero above is the way in (2026-11-16), so the empty list has nothing to press: it says what will gather here.
    empty: {
      title: "Your entries will gather here",
      body: "Prayers, worries and thank-yous, in your own words. Reflect on any of them when you want to.",
    },
    filteredEmpty: {
      message: "No entries match this filter.",
      clear: "Clear filter",
    },
    loading: "Loading your entries",
    // The small spinner under the last card while older entries come.
    loadingMore: "Loading more entries",
    error: {
      message: "We couldn’t load your entries.",
      retry: "Try again",
    },
  },
  newEntry: {
    header: {
      title: "New Reflection",
      private: "Private",
    },
    modes: {
      label: "Reflection mode",
      speak: "Speak",
      write: "Write",
    },
    speak: {
      eyebrow: "Sanctuary of voice",
      title: "What’s on your heart today?",
      helper: "Take a breath. Speak freely. There is no wrong way to pray.",
      // The caption under the orb follows the state. After a recording it says how long it was (`recorded`).
      captionIdle: "Tap to begin",
      captionRecording: "Tap to stop",
      captionPaused: "Tap to resume",
      recorded: (time: string) => `Recorded ${time}`,
      recordAgain: "Record again",
      start: "Start recording",
      stopLabel: (spoken: string) => `Stop recording, ${spoken} recorded`,
      resumeLabel: (spoken: string) => `Resume recording, ${spoken} recorded`,
      started: "Recording started",
      stopped: (spoken: string) => `Recording stopped, ${spoken} recorded`,
      timerLabel: (elapsed: string, total: string) => `${elapsed} of ${total}`,
      // Said when the app was left, or a call or Siri took the microphone, while recording. The take is kept.
      paused: "Recording paused while you were away.",
      warning: "30 seconds left",
      limit: "Your 5 minutes are up. You can finish your reflection now.",
      errors: {
        start: "We couldn’t start recording. Please try again.",
        save: "We couldn’t save that recording. Please try again.",
        resume: "We couldn’t resume recording. You can finish what you have.",
      },
      denied: {
        title: "Microphone access is off",
        body: "Turn it on in Settings to pray out loud, or switch to Write.",
        settings: "Open Settings",
        writeInstead: "Write instead",
      },
      info: {
        title: "Whisper or speak aloud",
        body: "GraceHush listens for what you’re carrying and shapes a short devotional and scripture just for you.",
      },
    },
    write: {
      title: "Pour out your heart",
      helper: "Written prayers hold the quiet weight of honest thoughts.",
      // Not "Pour out your heart…": the title above the field already says it.
      placeholder: "Type freely. Share your worries, praises or questions, without judgment.",
      inputLabel: "Your reflection",
      words: (count: number) => (count === 1 ? "1 word" : `${count} words`),
      limit: (count: number, max: number) => `${count.toLocaleString("en-US")} / ${max.toLocaleString("en-US")}`,
    },
    footer: {
      cancel: "Cancel",
      finish: "Finish Reflection",
      submit: "Submit Reflection",
    },
    discard: {
      title: "Discard this reflection?",
      body: "What you’ve recorded or written will be deleted.",
      confirm: "Discard",
      cancel: "Keep editing",
    },
    discardRecording: {
      title: "Discard this recording?",
      body: "It will be deleted, and you can record again.",
      confirm: "Discard",
      cancel: "Keep recording",
    },
    // The handoff (2026-11-09; three seconds and the three step cards since 2026-11-10): the overlay shows for at most
    // NEW_ENTRY_WAIT_MS and keeps the screen the owner chose, its steps ticking on real moments. "Saving" becomes "Saved" once
    // the reflection is in the outbox, "Sending" becomes "Sent" once the request has left, and "Preparing your devotional" is
    // in progress when the screen leaves for Reflection, which opens on the reflection being prepared and turns into it when
    // the server has finished (2026-11-10: the progress is shown once, here, and never again as a card on Journal). A step
    // says Done only when its thing is done, and nothing here promises a time: the server takes 10 to 30 seconds.
    processing: {
      titleAudio: "Listening, praying, and finding scripture…",
      titleText: "Reading, praying, and finding scripture…",
      subtitle: "Gathering your thoughts into a contemplative benediction.",
      steps: {
        save: { active: "Saving", done: "Saved", description: "Your words, kept safe on this phone." },
        send: { active: "Sending", done: "Sent", description: "On its way to be prepared for you." },
        prepare: {
          title: "Preparing your devotional",
          description: "A short devotional and a verse chosen for you.",
        },
      },
      // The upcoming step shows no label, so "Up next" is only ever spoken.
      status: { done: "Done", active: "In progress", upcoming: "Up next" },
      stepLabel: (title: string, status: string, description: string) =>
        `${title}, ${status.toLowerCase()}. ${description}`,
      announce: {
        saving: "Saving your reflection.",
        saved: "Saved. Sending your reflection.",
        sent: "Sent. Preparing your devotional, which opens in a moment.",
      },
      // The screen leaves by itself within NEW_ENTRY_WAIT_MS for the reflection's own screen, which fills in when it is ready.
      note: "Your reflection is saved. It’ll open in a moment.",
      // The two ways the overlay can fail now: the phone could not save the reflection, or the server refused it for a
      // reason only the person can fix. Anything else is saved and retried by itself, with no error shown.
      failures: {
        save: {
          title: "We couldn’t save this reflection.",
          body: "Your words are still on this screen. Please try again.",
          primary: "Try again",
          secondary: "Keep editing",
        },
        refused: {
          title: "We couldn’t finish this reflection.",
          editText: "Edit",
          recordAgain: "Record again",
          close: "Close",
        },
      },
    },
    // New Entry for an entry of the person's own (prompt 42; prompt 44, one entry, two views): this screen with `origin`, opened
    // by Today's orb and pen and by the dock on Prayers. The entry is saved as it is, in the person's words, and nothing is made
    // from it. Everything not here is New Reflection's own.
    prayer: {
      title: "New Entry",
      editTitle: "Edit Entry",
      name: {
        label: "Name this entry (optional)",
        placeholder: "For example, My new job",
      },
      write: {
        title: "What’s on your heart?",
        placeholder: "Write it in your own words: a prayer, a worry, a thank-you.",
        inputLabel: "Your entry",
      },
      speak: {
        title: "Say it out loud",
        helper: "Speak freely, in your own words. GraceHush keeps what you say.",
        limit: "Your 5 minutes are up. You can finish your entry now.",
      },
      footer: {
        save: "Save",
      },
      // An edit asks only when something changed, and the saved entry keeps its words.
      discard: {
        title: "Discard this entry?",
        body: "What you’ve recorded or written will be deleted.",
        editTitle: "Discard your changes?",
        editBody: "Your entry stays as it was.",
        confirm: "Discard",
        cancel: "Keep editing",
      },
      // The overlay while the entry is sent, for up to NEW_ENTRY_WAIT_MS: no steps, because nothing is prepared.
      saving: "Saving your words…",
      failures: {
        save: {
          title: "We couldn’t save this entry.",
          body: "Your words are still on this screen. Please try again.",
          primary: "Try again",
          secondary: "Keep editing",
        },
        refusedTitle: "We couldn’t save this entry.",
      },
      // Why the server refused an entry (problems.reason, worded for an entry).
      reason: (code: string | null) => {
        switch (code) {
          case "TOO_SHORT":
            return "That entry was too short to save. You can add a little more.";
          case "NO_SPEECH":
            return "We couldn’t hear anything in that recording. You can record it again.";
          case "PAYLOAD_TOO_LARGE":
            return "That entry is too large to send. You can shorten it or record a shorter one.";
          default:
            return "Something about this entry can’t be saved. You can edit it, record it again or discard it.";
        }
      },
    },
  },
  // Why a refused reflection could not be prepared, for New Entry's overlay and for Journal's "Review".
  problems: {
    reason: (code: string | null) => {
      switch (code) {
        case "TOO_SHORT":
          return "That reflection was too short to prepare. You can add a little more.";
        case "NO_SPEECH":
          return "We couldn’t hear anything in that recording. You can record it again.";
        case "PAYLOAD_TOO_LARGE":
          return "That reflection is too large to send. You can shorten it or record a shorter one.";
        default:
          return "Something about this reflection can’t be prepared. You can edit it, record it again or delete it.";
      }
    },
  },
  reflection: {
    back: "Go back",
    // The headline's last fallback (step 36), by dominant emotion, for a reflection with neither a validation line nor
    // a devotional to take a first sentence from. An emotion the app does not know gets `unknown`: the raw AI string is
    // never shown.
    headlines: {
      anxious: "It sounds like you’re feeling anxious, and that’s okay.",
      weary: "It sounds like you’re feeling weary, and that’s okay.",
      grieving: "It sounds like you’re grieving, and that’s okay.",
      grateful: "It sounds like your heart is full of gratitude today.",
      hopeful: "It sounds like hope is stirring in you today.",
      unknown: "It sounds like you’re carrying a lot right now, and that’s okay.",
    },
    subline: {
      audio: "Written from what you spoke.",
      text: "Written from what you wrote.",
    },
    player: {
      subtitle: (minutes: number) => `${minutes} min • Personalized devotional`,
      noAudio: "Your devotional is ready to read below.",
      // The spoken devotional is still being made behind the answer (2026-11-09): the card becomes the player when it lands.
      audioPending: "Preparing your audio. You can read the devotional below.",
      play: (title: string) => `Play devotional, ${title}`,
      // Play also opens Now Playing (2026-11-20), so a screen reader hears where it goes.
      playHint: "Opens the full player",
      pause: "Pause devotional",
      open: "Open full player",
      openLink: "Tap to open player",
      // The spoken time: "34 seconds of 1 minute 15 seconds".
      position: (elapsed: string, total: string) => `${elapsed} of ${total}`,
      // Shown in place of the length when the audio could not be had.
      errors: playbackErrors,
    },
    scripture: {
      // The pill beside the reference is the passage's own translation code ("BSB", "KJV"), as the verse blocks, the
      // notification and the share text say it (2026-11-08; prompt 43b: the code it was made in). The full name is in the
      // spoken label below.
      confirming: "We’re confirming this passage.",
      a11y: (reference: string, translationName: string, body: string) => `${reference}, ${translationName}. ${body}`,
      // Under a verified passage (prompt 43): opens the Bible at its chapter, with the passage marked.
      readChapter: "Read the whole chapter",
      readChapterHint: "Opens the chapter in the Bible",
    },
    // Curly quotes. `quote` is for the user's own words: a verse goes through quoteVerse (utils/format),
    // which keeps the quote marks the verse already has. The stored closing prayer has no "Amen", so it
    // is added here.
    quote: (text: string) => `“${text}”`,
    closingPrayer: (prayer: string) => `“${prayer} Amen.”`,
    tabs: {
      label: "Reflection sections",
      devotional: "Devotional",
      affirmations: "Affirmations",
      prayer: "Prayer",
    },
    affirmations: {
      // One card is one element for a screen reader: its place in the list, the headline, the verse (copy.affirmationVerse.spoken,
      // or null for an affirmation without one) and the text. The slot and its time left the cards on 2026-11-09.
      rowLabel: (index: number, count: number, headline: string, text: string, verse: string | null) =>
        `Affirmation ${index} of ${count}. ${headline}. ${verse ? `${verse} ` : ""}${text}`,
      empty: "No affirmations were created for this reflection.",
      // One more affirmation at a time (2026-11-09), up to MAX_AFFIRMATIONS: the button under the last card, how many a person may
      // still add, the line that takes the button's place at the limit, and the two calm lines (no connection; it did not work).
      add: "Add another affirmation",
      addLabel: (remaining: number) =>
        remaining === 1 ? "One more affirmation can be added" : `${remaining} more affirmations can be added`,
      adding: "Adding an affirmation",
      remaining: (remaining: number) => (remaining === 1 ? "1 more" : `${remaining} more`),
      allAdded: (max: number) => `All ${max} affirmations are here for this reflection.`,
      addError: "We couldn’t add an affirmation. Please try again.",
      addOffline: "Connect to the internet to add an affirmation.",
    },
    words: {
      // Step 36: a person whose recording was misheard can see why in one tap.
      titleAudio: "What we heard you say",
      titleText: "Your written prayer",
      private: "Private to you",
      label: (title: string) => `${title}, private to you`,
    },
    request: {
      title: "Mark as Prayer Request",
      helper: "Keep it in your Prayers to return to.",
      // Turning it off on an answered prayer asks first (step 29).
      remove: {
        title: "Remove this from Prayers?",
        body: "Its answered date and gratitude note will be removed.",
        confirm: "Remove",
        cancel: "Keep",
      },
    },
    footer: {
      returnToJournal: "Back to Home",
      share: "Share scripture",
    },
    // The one quiet line under a heavy moment's devotional (2026-11-08, when Support Resources was removed), chosen since
    // 2026-11-11 by the help line saved with the reflection and the phone's region (utils/helpLine.ts): the 988 line, the
    // National Domestic Violence Hotline, 988 with 911, or 911 first; outside the US a directory of help lines and the local
    // emergency number, never a US number. The numbers come from constants/crisisResources.ts. Scholar's spoken help line
    // (supabase/functions/_shared/scholar/heavyChat.ts) is these lines with the numbers spelled out, and a test keeps them equal.
    // Availability only: never a claim about cost, confidentiality or what a service will do.
    help: {
      crisis: (helpline: string, emergency: string) =>
        `You don’t have to carry this alone. Call or text ${helpline} any time, or ${emergency} if you’re in danger.`,
      harmOthers: (helpline: string, emergency: string) =>
        `You don’t have to carry this alone. Call or text ${helpline} any time, or ${emergency} if anyone is in danger.`,
      abuse: (hotline: string, textBody: string, textNumber: string, emergency: string) =>
        `You don’t have to carry this alone. The National Domestic Violence Hotline helps day and night: call ${hotline} or text ${textBody} to ${textNumber}. If you’re in danger right now, call ${emergency}.`,
      emergency: (emergency: string) => `If you or someone near you is in danger right now, call ${emergency}.`,
      elsewhere:
        "You don’t have to carry this alone. If you’re in danger, call your local emergency number. You can find a help line in your country at findahelpline.com.",
      emergencyElsewhere: "If you or someone near you is in danger right now, call your local emergency number.",
      // The buttons under the line, each with its spoken label and hint.
      call: (number: string) => `Call ${number}`,
      callHotline: "Call the hotline",
      text: (number: string) => `Text ${number}`,
      textBody: (body: string) => `Text ${body}`,
      find: "Find a help line",
      a11y: {
        callLifeline: (number: string) => `Call ${number}, the Suicide and Crisis Lifeline`,
        textLifeline: (number: string) => `Text ${number}, the Suicide and Crisis Lifeline`,
        callHotline: (number: string) => `Call the National Domestic Violence Hotline, ${number}`,
        textHotline: (body: string, number: string) =>
          `Text ${body} to ${number}, the National Domestic Violence Hotline`,
        callEmergency: (number: string) => `Call ${number}, emergency services`,
        find: "Find a help line in your country",
      },
      hints: {
        call: "Opens your phone app",
        text: "Opens your messages app",
        web: "Opens a web page",
      },
      failed: {
        call: (number: string) => `Your phone couldn’t open this. Dial ${number} from your phone app.`,
        text: (number: string, body: string | null) =>
          body === null
            ? `Your phone couldn’t open this. Text ${number} from your messages app.`
            : `Your phone couldn’t open this. Text ${body} to ${number} from your messages app.`,
        web: "Your phone couldn’t open this. Visit findahelpline.com in your browser.",
      },
    },
    // A heavy moment saved before 2026-11-08, which kept only the person's words: no devotional was written for it.
    wordsOnly: {
      title: "Thank you for bringing this here.",
      body: "This reflection was saved without a devotional.",
      words: "What you shared",
    },
    // Only the verse and its reference: never the transcript, the emotion or the devotional. The verse
    // arrives already in quotes (quoteVerse).
    share: {
      message: (quotedVerse: string, reference: string, translation: BibleTranslation) =>
        `${quotedVerse}\n${reference} (${translation})\n\nShared from GraceHush`,
    },
    states: {
      loading: "Loading your reflection",
      preparing: {
        title: "Your devotional is still being prepared.",
        // The screen turns into the reflection by itself: Realtime, the sync engine's finish, or its own reads.
        body: "It’ll appear here as soon as it’s ready.",
      },
      // A reflection this phone handed to Reflection (2026-11-10) that the server refused for a reason only the person can fix:
      // the reason (copy.problems.reason) comes first, then this; the card on Journal offers Review.
      refused: {
        title: "We couldn’t finish this reflection.",
        body: "It’s on your Home tab, where Review shows what you can do.",
      },
      failed: {
        title: "We couldn’t finish this reflection.",
        // A failed entry is not listed in the real Journal, and the phone has no copy of its words to send again: the
        // person records or writes it again.
        body: "Your words are safe. Please record or write this reflection again.",
      },
      // A reflection asked of a saved prayer ("Reflect on this", prompt 42) that could not be made: the server put the prayer
      // back as it was.
      prayerKept: {
        title: "We couldn’t make the reflection.",
        body: "Your prayer is still on your Prayers list.",
        back: "Back to Prayers",
      },
      notFound: "This reflection couldn’t be found.",
      error: {
        message: "We couldn’t load this reflection.",
        retry: "Try again",
      },
    },
  },
  ambient: {
    // The one label map for the ambient choices: Now Playing, and Profile (step 15). The chip that turns
    // the sound off reads "Off" everywhere.
    labels: {
      off: "Off",
      "soft-rain": "Soft Rain",
      "gentle-piano": "Gentle Piano",
      "morning-birds": "Morning Birds",
    } satisfies Record<AmbientSound, string>,
  },
  nowPlaying: {
    close: "Close",
    closeLabel: "Close player",
    play: "Play devotional",
    pause: "Pause devotional",
    replay: "Play again",
    back: (seconds: number) => `Back ${seconds} seconds`,
    forward: (seconds: number) => `Forward ${seconds} seconds`,
    scrubber: "Playback position",
    rate: {
      text: (rate: PlaybackRate) => `${rate}x`,
      label: (rate: PlaybackRate) => (rate === 1 ? "Normal speed" : `Speed ${rate} times`),
    },
    ambientTitle: "Ambient Soundscape",
    ambientChip: (label: string) => `Ambient sound, ${label}`,
    volume: {
      short: (percent: number) => `Vol ${percent}%`,
      label: "Ambient volume",
      text: (percent: number) => `${percent} percent`,
    },
    // The title's second line, and what step 26 puts on the lock screen: one string, one source.
    subtitle: (reference: string | null) => (reference ? `GraceHush • ${reference}` : "GraceHush"),
    states: {
      loading: "Loading the player",
      notFound: "We couldn’t find this devotional.",
      unavailable: "This devotional’s audio isn’t ready yet.",
      error: {
        message: "We couldn’t load this devotional.",
        retry: "Try again",
      },
      close: "Close",
    },
    // True now that the audio is real: the player keeps playing when this screen closes, and in the background.
    footer: "Audio keeps playing when you close this screen.",
    // Under the controls when the audio could not be had.
    errors: playbackErrors,
  },
  prayers: {
    title: "Sanctuary Prayers",
    // Sentence case: the eyebrow style uppercases it.
    recorded: (count: number) => (count === 1 ? "1 petition recorded" : `${count} petitions recorded`),
    tabs: {
      label: "Prayer lists",
      active: "Active",
      answered: "Answered",
      // The spoken label of a tab carries its count.
      activeA11y: (count: number) => (count === 1 ? "Active, 1 prayer" : `Active, ${count} prayers`),
      answeredA11y: (count: number) => (count === 1 ? "Answered, 1 prayer" : `Answered, ${count} prayers`),
    },
    loading: "Loading your prayers",
    error: {
      message: "We couldn’t load your prayers.",
      retry: "Try again",
    },
    empty: {
      active: {
        title: "No open prayers right now.",
        body: "When you pray about something, you can keep it here and watch for God’s answer.",
      },
      answered: {
        title: "Answered prayers will gather here.",
        body: "When a prayer is answered, mark it so you can remember His faithfulness.",
      },
    },
    banner: {
      lead: "Look how faithful He has been: ",
      count: (count: number) => (count === 1 ? "1 answered prayer." : `${count} answered prayers.`),
      caption: "Recorded in your sanctuary journey",
    },
    // The banner under the tabs. It stays until the next tab change or refresh: it never dismisses on a timer. `failed` is also
    // what Prayers and Reflection say when the server refused a change for good (step 29).
    notice: {
      marked: "Marked as answered.",
      view: "View in Answered",
      // Remove from Prayers and Delete reflection… (step 29b). Since prompt 44 a saved prayer can be removed too; either way the
      // entry stays on Today.
      removed: "Removed from Prayers. It’s still on Home.",
      deleted: "Reflection deleted.",
      failed: "We couldn’t save that change.",
      // A prayer of the person's own (prompt 42): saved in New Entry from this tab (prompt 44), deleted, or no reflection could
      // be made from it.
      saved: "Saved to your prayers.",
      prayerDeleted: "Prayer deleted.",
      reflectFailed: "We couldn’t make the reflection. Your prayer is still here.",
      deleteOffline: "Connect to the internet to delete a prayer.",
    },
    // Under the title while the phone is offline and changes wait to be sent (step 29).
    offlinePending: "Changes will sync when you’re back online.",
    card: {
      untitled: (date: string) => `Prayer from ${date}`,
      days: (days: number) => (days <= 0 ? "Today" : days === 1 ? "1 day" : `${days} days`),
      markAnswered: "Mark Answered",
      markAnsweredLabel: (title: string) => `Mark answered, ${title}`,
      openHint: "Opens the reflection",
      answered: "Answered",
      answeredOn: (date: string) => `Answered on ${date}`,
      afterDays: (days: number) => (days <= 0 ? "The same day" : days === 1 ? "After 1 day" : `After ${days} days`),
      // Curly quotes around the user's own words (not a verse: that goes through quoteVerse).
      note: (text: string) => `“${text}”`,
      addNote: "Add a gratitude note",
      addNoteLabel: (title: string) => `Add a gratitude note, ${title}`,
      more: (title: string) => `More options, ${title}`,
      // A prayer of the person's own (prompt 42). One spoken and still waiting on this phone has no words yet. Its bottom spot says
      // where it stands, and a control's label names the prayer.
      spoken: "Spoken prayer",
      waiting: "Waiting to sync",
      permission: "Waiting for your permission in Profile",
      saving: "Saving…",
      failed: "We couldn’t save this prayer.",
      tryAgain: "Try again",
      tryAgainLabel: (name: string) => `Try again, ${name}`,
      reflect: "Reflect on this",
      reflectLabel: (name: string) => `Reflect on this prayer, ${name}`,
      reflectOffline: "Connect to the internet to reflect on this prayer.",
      reflecting: "Preparing your reflection…",
      reflectingLabel: (name: string) => `Preparing your reflection, ${name}`,
      // Today's entry card (prompt 44): the same spots worded for an entry, its time, and its chip for an entry on Prayers.
      entry: {
        from: (timestamp: string) => `Entry from ${timestamp}`,
        request: "Prayer request",
        spoken: "Spoken entry",
        failed: "We couldn’t save this entry.",
        reflectLabel: (name: string) => `Reflect on this entry, ${name}`,
        reflectOffline: "Connect to the internet to reflect on this entry.",
      },
      // One spoken summary for a card: the parts it shows, in reading order, without the empty ones, each
      // ending in a full stop (a part that already ends in one, such as a quoted note, keeps its own).
      a11y: (parts: (string | null)[]) =>
        parts
          .filter((part): part is string => Boolean(part))
          .map((part) => (/[.!?”]$/.test(part) ? part : `${part}.`))
          .join(" "),
    },
    menu: {
      editNote: "Edit gratitude note",
      moveBack: "Move back to Active",
      removeFromPrayers: "Remove from Prayers",
      deleteReflection: "Delete reflection…",
      // A prayer with no reflection (prompt 42).
      editPrayer: "Edit prayer",
      deletePrayer: "Delete prayer…",
      // Today's entry card (prompt 44).
      addToPrayers: "Add to Prayers",
      editEntry: "Edit entry",
      deleteEntry: "Delete entry…",
    },
    // Asked for an answered prayer only (step 29b): its answered date and gratitude note go with it. An Active prayer loses only its
    // flag, so it is removed at once.
    removeFromPrayers: {
      title: "Remove this from Prayers?",
      body: "Its answered date and gratitude note will be removed. The entry stays on Home.",
      confirm: "Remove",
      cancel: "Keep",
    },
    // "Reflect on this" asks first (prompt 42). The free line shows on the free plan only, and with no number: the app holds none.
    // `preparing` is the handoff of up to three seconds, in the same sheet, before Reflection opens.
    reflect: {
      // Worded for both tabs (prompt 44): a prayer on Prayers, an entry on Today.
      title: "Reflect on this?",
      body: "GraceHush will write a short devotional, choose a Bible passage and add three affirmations from what you wrote or said. Your words stay as they are.",
      free: "On the free plan, this uses one of this week’s reflections.",
      confirm: "Make Reflection",
      cancel: "Not Now",
      preparing: "Preparing your reflection…",
    },
    // Delete prayer… (prompt 42), for a prayer with no reflection: the reflections' delete removes the row and any recording. A
    // typed prayer has no recording to name.
    deletePrayer: {
      title: "Delete this prayer?",
      body: "This permanently deletes the prayer and its recording. This can’t be undone.",
      bodyText: "This permanently deletes the prayer. This can’t be undone.",
      confirm: "Delete Prayer",
      cancel: "Cancel",
      failed: "We couldn’t delete this prayer. Please try again.",
    },
    moveBack: {
      title: "Move this prayer back to Active?",
      body: "Its answered date and note will be removed.",
      confirm: "Move back",
      cancel: "Keep as answered",
    },
    sheet: {
      eyebrow: "Testimony of grace",
      markTitle: "How was this prayer answered?",
      noteTitle: "Your gratitude note",
      dateLabel: "Date answered",
      dateA11y: (date: string, relative: string | null) => `Date answered, ${date}${relative ? `, ${relative}` : ""}`,
      dateHint: "Opens a date picker",
      noteLabel: "Note of gratitude (optional)",
      noteA11y: "Note of gratitude",
      notePlaceholder: "Write a note of gratitude… How did you see God’s faithfulness in this situation?",
      counter: (count: number, max: number) => `${count.toLocaleString("en-US")} / ${max.toLocaleString("en-US")}`,
      save: "Save Answered Prayer",
      saveNote: "Save note",
      notYet: "Not yet, keep in active prayers",
      cancel: "Cancel",
    },
    discard: {
      title: "Discard this note?",
      body: "What you’ve written won’t be saved.",
      confirm: "Discard",
      cancel: "Keep writing",
    },
    // Why a change did not go through. The sheet picks one by the result's code, and the repository
    // carries the same words.
    errors: {
      save: "We couldn’t save this. Please try again.",
      date: "Choose a day between when you prayed and today.",
    },
  },
  // Delete a reflection for good (step 29b), from Prayers and from Reflection. The dialog is shared; `offline` is the calm line
  // when there is no connection (a delete is online only), `link` the quiet button at the end of a reflection.
  deleteReflection: {
    title: "Delete this reflection forever?",
    // A reflection's Scholar conversation goes with it (step 38: the database deletes it with the reflection).
    body: "This permanently deletes the reflection, its devotional audio, its affirmations, any recording and any Scholar conversation about it. This can’t be undone.",
    bodyAnswered:
      "This permanently deletes the reflection, its devotional audio, its affirmations, any recording, your gratitude note and any Scholar conversation about it. This can’t be undone.",
    // A heavy moment saved before 2026-11-08 holds nothing but the person's words. One saved since is a whole reflection and
    // gets `body` like any other.
    bodyCrisis: "This permanently deletes what you shared. This can’t be undone.",
    confirm: "Delete forever",
    cancel: "Keep",
    failed: "We couldn’t delete this reflection. Please try again.",
    offline: "Connect to the internet to delete a reflection.",
    link: "Delete reflection",
    linkLabel: "Delete this reflection",
    linkHint: "Asks before deleting",
  },
  // The Bible tab (prompt 43): the Bible, chapter by chapter, free on every plan, in four public-domain translations since
  // prompt 43b. Every word of scripture on it comes from the server; these are the screen's own words.
  bible: {
    // The reader's settings (2026-12-28, the lead), behind the gear in the header of a chapter and of a reading plan's day.
    settings: {
      title: "Reading settings",
      // The letters Jesus' words are shown with, and the size's two ends.
      sample: "Aa",
      letter: "A",
      smaller: "Smaller text",
      larger: "Larger text",
      sizeValue: (size: number) => `${size} pt`,
      spacing: "Line spacing",
      spacings: { compact: "Compact", normal: "Normal", relaxed: "Relaxed" },
      wordsOfJesus: "Jesus’ words in red",
      // Under the switch while the page is in a translation whose publisher marks none.
      noMarks: (translation: string) => `The ${translation} doesn’t mark Jesus’ words.`,
      // The music under the voice while the Bible is read aloud (2026-12-29, the lead): a reflection's three sounds, or none. Under
      // each sound's picture stands one word; a screen reader hears the group's name and the sound's whole one (copy.ambient.labels).
      music: "Background music",
      musicNote: "Plays softly under the voice.",
      sounds: { "gentle-piano": "Piano", "soft-rain": "Rain", "morning-birds": "Birds", off: "Off" } satisfies Record<AmbientSound, string>,
      musicChoice: (name: string) => `Background music, ${name}`,
    },
    // The translations (prompt 43b): each one's name (the reader's eyebrow, the reading day's, a verse's spoken label, a row of
    // the sheet the chapter screen's chip opens, beside its code), the sheet's words, and the chip's own. The chip and the sheet's
    // rows show the code itself.
    translations: {
      title: "Bible translation",
      names: {
        BSB: "Berean Standard Bible",
        KJV: "King James Version",
        WEB: "World English Bible",
        ASV: "American Standard Version",
      } satisfies Record<BibleTranslation, string>,
      note: "New reflections, verses and Scholar’s cards use it too.",
      chip: {
        a11y: (name: string) => `Bible translation, ${name}`,
        hint: "Opens the list of translations",
      },
      row: {
        a11y: (name: string, chosen: boolean) => (chosen ? `${name}, chosen` : name),
      },
    },
    oldTestament: "Old Testament",
    newTestament: "New Testament",
    pickerTitle: "Choose a book",
    continueAt: (chapter: string) => `Continue at ${chapter}`,
    // The floating play button of a chapter (2026-12-28); what plays then is said by the reading plans' own words (reading.listen).
    listen: "Listen to this chapter",
    // The books' search (2026-12-18): the 66 names filtered on the phone as the person types; nothing is sent.
    findBook: "Find a book",
    noBooks: (query: string) => `No book matches “${query}”.`,
    chapterLabel: (n: number) => `Chapter ${n}`,
    // The header's button and the reader's title: "John 3".
    place: (book: string, chapter: number) => `${book} ${chapter}`,
    previous: "Previous chapter",
    next: "Next chapter",
    offline: "Connect to the internet to read this chapter.",
    unavailable: "We couldn’t open this chapter. Try again.",
    tryAgain: "Try again",
    // The verse of the day's sheet, and the selection's bar (prompt 52), whose Scholar cell says the first in full to a screen
    // reader: with "Pro" where Scholar's own button shows it. The question is put in a new conversation's composer and sent only
    // when the person taps Send.
    askScholar: "Ask Scholar about this",
    askPrefill: (reference: string) => `What does ${reference} mean?`,
    pro: "Pro",
    // Prompt 51: the sheet's two other actions. "Write about this verse" opens New Entry with the reference as its name.
    readChapter: "Read the whole chapter",
    writeAbout: "Write about this verse",
    // The verse of the day (prompt 51): a card on Today (on the Bible tab until 2026-12-28). The verse and its reference are the server's.
    verseOfDay: {
      eyebrow: "Verse of the day",
      // The headline of the picture Share sends.
      pictureHeadline: "Verse of the day",
      listen: "Listen to the verse of the day",
      pause: "Pause the verse of the day",
      share: "Share the verse of the day",
      more: "More for this verse",
      offline: "Connect to the internet to read today’s verse.",
      unavailable: "We couldn’t open today’s verse.",
      retry: "Try again",
      // Toasts, when Listen cannot play.
      audioUnavailable: "This verse can’t be read aloud right now.",
      audioOffline: "Connect to the internet to hear this verse.",
    },
    // The guided prayer of the day (prompt 58): its row under the verse, its screen and the lock screen's title. The prayers' own words come
    // from the server.
    prayer: {
      row: "Pray with today’s verse",
      minutes: "About 3 minutes",
      rowHint: "Opens the guided prayer and reads it aloud",
      title: "Guided prayer",
      moment: "Take a moment",
      private: "Nothing you say here is recorded.",
      play: "Play the prayer",
      pause: "Pause the prayer",
      previous: "Go back",
      next: "Next part",
      // The same button in a silence.
      goOn: "Go on",
      preparing: "Preparing the audio…",
      offline: "Connect to the internet to hear this prayer.",
      failed: "We couldn’t play this prayer.",
      unavailable: "This prayer can’t be read aloud right now.",
      retry: "Try again",
      speak: "Speak your prayer",
      done: "Done",
      // Said by a screen reader when the prayer is over.
      ended: "The prayer has ended.",
    },
    // Highlights and saved verses (prompt 52): the selection's bar, its toasts, the picture and the list. The owner approved the words (2026-12-24).
    marks: {
      colors: { rose: "Rose", gold: "Gold", sage: "Sage", lavender: "Lavender" } satisfies Record<MarkColor, string>,
      save: "Save",
      saved: "Saved",
      scholar: "Scholar",
      write: "Write",
      share: "Share",
      copy: "Copy",
      removed: "Removed from saved",
      copied: "Copied",
      failed: "We couldn’t save that. Please try again.",
      // The headline of the picture Share sends.
      pictureHeadline: "A verse for you",
      clipboard: (quoted: string, reference: string, translation: BibleTranslation) => `${quoted}\n${reference} (${translation})`,
      // The button at the top of the Bible tab and the screen it opens.
      title: "Highlights and saved verses",
      views: { saved: "Saved", highlights: "Highlights" },
      // Since 2026-12-28 the list is open before anything is marked, so its empty page says how to begin.
      empty: "Tap a verse in the Bible to highlight or save it. It will be here.",
      emptySaved: "Verses you save will be here.",
      emptyHighlights: "Verses you highlight will be here.",
      offline: "Connect to the internet to read the verses that aren’t on this phone yet.",
      notIn: (translationName: string) => `Not in the ${translationName}.`,
      removeSaved: "Remove from saved",
      removeHighlight: "Remove highlight",
      a11y: {
        selected: (reference: string) => `${reference} selected. The actions are at the bottom of the screen.`,
        color: (name: string, chosen: boolean) => (chosen ? `${name}, chosen` : `Highlight ${name.toLowerCase()}`),
        clear: "Clear selection",
        views: "Highlights and saved verses",
        more: (reference: string) => `More for ${reference}`,
        openHint: "Opens the chapter at this passage",
        saveDay: (saved: boolean) => (saved ? "Saved, the verse of the day" : "Save the verse of the day"),
      },
    },
    // The Bible's search and the whole Bible on the phone (prompt 53). The owner approved the words (2026-12-24). What is typed is never sent.
    search: {
      // The Bible tab's button and the screen's title.
      title: "Search the Bible",
      placeholder: "A word, a verse or a book",
      hint: "Try “peace”, “John 3:16” or “Psalms”.",
      goTo: (reference: string) => `Go to ${reference}`,
      chapters: (book: string, n: number) => `${book} has ${n} ${n === 1 ? "chapter" : "chapters"}.`,
      books: "Books",
      plans: "Plans",
      verses: "Verses",
      some: "Verses with some of these words",
      none: (text: string, translationName: string) => `Nothing matches “${text}” in the ${translationName}.`,
      first: (n: number) => `These are the first ${n} verses. Add a word to find fewer.`,
      // No number before the first book: a "0%" that stands still says nothing.
      progress: (percent: number) => (percent === 0 ? "Getting the Bible ready…" : `Getting the Bible ready… ${percent}%`),
      // Both are said over the verses of the books that are already there, too.
      offline: "Connect to the internet to search the whole Bible.",
      failed: "We couldn’t get the whole Bible ready.",
      retry: "Try again",
      // The books' row.
      keep: "Keep the whole Bible on this phone",
      kept: "The whole Bible is on this phone",
      a11y: {
        count: (n: number) => `${n} ${n === 1 ? "verse" : "verses"}`,
      },
    },
    // The count of the year (prompt 59): a row under Completed and its sheet. Never "in a row", "so far", "keep going", "missed" or
    // "behind", never a goal, a share of the year or the date of the last day.
    year: {
      count: (n: number) => `${n} days with the Bible this year`,
      // The row's second line, for a week after a milestone.
      days: "Each one was time with God.",
      testament: {
        old: "You’ve read the whole Old Testament.",
        new: "You’ve read the whole New Testament.",
      } satisfies Record<BibleTestament, string>,
      hint: "Shows which days count",
      sheet: {
        title: "Your days with the Bible",
        count: (n: number) => `${n} days this year`,
        what: "A day counts when you keep a chapter open for a minute, mark a reading as read, or listen to a passage to the end.",
        up: "This number only goes up. A quiet day never takes anything away.",
        private: "GraceHush keeps the date, never what you read. No one else sees it.",
        milestone: (n: number) => `${n} days`,
        old: "The whole Old Testament",
        new: "The whole New Testament",
      },
    },
    a11y: {
      pickerHint: "Opens the books and chapters",
      findBook: "Find a book by its name",
      clearSearch: "Clear search",
      book: (name: string, chapters: number) => `${name}, ${chapters} ${chapters === 1 ? "chapter" : "chapters"}`,
      chapter: (n: number) => `Chapter ${n}`,
      // "Verse 16, marked, highlighted rose, saved. {words}": a reflection's passage, then the person's own marks (prompt 52).
      verse: (n: number, text: string, state: { marked: boolean; color: MarkColor | null; saved: boolean }) =>
        `${[
          `Verse ${n}`,
          ...(state.marked ? ["marked"] : []),
          ...(state.color !== null ? [`highlighted ${state.color}`] : []),
          ...(state.saved ? ["saved"] : []),
        ].join(", ")}. ${text}`,
      verseHint: "Selects this verse",
      backToReading: (place: string) => `Back to ${place}`,
      backToBooks: "Back to the books",
      loading: "Opening the chapter",
      askScholarPro: "Ask Scholar about this, Pro",
      move: (label: string, place: string) => `${label}, ${place}`,
    },
  },
  // Reading plans (prompt 45, release 1.3): the Plans tab, the wizard, a plan, a day's readings, Today's card and the
  // reminder. Every passage's words come from the server; these are the screens' own. A plan's name is built from its
  // arrangement and its span ("Traditional order · 1 year", utils/planName.ts). An unfinished day waits in its plan's
  // readings: never "missed", "behind" or "catch up" (Decision 3), never a count of what is left, nothing red.
  reading: {
    home: {
      // The plan opened last, on its card (2026-12-28): the plan by its name first, then today.
      yourPlan: "Your plan",
      today: (title: string) => `Today: ${title}`,
      todaysReading: "Today’s reading",
      readToday: "Read today’s Scripture",
      // Prompt 54: the invitation's button, in place of "Start a reading plan".
      findPlan: "Find a plan",
      inviteTitle: "Begin with a few minutes a day",
      inviteBody: "Read the whole Bible at your own pace, a little each day.",
      // Prompt 47: under the invitation's button and at the end of the plans, while reading groups are open.
      joinGroup: "Join a group",
      // The Plans tab (2026-12-28, the lead), after Bible.com's: its chips, and what each shows beside the plans themselves.
      chips: { mine: "My plans", find: "Find plans", completed: "Completed", friends: "Friends" },
      yourPlans: "Your plans",
      otherPlans: "Your other plans",
      findTitle: "Read the whole Bible",
      // Around New Year (utils/planCalendar.ts, `newYearOf`): the owner's yes, 2026-12-28.
      newYearTitle: (year: number) => `A Bible plan for ${year}`,
      newYearBody: "Read the whole Bible at a pace that fits your life.",
      noneCompleted: "Nothing completed yet",
      noneCompletedBody: "When you finish a plan, it stays here with its dates.",
      a11y: { chip: (label: string, chosen: boolean) => `${label}${chosen ? ", chosen" : ""}` },
    },
    // The hero's and a day's states.
    state: {
      notYet: (date: string, title: string) => `Your plan begins on ${date} with ${title}.`,
      done: "You’ve read today’s passages.",
      // A short plan (prompt 54): under the line above, once today's day is finished. The next day never opens by itself.
      nextReady: (day: number) => `Day ${day} is ready when you are.`,
      openPlan: "Open your plan",
      offlinePlan: "Connect to the internet to load this plan.",
      // Beyond the prompt's list: the server answered, and not with the plan (its file is missing or did not pass its checks).
      unavailablePlan: "We couldn’t load this plan. Try again.",
      offlinePassage: "Connect to the internet to read this passage.",
      unavailablePassage: "We couldn’t open this passage. Try again.",
      tryAgain: "Try again",
    },
    numbers: {
      dayOf: (day: number, total: number) => `Day ${day} of ${total}`,
      // What a plan has read (the lead, 2026-12-30): the days read of all the plan's days, the share of the plan that is,
      // beside the bar, and what a screen reader hears where a card says both in one label ("12 of 365 days read, 3 percent").
      daysRead: (read: number, total: number) => `${read} of ${total} ${total === 1 ? "day" : "days"} read`,
      percent: (percent: number) => `${percent}%`,
      readSpoken: (line: string, percent: number) => `${line}, ${percent} percent`,
      // How much of a day's readings is read.
      partRead: (read: number, total: number) => `${read} of ${total} read`,
      complete: "Complete",
    },
    names: {
      arrangement: {
        traditional: "Traditional order",
        chronological: "Chronological order",
        balanced: "Balanced reading",
      },
      span: { "6_months": "6 months", "1_year": "1 year", "2_years": "2 years", "3_years": "3 years", "4_years": "4 years" },
      plan: (arrangement: string, span: string) => `${arrangement} · ${span}`,
    },
    // The wizard: one header, three steps (four while reading groups are open, prompt 47), one Continue. The pace lines are the
    // honest ones (Decision 12).
    wizard: {
      title: "Start a reading plan",
      step: (n: number, total: number) => `Step ${n} of ${total}`,
      continue: "Continue",
      paceTitle: "Choose your reading pace",
      paceBody: "Pick a pace that feels right for your life.",
      pace: {
        "6_months": { title: "Bible in 6 months", body: "A focused season. 6 or 7 chapters a day, about 20 minutes." },
        "1_year": { title: "Bible in 1 year", body: "A steady, well-loved pace. About 3 chapters a day, about 10 minutes." },
        "2_years": { title: "Bible in 2 years", body: "A gentle pace. 1 or 2 chapters a day, about 5 minutes." },
        "3_years": { title: "Bible in 3 years", body: "An unhurried pace. About a chapter a day, 3 or 4 minutes." },
        "4_years": { title: "Bible in 4 years", body: "The slowest pace. A short passage a day, 2 or 3 minutes." },
      },
      orderTitle: "How would you like to journey through Scripture?",
      order: {
        traditional: "Read from Genesis to Revelation, in the order the books appear.",
        chronological: "Follow the events of the Bible in the order they happened.",
        balanced: "The Old and New Testaments every day, with Psalms and Proverbs woven in.",
      },
      // An order whose plan runs at this pace is a way to that plan, never a gray card (2026-12-28).
      following: "You’re following this plan.",
      followingOpen: "Tap to open it.",
      startTitle: "When would you like to begin?",
      // Since 2026-12-28 (the lead) a plan begins at its first day, today or on a date the person picks.
      startToday: "Start today",
      startTodayBody: (title: string) => `Begin today with ${title}.`,
      chooseDate: "Choose a date",
      chooseDateBody: "Pick the day you’d like to begin.",
      startOnBody: (date: string, title: string | null) => (title === null ? `Begin on ${date}.` : `Begin on ${date} with ${title}.`),
      remind: "Remind me each day",
      startPlan: "Start my plan",
      // Prompt 47 (draft 05), after the order while reading groups are open.
      howTitle: "How would you like to read?",
      alone: "Read on my own",
      aloneBody: "Follow a personal journey with your own private progress.",
      together: "Read together",
      togetherBody: "Read the Bible with your spouse, family, friends or church.",
    },
    plan: {
      readings: "Readings",
      // The first of the readings: today's card, under this eyebrow.
      today: "Today",
      showAll: "Show all earlier readings",
      // A short plan's page (prompt 54) lists every day in place of the earlier readings.
      allDays: "All the days",
      about: "About this plan",
      stop: "Stop this plan",
      stopTitle: (name: string) => `Stop ${name}?`,
      stopBody: "Your ticks for this plan will be removed. You can start it again at any time.",
      stopConfirm: "Stop plan",
      keepReading: "Keep reading",
      // Prompt 47: a plan read with a group, and one read alone that could be.
      withGroup: (name: string) => `With ${name}`,
      openGroup: "Open the group",
      withOthers: "Read this plan with others",
      stopGroupBody: (group: string) => `You’ll leave ${group} too. Your posts stay in the group.`,
      // Beyond the prompt's list: the same, while the group's name is not on this phone yet.
      stopGroupBodyUnnamed: "You’ll leave your group too. Your posts stay in the group.",
      stopOffline: "Connect to the internet to stop a plan you read with a group.",
    },
    day: {
      markComplete: "Mark as complete",
      complete: "Day complete",
      // 2026-12-26: every day ends in the person's own prayer, as the guided prayer does.
      speakPrayer: "Speak your prayer",
      writeAbout: "Write about this reading",
      // 2026-12-30 (the lead): while reading groups are open, a day of a plan through the whole Bible ends in its group's
      // discussion of that day instead of "Speak your prayer"; "Write about this reading" stays, and its page can speak too.
      comment: "Comment",
      comments: (count: number) => `Comments · ${count}`,
      sharedWith: (group: string) => `Shared with ${group}`,
      commentHint: "Opens your group’s discussion of this day",
      // The plan is read alone: the card the button opens.
      noGroup: {
        title: "No group for this plan yet",
        body: "Comments are shared with the people you read with. Start a group for this plan, or join one you’ve been invited to.",
        start: "Start a group",
        join: "Join a group",
      },
      wholeChapter: "Read the whole chapter",
    },
    // Today's card, between the deck of words and the capture bar, for the plan opened last.
    today: {
      title: "Continue your Bible reading",
      open: "Open today’s reading",
    },
    // A journey completed (prompt 49): the finish card on My plans, Today and the plan's screen, the way to the finished ones and
    // removing one. Every number is the data's, said with its label ("181 days read").
    finish: {
      title: "What a beautiful journey.",
      body: "You’ve read the whole Bible.",
      dates: (start: string, finish: string) => `From ${start} to ${finish}.`,
      again: "Begin the next journey",
      againHint: "Opens the start of a new journey on this plan",
      // A short plan's finish is quiet (prompt 54, Decision 12): what was read, and no numbers.
      shortTitle: (days: number) => `All ${days} days read.`,
      shortAgain: "Read it again",
      shortAgainHint: "Opens the plan",
      another: "Choose another plan",
      anotherHint: "Opens Find plans",
      glance: "Your journey at a glance",
      labels: { days: "days read", books: "books", chapters: "chapters" },
      tile: (number: string, label: string) => `${number} ${label}`,
      viewEarlier: "View earlier journeys",
      earlierHint: "Opens the plans you have finished",
      daysRead: (days: string) => `${days} days read`,
      close: "Close",
      closeHint: "Takes this card off Home",
      remove: "Remove this journey",
      removeTitle: (name: string) => `Remove ${name}?`,
      removeBody: "It leaves your completed plans, with the readings you marked. You can read the plan again at any time.",
      removeConfirm: "Remove",
      keep: "Keep it",
      // Prompt 47, Decision 21: a journey read with a group. The member stays in the group, and the next journey has begun.
      groupLine: "The reading cycle is complete, but your group reads on.",
      partOf: "You’re already part of it.",
      openGroup: "Open the group",
      openGroupHint: "Opens the group",
      thoughts: "thoughts shared",
    },
    notice: {
      duplicate: "You’re already following this plan.",
      // The plans through the whole Bible alone (2026-12-26): a short plan never counts.
      limit: "You can follow up to three plans through the whole Bible at a time. To start another, stop one first.",
      // Beyond the prompt's list: the server refused a start for another reason (a plan it does not have).
      failed: "We couldn’t start this plan. Try again later.",
      // The reminder's switch when notifications are off for GraceHush: the whole line opens the app's own page in the phone's
      // Settings. No name: the phone calls the app Bible there (2026-12-30).
      allowNotifications: "Allow notifications in Settings.",
    },
    // Find a plan (prompt 54): the shelf under Find plans, the Find screen and a short plan's page before it starts. The titles and
    // the sentences are GraceHush's own words, for the lead's approval; a plan without them does not compile. A title never leaves
    // the app: no notification, lock screen, event or log says what a short plan is about. `cover` is what the plan's cover says
    // (2026-12-23, PlanCover): its title again, the word the plan leads to in large letters and the rest small above it; a book's
    // says what the book is, and two seasons' how many days they have.
    find: {
      title: "Find a plan",
      seeAll: "See all",
      groups: {
        all: "All",
        saved: "Saved",
        feelings: "What you carry",
        life: "Your life",
        faith: "Faith",
        books: "Books of the Bible",
        seasons: "Seasons",
      },
      wholeBible: {
        title: "The whole Bible",
        body: "Your pace, from 6 months to 4 years",
        cover: { above: "The whole", word: "Bible" },
      },
      days: (n: number) => `${n} days`,
      minutes: (n: number) => (n === 1 ? "about a minute a day" : `about ${n} minutes a day`),
      start: "Start this plan",
      save: "Save for later",
      saved: "Saved",
      theDays: "The days",
      // 2026-12-26: at the foot of a plan's page, the other plans of its shelf.
      moreLikeThis: "More like this",
      day: (n: number) => `Day ${n}`,
      a11y: {
        loading: "Loading",
        seeAll: "See all plans",
        seeGroup: (group: string) => `See all, ${group}`,
        card: (title: string, line: string, saved: boolean) => `${title}, ${line}${saved ? ", saved" : ""}`,
        filter: (name: string, chosen: boolean) => `${name}${chosen ? ", chosen" : ""}`,
        saveHint: "Keeps this plan for later, until you start it",
        unsaveHint: "Takes this plan off your saved plans",
        startHint: "Begins the plan today",
        day: (day: string, title: string, passages: string, read: boolean) =>
          `${day}, ${title}, ${passages}${read ? ", read" : ""}`,
      },
      plans: {
        "short-01": { title: "Worry and peace", body: "Seven days for a mind that will not settle.", cover: { above: "Worry and", word: "Peace" } },
        "short-02": { title: "Grief and comfort", body: "Seven gentle days for a heart that is missing someone.", cover: { above: "Grief and", word: "Comfort" } },
        "short-03": { title: "Lonely and loved", body: "Five days for when it feels like nobody sees you.", cover: { above: "Lonely and", word: "Loved" } },
        "short-04": { title: "Fear and courage", body: "Seven days for the thing you are afraid of.", cover: { above: "Fear and", word: "Courage" } },
        "short-05": { title: "Anger and forgiveness", body: "Seven days for when you are hurt and angry. Forgiving someone never means staying where they hurt you.", cover: { above: "Anger and", word: "Forgiveness" } },
        "short-06": { title: "Tired and rest", body: "Five days to put something down.", cover: { above: "Tired and", word: "Rest" } },
        "short-07": { title: "Waiting on God", body: "Seven days for when the answer is slow.", cover: { word: "Waiting\non God" } },
        "short-08": { title: "Doubt and faith", body: "Seven days for honest questions.", cover: { above: "Doubt and", word: "Faith" } },
        "short-09": { title: "Shame and grace", body: "Five days for what makes you want to hide.", cover: { above: "Shame and", word: "Grace" } },
        "short-10": { title: "Thankful", body: "Seven days to notice what is good.", cover: { word: "Thankful" } },
        "short-11": { title: "Marriage", body: "Seven days for the two of you.", cover: { word: "Marriage" } },
        "short-12": { title: "Raising children", body: "Seven days for the people who raise them.", cover: { above: "Raising", word: "Children" } },
        "short-13": { title: "Work and calling", body: "Five days for the work in front of you.", cover: { above: "Work and", word: "Calling" } },
        "short-14": { title: "Friendship", body: "Five days for the people beside you.", cover: { word: "Friendship" } },
        "short-15": { title: "Money and enough", body: "Five days for when it does not seem to stretch.", cover: { above: "Money and", word: "Enough" } },
        "short-16": { title: "Making a decision", body: "Five days for a choice you have to make.", cover: { above: "Making a", word: "Decision" } },
        "short-17": { title: "New to faith", body: "Your first ten days with Jesus.", cover: { word: "New to\nfaith" } },
        "short-18": { title: "Who Jesus is", body: "Seven days to meet Him.", cover: { above: "Who", word: "Jesus is" } },
        "short-19": { title: "Learning to pray", body: "Seven days to start talking with God.", cover: { above: "Learning to", word: "Pray" } },
        "short-20": { title: "Listening to God", body: "Five quiet days to listen.", cover: { word: "Listening\nto God" } },
        "short-21": { title: "The Holy Spirit", body: "Seven days with the Helper Jesus promised.", cover: { above: "The Holy", word: "Spirit" } },
        "short-22": { title: "John", body: "The life of Jesus, a chapter a day.", cover: { above: "The Gospel of", word: "John" } },
        "short-23": { title: "Philippians", body: "Paul’s glad letter from prison, to friends he hopes to see again.", cover: { above: "The letter to the", word: "Philippians" } },
        "short-24": { title: "James", body: "Faith you can see, in five days.", cover: { above: "The letter of", word: "James" } },
        "short-25": { title: "Ruth", body: "A story of loss and kindness, in four days.", cover: { above: "The book of", word: "Ruth" } },
        "short-26": { title: "Ephesians", body: "Who God says you are, in six days. Loving someone never means letting them hurt you.", cover: { above: "The letter to the", word: "Ephesians" } },
        "short-27": { title: "The Sermon on the Mount", body: "Seven short parts of Jesus’ best-known teaching. Loving an enemy never means staying where they hurt you.", cover: { above: "The Sermon on the", word: "Mount" } },
        "short-28": { title: "Psalms for hard days", body: "Fourteen prayers for when it is all too much.", cover: { word: "Psalms for\nhard days" } },
        "short-29": { title: "Advent", body: "Twenty-four days of waiting, from an old promise to the manger.", cover: { word: "Advent" } },
        "short-30": { title: "Christmas", body: "Twelve days with the child who came for us.", cover: { above: "Twelve days of", word: "Christmas" } },
        "short-31": { title: "New year", body: "Seven days to begin again.", cover: { word: "New year" } },
        "short-32": { title: "Lent", body: "Forty days on the road with Jesus, most of them in Luke.", cover: { above: "Forty days of", word: "Lent" } },
        "short-33": { title: "Holy Week", body: "From Palm Sunday to Easter, one day at a time.", cover: { word: "Holy Week" } },
        "short-34": { title: "Easter", body: "Seven days with the risen Jesus.", cover: { word: "Easter" } },
      } satisfies Record<ShortPlanId, { title: string; body: string; cover: CoverWords }>,
    },
    // Listening to the day's readings (prompt 46): the cards' round play button (it says the title), the player on a day's
    // screen and its states.
    listen: {
      title: "Listen to the day’s readings",
      preparing: "Preparing the audio…",
      offline: "Connect to the internet to listen.",
      failed: "We couldn’t play this reading.",
      off: "Listening isn’t available right now.",
      ticks: "Listening to a reading to the end ticks it too.",
      speed: (rate: number) => `${rate}×`,
      // The lock screen's second line: the app's name and the plan's, or a short plan's day alone ("Day 3 of 7", prompt 54).
      lockScreen: (plan: string) => `GraceHush • ${plan}`,
    },
    a11y: {
      // The tick beside a reading, a checkbox: "Genesis 24, read".
      tick: (label: string, read: boolean) => `${label}, ${read ? "read" : "not read"}`,
      back: "Back",
      close: "Close",
      heroHint: "Opens today’s reading",
      planHint: "Opens the plan",
      dayHint: "Opens the day’s readings",
      stepDots: (step: number, total: number) => `Step ${step} of ${total}`,
      pace: (title: string, chosen: boolean) => `${title}${chosen ? ", chosen" : ""}`,
      reminder: (on: boolean) => `Remind me each day, ${on ? "on" : "off"}`,
      reminderTime: (time: string) => `Reminder time, ${time}`,
      settingsHint: "Opens the phone’s Settings",
      // The player (prompt 46).
      listenHint: "Opens today’s readings and reads them aloud.",
      play: "Play the day’s readings",
      pause: "Pause",
      previous: "Previous reading",
      next: "Next reading",
      speed: (rate: number) => `Speed, ${rate}×`,
      scrubber: "Listening position",
      heard: (elapsed: string, total: string) => `${elapsed} of ${total}`,
    },
  },
  // Reading groups (prompt 47): creating, joining, the group's space, its menus and sheets. Approved by the owner (2026-12-26); the
  // heavy sheet's two lines still wait for the readers. Lines beyond the prompt's list are marked.
  groups: {
    create: {
      title: "Create a reading group",
      nameLabel: "Group name",
      appearAs: "You’ll appear as",
      // 2026-12-31: only a word of the server's short list refuses a name; a discoverable group's description is checked as a post is.
      refused: "This name or description can’t be used. Please try different words.",
      refusedName: "This name can’t be used. Please try a different one.",
      refusedDescription: "This description can’t be used. Please try different words.",
      privacy: "Private: only people with your invitation can join.",
      create: "Create group",
      offline: "Connect to the internet to create a group.",
      // Prompt 50, while groups anyone can find are open: draft 06's cards in place of the privacy line. Private says "your
      // invitation" (a link or a code), and "Request to join" says "welcome", the leader's button.
      findTitle: "Who can find your group?",
      private: "Private",
      privateLine: "Only people with your invitation can find this group.",
      discoverable: "Discoverable",
      discoverableLine: "Anyone on GraceHush can find this group.",
      joinTitle: "Who can join?",
      request: "Request to join",
      requestLine: "People can ask to join, and you can welcome them.",
      anyone: "Anyone can join",
      anyoneLine: "Anyone who finds the group can join right away.",
      description: "Description (optional)",
      descriptionLine: "Anyone who finds your group can read this.",
    },
    rules: {
      line: "By taking part you agree to the group rules: kind words, and no harassment, hate, sexual content, threats, spam or anyone’s private details. GraceHush removes anyone who breaks them.",
      read: "Read the rules",
      readHint: "Opens the group rules in your browser",
    },
    join: {
      title: "Join a group",
      enterTitle: "Enter your invitation code",
      codeLabel: "Invitation code",
      // Beyond the prompt's list: the button under the code field.
      find: "Find the group",
      joinGroup: "Join the group",
      // Prompt 48, Decision 5: the three sharing switches start on.
      sharing:
        "Members will see your name in groups, your profile picture, what you post and, unless you turn it off, when you finish a day’s reading and how many days you’ve read. Your journal, prayers and reflections are never shared.",
      // 2026-12-30: before joining, for someone who reads the group's plan on their own. The plan is kept and follows the group.
      ownPlan: "You already read this plan on your own. When you join, your plan follows the group’s days. What you’ve read stays read.",
      invalid: "This invitation isn’t valid anymore.",
      full: "This group is full.",
      otherGroup: "You’re reading this plan with another group. To join, leave that group first.",
      planLimit: "You can follow up to three plans through the whole Bible at a time. To join, stop one first.",
      closed: "Reading groups aren’t open yet.",
      barred: (email: string) => `You can’t take part in reading groups. If you think this is a mistake, write to ${email}.`,
      // Beyond the prompt's list.
      offline: "Connect to the internet to join a group.",
      limit: "You’ve made or joined several groups today. Try again tomorrow.",
      failed: "We couldn’t do this just now. Try again.",
    },
    group: {
      today: "Today",
      discussion: "Discussion",
      members: "Members",
      // 2026-12-31 (the lead): Members is a row of the group's menu and a page of its own; the leader's row says who waits.
      membersAsking: (n: number) => `Members · ${n} asking to join`,
      // 2026-12-31 (the lead): the reminder is a row of the group's menu; while it is on the row says when.
      remindAt: (time: string) => `Remind me each day · ${time}`,
      memberCount: (n: number) => (n === 1 ? "1 member" : `${n} members`),
      // "3 members · Traditional order · 1 year", in white on the painting.
      heading: (members: string, plan: string) => `${members} · ${plan}`,
      todaysReading: (title: string) => `Today’s reading: ${title}`,
      // Beyond the prompt's list: an earlier day's thread, opened with the chevrons.
      dayReading: (day: number, title: string) => `Day ${day}: ${title}`,
      begins: (date: string) => `The group begins on ${date}.`,
      empty: "No one has shared yet. What stood out to you?",
      composer: "Share what stood out to you today…",
      // Beyond the prompt's list: the composer while a reply is written, with the way back to a post.
      replyComposer: (name: string) => `Reply to ${name}…`,
      cancelReply: "Cancel reply",
      send: "Send",
      reply: "Reply",
      report: "Report",
      block: "Block",
      delete: "Delete",
      remove: "Remove",
      leader: "Leader",
      former: "Former member",
      invite: "Invite",
      inviteMessage: (link: string, code: string) => `Read the Bible with me on GraceHush: ${link} Invitation code: ${code}`,
      changeName: "Change my name in groups",
      leave: "Leave the group",
      rename: "Rename",
      newCode: "New invitation code",
      handOver: "Hand over",
      deleteGroup: "Delete the group",
      // Beyond the prompt's list: the Save of the rename and name sheets, and a group that cannot be opened offline.
      save: "Save",
      cancel: "Cancel",
      offline: "Connect to the internet to open this group.",
      failed: "We couldn’t open this group. Try again.",
      // Beyond the prompt's list: a day's posts that cannot be had (offline, or the server did not answer).
      threadOffline: "Connect to the internet to see this day’s posts.",
      threadFailed: "We couldn’t load this day’s posts. Pull down to try again.",
    },
    confirm: {
      leaveTitle: (group: string) => `Leave ${group}?`,
      leaveBody: "Your posts stay in the group under your name, marked Former member. You’ll keep reading the plan on your own.",
      leaveLeaderBody: "The member who joined first after you will lead the group.",
      leave: "Leave",
      deleteTitle: (group: string) => `Delete ${group}?`,
      deleteBody: "Its posts go, for everyone. Every member keeps reading the plan on their own.",
      delete: "Delete",
      newCodeTitle: "Make a new invitation code? The old link will stop working.",
      newCode: "Make a new code",
      handTitle: (group: string, name: string) => `Hand ${group} to ${name}?`,
      hand: "Hand over",
      removeTitle: (name: string) => `Remove ${name}?`,
      removeBody: "They won’t be able to join this group again.",
      remove: "Remove",
      deletePostTitle: "Delete this post?",
      deletePost: "Delete",
      removePostTitle: "Remove this post?",
      keep: "Keep it",
    },
    post: {
      refused: "This can’t be posted in the group.",
      failed: "We couldn’t post this just now. Try again.",
      link: "Links can’t be shared in a group yet.",
      offline: "Connect to the internet to post.",
      notMember: "You’re no longer in this group.",
      deleted: "This group was deleted.",
      // Beyond the prompt's list: an action of the menus or a sheet that did not go through, and the ones that need the internet.
      actionFailed: "That didn’t go through. Try again.",
      actionOffline: "Connect to the internet to do this.",
      limit: "You’ve shared a lot today. Try again tomorrow.",
    },
    // A heavy post or name: the sheet for its writer alone. The readers may change these words; the sheet shows nothing else but
    // the help line.
    heavy: {
      line: "What you wrote is safe here. It hasn’t been shared with the group.",
      second: "You don’t have to carry this alone.",
      keep: "Keep it in my journal",
      close: "Close",
      keepHint: "Opens a private entry with your words",
    },
    report: {
      title: "Report",
      reasons: {
        unkind: "Unkind or hurtful",
        inappropriate: "Inappropriate",
        spam: "Spam",
        worried: "I’m worried about this person",
      },
      // Prompt 50b: reports are answered by the server at once, by fixed rules, and nobody is told who reported. A worry is care
      // for a person, so its thanks speaks of them; the help line above it is for the reporter to pass on.
      thanks: (email: string) =>
        `Thank you for telling us. GraceHush acts on reports automatically, and no one is told who reported. You can also write to ${email}.`,
      thanksWorried: (email: string) =>
        `Thank you for caring. If you know this person, reaching out yourself can mean a lot. You can also write to ${email}.`,
      done: "Done",
    },
    block: {
      title: (name: string) => `Block ${name}?`,
      body: "You won’t see each other’s posts in any group. They won’t be told.",
      confirm: "Block",
      blockedPeople: "Blocked people",
      unblock: "Unblock",
      none: "You haven’t blocked anyone.",
    },
    profile: {
      group: "Reading groups",
      support: (email: string) => `Questions about a group? Write to ${email}.`,
    },
    // Prompt 48: a member's Sharing and notifications (draft 9 without its Save button), opened from the group's menu. The
    // notifications' own words are made on the server (supabase/functions/_shared/push/words.ts).
    sharing: {
      title: "Sharing and notifications",
      line: "Choose what you’d like to share with this group.",
      finished: "Share when I finish a day’s reading",
      finishedLine: "Let the group see when you finish each day’s reading.",
      progress: "Share how many days I’ve read",
      progressLine: "Let the group see how many days of the plan you’ve read.",
      encouragement: "Let members encourage me",
      encouragementLine: "Receive a short word of encouragement from your group.",
      notifications: "Notifications",
      notificationsLine: "Replies to your posts and encouragement from this group.",
      never: "Your journal, prayers and reflections are never shared.",
      // Reused: notifications off for GraceHush (Profile's words), the way to Settings, a switch that did not change, and the
      // screen offline.
      denied: "Notifications are off for GraceHush.",
      openSettings: "Open Settings",
      failed: "That didn’t go through. Try again.",
      offline: "Connect to the internet to do this.",
    },
    // The question after a group is created or joined, on a phone that never answered it (Decision 9).
    ask: {
      line: "Get a note when someone in your group replies to you or encourages you.",
      allow: "Allow notifications",
      notNow: "Not now",
    },
    // What a member shares, under their name in Members: "Read today · 12 days read".
    facts: {
      readToday: "Read today",
      daysRead: (n: number) => (n === 1 ? "1 day read" : `${n} days read`),
      both: (readToday: string, daysRead: string) => `${readToday} · ${daysRead}`,
    },
    // Encouragement (Decision 8): three fixed lines, never free text. The server keeps the same three by key, and a test keeps
    // them equal (supabase/tests/reading-groups/app.cjs).
    encourage: {
      encourage: "Encourage",
      encouraged: "Encouraged",
      title: (name: string) => `Encourage ${name}`,
      lines: {
        keep_going: "Keep going. You’re doing well.",
        praying: "Praying for you today.",
        together: "So glad we’re reading together.",
      },
      from: (name: string, line: string) => `Encouragement from ${name}: ${line}`,
      already: "You’ve already encouraged them today.",
      notWelcome: "They aren’t receiving encouragement right now.",
    },
    // Prompt 50: the leader's "Who can find this group" (a sheet with Create's cards, the description and Save), and Decision
    // 5's refusals, shown above "Create group" or in the sheet.
    listing: {
      title: "Who can find this group",
      tooNew: "You can make a group discoverable once your account is a week old.",
      refused: "This group can’t be made discoverable.",
    },
    // Prompt 50c: a leader may read posts before the group does. Approved by the owner; the readers see it on prompt 57's page.
    // "Keep it in my journal" and "Delete" are the heavy sheet's and a post's own.
    approval: {
      // The group's menu, and what it asks before it turns the switch on or off.
      turnOn: "Approve posts first",
      turnOff: "Stop approving posts",
      onTitle: "Read every post before the group does?",
      onBody:
        "New posts wait for your answer, for up to 7 days. GraceHush still checks every post first, and helps anyone who may be in danger.",
      on: "Turn on",
      notNow: "Not now",
      offTitle: "Stop approving posts?",
      offBody: "New posts show at once. The ones already waiting still need your answer.",
      off: "Stop",
      keepOn: "Keep it on",
      // The leader's list, at the top of the Discussion.
      waitingForYou: "Waiting for you",
      replyTo: (name: string) => `Reply to ${name}`,
      approve: "Approve",
      decline: "Decline",
      showAll: "Show all",
      gone: "This post isn’t waiting anymore.",
      // The writer's own post, at the end of its day.
      waiting: "Waiting for your leader",
      declined: "Your leader didn’t share this one. Only you can see it.",
      unanswered: "No one answered in time, so this wasn’t shared. Only you can see it.",
      // Under the composer, for every member but the leader.
      composer: "Your leader reads posts before the group sees them.",
    },
    // Prompt 50: Find a group, a found group's page, and the leader's requests in Members.
    find: {
      title: "Find a group",
      search: "Search by name",
      all: "All",
      // Beyond the prompt's list: the order chips, shorter than the plans' own names ("Traditional order").
      arrangements: { traditional: "Traditional", chronological: "Chronological", balanced: "Balanced" },
      // "Traditional order · 1 year · 12 members", with the group's memberCount.
      planLine: (plan: string, members: string) => `${plan} · ${members}`,
      ledBy: (name: string) => `Led by ${name}`,
      showMore: "Show more",
      none: "No groups found.",
      offline: "Connect to the internet to find a group.",
      failed: "We couldn’t load groups. Try again.",
      ask: "Ask to join",
      sent: "Your request was sent.",
      notTaking: "This group isn’t taking new members right now.",
      reportGroup: "Report this group",
      asking: "Asking to join",
      welcome: "Welcome",
      decline: "Decline",
      cantJoin: (name: string) => `${name} can’t join right now.`,
      // Decision 6's words for a group the person is in (a row of Find, or its page).
      openGroup: "Open the group",
      // Beyond the prompt's list: an action of this step after the server's second switch went off, and the day's limit of
      // requests (Decision 12).
      closed: "Finding groups isn’t open yet.",
      askLimit: "You’ve asked to join several groups today. Try again tomorrow.",
    },
    a11y: {
      heart: (count: number, mine: boolean) =>
        `Heart, ${count} ${count === 1 ? "heart" : "hearts"}${mine ? ", including yours" : ""}`,
      heartHint: (mine: boolean) => (mine ? "Takes your heart back" : "Gives this post a heart"),
      postMenu: (name: string) => `Options for the post by ${name}`,
      memberMenu: (name: string) => `Options for ${name}`,
      groupMenu: "Group options",
      // 2026-12-31: the same button while someone asks to join (the leader's dot on it).
      groupMenuAsking: (n: number) => `Group options, ${n === 1 ? "1 person is" : `${n} people are`} asking to join`,
      earlierDay: "Earlier day",
      laterDay: "Later day",
      segment: (label: string, chosen: boolean) => `${label}${chosen ? ", chosen" : ""}`,
      reason: (label: string) => label,
      member: (name: string, leader: boolean) => `${name}${leader ? ", leader" : ""}`,
      unblock: (name: string) => `Unblock ${name}`,
      openGroupRow: (name: string) => `Open the group, ${name}`,
      // Beyond the prompt's list: a post's Reply button, and the control over the group's parts (two since 2026-12-31).
      reply: (name: string) => `Reply to ${name}`,
      sections: "Group sections",
      // Prompt 48: a sharing switch with its state, Encourage with the member's name (and the line already sent), a line to
      // send, and the way to Settings.
      sharingSwitch: (label: string, on: boolean) => `${label}, ${on ? "on" : "off"}`,
      encourage: (name: string) => `Encourage ${name}`,
      encouraged: (name: string) => `Encouraged ${name} today`,
      encourageLine: (line: string) => `Send: ${line}`,
      settingsHint: "Opens the phone’s Settings",
      // Prompt 50: Find's search field and its clear button, and a request's two buttons with the asker's name.
      findSearch: "Search groups by name",
      clearSearch: "Clear search",
      welcome: (name: string) => `Welcome ${name}`,
      decline: (name: string) => `Decline ${name}`,
      // Prompt 50c: the Discussion's tab with its number, and the two answers to a post that waits.
      discussionWaiting: (n: number) => `Discussion, ${n} ${n === 1 ? "post" : "posts"} waiting for you`,
      approvePost: (name: string) => `Approve the post by ${name}`,
      declinePost: (name: string) => `Decline the post by ${name}`,
    },
  },
  // Friends (prompt 55): a chip of the Plans tab and its two screens. Approved by the owner; the readers see it on prompt 57's
  // page. The two notifications' words are made on the server (supabase/functions/_shared/push/words.ts).
  friends: {
    // The one card of someone who is not in Friends yet.
    start: {
      title: "Pray and read with friends",
      body: "Add the people you pray and read with. You both say yes before you are friends.",
      waiting: (n: number) =>
        n === 1 ? "1 person would like to be your friend." : `${n} people would like to be your friends.`,
      begin: "Get started",
    },
    setup: {
      title: "Your name for friends",
      label: "Friends see you as",
      sharing:
        "Friends see this name and your profile picture, and nothing else unless you share it. Your journal, prayers and reflections are never shared.",
      rules:
        "By adding friends you agree to the group rules: kind words, and no harassment, hate, sexual content, threats, spam or anyone’s private details. GraceHush removes anyone who breaks them.",
      start: "Start",
      refused: "This name can’t be used.",
    },
    invite: {
      title: "Invite a friend",
      body: "Send your link to someone you pray or read with. When they accept, you’re friends. Each link is for one person.",
      share: "Share my link",
      code: (code: string) => `Your code: ${code}`,
      haveCode: "Have a code?",
      message: (link: string, code: string) =>
        `Let’s pray and read the Bible together on GraceHush: ${link} Or type this code in the app: ${code}. It works once.`,
      limit: "You’ve made a lot of links today. Try again tomorrow.",
    },
    add: {
      title: "Add a friend",
      codeLabel: "Friend code",
      find: "Find",
      add: (name: string) => `Add ${name} as a friend`,
      // From a link: its sender has said yes by sending it (2026-12-31).
      accept: (name: string) => `Accept ${name} as a friend`,
      asked: (name: string) => `Your request was sent. You’ll be friends when ${name} says yes.`,
      friends: (name: string) => `You and ${name} are friends.`,
      own: "This is your own link. Share it with someone you pray or read with.",
      // The same for a code nobody has, a block and a barred person, so a block is never told.
      invalid: "This invitation isn’t valid anymore. A link works once, so ask for a new one.",
    },
    requests: {
      line: "Would like to be your friend",
      accept: "Accept",
      notNow: "Not now",
      gone: "This request isn’t there anymore.",
    },
    people: {
      title: "People you may know",
      line: (group: string) => `Reads with you in ${group}`,
      add: "Add",
      asked: "Request sent",
      showAll: "Show all",
      cantAdd: "You can’t add them right now.",
    },
    list: {
      title: "Your friends",
      since: (monthYear: string) => `Friends since ${monthYear}`,
      seenAs: (name: string) => `Friends see you as ${name}`,
      options: "Friends options",
      changeName: "Change my name",
      newLink: "Make a new code",
      notificationsOff: "Turn notifications off",
      notificationsOn: "Turn notifications on",
      leave: "Leave Friends",
      remove: "Remove friend",
      block: "Block",
      report: "Report",
    },
    confirm: {
      removeTitle: (name: string) => `Remove ${name}?`,
      removeBody: "You won’t be friends anymore. They won’t be told.",
      blockTitle: (name: string) => `Block ${name}?`,
      blockBody: "You won’t be friends anymore, and you won’t see each other’s posts in any group. They won’t be told.",
      newLinkTitle: "Make a new code? The old code and every link you’ve sent will stop working.",
      leaveTitle: "Leave Friends?",
      leaveBody: "Your friends, your requests and your link go. Your journal stays as it is.",
    },
    report: {
      line: (name: string) => `Reporting ${name} also ends your friendship and blocks them. They won’t be told.`,
      // Beyond the prompt's list: with someone who only asked there is no friendship to end.
      askerLine: (name: string) => `Reporting ${name} also blocks them. They won’t be told.`,
    },
    // The first line of the private sheet after a heavy name; the rest of it is the groups' own.
    heavy: "What you wrote is safe here. It hasn’t been shared with anyone.",
    // The question before the phone's own, so it says everything a yes is for (prompt 56 added prayer).
    notify: "Get a note when someone would like to be your friend, asks you to pray, or prays for you.",
    errors: {
      offline: "Connect to the internet to see your friends.",
      closed: "Friends isn’t open yet.",
      barred: (email: string) => `You can’t take part in Friends. If you think this is a mistake, write to ${email}.`,
      cantAdd: (email: string) => `You can’t add friends right now. If you think this is a mistake, write to ${email}.`,
      full: "One of you already has all the friends GraceHush allows.",
      limit: "You have many requests waiting. Try again when someone has answered.",
      // Beyond the prompt's list: over "Try again", when the friends could not be loaded.
      failed: "We couldn’t load your friends.",
    },
    // Prompt 56: pray for each other.
    prayer: {
      ask: "Ask friends to pray",
      field: "What would you like prayer for?",
      who: "Who sees it",
      all: "All my friends",
      choose: "Choose friends",
      keep: "Keep it in my Prayers too",
      days: "Your friends see this for 30 days, or until you remove it.",
      share: "Share",
      // Shared, and the phone could not save the copy.
      notKept: "Your request was shared. We couldn’t keep a copy in your Prayers.",
      askedTitle: "Asked of you",
      pray: "I prayed",
      prayedToday: "You prayed today",
      mineTitle: "Your requests",
      sharedWith: (n: number) => (n === 1 ? "Shared with 1 friend" : `Shared with ${n} friends`),
      // The friends who prayed, the latest first: "Anna, Ben and Carol prayed for you.", and after the ones named, "and 4 more".
      prayedFor: (names: string[], more: number) => `${namesAnd(names, more)} prayed for you.`,
      ended: "No longer shown to your friends.",
      markAnswered: "Mark as answered",
      remove: "Remove",
      removeTitle: "Remove this request?",
      removeBody: "Your friends won’t see it anymore.",
      answered: "Answered",
      answerLine: "Share how it was answered (optional)",
      // The kindness check, on a request and on an answer's line.
      refused:
        "This can’t be shared with your friends. Please leave out anything unkind, contact details, and anything told in confidence.",
      // The first line of the private sheet; the rest of it is the groups' own.
      heavy: "What you wrote is safe here. It hasn’t been shared with your friends.",
      errors: {
        failed: "We couldn’t share this just now. Try again.",
        link: "Links can’t be shared in a request.",
        limit: "You’ve shared a lot today. Try again tomorrow.",
        nobody: "Choose at least one friend.",
        offline: "Connect to the internet to share a request.",
        gone: "This request isn’t there anymore.",
      },
      a11y: {
        pray: (name: string) => `I prayed for ${name}`,
        prayedToday: (name: string) => `You prayed for ${name} today`,
        menu: "Options for your request",
      },
    },
    // Prompt 57: what friends share, and the bell.
    feed: {
      // The cell under a chosen verse, and the button under a finished plan and in the question.
      cell: "Friends",
      share: "Share with friends",
      verseBody: (several: boolean) =>
        `Your friends will see ${several ? "these verses" : "this verse"} for 30 days, or until you share three more things.`,
      planBody: "Your friends will see that you finished this plan, for 30 days or until you share three more things.",
      notNow: "Not now",
      shared: "Shared with your friends.",
      title: "What friends shared",
      you: "You",
      verse: (several: boolean) => (several ? "Shared some verses" : "Shared a verse"),
      plan: "Finished a reading plan",
      // On one's own alone, the latest first, as on a prayer request.
      hearts: (names: string[], more: number) => `${namesAnd(names, more)} put a heart on this.`,
      remove: "Remove",
      removeTitle: "Remove this?",
      removeBody: "Your friends won’t see it anymore.",
      // The bell's lines are the notifications' own words, where there is one (supabase/functions/_shared/push/words.ts).
      bell: {
        title: "From your friends",
        lines: {
          request: (name: string) => `${name} would like to be friends.`,
          friend: (name: string) => `${name} is now your friend.`,
          asked: (name: string) => `${name} asked you to pray.`,
          prayed: (name: string) => `${name} prayed for you.`,
          answered: (name: string) => `${name}’s prayer was answered.`,
          hearted: (name: string) => `${name} put a heart on what you shared.`,
        },
        empty: "When a friend asks you to pray, prays for you or puts a heart on what you shared, it shows here.",
      },
      errors: {
        offline: "Connect to the internet to share with your friends.",
        failed: "We couldn’t share this just now. Try again.",
        nobody: "Add a friend first, in Friends on the Plans tab.",
        heart: "We couldn’t send your heart. Try again.",
      },
      a11y: {
        // A card is read as one: "Anna shared a verse. Today, 3:12 PM."
        card: (who: string, what: string, time: string) =>
          `${who} ${what.charAt(0).toLowerCase()}${what.slice(1)}. ${time}.`,
        verseHint: "Opens the chapter",
        heart: (name: string, given: boolean) =>
          given ? `Take back your heart from what ${name} shared` : `Put a heart on what ${name} shared`,
        menu: "Options for what you shared",
        bell: (something: boolean) => (something ? "From your friends, something new" : "From your friends"),
        fresh: "New",
      },
    },
    profile: "Groups and friends",
    a11y: {
      waiting: (n: number) => `Friends, ${n} ${n === 1 ? "person is" : "people are"} waiting for your answer`,
      // A row read as one: "Anna, friends since December 2026".
      person: (name: string, line: string) => `${name}, ${line.charAt(0).toLowerCase()}${line.slice(1)}`,
      accept: (name: string) => `Accept ${name}`,
      notNow: (name: string) => `Not now, ${name}`,
      add: (name: string) => `Add ${name}`,
      asked: (name: string) => `Request sent to ${name}`,
      // A code is read letter by letter.
      code: (code: string) => `Your code: ${[...code].join(" ")}`,
    },
  },
  // Profile & Settings (step 15). Row titles are Title Case as in the design, subtitles and dialog buttons are
  // sentence case, and the group labels are stored in sentence case (the eyebrow style uppercases them).
  profile: {
    // The back chevron (prompt 43): Profile is a screen opened from the profile picture, and its title is copy.tabs.profile.
    back: "Back",
    loading: "Loading your profile",
    account: {
      friend: "Friend",
    },
    plan: {
      freeTitle: "GraceHush Free",
      proTitle: "GraceHush Pro",
      badgeActive: "Active plan",
      badgeTrial: "Free trial",
      usage: (used: number, limit: number) => `${used} of ${limit} audio devotionals used this week`,
      resets: (resetDay: string) => `Resets ${resetDay}`,
      unlimited: "Unlimited audio devotionals.",
      upsell: {
        chip: "Premium",
        body: "Unlimited audio devotionals, whenever you need them.",
        // The button says "Upgrade to Pro" when the store would not offer this user a free trial (isTrialEligible).
        actionTrial: "Start free trial",
        actionUpgrade: "Upgrade to Pro",
      },
      manage: "Manage subscription",
      restore: "Restore purchases",
      restored: "Your purchase is restored.",
      restoreNone: "We didn’t find a previous purchase for this account.",
      restoreError: "We couldn’t restore your purchases. Please try again.",
    },
    groups: {
      preferences: "Preferences",
      notifications: "Notifications & storage",
      privacy: "Privacy & account",
      about: "About",
    },
    // "Daily Reminders, Morning 8:00 AM • Afternoon 1:00 PM • Evening 8:00 PM". The caller formats the times.
    rowLabel: (title: string, summary: string) => `${title}, ${summary}`,
    reminders: {
      title: "Daily Reminders",
      // The space before AM or PM is a non-breaking one, so a long summary wraps between times and never
      // leaves "3:00" and "PM" on two lines.
      summary: (times: { name: string; time: string }[]) =>
        times.map(({ name, time }) => `${name} ${time.replace(" ", " ")}`).join(" • "),
      // The bullets are read aloud as "bullet", so the spoken label uses commas.
      spoken: (times: { name: string; time: string }[]) => times.map(({ name, time }) => `${name} ${time}`).join(", "),
      timezone: (zone: string) => `Times use your phone’s time zone (${zone}).`,
      showHint: "Shows the times",
      hideHint: "Hides the times",
    },
    ambient: {
      title: "Ambient Soundscape",
      // The volume is left out while the sound is off (percent is null): "Soft Rain, 50% volume" or "Off".
      summary: (label: string, percent: number | null) => (percent === null ? label : `${label}, ${percent}% volume`),
      // Since 2026-11-20 every reflection made on the phone starts with Gentle Piano at 100% (NEW_REFLECTION_AMBIENT).
      helper: "Your new reflections start with Gentle Piano at 100%. Other devotionals start with the sound you choose here.",
      showHint: "Shows the sounds",
      hideHint: "Hides the sounds",
      // The preview (step 27): a few seconds of the chosen sound, while no devotional is playing.
      preview: "Preview",
      previewLabel: (label: string) => `Preview ${label}`,
      stop: "Stop",
      stopLabel: "Stop the preview",
      previewBlocked: "Pause your devotional to preview.",
    },
    affirmations: {
      title: "Daily Affirmations",
      subtitle: "A notification at each reminder time.",
    },
    notifications: {
      deniedTitle: "Notifications are off for GraceHush.",
      deniedBody: "Turn them on in Settings to receive your affirmations.",
      openSettings: "Open Settings",
      undeterminedTitle: "Allow notifications to receive your affirmations.",
      allow: "Allow notifications",
    },
    sync: {
      title: "Offline Reflections",
      status: (synced: number, pending: number) => `${synced} synced, ${pending} pending`,
      label: (synced: number, pending: number) => `Offline Reflections, ${synced} synced, ${pending} pending`,
    },
    // The live talk's two rows (step 39): Scholar's voice under Preferences, and the ElevenLabs permission under Privacy.
    scholarVoice: {
      title: "Scholar’s Voice",
      helper: "The voice Scholar speaks with in a live talk and when it reads an answer aloud.",
      showHint: "Shows the voices",
      hideHint: "Hides the voices",
    },
    voicePermission: {
      title: "Share Your Voice with ElevenLabs",
      on: "On. ElevenLabs speaks Scholar’s answers in the voice you chose, and hears your voice in a live talk.",
      off: "Off. Live talks are off, and Listen reads answers in the voice of your devotionals.",
    },
    // The AI permission's switch (2026-11-03): New Entry asks first, and this is where it is changed afterwards.
    aiPermission: {
      title: "Share with Google’s AI",
      on: "On. Your words and recordings go to Google so GraceHush can write for you.",
      off: "Off. GraceHush can’t prepare reflections or answer in Scholar.",
    },
    analytics: {
      title: "Share Usage Data",
      subtitle: "Not linked to your account. Never your words, prayers or recordings.",
    },
    privacy: {
      exportTitle: "Export Journal",
      exportSubtitle: "Download a copy of your entries and prayers.",
      deleteTitle: "Delete Account",
      deleteSubtitle: "Permanently remove your account and data.",
      // The finished export (step 31): the Export Journal row itself becomes the download while its one-hour link lives.
      // `exportReady` is what a screen reader hears when it becomes ready.
      exportReady: "Your export is ready.",
      exportReadySubtitle: "Your export is ready. Tap to download.",
      downloadLabel: "Download your journal export",
      downloadHint: "Opens the download in your browser.",
      exportPartial: "Some audio didn’t fit. The README in your download lists it.",
    },
    about: {
      help: "Help & Feedback",
      helpHint: "Opens your email app",
      privacyPolicy: "Privacy Policy",
      healthDataPolicy: "Consumer Health Data Privacy Policy",
      terms: "Terms of Use",
      pageHint: "Opens in a browser",
      signOut: "Sign Out",
    },
    // One ConfirmDialog serves all of these (the delete one in two steps), so each is a set of strings.
    dialogs: {
      signOut: {
        title: "Sign out of GraceHush?",
        body: "Your journal stays safe in your account.",
        confirm: "Sign out",
        cancel: "Stay",
      },
      // The same dialog when this phone holds what the server has not been given yet: reflections, which signing out deletes
      // from the phone, or prayer changes, counted by prayer because the changes to one prayer go as one (step 29 follow-up).
      signOutUnsent: {
        body: (reflections: number, prayers: number) => {
          if (prayers === 0) {
            return reflections === 1
              ? "1 reflection on this phone hasn’t been sent yet. If you sign out, it will be deleted from this phone."
              : `${reflections} reflections on this phone haven’t been sent yet. If you sign out, they’ll be deleted from this phone.`;
          }
          if (reflections === 0) {
            return prayers === 1
              ? "Changes to 1 prayer on this phone haven’t been sent yet. If you sign out, they won’t be saved."
              : `Changes to ${prayers} prayers on this phone haven’t been sent yet. If you sign out, they won’t be saved.`;
          }
          const reflectionCount = reflections === 1 ? "1 reflection" : `${reflections} reflections`;
          const prayerChanges = prayers === 1 ? "changes to 1 prayer" : `changes to ${prayers} prayers`;
          return `${reflectionCount} and ${prayerChanges} on this phone haven’t been sent yet. If you sign out, they won’t be saved.`;
        },
        confirm: "Sign out anyway",
        cancel: "Stay signed in",
      },
      export: {
        title: "Export your journal?",
        body: "We’ll prepare a copy of your entries, prayers and affirmations. You’ll get a link to download it.",
        confirm: "Prepare export",
        cancel: "Not now",
      },
      deleteFirst: {
        title: "Delete your account?",
        body: "This permanently deletes your journal entries, recordings, devotionals, prayers and affirmations. This can’t be undone.",
        confirm: "Continue",
        cancel: "Keep my account",
        exportFirst: "Export my journal first",
        subscriptionWarning:
          "Deleting your account doesn’t cancel your subscription. Cancel it in your App Store or Google Play settings first.",
      },
      deleteFinal: {
        title: "Are you sure?",
        body: "Your sanctuary and everything in it will be removed.",
        // An account that signed in with Apple (step 35): Apple's sheet comes next, and this says why before it appears. The list in
        // Settings names an app as the store or the phone does, so the full name holds both (2026-12-30).
        bodyApple:
          "Your sanctuary and everything in it will be removed. Apple will ask you to confirm, so GraceHush stops using your Apple sign-in. If it can’t, you can remove Bible by GraceHush in Settings, under your name, Sign-In & Security.",
        confirm: "Delete forever",
        cancel: "Keep my account",
      },
    },
    footer: {
      // With no version (a build that does not report one) the line is only the scripture credit. While the server offers more
      // than one translation (prompt 43b) the credit names the four.
      line: (version: string | null, translations: boolean) => {
        const credit = translations
          ? "Scripture quotes from public-domain Bibles: BSB, KJV, WEB and ASV."
          : "Scripture quotes from Berean Standard Bible (BSB).";
        return version ? `GraceHush v${version} • ${credit}` : credit;
      },
      blessing: "Peace be with your spirit.",
    },
    errors: {
      load: "We couldn’t load your profile.",
      retry: "Try again",
      save: "We couldn’t save that change.",
      export: "We couldn’t prepare your export. Please try again.",
      delete: "We couldn’t delete your account. Please try again.",
      deleteAppleCancelled: "Nothing was deleted. Apple’s confirmation was cancelled.",
      signOut: "We couldn’t sign you out. Please try again.",
      link: "We couldn’t open that page.",
      email: (address: string) => `We couldn’t open your email app. You can write to us at ${address}.`,
      subscription: "We couldn’t open your subscription settings.",
    },
  },
  // The Paywall (step 16). Every price, percentage, trial length and count is built from the offering or from a
  // helper (utils/pricing.ts), never typed here. Nothing on it claims what the app cannot keep: cancelling happens
  // in the App Store or Google Play, and a failed purchase points to Restore purchases.
  paywall: {
    loading: "Loading plans",
    restore: "Restore purchases",
    // The one line over the scene's fade (2026-11-15): one line on every iPhone at the default text size (316 points,
    // in a column of at least 335; the design's "Go deeper with GraceHush Pro" is 424 and broke into two on every phone),
    // so both plans sit above the pinned button. The subtitle went with it: the picture carries the mood now.
    hero: { title: "Unlock GraceHush Pro" },
    // The four rows under the title, one per feature that AGENTS.md defines as a Pro gate (Subscription Rules): the
    // devotionals, and Scholar with its two voices (steps 38 and 39; since 2026-11-18 Scholar is part of Pro alone, not of the free
    // plan or the trial). Since 2026-11-15 every paywall shows all four, as the Welcome's rows (one line each). To advertise
    // another, first make it a real gate there, then add its row here.
    features: {
      devotionals: "Unlimited audio devotionals",
      scholarMessages: "Scholar, your Bible companion",
      scholarListen: "Scholar reads its answers aloud",
      scholarTalk: "Talk with Scholar out loud",
    },
    // The banner under the title when the free limit sent the user here (above the hero until 2026-11-15).
    limit: {
      used: (limit: number) =>
        limit === 1
          ? "You’ve used your free devotional this week."
          : `You’ve used your ${limit} free devotionals this week.`,
      resets: (resetDay: string) => `They reset ${resetDay}.`,
      saved: "Your reflection is saved.",
    },
    // From Scholar (step 38): the banner under the title says what sent the person here. What Pro adds there is in
    // `features` above since 2026-11-15, on every paywall.
    scholar: {
      messages: "Scholar is part of GraceHush Pro.",
      listen: "Hearing Scholar’s answers is part of GraceHush Pro.",
      // Step 39: opened from Talk.
      talk: "Talking with Scholar is part of GraceHush Pro.",
      // 2026-11-20: a free account's message after its free conversation (its ninth there, or any in another conversation),
      // and a voice other than Hannah chosen by an account that is not subscribed.
      conversation: "You’ve had your free conversation with Scholar. Scholar is part of GraceHush Pro.",
      voice: "Scholar’s other voices are part of GraceHush Pro.",
    },
    plan: {
      groupLabel: "Plans",
      // "Yearly" and "Monthly" (2026-11-15; the design's "Yearly Access" and "Monthly Access"): the short titles keep the
      // "Save 50%" chip beside the title from 375 wide up, where the long one dropped it under and made the card 30 taller.
      title: { annual: "Yearly", monthly: "Monthly" },
      // Under the price: "$59.99" over "/ year".
      perPeriod: (period: string) => `/ ${period}`,
      perMonth: (price: string) => `${price} / month, billed yearly`,
      billedMonthly: "Billed monthly.",
      save: (percent: number) => `Save ${percent}%`,
      trialFree: (days: number) => `${daysLabel(days)} free`,
      // Spoken: "per", not a slash. The state is left out, because the platform speaks "radio button" and
      // "checked" or "unchecked" itself.
      a11y: (title: string, price: string, period: string, trialDays: number | null) =>
        `${title}, ${price} per ${period}${trialDays === null ? "" : `, ${daysLabel(trialDays)} free`}`,
    },
    cta: {
      trial: (days: number) => `Start ${days}-day free trial`,
      subscribe: (priceString: string, period: string) => `Subscribe for ${priceString}/${period}`,
    },
    // `price` and `period` are the billing price and period, not the trial: the trial is `days`. The exact wording
    // is a store-review matter (Apple 3.1.2, Google's subscription policy): check it before a release.
    disclosure: {
      trialIos: (days: number, price: string, period: string) =>
        `Free for ${daysLabel(days)}, then ${price} per ${period}. Renews automatically until canceled. To avoid being charged, cancel at least 24 hours before the trial ends in your App Store settings.`,
      trialAndroid: (days: number, price: string, period: string) =>
        `Free for ${daysLabel(days)}, then ${price} per ${period}. Renews automatically until canceled. To avoid being charged, cancel in Google Play before the trial ends.`,
      paidIos: (price: string, period: string) =>
        `${price} per ${period}. Renews automatically until canceled. Cancel at least 24 hours before it renews in your App Store settings.`,
      paidAndroid: (price: string, period: string) =>
        `${price} per ${period}. Renews automatically until canceled. Cancel anytime in Google Play.`,
    },
    legal: {
      terms: "Terms of Use",
      privacy: "Privacy Policy",
      separator: "•",
      openError: "We couldn’t open that page.",
    },
    // Under the plan cards while the selected plan has a free trial (2026-11-18): what the trial covers, before anything is bought.
    trialScope: "Your free trial includes unlimited devotionals. Scholar opens when your plan begins.",
    // The switch under the plans, "Remind me before my trial ends", and what the done view says about it afterwards (2026-11-18).
    // The notification's own words are copy.notifications.trialEnding. Nothing here promises more than one notification.
    reminder: {
      title: "Remind me before my trial ends",
      detail: "One notification, about two days before it ends.",
      scheduled: (day: string) => `We’ll remind you on ${day}, before your trial ends.`,
      denied: "Notifications are off for GraceHush, so we couldn’t set a reminder.",
      failed: "We couldn’t set the reminder.",
    },
    later: "Maybe later",
    done: {
      title: "Welcome to GraceHush Pro.",
      body: "Your devotionals are unlimited.",
      bodyTrial: "Your free trial has started. Your devotionals are unlimited, and Scholar opens when your plan begins.",
      action: "Continue",
    },
    member: {
      title: "You’re already a Pro member.",
      bodyTrial: "Your free trial is active. Scholar opens when your plan begins.",
      bodyPro: "Thank you for being part of GraceHush.",
      manage: "Manage subscription",
      manageError: "We couldn’t open your subscription settings.",
      close: "Close",
    },
    unavailable: {
      title: "Plans aren’t available right now.",
      body: "Please check your connection and try again.",
      retry: "Try again",
      close: "Close",
    },
    // Lines under the button. Each stays until the next action, never on a timer. A cancelled purchase has none.
    notices: {
      // True in a native build: the customer-info listener and the plan watch pick the approval up (step 30). Expo Go's Test
      // Store has no pending purchases.
      pending: "Your purchase is pending approval. We’ll unlock Pro as soon as it’s confirmed.",
      error:
        "We couldn’t complete your purchase. Please try again. If you think you were charged, choose Restore purchases.",
      notAllowed: "Purchases are turned off on this device.",
      restoreNone: "We didn’t find a previous purchase for this account.",
      restoreError: "We couldn’t restore your purchases. Please try again.",
    },
    days: daysLabel,
  },
  // Scholar (step 38, Part two): the tab, the Conversation screen and the Reflection row. The plan and a Pro account's credits
  // come from the server's `usage` (2026-11-18), so no limit is written here, and a help line under an answer is
  // copy.reflection.help's (HelpLine).
  scholar: {
    groups: { starters: "Start with a question" },
    // The History screen behind the clock in the tab's header (2026-11-16, in its own place since 2027-01-01): every conversation,
    // grouped by day, searchable by title.
    history: {
      title: "History",
      search: "Search conversations",
      clearSearch: "Clear search",
      sections: { today: "Today", yesterday: "Yesterday", week: "Previous 7 days" },
      empty: {
        title: "No conversations yet",
        body: "Your conversations with Scholar will be kept here.",
        start: "Start a conversation",
      },
      noResults: (query: string) => `No conversations match “${query}”.`,
      loadingMore: "Loading more conversations",
      moreFailed: "We couldn’t load more conversations.",
      // On the red button a row shows when it is swiped to the left.
      swipeDelete: "Delete",
      deleted: "Conversation deleted",
      a11y: {
        openHint: "Opens your conversations with Scholar",
        back: "Back",
        rowHint: "Opens the conversation",
        deleteAction: "Delete conversation",
        searchField: "Search conversations by title",
      },
    },
    // The tab's hero card (2026-11-16; reworded the same day, because "Ask Scholar" and "Ask a question" beside the ask bar said
    // "ask" three times): the small name label, the headline, what Scholar is and does (and that it is AI), and one button that
    // leads to the live talk, the one thing the ask bar under it cannot do. A free account sees "Pro" on the
    // button, because talking is a Pro gate and says so before the Paywall does. The line under the card says what is true of
    // every passage card (the server reads the Bible itself, in any translation and in a heavy moment).
    hero: {
      eyebrow: "Scholar",
      // The lead's headline (2027-01-01; "Hard days, held." on one line until then), on two lines, broken here: the text column is
      // about 189 wide on a 375-wide phone and 224 on a 430-wide one, and at 24pt the lines are 151 and 172 wide. Left to itself it
      // would break after "about" on the widest phones, and leave "the Bible" alone under it.
      title: "Ask anything\nabout the Bible",
      caption: "AI Bible companion. Explains Scripture and prays with you.",
      cta: "Talk it through",
      pro: "Pro",
      ctaFreeLabel: "Talk it through, Pro",
      // Said to a free account (the tap shows the plans) and a trial (the tap opens a conversation that says when Scholar opens).
      ctaFreeHint: "Part of GraceHush Pro.",
      proof: "Every passage word for word from the Bible.",
    },
    // As cards on the tab and as chips in a new conversation; each is sent as it is written.
    starters: {
      verse: "Explain John 3:16 simply",
      anxious: "A verse for when I’m anxious",
      pray: "Help me pray about today",
    },
    untitled: "A conversation with Scholar",
    askBar: "Ask about a verse or your day…",
    input: "Message Scholar…",
    header: "Scholar",
    // The name over an answer, in sentence case (2026-11-15; it was an uppercase eyebrow).
    name: "Scholar",
    // Under the composer, always on screen, and the AI reminder in the list: at the start of every conversation and again three
    // hours or more after the last one (2026-11-11, the public page and New York's companion law).
    aiLine: "Scholar is AI and can be wrong. It isn’t a pastor or counselor.",
    // Under the reminder that opens a conversation, never in a heavy one (2027-01-01; under aiLine on the Scholar tab from 2026-12-27
    // until then): what California's companion chatbot law (SB 243) asks an app to say. It leaves the app only on the lawyer's word.
    adultsLine: "Scholar is for adults. AI companions may not be suitable for some minors.",
    chips: {
      after: ["Explain it more simply", "Help me pray about this", "Show me a passage"],
      reflection: ["Why this passage?", "Help me pray about this", "What can I do today?"],
      // Under a welcome (scholar-v3, 2026-11-16): the situations GraceHush is for, as the Journal's filter names them, each sent
      // as the person's own first words. "I need hope" and not "I’m losing hope", which the screening could read as a risk.
      topics: ["I’m feeling anxious", "I’m feeling weary", "I’m grieving", "I need hope", "I need prayer"],
    },
    contextEyebrow: "From your reflection",
    amen: "Amen.",
    speak: {
      tap: "Tap to speak",
      listening: "Listening…",
      paused: "Paused",
      ready: "Ready to send",
      warning: "15 seconds left",
      transcribed: "Transcribed from your voice",
      voiceMessage: "Voice message",
      micOff: "Microphone access is off. Turn it on in Settings, or type your message.",
      openSettings: "Open Settings",
      tooShort: "That was too short to hear.",
      noWords: "We couldn’t hear any words. Try again, or type your message.",
      uploadFailed: "We couldn’t send your recording. Try again.",
      startFailed: "We couldn’t start recording. Please try again.",
    },
    // Listen is a bare icon under an answer (2026-11-15), so only its failure has words; its spoken labels are in a11y.
    listen: {
      failed: "We couldn’t play that. Try again.",
    },
    waiting: "Scholar is writing…",
    failed: "Scholar couldn’t answer just now.",
    tryAgain: "Try again",
    notices: {
      offline: "Scholar needs a connection.",
      resting: "Scholar is resting right now. Please try again later.",
      rateLimited: "You’re sending messages quickly. Please wait a moment.",
      // Scholar is part of Pro (2026-11-18). A free account's message is saved and waits for the plan (Try again answers it). A
      // trial's opens when its plan begins: the day is the server's, or RevenueCat's trial for a tap on Listen or Talk, and the
      // words stand alone when it is not known. Never a paywall in a heavy conversation, which is answered for everyone.
      plan: "Scholar is part of GraceHush Pro. Your message is saved.",
      seePlans: "See plans",
      opens: (day: string | null) =>
        day === null ? "Scholar opens when your plan begins." : `Scholar opens when your plan begins on ${day}.`,
      opensSaved: (day: string | null) =>
        day === null
          ? "Scholar opens when your plan begins. Your message is saved."
          : `Scholar opens when your plan begins on ${day}. Your message is saved.`,
      // A Pro account with no credit left; the countdown to the renewal is credits.renew, on its own line under it.
      creditsOut: "You’ve used today’s Scholar credits.",
      // The free conversation (2026-11-20): how many of its free messages are left, from SCHOLAR_LEFT_NOTICE_FROM down. The number
      // is the server's, from the last answer.
      freeLeft: (count: number) =>
        count === 1 ? "1 free message left in this conversation." : `${count} free messages left in this conversation.`,
      // The server's own words for SCHOLAR_ADULTS_ONLY (_shared/errors.ts), with the app's support address.
      adultsOnly: (email: string) =>
        `Scholar is for adults, so it isn’t available on this account. If you think this is a mistake, write to ${email}.`,
      breakNote: "You’ve been here a while. It’s okay to pause and come back. Scholar will be here.",
      permissionNote: "Scholar uses the same Google AI as your devotionals. You can change this in Profile.",
    },
    // A Pro account's credits (2026-11-18): every number is the server's. The time until they renew is rounded up to the minute
    // and moves while the screen is open; its spoken form says the words a screen reader would otherwise spell out.
    credits: {
      renewsIn: (minutes: number) => {
        const hours = Math.floor(minutes / 60);
        const rest = minutes % 60;
        if (hours === 0) return `${rest} min`;
        return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
      },
      renewsInSpoken: (minutes: number) => {
        const hours = Math.floor(minutes / 60);
        const rest = minutes % 60;
        const hourWords = hours === 1 ? "1 hour" : `${hours} hours`;
        const minuteWords = rest === 1 ? "1 minute" : `${rest} minutes`;
        if (hours === 0) return minuteWords;
        return rest === 0 ? hourWords : `${hourWords} ${minuteWords}`;
      },
      renew: (renewsIn: string) => `They renew in ${renewsIn}.`,
      // The line above the composer from SCHOLAR_CREDITS_LOW_PERCENT left: "Scholar credits: 15% left · renews in 6 h 12 min".
      low: (percent: number, renewsIn: string) => `Scholar credits: ${percent}% left · renews in ${renewsIn}`,
      lowSpoken: (percent: number, renewsIn: string) =>
        `Scholar credits: ${percent} percent left. They renew in ${renewsIn}.`,
    },
    // The readers' request (2026-11-11): in a heavy conversation a small help button stays within reach.
    help: {
      button: "Get help",
      hint: "Shows ways to reach someone now",
      close: "Close",
    },
    delete: {
      menu: "Delete conversation…",
      // Under an answer about harm at home (the readers' request): someone may watch the phone.
      link: "Delete this conversation",
      title: "Delete this conversation?",
      body: "This permanently deletes the conversation and Scholar’s answers. This can’t be undone.",
      confirm: "Delete forever",
      cancel: "Keep",
      failed: "We couldn’t delete this conversation. Please try again.",
      offline: "Connect to the internet to delete a conversation.",
    },
    errors: {
      load: "We couldn’t load your conversations.",
      conversation: "We couldn’t load this conversation.",
      missing: "This conversation is no longer available.",
      retry: "Try again",
      back: "Go back",
    },
    reflectionRow: { title: "Talk it through with Scholar", subtitle: "Ask about this passage or your day" },
    // The system share sheet under an answer (2026-11-15): Scholar’s words and its passages, never the person’s own message.
    share: {
      message: (body: string) => `${body}\n\nShared from GraceHush`,
    },
    // The live talk (step 39). Every number comes from the server.
    talk: {
      button: "Talk with Scholar",
      hint: "Starts a live voice talk",
      title: "Scholar",
      // Under the title: the voice the person chose, by its name ("Hannah’s voice"), with its portrait beside it.
      voice: (name: string) => `${name}’s voice`,
      status: {
        connecting: "Connecting…",
        listening: "Listening",
        thinking: "Scholar is thinking…",
        speaking: "Scholar is speaking",
        muted: "Muted",
        held: "On hold",
        ending: "Ending the talk…",
      },
      warning: "30 seconds left",
      hold: "Hold",
      resume: "Resume",
      mute: "Mute",
      unmute: "Unmute",
      end: "End talk",
      ended: {
        cap: "This talk reached its time. Your conversation is saved.",
        leftApp: "The talk ended when you left GraceHush.",
        dropped: "The talk was interrupted. Your conversation is saved.",
        back: "Back to conversation",
      },
      failed: {
        start: "Scholar couldn’t start a talk just now.",
        today: "You’ve started as many talks as you can today. Please try again tomorrow.",
        retry: "Try again",
        close: "Close",
      },
      // After a talk, when little of the month is left; and on a tap on Talk once it is used up. No Paywall: the account has Pro.
      low: (minutes: number) =>
        minutes === 1 ? "About 1 minute of talk left this month." : `About ${minutes} minutes of talk left this month.`,
      monthUsed: (day: string) => `You’ve used this month’s talk time. It returns on ${day}.`,
      // The switch in the header that shows or hides the talk's words on screen (2026-11-16); on unless turned off.
      captions: "Captions",
      captionsHint: "Shows the words of the talk on screen",
      a11y: {
        status: (status: string) => `Talk status: ${status}`,
      },
    },
    a11y: {
      message: "Message to Scholar",
      send: "Send message",
      speak: "Speak a message",
      type: "Type a message",
      sendRecording: (seconds: number) => `Send recording, ${seconds} ${seconds === 1 ? "second" : "seconds"}`,
      discardRecording: "Discard recording",
      options: "Conversation options",
      writing: "Scholar is writing",
      answered: "Scholar answered",
      back: "Back",
      conversation: (title: string, day: string) => `${title}, ${day}`,
      askBar: "Ask Scholar",
      askBarSpeak: "Speak to Scholar",
      // The header's microphone once the plan keeps the talk for Pro (otherwise talk.button).
      talkPro: "Talk with Scholar, Pro",
      listen: "Listen to this answer",
      stop: "Stop listening",
      share: "Share this answer",
      recording: (time: string) => `Recording, ${time}`,
    },
  },
};
