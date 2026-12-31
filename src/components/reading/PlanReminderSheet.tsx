import { View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { PrimaryButton } from "@/components/PrimaryButton";
import { PlanReminder } from "@/components/reading/PlanReminder";
import { copy } from "@/constants/copy";

type PlanReminderSheetProps = {
  visible: boolean;
  onClose: () => void;
};

// "Remind me each day" from a reading group's menu (2026-12-31, the lead; it stood on the group's Today until then): the switch and
// the time a plan's own page has. What is changed is kept at once, so Done only closes.
export function PlanReminderSheet({ visible, onClose }: PlanReminderSheetProps) {
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <View className="gap-4 pb-2">
        <PlanReminder inSheet />
        <PrimaryButton label={copy.onboarding.rhythm.done} onPress={onClose} />
      </View>
    </BottomSheet>
  );
}
