import type { Affirmation, Devotional, JournalEntry, Prayer, ScholarMessage, Scripture } from "@/types";

// How GraceHush's words look (2026-12-28, the lead: long dashes read as written by an AI): a range of verses or chapters with a
// short hyphen, "Acts 11:19-30", and no long dash in a sentence the AI wrote. The server, the plan files and everything saved
// before hold the other kind, so it is done where they enter the app (data/mappers.ts, api/journalApi.ts, utils/planFile.ts),
// for old entries and new ones alike. Never touched: the Bible's own words, which stay as they are printed, and what a person
// wrote or said.

// "Genesis 1–3" as "Genesis 1-3".
export function plainRange(text: string): string {
  return text.replace(/(\d)\s?[–—]\s?(?=\d)/g, "$1-");
}

// Words in quotation marks, or a dash between words with the mark before it.
const QUOTE_OR_DASH = /“[^”]*”|([.!?…,;:]?)(?:[^\S\n]*—[^\S\n]*|[^\S\n]+–[^\S\n]+)/g;

// A sentence the AI wrote, with a comma where a long dash stood ("He is near, closer than you think"), or nothing where a mark is
// already there, at the start of a line and at the end of one. Words in quotation marks are mostly the Bible's, and stay as they are.
export function plainSentence(text: string): string {
  const plain = plainRange(text);
  return plain.replace(QUOTE_OR_DASH, (found: string, mark: string | undefined, at: number) => {
    if (mark === undefined) return found;
    const before = plain[at - 1];
    const after = plain[at + found.length];
    if (after === undefined || /[\n.!?…,;:)’”]/.test(after)) return mark;
    if (mark !== "") return `${mark} `;
    return before === undefined || before === "\n" ? "" : ", ";
  });
}

const sentenceOrNull = (text: string | null): string | null => (text === null ? null : plainSentence(text));

export function plainScripture(scripture: Scripture): Scripture {
  return { ...scripture, reference: plainRange(scripture.reference) };
}

export function plainAffirmation(item: Affirmation): Affirmation {
  return {
    ...item,
    headline: plainSentence(item.headline),
    text: plainSentence(item.text),
    verse: item.verse === null ? null : { ...item.verse, reference: plainRange(item.verse.reference) },
  };
}

function plainDevotional(devotional: Devotional): Devotional {
  return {
    ...devotional,
    title: plainSentence(devotional.title),
    validation: sentenceOrNull(devotional.validation),
    script: plainSentence(devotional.script),
    closingPrayer: sentenceOrNull(devotional.closingPrayer),
  };
}

// A prayer's title can be the name the person gave it, so it stays; its summary is the AI's.
export function plainPrayer(prayer: Prayer): Prayer {
  return {
    ...prayer,
    summary: plainSentence(prayer.summary),
    scriptureReference: prayer.scriptureReference === null ? null : plainRange(prayer.scriptureReference),
  };
}

export function plainEntry(entry: JournalEntry): JournalEntry {
  return {
    ...entry,
    scripture: entry.scripture === null ? null : plainScripture(entry.scripture),
    devotional: entry.devotional === null ? null : plainDevotional(entry.devotional),
    prayer: entry.prayer === null ? null : plainPrayer(entry.prayer),
  };
}

// Scholar's answer. The person's own message stays as they said it.
export function plainMessage(message: ScholarMessage): ScholarMessage {
  if (message.role !== "scholar") return message;
  return {
    ...message,
    blocks: message.blocks.map((block) =>
      block.type === "passage"
        ? { ...block, scripture: plainScripture(block.scripture) }
        : { ...block, text: plainSentence(block.text) },
    ),
  };
}
