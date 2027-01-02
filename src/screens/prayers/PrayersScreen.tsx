import { useIsFocused, useScrollToTop } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useRef, useState, type ReactElement, type ReactNode } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DeleteReflectionDialog } from "@/components/DeleteReflectionDialog";
import { Icon } from "@/components/Icon";
import { PrayerCard } from "@/components/prayers/PrayerCard";
import { MarkAnsweredSheet } from "@/components/prayers/MarkAnsweredSheet";
import { PrayerMenuSheet } from "@/components/prayers/PrayerMenuSheet";
import { ReflectSheet } from "@/components/prayers/ReflectSheet";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ScreenHeader } from "@/components/ScreenHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { layout, radii } from "@/constants/theme";
import { canDeleteNow, isHeavyMoment } from "@/data/journalRepository";
import { isOnlyOnPhone } from "@/data/selectors";
import { useAiPermission } from "@/hooks/useAiPermission";
import { useAnnounce } from "@/hooks/useAnnounce";
import { useColors, useEmotionColors } from "@/hooks/useColors";
import { useDeleteReflection } from "@/hooks/useDeleteReflection";
import { usePlanTier } from "@/hooks/usePlanTier";
import { usePrayers } from "@/hooks/usePrayers";
import { useReflectSheet } from "@/hooks/useReflectSheet";
import { useTabBarClearance, useTabScreenBottomPadding } from "@/hooks/useTabScreenBottomPadding";
import type { MainTabScreenProps } from "@/navigation/types";
import { track } from "@/services/analytics";
import { useNoticeStore } from "@/store/noticeStore";
import { selectIsOnline, useOfflineStore } from "@/store/offlineStore";
import type { ListedPrayer, Prayer, RepoResult } from "@/types";
import { calendarDaysBetween } from "@/utils/format";
import { answeredLocalDate, formatAnsweredDay } from "@/utils/prayerDates";
import { getPrayerMenu, type PrayerMenuAction } from "@/utils/prayerMenu";

type PrayerTab = "active" | "answered";
type Notice =
  "marked" | "failed" | "removed" | "deleted" | "offline" | "prayerDeleted" | "deleteOffline" | "reflectFailed";
type SheetMode = "mark" | "editNote";

const {
  tabs,
  notice: noticeText,
  moveBack,
  removeFromPrayers: removeText,
  deletePrayer: deletePrayerText,
} = copy.prayers;

const icons = {
  prayer: { android: "volunteer_activism", ios: "hands.sparkles" },
  leaf: { android: "eco", ios: "leaf" },
  node: { android: "check", ios: "checkmark" },
  trash: { android: "delete", ios: "trash" },
} satisfies Record<string, SymbolViewProps["name"]>;

// FlatList clones ListEmptyComponent with a style and an onLayout, so each state forwards both to its root.
type ListEmptyProps = {
  style?: StyleProp<ViewStyle>;
  onLayout?: (event: LayoutChangeEvent) => void;
};

function CenteredState({ style, onLayout, children }: ListEmptyProps & { children: ReactNode }) {
  return (
    <View className="flex-1 items-center justify-center gap-4" style={style} onLayout={onLayout}>
      {children}
    </View>
  );
}

// The shape of the screen: the title, the tabs and three cards.
function LoadingState({ style, onLayout }: ListEmptyProps) {
  return (
    <View
      accessible
      accessibilityLabel={copy.prayers.loading}
      accessibilityState={{ busy: true }}
      style={style}
      onLayout={onLayout}
    >
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="gap-5">
        <Skeleton width="55%" height={28} radius={8} />
        <Skeleton height={52} radius={radii.full} />
        <View className="gap-4">
          <Skeleton height={190} />
          <Skeleton height={190} />
          <Skeleton height={190} />
        </View>
      </View>
    </View>
  );
}

function ErrorState({ onRetry, style, onLayout }: ListEmptyProps & { onRetry: () => void }) {
  return (
    <CenteredState style={style} onLayout={onLayout}>
      <View className="card w-full items-center gap-4">
        <Text className="text-center text-body text-ink">{copy.prayers.error.message}</Text>
        <PrimaryButton label={copy.prayers.error.retry} onPress={onRetry} />
      </View>
    </CenteredState>
  );
}

function EmptyState({ tab, style, onLayout }: ListEmptyProps & { tab: PrayerTab }) {
  const colors = useColors();
  const text = copy.prayers.empty[tab];

  return (
    <CenteredState style={style} onLayout={onLayout}>
      <View className="icon-tile">
        <Icon name={tab === "active" ? icons.prayer : icons.leaf} size={28} color={colors.plum} />
      </View>
      <Text className="text-center text-section text-ink">{text.title}</Text>
      <Text className="max-w-[320px] text-center text-body text-mauve">{text.body}</Text>
    </CenteredState>
  );
}

function AnsweredBanner({ count }: { count: number }) {
  const emotionColors = useEmotionColors();
  return (
    <View className="card card--blush flex-row items-center gap-3 p-6">
      <View className="size-10 items-center justify-center rounded-full bg-grateful-bg">
        <Icon name={icons.leaf} size={20} color={emotionColors.grateful.fg} />
      </View>
      <View className="flex-1 gap-0.5">
        {/* 18/25 is a one-off: the type scale has no 18, and the next size up (20/28) makes three lines at 390dp where the design has two. */}
        <Text className="font-fraunces text-[18px] leading-[25px] text-plum-deep">
          {copy.prayers.banner.lead}
          <Text className="font-fraunces-medium text-hopeful-fg">{copy.prayers.banner.count(count)}</Text>
        </Text>
        <Text className="eyebrow">{copy.prayers.banner.caption}</Text>
      </View>
    </View>
  );
}

// The rail and the node are decoration, drawn with Views: a 2dp line through the centre of a 28dp node, whose
// centre is 10dp from the item's left edge and 16dp from its top.
function TimelineDecoration({ index, isLast }: { index: number; isLast: boolean }) {
  // Items after the first start at their top, so the rail meets the one running through the gap above; the
  // first starts at the node's centre. The last stops 24dp above its bottom.
  const top = index === 0 ? "top-4" : "top-0";
  const bottom = isLast ? "bottom-6" : "bottom-0";

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="absolute inset-0"
    >
      <View className={`absolute left-[9px] w-0.5 bg-petal ${top} ${bottom}`} />
      {/* The linen ring is the HTML's ring-4: it hides the rail behind the node. */}
      <View className="absolute -left-1 top-0.5 size-7 items-center justify-center rounded-full border-4 border-linen bg-terracotta">
        <Icon name={icons.node} size={12} color="white" />
      </View>
    </View>
  );
}

type TimelineItemProps = {
  prayer: Prayer;
  index: number;
  isLast: boolean;
  now: Date;
  children: ReactNode;
};

// One answered prayer on the timeline: the day it was answered and how long it took above its card.
function TimelineItem({ prayer, index, isLast, now, children }: TimelineItemProps) {
  const { answeredAt, createdAt } = prayer;
  // The answered day is a calendar day (utils/prayerDates.ts): the same day in every time zone.
  const answeredDay = answeredAt ? answeredLocalDate(answeredAt) : null;
  // The year shows only when it is not this one.
  const date =
    answeredAt && answeredDay ? formatAnsweredDay(answeredAt, answeredDay.getFullYear() !== now.getFullYear()) : null;
  const afterDays = answeredDay ? Math.max(0, calendarDaysBetween(new Date(createdAt), answeredDay)) : null;

  return (
    <View className="pl-6">
      <TimelineDecoration index={index} isLast={isLast} />
      <View className="mb-2 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {/* Not the eyebrow class: a second colour utility does not reliably override it. */}
        <Text className="font-dm-bold text-[11px] uppercase leading-[16px] tracking-[0.8px] text-hopeful-fg">
          {date ? copy.prayers.card.answeredOn(date) : copy.prayers.card.answered}
        </Text>
        {afterDays === null ? null : (
          <Text className="text-body-sm text-mauve">{copy.prayers.card.afterDays(afterDays)}</Text>
        )}
      </View>
      {children}
    </View>
  );
}

// The rail through the 40dp gap between two items.
function TimelineSeparator() {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="h-10"
    >
      <View className="absolute bottom-0 left-[9px] top-0 w-0.5 bg-petal" />
    </View>
  );
}

function CardGap() {
  return <View className="h-4" />;
}

export function PrayersScreen({ navigation }: MainTabScreenProps<"Prayers">) {
  const colors = useColors();
  const state = usePrayers();
  const { allowed } = useAiPermission();
  const online = useOfflineStore(selectIsOnline);
  // The free line of "Reflect on this" shows on the free plan only, from the plan the app already reads (UI only).
  const tier = usePlanTier();
  const { width } = useWindowDimensions();
  const paddingBottom = useTabScreenBottomPadding();
  const barClearance = useTabBarClearance();
  const listRef = useRef<FlatList<ListedPrayer>>(null);
  useScrollToTop(listRef);
  // A card's long title scrolls only while the tab is in front (2026-11-01).
  const focused = useIsFocused();

  // Screen state, reset when the screen unmounts.
  const [tab, setTab] = useState<PrayerTab>("active");
  const [notice, setNotice] = useState<Notice | null>(null);
  // The Mark Answered sheet. Closing only flips `visible`, so the sheet slides out with its content, and each
  // opening gets a new key, so its form starts fresh.
  const [sheetTarget, setSheetTarget] = useState<{
    prayer: ListedPrayer;
    mode: SheetMode;
  } | null>(null);
  const [sheetVisible, setSheetVisible] = useState(false);
  const [sheetKey, setSheetKey] = useState(0);
  // The ⋯ menu of a prayer (components/prayers/PrayerMenuSheet.tsx, the app's own sheet on both platforms), then the dialog that
  // asks before a prayer moves back to Active.
  const [menuPrayer, setMenuPrayer] = useState<ListedPrayer | null>(null);
  const [menuVisible, setMenuVisible] = useState(false);
  const [moveTarget, setMoveTarget] = useState<ListedPrayer | null>(null);
  const [moving, setMoving] = useState(false);
  // The tab the open menu belongs to decides its items (step 29b): an answered prayer also edits its note and moves back.
  const [menuTab, setMenuTab] = useState<PrayerTab>("active");
  // An answered prayer asks before it is removed from Prayers (its date and note go with it); an Active one does not.
  const [removeTarget, setRemoveTarget] = useState<ListedPrayer | null>(null);
  const [removing, setRemoving] = useState(false);
  // Delete prayer… (prompt 42): asks first, and a failure stays in the dialog with the confirm button as the retry.
  const [deleteTarget, setDeleteTarget] = useState<ListedPrayer | null>(null);
  const [deletingPrayer, setDeletingPrayer] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  useAnnounce(deleteFailed ? deletePrayerText.failed : null);
  // Delete reflection… (step 29b). The dialog is shared with Reflection. With no connection nothing opens and the banner says why.
  // A heavy moment its person made a prayer sends no event (Analytics Rules): askDelete reads that before the entry is gone.
  const deletingHeavy = useRef(false);
  const deletion = useDeleteReflection(() => {
    if (!deletingHeavy.current) track("reflection_deleted", { source: "prayers" });
    setNotice("deleted");
  });

  const ready = state.status === "ready" ? state : null;
  // A change the server refused for good (step 29) says the same as one that failed here.
  const refused = useNoticeStore((store) => store.prayerChangeFailed !== null);
  // New Entry saved a prayer from this tab (prompt 42; prompt 44: the engine says which tab it came from) and came back here.
  const savedHere = useNoticeStore((store) => store.entrySaved?.origin === "prayers");
  const noticeMessage =
    notice === "marked"
      ? noticeText.marked
      : notice === "removed"
        ? noticeText.removed
        : notice === "deleted"
          ? noticeText.deleted
          : notice === "offline"
            ? copy.deleteReflection.offline
            : notice === "prayerDeleted"
              ? noticeText.prayerDeleted
              : notice === "deleteOffline"
                ? noticeText.deleteOffline
                : notice === "reflectFailed"
                  ? noticeText.reflectFailed
                  : notice === "failed" || refused
                    ? noticeText.failed
                    : savedHere
                      ? noticeText.saved
                      : null;
  useAnnounce(noticeMessage);

  function clearNotice() {
    setNotice(null);
    useNoticeStore.getState().clearPrayerChangeFailed();
    useNoticeStore.getState().clearEntrySaved("prayers");
  }

  // A notice of this screen's own takes the place of "Saved to your prayers.".
  function showNotice(next: Notice) {
    useNoticeStore.getState().clearEntrySaved("prayers");
    setNotice(next);
  }

  // A tab change shows the list from its top and clears the banner.
  function changeTab(next: PrayerTab) {
    setTab(next);
    clearNotice();
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }

  function openSheet(prayer: ListedPrayer, mode: SheetMode) {
    setSheetTarget({ prayer, mode });
    setSheetKey((key) => key + 1);
    setSheetVisible(true);
  }

  async function submitSheet(values: { answeredDate: string; note: string | null }): Promise<RepoResult<Prayer>> {
    if (ready === null || sheetTarget === null) {
      return { ok: false, code: "UNKNOWN", message: copy.prayers.errors.save };
    }
    const { prayer, mode } = sheetTarget;
    if (mode === "editNote") {
      return ready.saveNote(prayer.id, values.note);
    }
    const result = await ready.markAnswered({
      prayerId: prayer.id,
      answeredDate: values.answeredDate,
      note: values.note,
    });
    if (result.ok) {
      if (!(await isHeavyMoment(prayer.id))) {
        track("prayer_marked_answered", { has_note: (values.note ?? "").trim() !== "" });
      }
      showNotice("marked");
    }
    return result;
  }

  // The menu is the app's own sheet on both platforms (utils/prayerMenu.ts lists its items), not the iPhone's native action
  // sheet: that one draws system blue and system red, which are not in the palette (DESIGN.md: sheets are blush, and the
  // destructive colour is Crisis Red).
  function openMenu(prayer: ListedPrayer, from: PrayerTab) {
    setMenuPrayer(prayer);
    setMenuTab(from);
    setMenuVisible(true);
  }

  function chooseFromMenu(prayer: ListedPrayer, action: PrayerMenuAction) {
    if (action === "editNote") openSheet(prayer, "editNote");
    else if (action === "moveBack") setMoveTarget(prayer);
    else if (action === "remove") askRemove(prayer);
    else if (action === "editPrayer")
      navigation.navigate("NewEntry", {
        mode: "write",
        origin: "prayers",
        editId: prayer.id,
      });
    else if (action === "deletePrayer") askDeletePrayer(prayer);
    else void askDelete(prayer);
  }

  // Remove from Prayers: the entry stays on Today (a reflection in the Journal; since prompt 44 a saved prayer too). An Active
  // prayer loses only its flag, so it goes at once; an answered one also loses its date and gratitude note, so it asks first.
  function askRemove(prayer: ListedPrayer) {
    if (prayer.isAnswered) setRemoveTarget(prayer);
    else void removeNow(prayer);
  }

  async function removeNow(prayer: ListedPrayer) {
    if (ready === null) return;
    const result = await ready.removeFromPrayers(prayer.id);
    if (result.ok && !(await isHeavyMoment(prayer.id))) track("prayer_removed", { was_answered: prayer.isAnswered });
    showNotice(result.ok ? "removed" : "failed");
  }

  async function confirmRemove() {
    if (removeTarget === null || removing) return;
    setRemoving(true);
    await removeNow(removeTarget);
    setRemoving(false);
    setRemoveTarget(null);
  }

  // Delete reflection…: permanent, so it always asks, and only while there is a connection.
  async function askDelete(prayer: ListedPrayer) {
    deletingHeavy.current = await isHeavyMoment(prayer.id);
    const opened = deletion.ask({ entryId: prayer.id, answered: prayer.isAnswered });
    if (!opened) showNotice("offline");
  }

  // Delete prayer… (prompt 42): permanent, so it always asks. One the server has is deleted online only, like a reflection; one only
  // on this phone goes offline too. No event: `reflection_deleted` is for a reflection.
  function askDeletePrayer(prayer: ListedPrayer) {
    if (!isOnlyOnPhone(prayer) && !canDeleteNow()) {
      showNotice("deleteOffline");
      return;
    }
    setDeleteFailed(false);
    setDeleteTarget(prayer);
  }

  async function confirmDeletePrayer() {
    if (ready === null || deleteTarget === null || deletingPrayer) return;
    setDeletingPrayer(true);
    setDeleteFailed(false);
    const result = await ready.deletePrayer(deleteTarget);
    setDeletingPrayer(false);
    if (!result.ok) {
      setDeleteFailed(true);
      return;
    }
    setDeleteTarget(null);
    showNotice("prayerDeleted");
  }

  // "Reflect on this" (prompt 42): the sheet asks first, then holds the handoff (hooks/useReflectSheet.ts). The free limit's
  // Paywall closes back to Prayers.
  const reflectSheet = useReflectSheet({
    reflect: (prayer) => (ready === null ? Promise.resolve({ kind: "failed" as const }) : ready.reflect(prayer)),
    openReflection: (entryId) => navigation.navigate("Reflection", { entryId }),
    openPaywall: () => navigation.navigate("Paywall", { source: "limit", returnTo: "Prayers" }),
    onFailed: () => showNotice("reflectFailed"),
    onAsk: clearNotice,
  });

  async function confirmMoveBack() {
    if (ready === null || moveTarget === null || moving) return;
    setMoving(true);
    const result = await ready.unmarkAnswered(moveTarget.id);
    setMoving(false);
    setMoveTarget(null);
    if (!result.ok) setNotice("failed");
  }

  const visiblePrayers = ready ? (tab === "active" ? ready.active : ready.answered) : [];

  const header = ready ? (
    <View>
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <Text accessibilityRole="header" className="text-headline text-plum-deep">
          {copy.prayers.title}
        </Text>
        {ready.counts.total > 0 ? <Text className="eyebrow">{copy.prayers.recorded(ready.counts.total)}</Text> : null}
      </View>
      {ready.waitingOffline ? (
        <Text className="mt-1 text-body-sm text-mauve">{copy.prayers.offlinePending}</Text>
      ) : null}
      <View className="mt-2">
        <SegmentedControl
          accessibilityLabel={tabs.label}
          value={tab}
          onChange={changeTab}
          items={[
            {
              value: "active",
              label: tabs.active,
              count: ready.counts.active,
              accessibilityLabel: tabs.activeA11y(ready.counts.active),
            },
            {
              value: "answered",
              label: tabs.answered,
              count: ready.counts.answered,
              accessibilityLabel: tabs.answeredA11y(ready.counts.answered),
            },
          ]}
        />
      </View>
      {noticeMessage ? (
        <View
          accessibilityLiveRegion="polite"
          className="card card--blush mt-4 flex-row flex-wrap items-center gap-x-3 gap-y-2"
        >
          <Text className="text-body text-ink">{noticeMessage}</Text>
          {notice === "marked" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={noticeText.view}
              onPress={() => changeTab("answered")}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="min-h-11 justify-center">
                {/* plum, not rosewood: a text link on a blush surface is plum (AGENTS.md, colors) */}
                <Text className="btn-text__label text-plum">{noticeText.view}</Text>
              </View>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {tab === "answered" && ready.counts.answered > 0 ? (
        <View className="mt-6">
          <AnsweredBanner count={ready.counts.answered} />
        </View>
      ) : null}
      <View className="h-6" />
    </View>
  ) : null;

  let emptyState: ReactElement | null = null;
  if (state.status === "loading") {
    emptyState = <LoadingState />;
  } else if (state.status === "error") {
    emptyState = <ErrorState onRetry={state.retry} />;
  } else if (visiblePrayers.length === 0) {
    emptyState = <EmptyState tab={tab} />;
  }

  return (
    <SafeAreaView edges={["top"]} style={[styles.screen, { backgroundColor: colors.linen }]}>
      <ScreenHeader title={copy.tabs.prayers} />
      <FlatList
        ref={listRef}
        data={visiblePrayers}
        keyExtractor={(prayer) => prayer.id}
        renderItem={({ item, index }) => {
          if (ready === null) return null;
          if (tab === "active") {
            return (
              <PrayerCard
                variant="active"
                prayer={item}
                active={focused}
                now={ready.now}
                online={online}
                allowed={allowed}
                onOpen={(entryId) => navigation.navigate("Reflection", { entryId })}
                onMarkAnswered={(prayer) => openSheet(prayer, "mark")}
                onOpenMenu={(prayer) => openMenu(prayer, "active")}
                onReflect={reflectSheet.ask}
                onRetry={(prayer) => void ready.retryPrayer(prayer)}
              />
            );
          }
          return (
            <TimelineItem prayer={item} index={index} isLast={index === ready.answered.length - 1} now={ready.now}>
              <PrayerCard
                variant="answered"
                prayer={item}
                active={focused}
                online={online}
                allowed={allowed}
                onOpen={(entryId) => navigation.navigate("Reflection", { entryId })}
                onOpenMenu={(prayer) => openMenu(prayer, "answered")}
                onAddNote={(prayer) => openSheet(prayer, "editNote")}
                onReflect={reflectSheet.ask}
                onRetry={(prayer) => void ready.retryPrayer(prayer)}
              />
            </TimelineItem>
          );
        }}
        // The days on the cards follow `now`, which is not part of the data.
        extraData={ready?.now}
        ItemSeparatorComponent={tab === "answered" ? TimelineSeparator : CardGap}
        ListHeaderComponent={header ?? undefined}
        ListEmptyComponent={emptyState ?? undefined}
        // The content runs under the floating tab bar; the indicator stops above it.
        scrollIndicatorInsets={{ bottom: barClearance }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: width < layout.narrowBreakpoint ? layout.screenPaddingNarrow : layout.screenPadding,
          paddingTop: 8,
          paddingBottom,
        }}
        refreshControl={
          ready ? (
            <RefreshControl
              refreshing={ready.refreshing}
              onRefresh={() => {
                clearNotice();
                ready.refresh();
              }}
              tintColor={colors.plum}
              colors={[colors.plum]}
            />
          ) : undefined
        }
      />
      {sheetTarget ? (
        <MarkAnsweredSheet
          key={sheetKey}
          prayer={sheetTarget.prayer}
          mode={sheetTarget.mode}
          visible={sheetVisible}
          onClose={() => setSheetVisible(false)}
          onSubmit={submitSheet}
        />
      ) : null}
      <PrayerMenuSheet
        visible={menuVisible}
        prayer={menuPrayer}
        items={getPrayerMenu(menuTab, menuPrayer?.stage)}
        onPick={(action) => {
          if (menuPrayer !== null) chooseFromMenu(menuPrayer, action);
        }}
        onClose={() => setMenuVisible(false)}
      />
      <ConfirmDialog
        visible={moveTarget !== null}
        title={moveBack.title}
        body={moveBack.body}
        confirmLabel={moveBack.confirm}
        cancelLabel={moveBack.cancel}
        loading={moving}
        onConfirm={confirmMoveBack}
        onCancel={() => setMoveTarget(null)}
      />
      <ConfirmDialog
        visible={removeTarget !== null}
        title={removeText.title}
        body={removeText.body}
        confirmLabel={removeText.confirm}
        cancelLabel={removeText.cancel}
        loading={removing}
        onConfirm={confirmRemove}
        onCancel={() => setRemoveTarget(null)}
      />
      <DeleteReflectionDialog {...deletion.dialog} />
      <ConfirmDialog
        visible={deleteTarget !== null}
        tone="destructive"
        icon={icons.trash}
        title={deletePrayerText.title}
        body={deleteTarget?.inputType === "text" ? deletePrayerText.bodyText : deletePrayerText.body}
        confirmLabel={deletePrayerText.confirm}
        cancelLabel={deletePrayerText.cancel}
        loading={deletingPrayer}
        onConfirm={confirmDeletePrayer}
        onCancel={() => {
          if (!deletingPrayer) setDeleteTarget(null);
        }}
      >
        {deleteFailed ? (
          <Text accessibilityLiveRegion="polite" className="mt-3 text-center text-body-sm text-rosewood">
            {deletePrayerText.failed}
          </Text>
        ) : null}
      </ConfirmDialog>
      <ReflectSheet {...reflectSheet.sheet} free={tier === "free"} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pressed: { opacity: 0.7 },
});
