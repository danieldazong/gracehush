import { useRef, useState } from "react";
import { Platform, Text, View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { HelpLine } from "@/components/HelpLine";
import { PrimaryButton } from "@/components/PrimaryButton";
import { MODAL_HANDOFF_FALLBACK_MS } from "@/constants/app";
import { copy } from "@/constants/copy";
import type { HelpKind } from "@/types";

const words = copy.groups.heavy;

type GroupHeavySheetProps = {
  // The screening's help line for a post or a name that carried a heavy moment; null while the sheet is closed.
  helpKind: HelpKind | null;
  // "Keep it in my journal": the words move into a private New Entry, whose own path screens them again. Called once the sheet
  // has gone, since New Entry is presented over the screen and iOS presents one thing at a time.
  onKeep: () => void;
  // "Close": the words stay where they were written, as their draft.
  onClose: () => void;
  // What it says first, in place of the groups' own line (prompt 55: a name for friends).
  line?: string;
};

// What the private sheet says, in the readers' words, with the one help line the screening chose for the phone's region: here in its
// sheet, and since 2026-12-30 on a page of its own for someone who has left the screen they wrote on (HeavyMomentScreen).
export function GroupHeavyWords({
  helpKind,
  line,
  onKeep,
  onClose,
}: {
  helpKind: HelpKind | null;
  line: string;
  onKeep: () => void;
  onClose: () => void;
}) {
  return (
    <View className="gap-5 pb-2">
      <View className="gap-2">
        <Text className="text-center text-body text-ink">{line}</Text>
        <Text className="text-center text-body text-ink">{words.second}</Text>
      </View>
      <HelpLine kind={helpKind} />
      <View className="gap-3">
        <PrimaryButton label={words.keep} accessibilityHint={words.keepHint} onPress={onKeep} />
        <PrimaryButton label={words.close} tone="ghost" onPress={onClose} />
      </View>
    </View>
  );
}

// A heavy post or name (prompt 47, Decision 8), for its writer alone: nothing was posted or kept, and this sheet says so. It never
// repeats or describes what was written. Calm on purpose, as HelpLine is: no haptic, no sound, no event and no log line, here or in
// its caller.
export function GroupHeavySheet({ helpKind, onKeep, onClose, line = words.line }: GroupHeavySheetProps) {
  // The help line stays the one the screening chose, and the first line the one it was opened with, while the sheet slides away.
  const [shown, setShown] = useState({ helpKind, line });
  if (helpKind !== null && (helpKind !== shown.helpKind || line !== shown.line)) setShown({ helpKind, line });
  // "Keep it in my journal", waiting for the sheet to finish closing (as PrayerMenuSheet's choices do).
  const afterClose = useRef<(() => void) | null>(null);

  function runAfterClose() {
    const run = afterClose.current;
    afterClose.current = null;
    run?.();
  }

  function keep() {
    afterClose.current = onKeep;
    onClose();
    if (Platform.OS === "ios") setTimeout(runAfterClose, MODAL_HANDOFF_FALLBACK_MS);
    else runAfterClose();
  }

  return (
    <BottomSheet visible={helpKind !== null} onClose={onClose} onDismiss={runAfterClose}>
      <GroupHeavyWords helpKind={shown.helpKind} line={shown.line} onKeep={keep} onClose={onClose} />
    </BottomSheet>
  );
}
