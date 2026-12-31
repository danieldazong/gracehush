import { useRef, useState } from "react";
import { Keyboard, Modal, Platform, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { BottomSheet } from "@/components/BottomSheet";
import { GroupTextField } from "@/components/groups/GroupTextField";
import { PrimaryButton } from "@/components/PrimaryButton";
import { MODAL_HANDOFF_FALLBACK_MS, PRIVACY_POLICY_URL } from "@/constants/app";
import { copy } from "@/constants/copy";
import type { GroupOutcome } from "@/data/groupRepository";
import { useAiPermission } from "@/hooks/useAiPermission";
import { AiPermissionSheet } from "@/screens/journal/AiPermissionSheet";
import { openLegalPage } from "@/services/externalLinks";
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
  // Prompt 56, the line of an answered prayer: what the button says in place of "Save", and a few lines that may be left out. Words
  // are screened by Google's AI, so the AI permission is asked here before any are sent, and none is needed to save without them.
  saveLabel?: string;
  optional?: boolean;
};

// "Change my name in groups", the leader's "Rename" (prompt 47), Friends' "Change my name" (prompt 55) and "Mark as answered" on a
// prayer request (prompt 56): one field, Save and Cancel. What is typed is screened and checked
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
  refused = copy.groups.create.refusedName,
  saveLabel = copy.groups.group.save,
  optional = false,
}: GroupNameSheetProps) {
  const { allowed, setAllowed } = useAiPermission();
  const [asking, setAsking] = useState(false);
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
      setAsking(false);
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

  const ready = optional || value.trim().length > 0;

  // `permitted` is true right after "Allow": until the sheet draws again, `allowed` still holds the answer from before the tap.
  async function save(permitted = allowed) {
    const name = value.trim();
    if (!ready || saving) return;
    if (optional && name.length > 0 && !permitted) {
      Keyboard.dismiss();
      setAsking(true);
      return;
    }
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
        <GroupTextField
          label={label}
          value={value}
          onChange={setValue}
          maxLength={maxLength}
          editable={!saving}
          multiline={optional}
        />
        {error !== null ? (
          <Text accessibilityLiveRegion="polite" className="text-body-sm text-ink">
            {error}
          </Text>
        ) : null}
        <View className="gap-3">
          <PrimaryButton label={saveLabel} disabled={!ready} loading={saving} onPress={() => void save()} />
          <PrimaryButton label={copy.groups.group.cancel} tone="ghost" disabled={saving} onPress={onClose} />
        </View>
      </View>
      {/* Inside the sheet's content, not beside it: a Modal presented while another one is up works on iOS only from inside the first
          one's tree. The words stay in the field under it. */}
      <Modal
        visible={asking}
        transparent
        animationType="none"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setAsking(false)}
      >
        <SafeAreaProvider>
          <AiPermissionSheet
            onAllow={() => {
              setAllowed(true);
              setAsking(false);
              void save(true);
            }}
            onNotNow={() => setAsking(false)}
            onOpenPrivacy={() => void openLegalPage(PRIVACY_POLICY_URL)}
          />
        </SafeAreaProvider>
      </Modal>
    </BottomSheet>
  );
}
