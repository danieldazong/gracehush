import type { GroupEncouragementLine } from "../../process-entry/contracts.ts";

// The words of a notification (prompt 48, Decisions 3 and 8): the only server copy of them. A notification says who did what in
// which group, and never what anyone wrote: no post's or reply's words, no verse. A member's name and a group's name were
// screened when they were set (prompt 47). The three lines of encouragement are fixed, never free text, so they need no
// screening; the app shows the same three (src/constants/copy.ts, kept equal by supabase/tests/reading-groups/app.cjs).

export const ENCOURAGEMENT_LINES: Readonly<Record<GroupEncouragementLine, string>> = {
  keep_going: "Keep going. You’re doing well.",
  praying: "Praying for you today.",
  together: "So glad we’re reading together.",
};

export const isEncouragementLine = (value: unknown): value is GroupEncouragementLine =>
  typeof value === "string" && Object.hasOwn(ENCOURAGEMENT_LINES, value);

// "{name} replied to your post in {group}."
export function replyWords(name: string, group: string): string {
  return `${name} replied to your post in ${group}.`;
}

// "{name} sent you encouragement: {line}"
export function encouragementWords(name: string, line: GroupEncouragementLine): string {
  return `${name} sent you encouragement: ${ENCOURAGEMENT_LINES[line]}`;
}

// Prompt 50 (Decision 13), to a group's leader: "{name} asked to join {group}." The name is the one the person asked with,
// screened when they asked; never the group's description.
export function requestWords(name: string, group: string): string {
  return `${name} asked to join ${group}.`;
}

// Prompt 50 (Decision 13), to a person the leader welcomed: "You’re in {group}."
export function welcomeWords(group: string): string {
  return `You’re in ${group}.`;
}

// Prompt 50c (Decision 8), to a leader who reads posts before the group does: "A post is waiting for you in {group}." No name and
// none of the post's words.
export function waitingWords(group: string): string {
  return `A post is waiting for you in ${group}.`;
}

// Prompt 55 (Decision 12): to a person someone asked, and to the one who had asked when the other says yes. The name the friend goes
// by, screened when it was set, and nothing else.
export function friendRequestWords(name: string): string {
  return `${name} would like to be friends.`;
}

export function friendAcceptedWords(name: string): string {
  return `${name} is now your friend.`;
}

// Prompt 56 (Decision 11): to the friends someone asked to pray, to the one who asked when a friend prays, and to those who prayed when it
// is answered. The name the friend goes by, and never a word of the request or of its answer.
export function prayerAskedWords(name: string): string {
  return `${name} asked you to pray.`;
}

export function prayedWords(name: string): string {
  return `${name} prayed for you.`;
}

export function prayerAnsweredWords(name: string): string {
  return `${name}’s prayer was answered.`;
}
