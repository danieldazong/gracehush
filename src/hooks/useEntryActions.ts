import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useState } from "react";

import type { EntryCardActions } from "@/components/today/EntryCard";
import type { EntrySheetsProps } from "@/components/today/EntrySheets";
import { copy } from "@/constants/copy";
import { canDeleteNow, isHeavyMoment } from "@/data/journalRepository";
import { getPlaybackTrack, isOnlyOnPhone } from "@/data/selectors";
import { useAnnounce } from "@/hooks/useAnnounce";
import type { HomeState } from "@/hooks/useJournalHome";
import { useReflectSheet } from "@/hooks/useReflectSheet";
import type { RootStackParamList } from "@/navigation/types";
import { track } from "@/services/analytics";
import { usePlayerStore } from "@/store/playerStore";
import type { HomeEntry, ListedEntry } from "@/types";
import type { PrayerMenuAction } from "@/utils/prayerMenu";

// What a screen says after a choice in an entry's menu (prompt 44): Today under its greeting, Your Entries under its search.
export type EntryNotice = "added" | "removed" | "failed" | "deleted" | "deleteOffline" | "reflectFailed";

type ReadyHome = Extract<HomeState, { status: "ready" }>;

// What an entry card does, the same on Today and Your Entries (2026-12-18; Today's own since prompt 44): it opens its reflection;
// its ⋯ menu puts the entry on Prayers or takes it off, edits it or deletes it; "Reflect on this", Try again, Review, the play pill
// and See plans. The screen keeps its notice (`notice`) and draws the cards (EntryCard) and the sheets (EntrySheets) with what
// this returns. Edit entry's Save and the free limit's Paywall come back to the screen the card is on (`returnTo: "back"`).
export function useEntryActions(
  ready: ReadyHome | null,
  notice: { show: (next: EntryNotice) => void; clear: () => void },
): { card: EntryCardActions; sheets: EntrySheetsProps } {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [reviewing, setReviewing] = useState<HomeEntry | null>(null);
  // The ⋯ menu of an entry card (prompt 44): one tap puts the entry on Prayers or takes it off; an answered one asks first.
  const [menuEntry, setMenuEntry] = useState<ListedEntry | null>(null);
  const [menuVisible, setMenuVisible] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<ListedEntry | null>(null);
  const [removing, setRemoving] = useState(false);
  // Delete entry…: asks first, and a failure stays in the dialog with the confirm button as the retry.
  const [deleteTarget, setDeleteTarget] = useState<ListedEntry | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  useAnnounce(deleteFailed ? copy.journal.deleteEntry.failed : null);

  function openMenu(entry: ListedEntry) {
    setMenuEntry(entry);
    setMenuVisible(true);
  }

  function chooseFromMenu(entry: ListedEntry, action: PrayerMenuAction) {
    switch (action) {
      case "addToPrayers":
        void trackNow(entry, true);
        break;
      case "remove":
        if (entry.mark === "answered") setRemoveTarget(entry);
        else void trackNow(entry, false);
        break;
      case "editEntry":
        navigation.navigate("NewEntry", { mode: "write", origin: "today", editId: entry.id, returnTo: "back" });
        break;
      case "deleteEntry":
        askDeleteEntry(entry);
        break;
      default:
        break;
    }
  }

  // Add to Prayers, or Remove from Prayers (the entry stays here): it shows at once and waits in the change queue, so it works
  // offline too. A heavy moment sends no event (Analytics Rules).
  async function trackNow(entry: ListedEntry, tracked: boolean) {
    if (ready === null) return;
    const result = await ready.trackEntry(entry.id, tracked);
    if (result.ok && !(await isHeavyMoment(entry.id))) {
      if (tracked) track("prayer_tracked_changed", { tracked: true });
      else track("prayer_removed", { was_answered: entry.mark === "answered" });
    }
    notice.show(result.ok ? (tracked ? "added" : "removed") : "failed");
  }

  async function confirmRemove() {
    if (removeTarget === null || removing) return;
    setRemoving(true);
    await trackNow(removeTarget, false);
    setRemoving(false);
    setRemoveTarget(null);
  }

  // Delete entry… (prompt 44, as Prayers' Delete prayer…): permanent, so it always asks. One the server has is deleted online
  // only, like a reflection; one only on this phone goes offline too. No event: `reflection_deleted` is for a reflection.
  function askDeleteEntry(entry: ListedEntry) {
    if (!isOnlyOnPhone(entry) && !canDeleteNow()) {
      notice.show("deleteOffline");
      return;
    }
    setDeleteFailed(false);
    setDeleteTarget(entry);
  }

  async function confirmDeleteEntry() {
    if (ready === null || deleteTarget === null || deleting) return;
    setDeleting(true);
    setDeleteFailed(false);
    const result = await ready.deleteEntry(deleteTarget);
    setDeleting(false);
    if (!result.ok) {
      setDeleteFailed(true);
      return;
    }
    setDeleteTarget(null);
    notice.show("deleted");
  }

  // "Reflect on this" (prompt 44): the sheet asks first, then holds the handoff (hooks/useReflectSheet.ts).
  const reflectSheet = useReflectSheet({
    reflect: (prayer) => (ready === null ? Promise.resolve({ kind: "failed" as const }) : ready.reflect(prayer)),
    openReflection: (entryId) => navigation.navigate("Reflection", { entryId }),
    openPaywall: () => navigation.navigate("Paywall", { source: "limit", returnTo: "back" }),
    onFailed: () => notice.show("reflectFailed"),
    onAsk: notice.clear,
  });

  // What the mini player's play button does, then the reflection opens with its player showing: a Journal card's play pill and
  // Today's "Listen again" row. The player is read without subscribing: the screen must not redraw on every tick of the clock.
  function play(entry: HomeEntry) {
    if (ready === null) return;
    const playback = getPlaybackTrack(entry);
    if (playback === null) return;
    const player = usePlayerStore.getState();
    player.load(playback, ready.profile);
    player.play();
    navigation.navigate("Reflection", { entryId: entry.id });
  }

  return {
    card: {
      open: (entryId) => navigation.navigate("Reflection", { entryId }),
      openMenu,
      reflect: reflectSheet.ask,
      retry: (entry) => {
        if (ready !== null && entry.clientEntryId !== null) void ready.retryEntry(entry.clientEntryId);
      },
      play,
      review: setReviewing,
      unlock: (entry) =>
        navigation.navigate("Paywall", {
          source: "limit",
          entryId: entry.pending?.serverEntryId ?? entry.id,
          returnTo: "back",
        }),
    },
    sheets: {
      reviewing,
      onCloseReview: () => setReviewing(null),
      onEditReview: (clientEntryId) => {
        setReviewing(null);
        navigation.navigate("NewEntry", { mode: "write", resend: clientEntryId });
      },
      menuEntry,
      menuVisible,
      onPick: (action) => {
        if (menuEntry !== null) chooseFromMenu(menuEntry, action);
      },
      onCloseMenu: () => setMenuVisible(false),
      removeTarget,
      removing,
      onConfirmRemove: () => void confirmRemove(),
      onCancelRemove: () => setRemoveTarget(null),
      deleteTarget,
      deleting,
      deleteFailed,
      onConfirmDelete: () => void confirmDeleteEntry(),
      onCancelDelete: () => {
        if (!deleting) setDeleteTarget(null);
      },
      reflect: reflectSheet.sheet,
    },
  };
}
