import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import type { CompositeScreenProps, NavigatorScreenParams } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";

import type { PlanGroup, PlanSpan } from "@/constants/readingPlans";
import type { EntryOrigin, ReflectionTab } from "@/types";

// The five tabs, in the bar's order: Today, Bible, Plans, Scholar, Prayers. Since 2026-12-28 (the lead: one place for each thing) the
// Bible tab is the Bible itself, open where the person stopped, and the reading plans have a tab of their own, whose chip is the
// reading store's (`plansChip`). Profile is on the root stack, opened from the profile picture.
export type MainTabParamList = {
  Journal: undefined;
  Bible: undefined;
  Plans: undefined;
  Scholar: undefined;
  Prayers: undefined;
};

export type RootStackParamList = {
  Onboarding: undefined;
  SignIn: undefined;
  MainTabs: NavigatorScreenParams<MainTabParamList>;
  // Profile and settings (prompt 43): pushed from the profile picture on every tab, with a back button.
  Profile: undefined;
  // A chapter of the Bible over whatever is in front, with a way back (the Bible tab is the same view, ChapterView): a chapter (a book's
  // USFM id and a number, from the picker) or the stored reference of a reflection, or the verse of the day's (`reference`, "Read the
  // whole chapter"), whose passage is marked; a book alone (the search's, prompt 53) opens at its chapter numbers.
  BibleChapter: { bookId?: string; chapter?: number; reference?: string };
  // The guided prayer of a day (prompt 58), from the row under the verse of the day: the phone's own date when the row was tapped, so a
  // prayer that runs over midnight stays itself.
  GuidedPrayer: { date: string };
  // The reading plans (prompt 45): the wizard that starts one, a plan the person follows, and one day of it. `planId` (prompt
  // 49, "Begin the next journey") opens the wizard on its last step with that plan chosen, when it is known and does not run; `span`
  // (2026-12-28, a pace pressed under Find plans) opens it after the pace.
  ReadingPlanStart: { planId?: string; span?: PlanSpan } | undefined;
  ReadingPlan: { journeyId: string };
  // A day opens before its plan starts too (2026-12-26): then the plan names it, and once the plan is started from there `journeyId`
  // joins it, so the page turns into the journey's day where it is.
  ReadingDay: { journeyId: string; day: number } | { planId: string; day: number; journeyId?: string };
  // Prompt 54: Find a plan, with every plan by group (`saved` opens it on the plans saved for later, `group` on one shelf's), and a
  // short plan's page before it starts, by its catalog id. useOpenPlan() (hooks/useReadingPlans.ts) opens the right screen for any plan.
  ReadingPlanFind: { saved?: true; group?: PlanGroup } | undefined;
  ReadingPlanPreview: { planId: string };
  // Reading groups (prompt 47). Create: on a plan being started in the wizard ("Read together": its plan and start), or on a plan
  // the person already follows ("Read this plan with others": its journey). Join: from an invitation link (its code) or from
  // "Join a group" on the Plans tab (no code: a field takes it). The group's own space, by its id. Prompt 48: a tapped group
  // notification opens it on a section (a reply's on its day's Discussion, encouragement's on Today), and one group is one screen
  // (getId), so a tap reaches a group already open; its Sharing and notifications is pushed from the group's menu.
  // Prompt 50 (groups anyone can find): Find a group, pushed from Join's "Find a group", opens a discoverable group's page on
  // Join by its id (`groupId`); a tapped request to join opens the leader's group with its Members over it.
  // 2026-12-31 (the lead): the group is its plan's page, so it opens on Today, and its members are a page of their own, from its
  // menu (one page a group: getId).
  ReadingGroupCreate: { planId: string; startsOn: string } | { journeyId: string };
  ReadingGroupJoin: { code?: string; groupId?: string } | undefined;
  ReadingGroupFind: undefined;
  ReadingGroup: { groupId: string; section?: "today" | "discussion"; day?: number };
  GroupMembers: { groupId: string };
  // A heavy moment's private sheet over any screen, for someone who left the page they wrote on before the answer came (2026-12-30;
  // services/leftAnswers.ts). It takes nothing: what it shows is in memory, never in a route.
  HeavyMoment: undefined;
  GroupSharing: { groupId: string };
  // Friends (prompt 55): the name friends will see, from the Friends view's "Get started"; and adding someone, from an invitation link
  // (its code, one screen a code: getId) or from "Have a code?" (no code: a field takes it). The Friends view itself is a chip of the
  // Plans tab, not a route.
  FriendSetup: undefined;
  FriendInvite: { code?: string } | undefined;
  // "Ask friends to pray" (prompt 56), from the Friends view once the person has a friend.
  AskPrayer: undefined;
  // "From your friends" (prompt 57), behind the bell of the Friends view: what friends did for the person.
  FriendInbox: undefined;
  // `resend` is the client entry id of a refused written reflection: New Entry opens with its words (Journal's
  // "Edit and resend") and sends them again under the same id. `origin` (prompt 44, in place of prompt 42's `purpose: "prayer"`)
  // is New Entry for an entry of the person's own, saved with nothing made from it, from the tab it names (Today or Prayers),
  // where the person lands again; with `editId`, the saved entry it edits (its entry id). Without `origin` it is New Reflection.
  // `title` (prompt 45, "Write about this reading"; prompt 51, "Write about this verse") fills the name field, and `returnTo:
  // "back"` sends Save back to the screen that opened New Entry in place of the tab. `words` (prompt 47, a heavy group post's
  // "Keep it in my journal"; prompt 50c, a post the group's leader did not share) fills the text box; New Entry's own path
  // screens them again.
  NewEntry: {
    mode: "speak" | "write";
    resend?: string;
    origin?: EntryOrigin;
    editId?: string;
    title?: string;
    returnTo?: "back";
    words?: string;
  };
  // `tab` opens the carousel on that tab: a tapped affirmation notification passes "affirmations" (step 28).
  Reflection: { entryId: string; tab?: ReflectionTab };
  NowPlaying: { entryId: string };
  // Scholar (step 38). An existing conversation by its id, or a new one: from a reflection (`entryId`, which first looks for
  // that reflection's conversation), from a starter (sent once the AI permission is given), or from the ask bar (`compose`:
  // the keyboard up, or Speak mode with nothing recorded until the mic is tapped), or from the hero's button and the header's
  // microphone (`compose: "talk"`: the live talk's own order, once the AI permission is given). `prefill` (prompt 43, a verse's
  // "Ask Scholar about this") is put in a new conversation's composer, not sent.
  Conversation: {
    conversationId?: string;
    entryId?: string;
    starter?: "verse" | "anxious" | "pray";
    compose?: "type" | "speak" | "talk";
    prefill?: string;
  };
  // Every conversation, newest first, grouped by day and searchable by title (2026-11-16): the Scholar tab shows none of them and
  // opens this from the clock in its header (2027-01-01).
  ScholarHistory: undefined;
  // Every entry, newest first, grouped by day, with the filter and a search kept on this phone (2026-12-18): Today shows only
  // the newest three and opens this from "See all".
  Entries: undefined;
  // The Bible's search (prompt 53) and "Highlights and saved verses" (prompt 52), behind the two buttons at the top of the Bible tab. No
  // params: what is typed never becomes one.
  BibleSearch: undefined;
  BibleMarks: undefined;
  // Scholar's live talk (step 39): a full-screen page over the conversation it belongs to. `entryId` only when that
  // conversation was opened from a reflection.
  ScholarTalk: { conversationId: string; entryId?: string };
  // `entryId` is the reflection the free limit stopped. When it is a heavy moment the Paywall replaces itself
  // with Reflection: a heavy moment is never paywalled.
  // `source: "scholar"` (step 38) comes from a Scholar limit: `reason` says which, today's messages, hearing an answer, or
  // (step 39) a live talk, or (2026-11-20) a free account's message after its free conversation, or a voice that is Pro.
  Paywall: {
    source: "profile" | "limit" | "scholar";
    entryId?: string;
    reason?: "messages" | "listen" | "talk" | "conversation" | "voice";
    // Where a limit's Paywall closes to: Prayers after "Reflect on this" there (prompt 42), back to the screen that opened it
    // for an entry card's ("back", Today and Your Entries, 2026-12-18), Today otherwise.
    returnTo?: "Prayers" | "back";
  };
};

export type RootStackScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;

export type MainTabScreenProps<T extends keyof MainTabParamList> = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, T>,
  RootStackScreenProps<keyof RootStackParamList>
>;
