import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { penIcon } from "@/constants/icons";
import { useColors } from "@/hooks/useColors";

const { bible: words } = copy;
const icons = {
  chapter: { android: "menu_book", ios: "book" },
  scholar: { android: "forum", ios: "bubble.left.and.bubble.right" },
} satisfies Record<string, SymbolViewProps["name"]>;

export type VerseSheetContent = { reference: string; showPro: boolean };

type VerseSheetProps = {
  visible: boolean;
  content: VerseSheetContent | null;
  onClose: () => void;
  // "Read the whole chapter": the verse of the day's sheet alone (prompt 51). In the chapter it would lead nowhere new.
  onReadChapter?: () => void;
  // "Ask Scholar about this": the caller opens a new conversation with the question in the composer, not sent.
  onAskScholar: () => void;
  // "Write about this verse" (prompt 51): the caller opens New Entry with the reference as its name.
  onWrite?: () => void;
};

// The verse sheet (prompt 43; shared since prompt 45 by the chapter screen and a reading plan's day, and since prompt 51 by the
// verse of the day): the verse's reference and what can be done with it, with "Pro" beside Scholar where Scholar's own button
// shows it.
export function VerseSheet({ visible, content, onClose, onReadChapter, onAskScholar, onWrite }: VerseSheetProps) {
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      {content !== null ? (
        <View className="gap-4">
          <Text accessibilityRole="header" className="text-scripture-ref">
            {content.reference}
          </Text>
          <View className="gap-3">
            {onReadChapter ? <Action icon={icons.chapter} label={words.readChapter} onPress={onReadChapter} /> : null}
            <Action icon={icons.scholar} label={words.askScholar} pro={content.showPro} onPress={onAskScholar} />
            {onWrite ? <Action icon={penIcon} label={words.writeAbout} onPress={onWrite} /> : null}
          </View>
        </View>
      ) : null}
    </BottomSheet>
  );
}

type ActionProps = { icon: SymbolViewProps["name"]; label: string; pro?: boolean; onPress: () => void };

function Action({ icon, label, pro = false, onPress }: ActionProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={pro ? words.a11y.askScholarPro : label}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="min-h-14 flex-row items-center gap-3 rounded-card border border-petal bg-card px-4 py-3">
        <View className="size-9 items-center justify-center rounded-full bg-plum">
          <Icon name={icon} size={16} color={colors.white} />
        </View>
        <Text className="flex-1 text-label-lg text-plum-deep">{label}</Text>
        {pro ? (
          <View className="rounded-full bg-plum px-2 py-0.5">
            <Text className="font-dm-bold text-[11px] uppercase leading-[16px] tracking-[0.5px] text-white">
              {words.pro}
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
});
