import { useEffect, useRef, useState } from "react";
import { Platform, Text, View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { GroupListingChoices, type ListingDraft } from "@/components/groups/GroupListingChoices";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Skeleton } from "@/components/Skeleton";
import { MODAL_HANDOFF_FALLBACK_MS } from "@/constants/app";
import { copy } from "@/constants/copy";
import { readListing, setListing } from "@/data/groupRepository";
import type { HelpKind } from "@/types";

type GroupListingSheetProps = {
  visible: boolean;
  groupId: string;
  // The description carried a heavy moment: nothing was saved, and the caller opens the private sheet once this one has gone.
  onHeavy: (helpKind: HelpKind, words: string) => void;
  onClose: () => void;
};

type Shown = { kind: "loading" } | { kind: "ready" } | { kind: "failed"; message: string };

const PRIVATE_DRAFT: ListingDraft = { visibility: "private", joinRule: "request", description: "" };

// The leader's "Who can find this group" (prompt 50, Decision 2): the group's listing, read from the server each time the sheet
// opens and held here alone, with Create's cards and description, and Save. A description is screened like a post: a heavy one
// closes this sheet and hands its words to the caller (the private sheet, nothing saved); a refused one, a link or Decision 5's
// refusals stay here with their line, and a refusal of Decision 5 puts the choice back to Private.
export function GroupListingSheet({ visible, groupId, onHeavy, onClose }: GroupListingSheetProps) {
  const [draft, setDraft] = useState<ListingDraft>(PRIVATE_DRAFT);
  const [shown, setShown] = useState<Shown>({ kind: "loading" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // "Try again" after a listing that could not be read.
  const [attempt, setAttempt] = useState(0);

  // Opened: the listing is read again, so the sheet always starts from what the server holds.
  const [openedFor, setOpenedFor] = useState<{ visible: boolean; groupId: string }>({ visible, groupId });
  if (openedFor.visible !== visible || openedFor.groupId !== groupId) {
    setOpenedFor({ visible, groupId });
    if (visible) {
      setShown({ kind: "loading" });
      setError(null);
    }
  }

  useEffect(() => {
    if (!visible) return;
    let live = true;
    void readListing(groupId).then((outcome) => {
      if (!live) return;
      if (outcome.kind !== "ok") {
        setShown({ kind: "failed", message: outcome.kind === "error" ? outcome.message : copy.groups.post.actionFailed });
        return;
      }
      setDraft({
        visibility: outcome.data.visibility,
        joinRule: outcome.data.joinRule === "anyone" ? "anyone" : "request",
        description: outcome.data.description ?? "",
      });
      setShown({ kind: "ready" });
    });
    return () => {
      live = false;
    };
  }, [visible, groupId, attempt]);

  function retry() {
    setShown({ kind: "loading" });
    setAttempt((count) => count + 1);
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
    if (shown.kind !== "ready" || saving) return;
    const description = draft.description.trim();
    setSaving(true);
    setError(null);
    const outcome = await setListing(
      groupId,
      draft.visibility === "private"
        ? { visibility: "private" }
        : { visibility: "discoverable", joinRule: draft.joinRule, description },
    );
    setSaving(false);
    switch (outcome.kind) {
      case "ok":
        closeThen(() => undefined);
        return;
      case "heavy":
        closeThen(() => onHeavy(outcome.helpKind, description));
        return;
      case "refused":
        setError(copy.groups.create.refusedDescription);
        return;
      case "error":
        if (outcome.code === "ACCOUNT_TOO_NEW" || outcome.code === "LISTING_REFUSED") {
          setDraft((current) => ({ ...current, visibility: "private" }));
        }
        setError(outcome.message);
        return;
    }
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} onDismiss={runAfterClose}>
      <View className="gap-4 pb-2">
        <Text accessibilityRole="header" className="text-center text-section text-plum-deep">
          {copy.groups.listing.title}
        </Text>
        {shown.kind === "loading" ? (
          <View className="gap-3" accessible accessibilityLabel={copy.bible.a11y.loading}>
            <Skeleton height={88} radius={16} />
            <Skeleton height={88} radius={16} />
          </View>
        ) : shown.kind === "failed" ? (
          <View className="gap-3">
            <Text accessibilityLiveRegion="polite" className="text-center text-body text-ink">
              {shown.message}
            </Text>
            <PrimaryButton label={copy.reading.state.tryAgain} tone="ghost" onPress={retry} />
          </View>
        ) : (
          <GroupListingChoices value={draft} onChange={setDraft} withQuestion={false} editable={!saving} />
        )}
        {error !== null ? (
          <Text accessibilityLiveRegion="polite" className="text-body-sm text-ink">
            {error}
          </Text>
        ) : null}
        <View className="gap-3">
          {shown.kind === "ready" ? (
            <PrimaryButton label={copy.groups.group.save} loading={saving} onPress={() => void save()} />
          ) : null}
          <PrimaryButton label={copy.groups.group.cancel} tone="ghost" disabled={saving} onPress={onClose} />
        </View>
      </View>
    </BottomSheet>
  );
}
