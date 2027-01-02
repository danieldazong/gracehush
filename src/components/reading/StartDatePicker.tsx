import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Platform } from "react-native";

import { PickerSheet, wheelStyle } from "@/components/PickerSheet";
import { useDark } from "@/hooks/useColors";
import { parseCalendarDate, toCalendarDate } from "@/utils/prayerDates";

// The days a reading plan can begin on, each "YYYY-MM-DD".
type StartDates = { value: string; first: string; last: string };

const toDate = (iso: string): Date => parseCalendarDate(iso) ?? new Date();

// Android: the native date dialog (never the community picker as a component: components/ReminderTimePicker.tsx).
export function openAndroidStartDate({ value, first, last }: StartDates, onChange: (iso: string) => void) {
  DateTimePickerAndroid.open({
    value: toDate(value),
    mode: "date",
    minimumDate: toDate(first),
    maximumDate: toDate(last),
    onValueChange: (_event, date) => onChange(toCalendarDate(date)),
  });
}

type StartDatePickerProps = StartDates & {
  visible: boolean;
  onChange: (iso: string) => void;
  onClose: () => void;
};

// The day a reading plan begins (2026-12-28, the lead): on the iPhone a sheet with the date wheel, whose choice shows on the card
// behind it at once. On Android it renders nothing: use openAndroidStartDate.
export function StartDatePicker({ visible, value, first, last, onChange, onClose }: StartDatePickerProps) {
  const dark = useDark();
  if (Platform.OS === "android") return null;
  return (
    <PickerSheet visible={visible} onClose={onClose}>
      <DateTimePicker
        value={toDate(value)}
        mode="date"
        display="spinner"
        themeVariant={dark ? "dark" : "light"}
        style={wheelStyle}
        minimumDate={toDate(first)}
        maximumDate={toDate(last)}
        onValueChange={(_event, date) => onChange(toCalendarDate(date))}
      />
    </PickerSheet>
  );
}
