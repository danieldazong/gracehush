import type { SymbolViewProps } from "expo-symbols";
import { Text } from "react-native";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PendingReviewDialog } from "@/components/PendingReviewDialog";
import { PrayerMenuSheet } from "@/components/prayers/PrayerMenuSheet";
import { ReflectSheet, type ReflectSheetProps } from "@/components/prayers/ReflectSheet";
import { copy } from "@/constants/copy";
import { usePlanTier } from "@/hooks/usePlanTier";
import { discardItem } from "@/services/syncEngine";
import type { HomeEntry, ListedEntry } from "@/types";
import { getPrayerMenu, type PrayerMenuAction } from "@/utils/prayerMenu";

const icons = {
  trash: { android: "delete", ios: "trash" },
} satisfies Record<string, SymbolViewProps["name"]>;

const { deleteEntry: deleteEntryText } = copy.journal;
const { removeFromPrayers: removeText } = copy.prayers;

// What the sheets show and do (hooks/useEntryActions.ts makes it).
export type EntrySheetsProps = {
  // The refused reflection whose "Review" was tapped.
  reviewing: HomeEntry | null;
  onCloseReview: () => void;
  onEditReview: (clientEntryId: string) => void;
  menuEntry: ListedEntry | null;
  menuVisible: boolean;
  onPick: (action: PrayerMenuAction) => void;
  onCloseMenu: () => void;
  removeTarget: ListedEntry | null;
  removing: boolean;
  onConfirmRemove: () => void;
  onCancelRemove: () => void;
  deleteTarget: ListedEntry | null;
  deleting: boolean;
  deleteFailed: boolean;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  reflect: Omit<ReflectSheetProps, "free">;
};

// The sheets and dialogs of an entry card's actions, on Today and Your Entries (2026-12-18; Today's since prompt 44): Review of a
// refused reflection, the entry's ⋯ menu (the app's own sheet with the entry's own items), Remove from Prayers for an answered
// prayer (its date and gratitude note go with it, so it asks first), Delete entry… (permanent, so it asks; a failure stays in the
// dialog, with the confirm button as the retry) and "Reflect on this". The free line of "Reflect on this" shows on the free plan
// only, from the plan the app already reads (UI only).
export function EntrySheets({
  reviewing,
  onCloseReview,
  onEditReview,
  menuEntry,
  menuVisible,
  onPick,
  onCloseMenu,
  removeTarget,
  removing,
  onConfirmRemove,
  onCancelRemove,
  deleteTarget,
  deleting,
  deleteFailed,
  onConfirmDelete,
  onCancelDelete,
  reflect,
}: EntrySheetsProps) {
  const tier = usePlanTier();
  return (
    <>
      <PendingReviewDialog entry={reviewing} onClose={onCloseReview} onEdit={onEditReview} onDelete={discardItem} />
      <PrayerMenuSheet
        visible={menuVisible}
        prayer={menuEntry}
        items={menuEntry === null ? [] : getPrayerMenu("today", menuEntry.stage, menuEntry.mark !== null)}
        onPick={onPick}
        onClose={onCloseMenu}
      />
      <ConfirmDialog
        visible={removeTarget !== null}
        title={removeText.title}
        body={removeText.body}
        confirmLabel={removeText.confirm}
        cancelLabel={removeText.cancel}
        loading={removing}
        onConfirm={onConfirmRemove}
        onCancel={onCancelRemove}
      />
      <ConfirmDialog
        visible={deleteTarget !== null}
        tone="destructive"
        icon={icons.trash}
        title={deleteEntryText.title}
        body={deleteTarget?.inputType === "text" ? deleteEntryText.bodyText : deleteEntryText.body}
        confirmLabel={deleteEntryText.confirm}
        cancelLabel={deleteEntryText.cancel}
        loading={deleting}
        onConfirm={onConfirmDelete}
        onCancel={onCancelDelete}
      >
        {deleteFailed ? (
          <Text accessibilityLiveRegion="polite" className="mt-3 text-center text-body-sm text-rosewood">
            {deleteEntryText.failed}
          </Text>
        ) : null}
      </ConfirmDialog>
      <ReflectSheet {...reflect} free={tier === "free"} />
    </>
  );
}
