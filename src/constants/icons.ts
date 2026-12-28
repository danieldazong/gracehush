import type { SymbolViewProps } from "expo-symbols";
import { Platform } from "react-native";

// Whether this is an iPhone on this version of iOS or a later one: a symbol newer than iOS 16.4, the oldest the app supports, is drawn as
// nothing there, so each one is named here with what stands in for it (supabase/tests/tabs/app.cjs looks at every icon of the app).
function iosFrom(major: number, minor = 0): boolean {
  if (Platform.OS !== "ios") return false;
  const [phoneMajor = 0, phoneMinor = 0] = String(Platform.Version).split(".").map(Number);
  return phoneMajor > major || (phoneMajor === major && phoneMinor >= minor);
}

// The "write a reflection" pen, one icon for every place that offers writing (the floating dock, the Today tab's capture
// bar and its hero's "or write it"). It is the filled document-and-pencil glyph in the mic's style. iOS has it from 18.4
// (SF Symbols 6.3); the app supports iOS 16.4, and iOS draws nothing for a symbol it lacks, so an older iPhone keeps the
// outline compose glyph. Android's Material Symbols are outline only, so its pen and mic already match.
export const penIcon = {
  android: "edit_note",
  ios: iosFrom(18, 4) ? "long.text.page.and.pencil.fill" : "square.and.pencil",
} satisfies SymbolViewProps["name"];

// The Plans tab (2026-12-28): pages with a tick, because a plan is read a day at a time. iOS has them from 17 (SF Symbols 5); an older
// iPhone gets a ticked box.
export const plansIcon = {
  outline: { android: "library_add_check", ios: iosFrom(17) ? "checkmark.rectangle.stack" : "checkmark.square" },
  filled: { android: "library_add_check", ios: iosFrom(17) ? "checkmark.rectangle.stack.fill" : "checkmark.square.fill" },
} satisfies Record<string, SymbolViewProps["name"]>;
