import { Text, View } from "react-native";

import { AppearanceCards } from "@/components/AppearanceCards";
import { BottomSheet } from "@/components/BottomSheet";
import { copy } from "@/constants/copy";

type AppearanceSheetProps = { visible: boolean; onClose: () => void };

// Profile's Appearance (2027-01-01, the lead): the app light, dark, or as the phone is set. Profile stays in view behind the sheet
// with no veil over it and follows each choice at once, so the app itself is the preview. It has no button of its own, so it has
// the sheets' X.
export function AppearanceSheet({ visible, onClose }: AppearanceSheetProps) {
  return (
    <BottomSheet visible={visible} scrim={false} closeButton onClose={onClose}>
      <Text accessibilityRole="header" className="text-headline text-ink">
        {copy.appearance.title}
      </Text>
      <View className="mt-5">
        <AppearanceCards />
      </View>
      <Text className="mt-3 px-1 text-body-sm text-mauve">{copy.appearance.note}</Text>
    </BottomSheet>
  );
}
