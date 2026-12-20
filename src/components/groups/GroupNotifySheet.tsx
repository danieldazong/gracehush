import { Text, View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { PrimaryButton } from "@/components/PrimaryButton";
import { copy } from "@/constants/copy";

const words = copy.groups.ask;

type GroupNotifySheetProps = {
  visible: boolean;
  // "Allow notifications": the system's own question follows.
  onAllow: () => void;
  // "Not now", or the sheet closed: respected, nothing is pushed.
  onNotNow: () => void;
};

// The notification question (prompt 48, Decision 9), on the group's screen after a group was created or joined, on a phone that
// never answered the system's question: one line first, then "Allow notifications" or "Not now". A phone that already answered
// (for the daily affirmations, say) is never asked again.
export function GroupNotifySheet({ visible, onAllow, onNotNow }: GroupNotifySheetProps) {
  return (
    <BottomSheet visible={visible} onClose={onNotNow}>
      <View className="gap-5 pb-2">
        <Text accessibilityRole="header" className="text-center text-body text-ink">
          {words.line}
        </Text>
        <View className="gap-3">
          <PrimaryButton label={words.allow} onPress={onAllow} />
          <PrimaryButton label={words.notNow} tone="ghost" onPress={onNotNow} />
        </View>
      </View>
    </BottomSheet>
  );
}
