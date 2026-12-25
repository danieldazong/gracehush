import { useRef, useState } from "react";
import { Platform, Text, View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { GroupTextField } from "@/components/groups/GroupTextField";
import { PrimaryButton } from "@/components/PrimaryButton";
import { MODAL_HANDOFF_FALLBACK_MS } from "@/constants/app";
import { copy } from "@/constants/copy";
import type { GroupOutcome } from "@/data/groupRepository";
import type { HelpKind } from "@/types";

type GroupNameSheetProps = {
  visible: boolean;
  title: string;
  label: string;
  // The name it opens with: the person's name in groups, or the group's.
  initial: string;
  maxLength: number;
  onSave: (name: string) => Promise<GroupOutcome<true>>;
  // Saved: the caller reads the group again.
  onSaved: () => void;
  // The name carried a heavy moment: nothing was saved, and the caller opens the private sheet once this one has gone.
  onHeavy: (helpKind: HelpKind, words: string) => void;
  onClose: () => void;
  // What a refused name says, in place of the groups' own line (prompt 55: a name for friends).
  refused?: string;
};

// "Change my name in groups", the leader's "Rename" (prompt 47) and Friends' "Change my name" (prompt 55): one field, Save and
// Cancel. A name is screened and checked
// like a post (Decision 6): a refused one stays in the field with the line that says so; a heavy one closes this sheet and
// hands its words to the caller, which opens the private sheet after this one has gone (iOS presents one Modal at a time).
export function GroupNameSheet({
  visible,
  title,
  label,
  initial,
  maxLength,
  onSave,
  onSaved,
  onHeavy,
  onClose,
  refused = copy.groups.post.refused,
}: GroupNameSheetProps) {
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Opened again: the field starts from the current name.
  const [openedWith, setOpenedWith] = useState<{ visible: boolean; initial: string }>({ visible, initial });
  if (openedWith.visible !== visible || openedWith.initial !== initial) {
    setOpenedWith({ visible, initial });
    if (visible) {
      setValue(initial);
      setError(null);
    }
  }
  // What waits for the sheet to finish closing.
  const afterClose = useRef<(() => void) | null>(null);

  function runAfterClose() {
    const run = afterClose.current;
    afterClose.current = null;
    run?.();
  }

  function closeThen(next: () => void) {
    afterClose.current = next;
    onClose();
    if (Platform.OS === "ios") setTimeout(runAfterClose, MODAL_HANDOFF_FALLBACK_MS);
    else runAfterClose();
  }

  async function save() {
    const name = value.trim();
    if (name.length === 0 || saving) return;
    setSaving(true);
    setError(null);
    const outcome = await onSave(name);
    setSaving(false);
    switch (outcome.kind) {
      case "ok":
        closeThen(onSaved);
        return;
      case "heavy":
        closeThen(() => onHeavy(outcome.helpKind, name));
        return;
      case "refused":
        setError(refused);
        return;
      case "error":
        setError(outcome.message);
        return;
    }
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} onDismiss={runAfterClose}>
      <View className="gap-4 pb-2">
        <Text accessibilityRole="header" className="text-center text-section text-plum-deep">
          {title}
        </Text>
        <GroupTextField label={label} value={value} onChange={setValue} maxLength={maxLength} editable={!saving} />
        {error !== null ? (
          <Text accessibilityLiveRegion="polite" className="text-body-sm text-ink">
            {error}
          </Text>
        ) : null}
        <View className="gap-3">
          <PrimaryButton
            label={copy.groups.group.save}
            disabled={value.trim().length === 0}
            loading={saving}
            onPress={() => void save()}
          />
          <PrimaryButton label={copy.groups.group.cancel} tone="ghost" disabled={saving} onPress={onClose} />
        </View>
      </View>
    </BottomSheet>
  );
}
