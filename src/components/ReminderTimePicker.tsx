import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Platform } from "react-native";

import { PickerSheet, wheelStyle } from "@/components/PickerSheet";
import { useDark } from "@/hooks/useColors";

// The picker needs a Date; only its time of day is used.
function toDate(value: string): Date {
  const [hours = 0, minutes = 0] = value.split(":").map(Number);
  return new Date(2000, 0, 1, hours, minutes);
}

function toTimeString(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

// Android: the native time dialog. Never render the community picker as a component: on Android it re-opens
// the dialog whenever its value changes. `value` and what `onChange` receives are "HH:mm", 24-hour.
export function openAndroidTimeDialog(value: string, onChange: (hhmm: string) => void) {
  DateTimePickerAndroid.open({
    value: toDate(value),
    mode: "time",
    is24Hour: false,
    onValueChange: (_event, date) => onChange(toTimeString(date)),
  });
}

type ReminderTimePickerProps = {
  // Whether the sheet is open (Profile: a slot is being edited; a reading plan's reminder: its one time).
  visible: boolean;
  // The "HH:mm" being edited.
  value: string;
  onChange: (hhmm: string) => void;
  onClose: () => void;
};

// iOS only: the time wheel itself, for a place that is in a sheet already (a picker's sheet is never opened from inside another Modal).
export function TimeWheel({ value, onChange }: Pick<ReminderTimePickerProps, "value" | "onChange">) {
  const dark = useDark();
  return (
    <DateTimePicker
      value={toDate(value)}
      mode="time"
      display="spinner"
      themeVariant={dark ? "dark" : "light"}
      style={wheelStyle}
      onValueChange={(_event, date) => onChange(toTimeString(date))}
    />
  );
}

// iOS only: a sheet with the time wheel, shown while `visible`. On Android it renders nothing: use openAndroidTimeDialog.
export function ReminderTimePicker({ visible, value, onChange, onClose }: ReminderTimePickerProps) {
  if (Platform.OS === "android") {
    return null;
  }

  return (
    <PickerSheet visible={visible} onClose={onClose}>
      <TimeWheel value={value} onChange={onChange} />
    </PickerSheet>
  );
}
