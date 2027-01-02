import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { MemberAvatar } from "@/components/groups/MemberAvatar";
import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { BELL_PARTS, bellLines, isNewLine, seeBell } from "@/data/friendFeedRepository";
import { useColors } from "@/hooks/useColors";
import { useFriends } from "@/hooks/useFriends";
import type { RootStackScreenProps } from "@/navigation/types";
import { useFriendStore } from "@/store/friendStore";
import { formatEntryTimestamp } from "@/utils/format";

const words = copy.friends.feed;
const back = { android: "chevron_left", ios: "chevron.left" } satisfies SymbolViewProps["name"];
const BOTTOM_AIR = 36;

// "From your friends" (prompt 57), behind the bell of the Friends view: what friends did for the person in the last 30 days, one line for
// each friend and kind, in the notifications' own words. It is drawn from what the view has read already, so it opens at once, offline too.
// Opening it marks every line it shows as seen; the ones that were new keep a dot until the person leaves. A tap goes back to the view, to
// the part that holds it.
export function FriendInboxScreen({ navigation }: RootStackScreenProps<"FriendInbox">) {
  const colors = useColors();
  const { home } = useFriends();
  const insets = useSafeAreaInsets();
  // What had been seen when the screen opened.
  const [seenBefore] = useState(() => home?.inbox.seenAt ?? null);
  useEffect(() => {
    void seeBell();
  }, []);

  const lines = home === null ? [] : bellLines(home);
  const now = new Date();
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
          {words.bell.title}
        </Text>
      </View>
      <ScrollView
        scrollIndicatorInsets={{ bottom: insets.bottom }}
        contentContainerStyle={{ paddingBottom: insets.bottom + BOTTOM_AIR }}
      >
        <View className="screen__content pt-5">
          {lines.length === 0 ? (
            <Text className="pt-6 text-center text-body text-mauve">{words.bell.empty}</Text>
          ) : (
            <View className="card px-4 py-1">
              {lines.map((line, index) => {
                const sentence = words.bell.lines[line.kind](line.name);
                const time = formatEntryTimestamp(line.at, now);
                const fresh = isNewLine(line, seenBefore);
                return (
                  <View key={`${line.kind} ${line.userId}`}>
                    {index > 0 ? <View className="divider" /> : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={[sentence, `${time}.`, fresh ? `${words.a11y.fresh}.` : null].filter(Boolean).join(" ")}
                      onPress={() => {
                        useFriendStore.getState().setPart(BELL_PARTS[line.kind]);
                        navigation.goBack();
                      }}
                      style={({ pressed }) => pressed && styles.pressed}
                    >
                      <View className="list-row py-2">
                        <MemberAvatar name={line.name} pictureUrl={line.pictureUrl} size={40} />
                        <View className="flex-1 gap-0.5">
                          <Text className="text-label-lg text-ink">{sentence}</Text>
                          <Text className="text-label-md text-mauve">{time}</Text>
                        </View>
                        {fresh ? <View className="size-2.5 rounded-full bg-rosewood" /> : null}
                      </View>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pressed: { opacity: 0.6 },
});
