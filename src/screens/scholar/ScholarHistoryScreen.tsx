import { useFocusEffect } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Swipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { BottomSheet } from "@/components/BottomSheet";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Icon } from "@/components/Icon";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Skeleton } from "@/components/Skeleton";
import { MODAL_HANDOFF_FALLBACK_MS } from "@/constants/app";
import { copy } from "@/constants/copy";
import { shadows } from "@/constants/theme";
import { useAnnounce } from "@/hooks/useAnnounce";
import { useColors, useDark } from "@/hooks/useColors";
import { useScholarHistory } from "@/hooks/useScholarHistory";
import type { RootStackParamList, RootStackScreenProps } from "@/navigation/types";
import { formatEntryTimestamp } from "@/utils/format";
import { groupConversations, type HistoryItem } from "@/utils/scholarHistory";

const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  history: { android: "history", ios: "clock.arrow.circlepath" },
  search: { android: "search", ios: "magnifyingglass" },
  clear: { android: "cancel", ios: "xmark.circle.fill" },
  delete: { android: "delete", ios: "trash" },
} satisfies Record<string, SymbolViewProps["name"]>;

const text = copy.scholar.history;

// A finger that moves to the right on a closed row is going back, not swiping: the row takes that way only while it stands open.
const CLOSES_AFTER = 10;
const NEVER = 10_000;

// The air under the last card, over the home indicator's own room: the list runs to the screen's edge.
const LIST_AIR = 24;

type Row = Extract<HistoryItem, { kind: "row" }>;
type Conversation = Row["conversation"];

// One conversation in its group's card: its title and, at the end, its time. A tap opens it. A swipe to the left shows Delete, and so
// do a long press and the screen reader's "Delete conversation"; nothing is deleted without being asked first.
function HistoryRow({
  item,
  onOpen,
  onMenu,
  onDelete,
  onSwipe,
}: {
  item: Row;
  onOpen: (params: RootStackParamList["Conversation"]) => void;
  onMenu: (conversation: Conversation) => void;
  onDelete: (conversation: Conversation) => void;
  // The row that is being swiped open.
  onSwipe: (row: SwipeableMethods | null) => void;
}) {
  const colors = useColors();
  const { conversation, first, last } = item;
  const swipe = useRef<SwipeableMethods>(null);
  const [swiped, setSwiped] = useState(false);

  return (
    <View className="screen__content">
      {/* The card's edge, and inside it the clip: with both on one view, iOS draws the row over the edge in the round corners. */}
      <View
        className={`border-l border-r border-petal bg-card ${first ? "rounded-t-card border-t" : ""} ${last ? "rounded-b-card border-b" : ""}`}
      >
        <View className={`overflow-hidden ${first ? "rounded-t-card" : ""} ${last ? "rounded-b-card" : ""}`}>
          <Swipeable
            ref={swipe}
            overshootRight={false}
            dragOffsetFromLeft={swiped ? CLOSES_AFTER : NEVER}
            onSwipeableWillOpen={() => {
              setSwiped(true);
              onSwipe(swipe.current);
            }}
            onSwipeableWillClose={() => setSwiped(false)}
            renderRightActions={() => (
              // Under the row, so a screen reader is not told of it: the row's own action does the same.
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={text.swipeDelete}
                  onPress={() => onDelete(conversation)}
                  style={({ pressed }) => [styles.delete, { backgroundColor: colors.crisisFill }, pressed && styles.deletePressed]}
                >
                  <Icon name={icons.delete} size={20} color={colors.white} />
                  <Text maxFontSizeMultiplier={1.3} className="font-dm-medium text-[11px] leading-[14px] text-white">
                    {text.swipeDelete}
                  </Text>
                </Pressable>
              </View>
            )}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={item.label}
              accessibilityHint={text.a11y.rowHint}
              accessibilityActions={[{ name: "delete", label: text.a11y.deleteAction }]}
              onAccessibilityAction={() => onDelete(conversation)}
              onPress={() => onOpen({ conversationId: conversation.id })}
              onLongPress={() => onMenu(conversation)}
              delayLongPress={350}
              style={({ pressed }) => ({ backgroundColor: pressed ? colors.linen : colors.card })}
            >
              <View className="min-h-14 flex-row items-center gap-3 px-4 py-3">
                <Text numberOfLines={2} className="flex-1 font-dm-medium text-[15px] leading-[22px] text-ink">
                  {conversation.title ?? copy.scholar.untitled}
                </Text>
                <Text className="text-body-sm text-mauve">{item.time}</Text>
              </View>
            </Pressable>
          </Swipeable>
          {last ? null : <View className="divider mx-4" />}
        </View>
      </View>
    </View>
  );
}

// A heading that sticks to the top while its rows scroll under it, so it needs the page's own background.
function SectionHeader({ title }: { title: string }) {
  return (
    <View className="screen__content bg-linen pb-2 pt-5">
      <Text accessibilityRole="header" className="px-1 font-dm-semibold text-[13px] leading-[18px] text-mauve">
        {title}
      </Text>
    </View>
  );
}

// Two groups in the shape of the real ones.
function SkeletonCards() {
  return (
    <View accessible accessibilityLabel={text.title} accessibilityState={{ busy: true }} className="screen__content gap-6 pt-6">
      {[2, 4].map((rows) => (
        <View key={rows} className="gap-2">
          <Skeleton height={14} width={96} radius={7} />
          <Skeleton height={rows * 57} />
        </View>
      ))}
    </View>
  );
}

// Scholar's History (2026-11-16; behind the clock in the tab's header and in this look since 2027-01-01, the lead): every conversation,
// newest first, each group in a card of its own under Today, Yesterday, Previous 7 days and a heading for each older month, searchable
// by title, loaded 30 at a time as the list is scrolled. Nothing is cached on the phone. The gesture root is here and not round the
// app: no other screen uses the gesture library, and the navigator loads this file only when the route opens.
export function ScholarHistoryScreen({ navigation }: RootStackScreenProps<"ScholarHistory">) {
  const dark = useDark();
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const history = useScholarHistory(query);
  const { state, applied } = history;

  // The times say "Today" and "Yesterday": today is kept in state and read again whenever the screen comes to the front.
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(
    useCallback(() => {
      setNow(new Date());
    }, []),
  );

  const ready = state.phase === "ready" ? state : null;
  const items = ready ? groupConversations(ready.conversations, now, (iso) => formatEntryTimestamp(iso, now)) : [];
  const headerIndices = items.flatMap((item, index) => (item.kind === "header" ? [index] : []));
  // No conversation at all: there is nothing to search either.
  const none = ready !== null && ready.conversations.length === 0 && applied === "" && query === "";

  // One row stands open at a time, and a scroll or a conversation that opens closes it, as in the phone's own lists.
  const swiped = useRef<SwipeableMethods | null>(null);
  function closeSwiped() {
    swiped.current?.close();
    swiped.current = null;
  }
  function onSwipe(row: SwipeableMethods | null) {
    if (swiped.current !== row) closeSwiped();
    swiped.current = row;
  }

  // One conversation opens at a time: a second tap before the screen is covered does nothing (as the Scholar tab).
  const opening = useRef(false);
  useFocusEffect(
    useCallback(() => {
      opening.current = false;
    }, []),
  );
  function open(params: RootStackParamList["Conversation"]) {
    if (opening.current) return;
    opening.current = true;
    closeSwiped();
    navigation.navigate("Conversation", params);
  }

  // The delete always asks. A long press opens a sheet with the one row, whose choice opens the confirmation once the sheet has gone
  // (iOS presents one Modal at a time).
  const [menuFor, setMenuFor] = useState<Conversation | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmFor, setConfirmFor] = useState<Conversation | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const afterMenu = useRef<(() => void) | null>(null);
  useAnnounce(announcement);

  function runAfterMenu() {
    const run = afterMenu.current;
    afterMenu.current = null;
    run?.();
  }

  function openMenu(conversation: Conversation) {
    setMenuFor(conversation);
    setMenuOpen(true);
  }

  function askDelete(conversation: Conversation) {
    setDeleteFailed(null);
    setConfirmFor(conversation);
  }

  function pickDelete() {
    const target = menuFor;
    setMenuOpen(false);
    if (target === null) return;
    afterMenu.current = () => askDelete(target);
    if (Platform.OS === "ios") setTimeout(runAfterMenu, MODAL_HANDOFF_FALLBACK_MS);
    else runAfterMenu();
  }

  function keep() {
    setConfirmFor(null);
    closeSwiped();
  }

  async function confirmDelete() {
    if (confirmFor === null || deleting) return;
    setDeleting(true);
    setDeleteFailed(null);
    const outcome = await history.deleteOne(confirmFor.id);
    setDeleting(false);
    if (outcome === "ok") {
      swiped.current = null;
      setConfirmFor(null);
      setAnnouncement(text.deleted);
    } else {
      setDeleteFailed(outcome === "offline" ? copy.scholar.delete.offline : copy.scholar.delete.failed);
    }
  }

  const empty =
    ready === null ? undefined : applied !== "" ? (
      <View className="flex-1 items-center justify-center px-8 pb-24">
        <Text className="text-center text-body text-mauve">{text.noResults(applied)}</Text>
      </View>
    ) : (
      <View className="flex-1 items-center justify-center px-8 pb-24">
        <View className="size-16 items-center justify-center rounded-full bg-blush">
          <Icon name={icons.history} size={28} color={colors.plum} />
        </View>
        <Text accessibilityRole="header" className="mt-4 text-center text-section text-ink">
          {text.empty.title}
        </Text>
        <Text className="mb-6 mt-2 text-center text-body text-mauve">{text.empty.body}</Text>
        <PrimaryButton label={text.empty.start} onPress={() => open({ compose: "type" })} />
      </View>
    );

  return (
    <GestureHandlerRootView style={[styles.screen, { backgroundColor: colors.linen }]}>
      <SafeAreaView edges={["top"]} style={[styles.screen, { backgroundColor: colors.linen }]}>
        <View className="min-h-14 flex-row items-center gap-1 px-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={text.a11y.back}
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
        </View>

        {none ? null : (
          <View className="screen__content pb-1 pt-1">
            <View className="min-h-[46px] flex-row items-center gap-2 rounded-full border border-petal bg-card pl-4 pr-1">
              <Icon name={icons.search} size={18} color={colors.mauve} />
              <TextInput
                accessibilityLabel={text.a11y.searchField}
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
        )}

        {state.phase === "loading" ? (
          <SkeletonCards />
        ) : state.phase === "error" ? (
          <View className="flex-1 items-center justify-center gap-3 px-8 pb-24">
            <Text className="text-center text-body text-mauve">{copy.scholar.errors.load}</Text>
            <PrimaryButton label={copy.scholar.errors.retry} tone="ghost" onPress={history.retry} />
          </View>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) => item.key}
            renderItem={({ item }) =>
              item.kind === "header" ? (
                <SectionHeader title={item.title} />
              ) : (
                <HistoryRow item={item} onOpen={open} onMenu={openMenu} onDelete={askDelete} onSwipe={onSwipe} />
              )
            }
            stickyHeaderIndices={headerIndices}
            onScrollBeginDrag={closeSwiped}
            onEndReached={ready !== null && !ready.moreFailed ? history.loadMore : undefined}
            onEndReachedThreshold={0.5}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            automaticallyAdjustKeyboardInsets
            ListEmptyComponent={empty}
            ListFooterComponent={
              ready?.loadingMore ? (
                <View
                  accessible
                  accessibilityLabel={text.loadingMore}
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
                    accessibilityLabel={copy.scholar.errors.retry}
                    onPress={history.loadMore}
                    style={({ pressed }) => pressed && styles.pressed}
                  >
                    <View className="min-h-11 justify-center px-4">
                      <Text className="text-label-lg text-plum">{copy.scholar.errors.retry}</Text>
                    </View>
                  </Pressable>
                </View>
              ) : undefined
            }
            refreshControl={
              <RefreshControl
                refreshing={ready?.refreshing ?? false}
                onRefresh={history.refresh}
                tintColor={colors.plum}
                colors={[colors.plum]}
              />
            }
            contentContainerStyle={[styles.listContent, { paddingBottom: bottom + LIST_AIR }]}
          />
        )}

        {/* Android hears "Conversation deleted" from a hidden live region; iOS from useAnnounce. */}
        {Platform.OS === "android" && announcement !== null ? (
          <Text accessibilityLiveRegion="polite" style={styles.hidden}>
            {announcement}
          </Text>
        ) : null}

        <BottomSheet visible={menuOpen} onClose={() => setMenuOpen(false)} onDismiss={runAfterMenu} closeButton>
          <View className="gap-3">
            <Text numberOfLines={2} className="px-2 text-center text-body-sm text-mauve">
              {menuFor?.title ?? copy.scholar.untitled}
            </Text>
            <View className="rounded-card border border-petal bg-card" style={shadows.card}>
              <View className="overflow-hidden rounded-card">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={copy.scholar.delete.menu}
                  onPress={pickDelete}
                  style={({ pressed }) => pressed && styles.pressed}
                >
                  <View className="list-row gap-4 px-4">
                    <View className="size-9 items-center justify-center rounded-full bg-crisis/12">
                      <Icon name={icons.delete} size={18} color={colors.crisis} />
                    </View>
                    <Text className="flex-1 text-body text-crisis">{copy.scholar.delete.menu}</Text>
                  </View>
                </Pressable>
              </View>
            </View>
          </View>
        </BottomSheet>

        <ConfirmDialog
          visible={confirmFor !== null}
          tone="destructive"
          icon={icons.delete}
          title={copy.scholar.delete.title}
          body={copy.scholar.delete.body}
          confirmLabel={copy.scholar.delete.confirm}
          cancelLabel={copy.scholar.delete.cancel}
          loading={deleting}
          onConfirm={() => void confirmDelete()}
          onCancel={keep}
        >
          {deleteFailed !== null ? (
            <Text accessibilityLiveRegion="polite" className="text-center text-body-sm text-ink">
              {deleteFailed}
            </Text>
          ) : null}
        </ConfirmDialog>
      </SafeAreaView>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  input: { minHeight: 44, paddingVertical: 10 },
  listContent: { flexGrow: 1 },
  // The row slides over the red button, so it has a background of its own (the card's, and the page's while pressed), set where it
  // is drawn, in the theme's colours.
  delete: { flex: 1, width: 88, alignItems: "center", justifyContent: "center", gap: 2 },
  deletePressed: { opacity: 0.85 },
  pressed: { opacity: 0.6 },
  hidden: { position: "absolute", width: 1, height: 1, opacity: 0.01 },
});
