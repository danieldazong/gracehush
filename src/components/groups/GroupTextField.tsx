import { Text, TextInput, View } from "react-native";

import { useColors, useDark } from "@/hooks/useColors";


type GroupTextFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  editable?: boolean;
  // An invitation code is typed in capitals, with no correction.
  code?: boolean;
  // A group's description (prompt 50): a few lines of sentences, as the gratitude note's field.
  multiline?: boolean;
};

// One labelled field of the group screens (prompt 47): a group's name, the name a person appears as in groups (Decision 6), an
// invitation code, and (prompt 50) a group's description. The server screens and checks every name and description; the field
// only keeps it within its length.
export function GroupTextField({
  label,
  value,
  onChange,
  maxLength,
  editable = true,
  code = false,
  multiline = false,
}: GroupTextFieldProps) {
  const dark = useDark();
  const colors = useColors();
  return (
    <View className="gap-1.5">
      <Text className="text-label-md text-ink">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        className={multiline ? "input min-h-[120px] py-3" : "input"}
        value={value}
        onChangeText={onChange}
        maxLength={maxLength}
        placeholderTextColor={colors.mauve}
        autoCapitalize={code ? "characters" : multiline ? "sentences" : "words"}
        autoCorrect={!code}
        multiline={multiline}
        textAlignVertical={multiline ? "top" : undefined}
        keyboardAppearance={dark ? "dark" : "light"}
        editable={editable}
      />
    </View>
  );
}
