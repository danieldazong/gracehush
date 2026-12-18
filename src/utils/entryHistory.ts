import type { JournalEntry } from "@/types";
import { bucketOf } from "@/utils/scholarHistory";

// The Your Entries screen's pure parts (2026-12-18): how a search finds entries in what the phone holds (the words typed never
// leave it), and how the entries are grouped under Today, Yesterday, Previous 7 days and a heading for each older month, the
// Conversations screen's headings. No React and no I/O.

export type EntryHistoryItem<T extends JournalEntry> =
  | { kind: "header"; key: string; title: string }
  | { kind: "entry"; key: string; entry: T };

// Lower case, with curly quotes made straight: a phone's keyboard types ’ where a transcript may hold '.
function normalize(text: string): string {
  return text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
}

// What a search looks through: the person's own words, the entry's name, its prayer's title, its devotional's title and its
// passage.
function searchableText(entry: JournalEntry): string {
  const parts = [entry.transcript, entry.name, entry.prayer?.title, entry.devotional?.title, entry.scripture?.reference];
  return normalize(parts.filter((part) => typeof part === "string").join("\n"));
}

// The entries that hold every word typed, in any order and any case, in the order they were given. Nothing typed: all of them.
export function searchEntries<T extends JournalEntry>(entries: readonly T[], query: string): T[] {
  const terms = normalize(query)
    .split(/\s+/)
    .filter((term) => term !== "");
  if (terms.length === 0) return [...entries];
  return entries.filter((entry) => {
    const text = searchableText(entry);
    return terms.every((term) => text.includes(term));
  });
}

// The entries, newest first by the moment each was made, as one flat list of headings and entries, so a single virtualised list
// draws it and the headings can stick. An entry still on this phone (the list puts those first) goes under its own day.
export function groupEntries<T extends JournalEntry>(entries: readonly T[], now: Date): EntryHistoryItem<T>[] {
  const sorted = [...entries].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const items: EntryHistoryItem<T>[] = [];
  let current: string | null = null;
  for (const entry of sorted) {
    const bucket = bucketOf(entry.createdAt, now);
    if (bucket.key !== current) {
      current = bucket.key;
      items.push({ kind: "header", key: `header-${bucket.key}`, title: bucket.title });
    }
    items.push({ kind: "entry", key: entry.id, entry });
  }
  return items;
}
