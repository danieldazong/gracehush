import type { SymbolViewProps } from "expo-symbols";
import { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ChoiceChip } from "@/components/ChoiceChip";
import { Icon } from "@/components/Icon";
import { PrimaryButton } from "@/components/PrimaryButton";
import { orderPicture, ReadingPicture } from "@/components/reading/ReadingPicture";
import { Skeleton } from "@/components/Skeleton";
import { GROUP_SEARCH_MAX_LENGTH } from "@/constants/app";
import { copy } from "@/constants/copy";
import { calendarPlanById, PLAN_ARRANGEMENTS } from "@/constants/readingPlans";
import { useColors, useDark } from "@/hooks/useColors";
import { useFoundGroups, useMyGroups } from "@/hooks/useReadingGroups";
import type { RootStackScreenProps } from "@/navigation/types";
import type { FoundGroup, GroupFindArrangement } from "@/types";
import { planName } from "@/utils/planName";

const words = copy.groups.find;
const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  chevron: { android: "chevron_right", ios: "chevron.right" },
  search: { android: "search", ios: "magnifyingglass" },
  clear: { android: "cancel", ios: "xmark.circle.fill" },
} satisfies Record<string, SymbolViewProps["name"]>;

// One found group, as a plan's row is drawn (JourneyRow): the order's painting, the name, "{plan} · {n} members", "Led by
// {name}" and the description on two lines; a group the person is in says "Open the group". Decision 3: nothing else.
function FoundRow({ group, member, onOpen }: { group: FoundGroup; member: boolean; onOpen: (group: FoundGroup) => void }) {
  const colors = useColors();
  const plan = calendarPlanById(group.planId);
  const members = copy.groups.group.memberCount(group.members);
  const line = plan === null ? members : words.planLine(planName(plan), members);
  const ledBy = words.ledBy(group.leaderName);
  const label = [group.name, line, ledBy, group.description, member ? words.openGroup : null]
    .filter((part): part is string => part !== null)
    .join(", ");
  return (
    <View className="screen__content">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => onOpen(group)}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <View className="card flex-row items-center gap-3 p-3">
          <View style={styles.picture}>
            <ReadingPicture picture={plan === null ? "hero" : orderPicture(plan.arrangement)} height={64} shape="square" />
          </View>
          <View className="flex-1 gap-1">
            <Text numberOfLines={2} className="text-label-lg text-ink">
              {group.name}
            </Text>
            <Text className="text-body-sm text-mauve">{line}</Text>
            <Text className="text-body-sm text-mauve">{ledBy}</Text>
            {group.description !== null ? (
              <Text numberOfLines={2} className="text-body-sm text-ink">
                {group.description}
              </Text>
            ) : null}
            {member ? <Text className="text-label-md text-plum">{words.openGroup}</Text> : null}
          </View>
          <Icon name={icons.chevron} size={18} color={colors.mauve} />
        </View>
      </Pressable>
    </View>
  );
}

function RowGap() {
  return <View className="h-3" />;
}

function SkeletonRows() {
  return (
    <View
      accessible
      accessibilityLabel={copy.bible.a11y.loading}
      accessibilityState={{ busy: true }}
      className="screen__content gap-3 pt-2"
    >
      {[0, 1, 2].map((index) => (
        <View key={index} className="card flex-row items-center gap-3 p-3">
          <Skeleton height={64} width={64} radius={12} />
          <View className="flex-1 gap-2">
            <Skeleton height={16} width="70%" radius={8} />
            <Skeleton height={12} width="55%" radius={6} />
            <Skeleton height={12} width="40%" radius={6} />
          </View>
        </View>
      ))}
    </View>
  );
}

// Find a group (prompt 50, Decision 6), pushed from Join's "Find a group": the discoverable groups, the most recent post first,
// 20 at a time with "Show more", searched by name (from two characters, once the typing pauses) and filtered by order (no haptic:
// not one of the haptic moments). Online only, and kept nowhere: the list lives while the screen does. A row opens the group's
// page (Join by its id); a group the person is in opens the group itself.
export function ReadingGroupFindScreen({ navigation }: RootStackScreenProps<"ReadingGroupFind">) {
  const dark = useDark();
  const colors = useColors();
  const [query, setQuery] = useState("");
  const [arrangement, setArrangement] = useState<GroupFindArrangement | null>(null);
  const { state, showMore, retry } = useFoundGroups(query, arrangement);
  // The person's own groups on the phone: a group joined from its page says "Open the group" here at once.
  const myGroups = useMyGroups();

  function open(group: FoundGroup) {
    if (group.member || myGroups.has(group.groupId)) navigation.navigate("ReadingGroup", { groupId: group.groupId });
    else navigation.navigate("ReadingGroupJoin", { groupId: group.groupId });
  }

  const chips: { value: GroupFindArrangement | null; label: string }[] = [
    { value: null, label: words.all },
    ...PLAN_ARRANGEMENTS.map((item) => ({ value: item, label: words.arrangements[item] })),
  ];

  let body;
  if (state.kind === "loading") {
    body = <SkeletonRows />;
  } else if (state.kind === "error") {
    body = (
      <View className="flex-1 items-center justify-center gap-3 px-8 pb-24">
        <Text accessibilityLiveRegion="polite" className="text-center text-body text-mauve">
          {state.message}
        </Text>
        {state.retry ? <PrimaryButton label={copy.reading.state.tryAgain} tone="ghost" onPress={retry} /> : null}
      </View>
    );
  } else {
    body = (
      <FlatList
        data={state.groups}
        keyExtractor={(group) => group.groupId}
        renderItem={({ item }) => (
          <FoundRow group={item} member={item.member || myGroups.has(item.groupId)} onOpen={open} />
        )}
        ItemSeparatorComponent={RowGap}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={
          <View className="flex-1 items-center justify-center px-8 pb-24">
            <Text accessibilityLiveRegion="polite" className="text-center text-body text-mauve">
              {words.none}
            </Text>
          </View>
        }
        ListFooterComponent={
          state.more ? (
            <View className="screen__content gap-2 pt-4">
              {state.moreError !== null ? (
                <Text accessibilityLiveRegion="polite" className="text-center text-body-sm text-mauve">
                  {state.moreError}
                </Text>
              ) : null}
              <PrimaryButton label={words.showMore} tone="ghost" loading={state.loadingMore} onPress={showMore} />
            </View>
          ) : undefined
        }
        contentContainerStyle={styles.listContent}
      />
    );
  }

  return (
    <SafeAreaView edges={["top", "bottom"]} style={[styles.screen, { backgroundColor: colors.linen }]}>
      <View className="min-h-14 flex-row items-center gap-1 border-b border-petal px-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.reading.a11y.back}
          onPress={() => navigation.goBack()}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="size-11 items-center justify-center">
            <Icon name={icons.back} size={22} color={colors.ink} />
          </View>
        </Pressable>
        <Text accessibilityRole="header" numberOfLines={1} className="shrink text-section text-plum-deep">
          {words.title}
        </Text>
      </View>

      <View className="screen__content gap-3 pb-3 pt-4">
        <View className="min-h-[46px] flex-row items-center gap-2 rounded-full border border-petal bg-card pl-4 pr-1">
          <Icon name={icons.search} size={18} color={colors.mauve} />
          <TextInput
            accessibilityLabel={copy.groups.a11y.findSearch}
            className="flex-1 text-body text-ink"
            style={styles.input}
            value={query}
            onChangeText={setQuery}
            placeholder={words.search}
            placeholderTextColor={colors.mauve}
            maxLength={GROUP_SEARCH_MAX_LENGTH}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="never"
            keyboardAppearance={dark ? "dark" : "light"}
            underlineColorAndroid="transparent"
          />
          {query.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.groups.a11y.clearSearch}
              onPress={() => setQuery("")}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="size-11 items-center justify-center">
                <Icon name={icons.clear} size={18} color={colors.mauve} />
              </View>
            </Pressable>
          ) : null}
        </View>
        {/* The rows' gap keeps each chip's 44 touch area clear of the next row's. */}
        <View className="flex-row flex-wrap gap-x-2 gap-y-3">
          {chips.map((chip) => (
            <ChoiceChip
              key={chip.value ?? "all"}
              label={chip.label}
              accessibilityLabel={copy.groups.a11y.segment(chip.label, arrangement === chip.value)}
              selected={arrangement === chip.value}
              silent
              onPress={() => setArrangement(chip.value)}
            />
          ))}
        </View>
      </View>

      {body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  input: { minHeight: 44, paddingVertical: 10 },
  listContent: { flexGrow: 1, paddingTop: 4, paddingBottom: 24 },
  picture: { width: 64 },
  pressed: { opacity: 0.7 },
});
