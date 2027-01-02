import { useIsFocused } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { NoticeBanner } from "@/components/NoticeBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Skeleton } from "@/components/Skeleton";
import { EntryCard } from "@/components/today/EntryCard";
import { EntrySheets } from "@/components/today/EntrySheets";
import { ENTRIES_SEARCH_DEBOUNCE_MS } from "@/constants/app";
import { copy } from "@/constants/copy";
import { filterEntries, type JournalFilter } from "@/data/selectors";
import { useAiPermission } from "@/hooks/useAiPermission";
import { useAnnounce } from "@/hooks/useAnnounce";
import { useColors, useDark } from "@/hooks/useColors";
import { useEntryActions, type EntryNotice } from "@/hooks/useEntryActions";
import { useJournalHome } from "@/hooks/useJournalHome";
import type { RootStackScreenProps } from "@/navigation/types";
import { groupEntries, searchEntries } from "@/utils/entryHistory";

import { JournalFilterSheet } from "./JournalFilterSheet";

const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  filter: { android: "tune", ios: "slider.horizontal.3" },
  search: { android: "search", ios: "magnifyingglass" },
  clear: { android: "cancel", ios: "xmark.circle.fill" },
} satisfies Record<string, SymbolViewProps["name"]>;

const text = copy.journal.entries;

// A heading that sticks to the top while its entries scroll under it, so it needs the page's own background.
function SectionHeader({ title }: { title: string }) {
  return (
    <View className="screen__content bg-linen pb-3 pt-4">
      <Text accessibilityRole="header" className="eyebrow">
        {title}
      </Text>
    </View>
  );
}

function SkeletonCards() {
  return (
    <View
      accessible
      accessibilityLabel={copy.journal.loading}
      accessibilityState={{ busy: true }}
      className="screen__content pt-5"
    >
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="gap-3.5">
        <Skeleton height={130} />
        <Skeleton height={130} />
        <Skeleton height={130} />
      </View>
    </View>
  );
}

// The Your Entries screen (2026-12-18), behind Today's "See all": every entry, newest first, under Today, Yesterday, Previous 7
// days and a heading for each older month, with Today's cards and all they do, 30 loaded at a time as the list is scrolled. The
// filter and the search look through what the phone holds (the words typed never leave it), and while either is on, the older
// pages keep coming until every entry has been looked through. Coming back from an entry keeps the place in the list.
export function EntriesScreen({ navigation }: RootStackScreenProps<"Entries">) {
  const dark = useDark();
  const colors = useColors();
  const state = useJournalHome({ listOnly: true });
  const ready = state.status === "ready" ? state : null;
  const { allowed: aiAllowed } = useAiPermission();
  const focused = useIsFocused();

  // The search applies once the typing has paused, as on Scholar's History screen.
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState("");
  useEffect(() => {
    const words = query.trim();
    if (words === applied) return undefined;
    const timer = setTimeout(() => setApplied(words), ENTRIES_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, applied]);
  const [filter, setFilter] = useState<JournalFilter>("all");
  const [sheetVisible, setSheetVisible] = useState(false);
  const filterName = filter === "all" ? null : copy.journal.filter.chips[filter];

  // What the screen says after a choice in an entry's menu, under the search, until it is dismissed or the list is refreshed.
  const [notice, setNotice] = useState<EntryNotice | null>(null);
  const noticeMessage = notice === null ? null : copy.journal.entryNotice[notice];
  useAnnounce(noticeMessage);
  const actions = useEntryActions(ready, { show: setNotice, clear: () => setNotice(null) });

  const shown = ready ? searchEntries(filterEntries(ready.entries, filter), applied) : [];
  const items = ready ? groupEntries(shown, ready.now) : [];
  const headerIndices = items.flatMap((item, index) => (item.kind === "header" ? [index] : []));

  // A search or a filter looks through every entry, not only the pages loaded: the older pages keep coming, one after the other,
  // until the last has been read. A page that does not come stops it, and Try again goes on.
  const narrowed = applied !== "" || filter !== "all";
  const searching = ready !== null && narrowed && ready.hasMore && !ready.moreFailed;
  const loadingMore = ready?.loadingMore ?? false;
  const loadMore = ready?.loadMore;
  useEffect(() => {
    if (searching && !loadingMore) loadMore?.();
  }, [searching, loadingMore, loadMore]);

  // Nothing to show once every page has been looked through: no entry at all, or none that matches.
  const empty =
    ready === null || searching ? undefined : ready.entries.length === 0 ? (
      <View className="flex-1 items-center justify-center gap-2 px-8 pb-24">
        <Text accessibilityRole="header" className="text-center text-section text-ink">
          {copy.journal.empty.title}
        </Text>
        <Text className="text-center text-body text-mauve">{copy.journal.empty.body}</Text>
      </View>
    ) : (
      <View className="flex-1 items-center justify-center gap-2 px-8 pb-24">
        <Text className="text-center text-body text-mauve">
          {applied !== "" ? text.noResults(applied) : copy.journal.filteredEmpty.message}
        </Text>
        {filter !== "all" ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy.journal.filteredEmpty.clear}
            onPress={() => setFilter("all")}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="min-h-11 justify-center px-4">
              <Text className="text-label-lg text-plum">{copy.journal.filteredEmpty.clear}</Text>
            </View>
          </Pressable>
        ) : null}
      </View>
    );

  const footer =
    ready?.loadingMore || searching ? (
      <View
        accessible
        accessibilityLabel={copy.journal.loadingMore}
        accessibilityState={{ busy: true }}
        className="items-center py-5"
      >
        <ActivityIndicator size="small" color={colors.plum} />
      </View>
    ) : ready?.moreFailed ? (
      <View accessibilityLiveRegion="polite" className="items-center gap-1 py-4">
        <Text className="text-center text-body-sm text-mauve">{text.moreFailed}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={text.retry}
          onPress={() => ready.loadMore()}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="min-h-11 justify-center px-4">
            <Text className="text-label-lg text-plum">{text.retry}</Text>
          </View>
        </Pressable>
      </View>
    ) : undefined;

  return (
    <SafeAreaView edges={["top", "bottom"]} style={[styles.screen, { backgroundColor: colors.linen }]}>
      <View className="min-h-14 flex-row items-center gap-1 px-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={text.back}
          onPress={() => navigation.goBack()}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="size-11 items-center justify-center">
            <Icon name={icons.back} size={22} color={colors.ink} />
          </View>
        </Pressable>
        <Text accessibilityRole="header" className="flex-1 text-section text-plum-deep">
          {text.title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={filterName ? copy.journal.filter.showing(filterName) : copy.journal.filter.title}
          onPress={() => setSheetVisible(true)}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="min-h-11 flex-row items-center gap-1 pl-2 pr-3">
            <Text
              className={
                filterName ? "font-dm-semibold text-[13px] leading-[18px] text-plum-deep" : "text-label-md text-plum-deep"
              }
            >
              {filterName ? copy.journal.section.filterOn : copy.journal.section.filter}
            </Text>
            <Icon name={icons.filter} size={16} color={colors.plumDeep} />
          </View>
        </Pressable>
      </View>

      <View className="screen__content pb-1 pt-1">
        <View className="min-h-[46px] flex-row items-center gap-2 rounded-full border border-petal bg-card pl-4 pr-1">
          <Icon name={icons.search} size={18} color={colors.mauve} />
          <TextInput
            accessibilityLabel={text.searchField}
            className="flex-1 text-body text-ink"
            style={styles.input}
            value={query}
            onChangeText={setQuery}
            placeholder={text.search}
            placeholderTextColor={colors.mauve}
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
              accessibilityLabel={text.clearSearch}
              onPress={() => setQuery("")}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="size-11 items-center justify-center">
                <Icon name={icons.clear} size={18} color={colors.mauve} />
              </View>
            </Pressable>
          ) : null}
        </View>
      </View>

      {noticeMessage !== null ? (
        <View className="screen__content pt-3">
          <NoticeBanner message={noticeMessage} onDismiss={() => setNotice(null)} />
        </View>
      ) : null}

      {state.status === "loading" ? (
        <SkeletonCards />
      ) : state.status === "error" ? (
        <View className="flex-1 items-center justify-center gap-3 px-8 pb-24">
          <Text className="text-center text-body text-mauve">{copy.journal.error.message}</Text>
          <PrimaryButton label={copy.journal.error.retry} tone="ghost" onPress={state.retry} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.key}
          renderItem={({ item }) =>
            item.kind === "header" ? (
              <SectionHeader title={item.title} />
            ) : ready ? (
              <View className="screen__content pb-3.5">
                <EntryCard
                  entry={item.entry}
                  now={ready.now}
                  active={focused}
                  online={ready.isOffline ? false : ready.isOnline}
                  allowed={aiAllowed}
                  actions={actions.card}
                />
              </View>
            ) : null
          }
          // The card timestamps follow `now`, which is not part of the data.
          extraData={ready?.now}
          stickyHeaderIndices={headerIndices}
          onEndReached={ready !== null && !ready.moreFailed ? ready.loadMore : undefined}
          onEndReachedThreshold={0.5}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListEmptyComponent={empty}
          ListFooterComponent={footer}
          refreshControl={
            ready ? (
              <RefreshControl
                refreshing={ready.refreshing}
                onRefresh={() => {
                  setNotice(null);
                  void ready.refresh();
                }}
                tintColor={colors.plum}
                colors={[colors.plum]}
              />
            ) : undefined
          }
          contentContainerStyle={styles.listContent}
        />
      )}

      <JournalFilterSheet
        visible={sheetVisible}
        onClose={() => setSheetVisible(false)}
        filter={filter}
        onChange={setFilter}
        count={shown.length}
      />
      <EntrySheets {...actions.sheets} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  input: { minHeight: 44, paddingVertical: 10 },
  listContent: { flexGrow: 1, paddingBottom: 24 },
  pressed: { opacity: 0.6 },
});
