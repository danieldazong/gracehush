import type { SymbolViewProps } from "expo-symbols";

import { copy } from "@/constants/copy";
import type { PrayerStage } from "@/types";

export type PrayerMenuAction =
  | "editNote"
  | "moveBack"
  | "remove"
  | "delete"
  | "editPrayer"
  | "deletePrayer"
  | "addToPrayers"
  | "editEntry"
  | "deleteEntry";

// Whose menu it is: Prayers' two tabs, or Today's entry card (prompt 44).
export type PrayerMenuTab = "active" | "answered" | "today";

// Generic in its action since prompt 47: a group's post, member and group menus use the same sheet.
export type PrayerMenuItem<A extends string = PrayerMenuAction> = {
  action: A;
  label: string;
  icon: SymbolViewProps["name"];
  // The one item that deletes for good: the iPhone sheet draws it red and the Android sheet gives it the crisis colour
  // (AGENTS.md: crisis red is for destructive actions only).
  destructive: boolean;
};

const { menu } = copy.prayers;

const items: Record<PrayerMenuAction, PrayerMenuItem> = {
  editNote: {
    action: "editNote",
    label: menu.editNote,
    icon: { android: "edit", ios: "pencil" },
    destructive: false,
  },
  moveBack: {
    action: "moveBack",
    label: menu.moveBack,
    icon: { android: "undo", ios: "arrow.uturn.backward" },
    destructive: false,
  },
  remove: {
    action: "remove",
    label: menu.removeFromPrayers,
    icon: { android: "remove_circle", ios: "minus.circle" },
    destructive: false,
  },
  delete: {
    action: "delete",
    label: menu.deleteReflection,
    icon: { android: "delete", ios: "trash" },
    destructive: true,
  },
  editPrayer: {
    action: "editPrayer",
    label: menu.editPrayer,
    icon: { android: "edit", ios: "pencil" },
    destructive: false,
  },
  deletePrayer: {
    action: "deletePrayer",
    label: menu.deletePrayer,
    icon: { android: "delete", ios: "trash" },
    destructive: true,
  },
  // Today's entry card (prompt 44): the same deeds, named for an entry.
  addToPrayers: {
    action: "addToPrayers",
    label: menu.addToPrayers,
    icon: { android: "add_circle", ios: "plus.circle" },
    destructive: false,
  },
  editEntry: {
    action: "editEntry",
    label: menu.editEntry,
    icon: { android: "edit", ios: "pencil" },
    destructive: false,
  },
  deleteEntry: {
    action: "deleteEntry",
    label: menu.deleteEntry,
    icon: { android: "delete", ios: "trash" },
    destructive: true,
  },
};

// What the ⋯ menu of a prayer offers, in order (step 29b). The delete is always last. One list feeds the iPhone action sheet and
// the Android sheet, so the two cannot differ. An answered prayer also edits its gratitude note and moves back to Active.
// Prompt 42: a prayer with no reflection is edited and deleted as a prayer; one still waiting on this phone can only be deleted;
// one whose reflection is being written has no menu. A prayer with a reflection keeps the menus above. Prompt 44: a saved prayer
// can be removed from Prayers too (it stays on Today), and Today's entry card has its own menu: one tap puts the entry on Prayers
// or takes it off (`tracked` says which), and it is edited and deleted as an entry.
export function getPrayerMenu(tab: PrayerMenuTab, stage: PrayerStage = "reflected", tracked = true): PrayerMenuItem[] {
  if (tab === "today") {
    switch (stage) {
      case "reflecting":
        return [];
      case "waiting":
      case "failed":
        return [items.deleteEntry];
      default:
        return [tracked ? items.remove : items.addToPrayers, items.editEntry, items.deleteEntry];
    }
  }
  switch (stage) {
    case "reflecting":
      return [];
    case "waiting":
    case "failed":
      return [items.deletePrayer];
    case "saved":
      return tab === "answered"
        ? [items.editNote, items.moveBack, items.remove, items.deletePrayer]
        : [items.editPrayer, items.remove, items.deletePrayer];
    case "reflected":
      return tab === "answered"
        ? [items.editNote, items.moveBack, items.remove, items.delete]
        : [items.remove, items.delete];
  }
}
