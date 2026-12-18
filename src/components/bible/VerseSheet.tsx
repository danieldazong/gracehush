import { Pressable, StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";

const { bible: words } = copy;
const scholarIcon = { android: "forum", ios: "bubble.left.and.bubble.right" } as const;

export type VerseSheetContent = { reference: string; showPro: boolean };

type VerseSheetProps = {
  visible: boolean;
  content: VerseSheetContent | null;
  onClose: () => void;
  // "Ask Scholar about this": the caller opens a new conversation with the question in the composer, not sent.
  onAskScholar: () => void;
};

// The verse sheet (prompt 43; shared since prompt 45 by the chapter screen and a reading plan's day): the tapped verse's
// reference and one action, with "Pro" where Scholar's own button shows it.
export function VerseSheet({ visible, content, onClose, onAskScholar }: VerseSheetProps) {
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      {content !== null ? (
        <View className="gap-4">
          <Text accessibilityRole="header" className="text-scripture-ref">
            {content.reference}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={content.showPro ? words.a11y.askScholarPro : words.askScholar}
            onPress={onAskScholar}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="min-h-14 flex-row items-center gap-3 rounded-card border border-petal bg-card px-4 py-3">
              <View className="size-9 items-center justify-center rounded-full bg-plum">
                <Icon name={scholarIcon} size={16} color={colors.card} />
              </View>
              <Text className="flex-1 text-label-lg text-plum-deep">{words.askScholar}</Text>
              {content.showPro ? (
                <View className="rounded-full bg-plum px-2 py-0.5">
                  <Text className="font-dm-bold text-[11px] uppercase leading-[16px] tracking-[0.5px] text-white">
                    {words.pro}
                  </Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        </View>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
});
