import { useState } from "react";
import { Platform, View } from "react-native";

import { ReminderRow } from "@/components/reading/ReminderRow";
import { openAndroidTimeDialog, ReminderTimePicker } from "@/components/ReminderTimePicker";
import { haptics } from "@/services/haptics";
import { enableReadingReminder } from "@/services/readingReminder";
import { useReadingStore } from "@/store/readingStore";

// "Remind me each day" with its time, on a plan's own page and, for a plan read with a group, on the group's Today (2026-12-31): the
// row, its switch's rule and the time's picker. The reminder is one for all the person's plans (store/readingStore.ts). The switch
// ticks once for a changed value, like every toggle in the app (UI Quality Bar): off always changes it, and on only when the
// reminder is really on (a denied permission leaves the switch off and makes no haptic).
export function PlanReminder() {
  const reminderOn = useReadingStore((state) => state.reminderOn);
  const reminderTime = useReadingStore((state) => state.reminderTime);
  const setReminderOn = useReadingStore((state) => state.setReminderOn);
  const setReminderTime = useReadingStore((state) => state.setReminderTime);
  const [denied, setDenied] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);

  async function toggle(on: boolean) {
    if (!on) {
      setReminderOn(false);
      setDenied(false);
      haptics.selection();
      return;
    }
    const outcome = await enableReadingReminder();
    setDenied(outcome === "denied");
    if (outcome === "on") haptics.selection();
  }

  function changeTime() {
    if (Platform.OS === "android") {
      openAndroidTimeDialog(reminderTime, setReminderTime);
      return;
    }
    setTimeOpen(true);
  }

  return (
    <View>
      <ReminderRow
        on={reminderOn}
        time={reminderTime}
        onToggle={(on) => void toggle(on)}
        onChangeTime={changeTime}
        denied={denied}
      />
      <ReminderTimePicker visible={timeOpen} value={reminderTime} onChange={setReminderTime} onClose={() => setTimeOpen(false)} />
    </View>
  );
}
