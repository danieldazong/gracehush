import { Text, TextInput, View } from "react-native";

import { colors } from "@/constants/theme";

type GroupTextFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  editable?: boolean;
  // An invitation code is typed in capitals, with no correction.
  code?: boolean;
};

// One labelled field of the group screens (prompt 47): a group's name, the name a person appears as in groups (Decision 6), an
// invitation code. The server screens and checks every name; the field only keeps it within its length.
export function GroupTextField({ label, value, onChange, maxLength, editable = true, code = false }: GroupTextFieldProps) {
  return (
    <View className="gap-1.5">
      <Text className="text-label-md text-ink">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        className="input"
        value={value}
        onChangeText={onChange}
        maxLength={maxLength}
        placeholderTextColor={colors.mauve}
        autoCapitalize={code ? "characters" : "words"}
        autoCorrect={!code}
        keyboardAppearance="light"
        editable={editable}
      />
    </View>
  );
}
