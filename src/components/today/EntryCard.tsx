import { JournalCard } from "@/components/JournalCard";
import { PrayerCard } from "@/components/prayers/PrayerCard";
import { toListedEntry } from "@/data/selectors";
import type { HomeEntry, ListedEntry } from "@/types";

// What an entry card can do (hooks/useEntryActions.ts).
export type EntryCardActions = {
  open: (entryId: string) => void;
  openMenu: (entry: ListedEntry) => void;
  reflect: (entry: ListedEntry) => void;
  retry: (entry: ListedEntry) => void;
  play: (entry: HomeEntry) => void;
  review: (entry: HomeEntry) => void;
  unlock: (entry: HomeEntry) => void;
};

type EntryCardProps = {
  entry: HomeEntry;
  now: Date;
  // The screen is in front: an entry's name moves only then.
  active: boolean;
  // false when the phone has no connection, null before NetInfo has answered.
  online: boolean | null;
  // The account has allowed Google's AI.
  allowed: boolean;
  actions: EntryCardActions;
};

// One entry on Today or Your Entries (2026-12-18; Today's list since prompt 44). An entry of the person's own with no reflection
// is Prayers' card, with where it stands on Prayers; a reflection, one being prepared, and a heavy moment written whole are the
// Journal card.
export function EntryCard({ entry, now, active, online, allowed, actions }: EntryCardProps) {
  const own = toListedEntry(entry, now.getTime());
  if (own !== null) {
    return (
      <PrayerCard
        variant="entry"
        prayer={own}
        now={now}
        active={active}
        online={online}
        allowed={allowed}
        onOpen={actions.open}
        onOpenMenu={actions.openMenu}
        onReflect={actions.reflect}
        onRetry={actions.retry}
      />
    );
  }
  return (
    <JournalCard
      entry={entry}
      now={now}
      online={online}
      heldForPermission={!allowed}
      onOpen={actions.open}
      onPlay={actions.play}
      onReview={actions.review}
      onUnlock={actions.unlock}
    />
  );
}
