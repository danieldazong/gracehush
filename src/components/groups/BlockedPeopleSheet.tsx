import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { shadows } from "@/constants/theme";
import { readBlocks, unblock } from "@/data/groupRepository";
import type { UserBlock } from "@/types";

const words = copy.groups.block;

type BlockedPeopleSheetProps = {
  visible: boolean;
  onClose: () => void;
};

// Profile's "Blocked people" (prompt 47, Decision 12): everyone the person blocked, by the name they had when they were blocked, in
// groups or among friends (prompt 55), each with "Unblock". Read from the server when the sheet opens; nothing of it is kept on the phone.
export function BlockedPeopleSheet({ visible, onClose }: BlockedPeopleSheetProps) {
  // Null while the list is read; "offline" when it cannot be.
  const [blocks, setBlocks] = useState<UserBlock[] | "offline" | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // Each opening reads the list afresh.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setBlocks(null);
      setFailed(null);
    }
  }

  useEffect(() => {
    if (!visible) return;
    let live = true;
    void readBlocks().then((list) => {
      if (live) setBlocks(list ?? "offline");
    });
    return () => {
      live = false;
    };
  }, [visible]);

  async function lift(block: UserBlock) {
    setFailed(null);
    if (await unblock(block.blockedId)) {
      setBlocks((list) => (Array.isArray(list) ? list.filter((item) => item.blockedId !== block.blockedId) : list));
    } else {
      setFailed(copy.groups.post.actionFailed);
    }
  }

  let body;
  if (blocks === null) {
    body = (
      <View className="gap-3" accessible accessibilityLabel={copy.bible.a11y.loading}>
        <Skeleton height={56} radius={16} />
      </View>
    );
  } else if (blocks === "offline") {
    body = <Text className="text-center text-body text-mauve">{copy.groups.post.actionOffline}</Text>;
  } else if (blocks.length === 0) {
    body = <Text className="text-center text-body text-mauve">{words.none}</Text>;
  } else {
    body = (
      <View className="rounded-card border border-petal bg-card" style={shadows.card}>
        <View className="overflow-hidden rounded-card">
          {blocks.map((block, index) => (
            <View key={block.blockedId}>
              {index > 0 ? <View className="divider mx-4" /> : null}
              <View className="list-row justify-between pl-4 pr-2">
                <Text numberOfLines={1} className="shrink text-body text-ink">
                  {block.name}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={copy.groups.a11y.unblock(block.name)}
                  onPress={() => void lift(block)}
                  style={({ pressed }) => pressed && styles.pressed}
                >
                  <View className="min-h-11 justify-center px-2">
                    <Text className="text-label-lg text-plum">{words.unblock}</Text>
                  </View>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      </View>
    );
  }

  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <View className="gap-4 pb-2">
        <Text accessibilityRole="header" className="text-center text-headline text-plum-deep">
          {words.blockedPeople}
        </Text>
        {body}
        {failed !== null ? (
          <Text accessibilityLiveRegion="polite" className="text-center text-body-sm text-ink">
            {failed}
          </Text>
        ) : null}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
});
