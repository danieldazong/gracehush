import type { SymbolViewProps } from "expo-symbols";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { FriendNameField, FriendNameSheets } from "@/components/friends/FriendName";
import { GroupRules } from "@/components/groups/GroupRules";
import { Icon } from "@/components/Icon";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { copy } from "@/constants/copy";
import { useColors } from "@/hooks/useColors";
import { useFriendName } from "@/hooks/useFriendName";
import type { RootStackScreenProps } from "@/navigation/types";

const words = copy.friends.setup;
const back = { android: "chevron_left", ios: "chevron.left" } satisfies SymbolViewProps["name"];
const BOTTOM_AIR = 16;

// "Get started" on the Friends view (prompt 55, Decision 4): the one thing Friends asks for, a name, with what friends see and the
// group rules above "Start". It goes back to the Friends view, where the person's code and link are. Someone in Friends comes here to
// change their name when the AI permission has to be asked again.
export function FriendSetupScreen({ navigation }: RootStackScreenProps<"FriendSetup">) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const name = useFriendName(() => {
    if (navigation.isFocused()) navigation.goBack();
  });

  return (
    <SafeAreaView edges={["top"]} style={[styles.screen, { backgroundColor: colors.linen }]}>
      <View className="min-h-14 flex-row items-center gap-1 border-b border-petal px-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.reading.a11y.back}
          onPress={() => navigation.goBack()}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="size-11 items-center justify-center">
            <Icon name={back} size={22} color={colors.ink} />
          </View>
        </Pressable>
        <Text accessibilityRole="header" className="shrink text-section text-plum-deep">
          {words.title}
        </Text>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View className="screen__content gap-5 pt-5">
          {name.notice !== null ? <NoticeBanner message={name.notice} onDismiss={() => name.setNotice(null)} /> : null}
          <FriendNameField name={name} />
        </View>
      </ScrollView>
      <View
        className="screen__content gap-2 border-t border-petal bg-linen pt-3"
        style={{ paddingBottom: insets.bottom + BOTTOM_AIR }}
      >
        <GroupRules line={words.rules} />
        <PrimaryButton label={words.start} disabled={name.empty} loading={name.saving} onPress={name.save} />
      </View>
      <FriendNameSheets name={name} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingBottom: 24 },
  pressed: { opacity: 0.7 },
});
