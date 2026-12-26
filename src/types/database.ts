// The database types. The row types come from src/types/supabase.ts, which is generated from the real database and
// never edited by hand (see "Regenerating the types" in AGENTS.md, Database Rules). This file only narrows what the
// signed-in app may SEND, so a column the database would refuse is a compile error here instead of an HTTP 403.
import type { Database as GeneratedDatabase } from "@/types/supabase";

type GeneratedTables = GeneratedDatabase["public"]["Tables"];

export type UserProfileRow = GeneratedTables["users_profile"]["Row"];
export type JournalEntryRow = GeneratedTables["journal_entries"]["Row"];
export type DailyAffirmationRow = GeneratedTables["daily_affirmations"]["Row"];
export type ScholarConversationRow = GeneratedTables["scholar_conversations"]["Row"];
export type ScholarMessageRow = GeneratedTables["scholar_messages"]["Row"];
export type ScholarCreditsRow = GeneratedTables["scholar_credits"]["Row"];
export type ScholarFreeUseRow = GeneratedTables["scholar_free_use"]["Row"];
export type ReadingJourneyRow = GeneratedTables["reading_journeys"]["Row"];
export type ReadingProgressRow = GeneratedTables["reading_progress"]["Row"];
export type PlanBookmarkRow = GeneratedTables["plan_bookmarks"]["Row"];
export type BibleMarkRow = GeneratedTables["bible_marks"]["Row"];
export type BibleDayRow = GeneratedTables["bible_days"]["Row"];
export type ReadingGroupRow = GeneratedTables["reading_groups"]["Row"];
export type ReadingGroupMemberRow = GeneratedTables["reading_group_members"]["Row"];
export type ReadingGroupPostRow = GeneratedTables["reading_group_posts"]["Row"];
export type ReadingGroupHeartRow = GeneratedTables["reading_group_hearts"]["Row"];
export type ReadingGroupWaitingPostRow = GeneratedTables["reading_group_waiting_posts"]["Row"];
export type UserBlockRow = GeneratedTables["user_blocks"]["Row"];
export type GroupEncouragementRow = GeneratedTables["group_encouragements"]["Row"];

// The columns the `authenticated` role is granted (supabase/migrations/20261022120100_gracehush_v1_schema.sql, section 6, and
// bible_translation since supabase/migrations/20261221120000_bible_translations.sql). subscription_tier, created_at,
// updated_at and last_active_at are not here on purpose: only the server writes them.
export type UserProfileInsert = Pick<
  GeneratedTables["users_profile"]["Insert"],
  | "id"
  | "reminder_morning"
  | "reminder_afternoon"
  | "reminder_evening"
  | "timezone"
  | "affirmations_enabled"
  | "ambient_sound"
  | "ambient_volume"
  | "bible_translation"
>;
export type UserProfileUpdate = Omit<UserProfileInsert, "id">;

// The app never inserts or deletes an entry or an affirmation (the Edge Function does), and changes only these.
export type JournalEntryUpdate = Pick<
  GeneratedTables["journal_entries"]["Update"],
  "is_active_prayer" | "is_answered" | "answered_at" | "answered_notes" | "prayer_category"
>;
export type DailyAffirmationUpdate = Pick<GeneratedTables["daily_affirmations"]["Update"], "is_favorite">;

// Reading plans (prompt 45, supabase/migrations/20261217130000_reading_plans.sql): the app starts a journey with the id the phone
// made (user_id is the token's, by default), finishes it (finished_at alone), and ticks and unticks readings; it never updates a
// tick. The catalog table (reading_plans) is not here: the app holds the same list in its code and has no grant on it.
// Since prompt 47 (supabase/migrations/20261218120000_reading_groups.sql) a start may carry a group and its year one: only for a
// group the person is in, on the journey’s plan (the next journey of a group journey’s finish); the server sets them otherwise.
export type ReadingJourneyInsert = Pick<
  GeneratedTables["reading_journeys"]["Insert"],
  "id" | "plan_id" | "starts_on" | "group_id" | "year_one"
>;
export type ReadingJourneyUpdate = Pick<GeneratedTables["reading_journeys"]["Update"], "finished_at">;
export type ReadingProgressInsert = Pick<
  GeneratedTables["reading_progress"]["Insert"],
  "journey_id" | "day" | "position" | "read_at"
>;
// A plan saved for later (prompt 54, supabase/migrations/20261223180000_short_plans.sql): the app inserts the plan alone (user_id is
// the token’s, created_at the server’s), deletes it, and never updates one.
export type PlanBookmarkInsert = Pick<GeneratedTables["plan_bookmarks"]["Insert"], "plan_id">;
// A highlighted or saved verse (prompt 52, supabase/migrations/20261224120000_bible_marks.sql): the app writes a verse’s whole state
// with an upsert, always all five columns (user_id is the token’s), and deletes a row that has neither a color nor a save.
export type BibleMarkWrite = Required<
  Pick<GeneratedTables["bible_marks"]["Insert"], "book" | "chapter" | "verse" | "color" | "saved_at">
>;
// A day with the Bible (prompt 59, supabase/migrations/20261225210000_bible_days.sql): the app adds the date alone (user_id is the
// token’s), and never changes or deletes one.
export type BibleDayInsert = Pick<GeneratedTables["bible_days"]["Insert"], "day">;

// The shape supabase-js wants: the generated database with the app's five tables narrowed. `Insert: never` makes
// `.insert()` and `.upsert()` on a table the app may not insert into a type error. Scholar's two tables (step 38) are the
// server's to write: the app reads its own rows and deletes its own conversations, nothing else. A Pro account's credits
// (2026-11-18) are read-only: the app reads its own row to show what is left and when it renews. So is the free
// conversation (2026-11-20): the app reads which conversation is free and how many of its messages were answered. Scholar's
// usage and safety tables are not here at all: the app cannot touch them. Neither are the tables of Friends (prompts 55 to 57):
// the app reads and changes everything of theirs through the friends function.
export type Database = Omit<GeneratedDatabase, "public"> & {
  public: Omit<GeneratedDatabase["public"], "Tables"> & {
    Tables: {
      users_profile: Omit<GeneratedTables["users_profile"], "Insert" | "Update"> & {
        Insert: UserProfileInsert;
        Update: UserProfileUpdate;
      };
      journal_entries: Omit<GeneratedTables["journal_entries"], "Insert" | "Update"> & {
        Insert: never;
        Update: JournalEntryUpdate;
      };
      daily_affirmations: Omit<GeneratedTables["daily_affirmations"], "Insert" | "Update"> & {
        Insert: never;
        Update: DailyAffirmationUpdate;
      };
      scholar_conversations: Omit<GeneratedTables["scholar_conversations"], "Insert" | "Update"> & {
        Insert: never;
        Update: never;
      };
      scholar_messages: Omit<GeneratedTables["scholar_messages"], "Insert" | "Update"> & {
        Insert: never;
        Update: never;
      };
      scholar_credits: Omit<GeneratedTables["scholar_credits"], "Insert" | "Update"> & {
        Insert: never;
        Update: never;
      };
      scholar_free_use: Omit<GeneratedTables["scholar_free_use"], "Insert" | "Update"> & {
        Insert: never;
        Update: never;
      };
      reading_journeys: Omit<GeneratedTables["reading_journeys"], "Insert" | "Update"> & {
        Insert: ReadingJourneyInsert;
        Update: ReadingJourneyUpdate;
      };
      reading_progress: Omit<GeneratedTables["reading_progress"], "Insert" | "Update"> & {
        Insert: ReadingProgressInsert;
        Update: never;
      };
      plan_bookmarks: Omit<GeneratedTables["plan_bookmarks"], "Insert" | "Update"> & {
        Insert: PlanBookmarkInsert;
        Update: never;
      };
      bible_marks: Omit<GeneratedTables["bible_marks"], "Insert" | "Update"> & {
        Insert: BibleMarkWrite;
        Update: never;
      };
      bible_days: Omit<GeneratedTables["bible_days"], "Insert" | "Update"> & {
        Insert: BibleDayInsert;
        Update: never;
      };
      // Reading groups (prompt 47): the app reads its groups, their members, posts and hearts under row level security, inserts
      // and deletes its own hearts (the post alone; user_id is the token’s), and reads and deletes its own blocks. Everything
      // else is written by the reading-group and group-post functions; the reports table is not here at all.
      reading_groups: Omit<GeneratedTables["reading_groups"], "Insert" | "Update"> & {
        Insert: never;
        Update: never;
      };
      reading_group_members: Omit<GeneratedTables["reading_group_members"], "Insert" | "Update"> & {
        Insert: never;
        Update: never;
      };
      reading_group_posts: Omit<GeneratedTables["reading_group_posts"], "Insert" | "Update"> & {
        Insert: never;
        Update: never;
      };
      // Prompt 50c: the posts that wait for a leader, read only (one's own, and the leader's); group-post writes them.
      reading_group_waiting_posts: Omit<GeneratedTables["reading_group_waiting_posts"], "Insert" | "Update"> & {
        Insert: never;
        Update: never;
      };
      reading_group_hearts: Omit<GeneratedTables["reading_group_hearts"], "Insert" | "Update"> & {
        Insert: Pick<GeneratedTables["reading_group_hearts"]["Insert"], "post_id">;
        Update: never;
      };
      user_blocks: Omit<GeneratedTables["user_blocks"], "Insert" | "Update"> & {
        Insert: never;
        Update: never;
      };
      // Prompt 48: the encouragement the person sent and received, read only (reading-group writes it). The push tokens are
      // not here at all: only register-push and the pushes touch them.
      group_encouragements: Omit<GeneratedTables["group_encouragements"], "Insert" | "Update"> & {
        Insert: never;
        Update: never;
      };
    };
  };
};
