import { Pressable, StyleSheet, Text, View } from "react-native";

import { GROUP_RULES_URL } from "@/constants/app";
import { copy } from "@/constants/copy";
import { openLegalPage } from "@/services/externalLinks";

const words = copy.groups.rules;

// The group rules (prompt 47, Decision 20), above "Create group" and "Join the group": what taking part agrees to, and "Read the
// rules", which opens the Terms of Use's "Reading groups" section in the browser. The same rules hold for Friends (prompt 55), with
// a `line` of its own.
export function GroupRules({ line = words.line }: { line?: string }) {
  return (
    <View className="items-center gap-1">
      <Text className="text-center text-body-sm text-mauve">{line}</Text>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={words.read}
        accessibilityHint={words.readHint}
        onPress={() => void openLegalPage(GROUP_RULES_URL)}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <View className="min-h-11 items-center justify-center px-3">
          <Text className="text-label-md text-plum">{words.read}</Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
});
