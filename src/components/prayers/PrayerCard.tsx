import type { SymbolViewProps } from "expo-symbols";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { MarqueeText } from "@/components/MarqueeText";
import { copy } from "@/constants/copy";
import { shadows } from "@/constants/theme";
import { getDaysSince } from "@/data/selectors";
import { useColors } from "@/hooks/useColors";
import type { ListedEntry, ListedPrayer } from "@/types";
import { formatEntryTimestamp, getPrayerName, getPrayerTitle } from "@/utils/format";

const icons = {
  days: { android: "hourglass_top", ios: "hourglass" },
  reference: { android: "menu_book", ios: "book" },
  markAnswered: { android: "check_circle", ios: "checkmark.circle" },
  answered: { android: "favorite", ios: "heart.fill" },
  request: { android: "volunteer_activism", ios: "hands.sparkles" },
  more: { android: "more_horiz", ios: "ellipsis" },
  reflect: { android: "auto_awesome", ios: "sparkles" },
  refresh: { android: "refresh", ios: "arrow.clockwise" },
} satisfies Record<string, SymbolViewProps["name"]>;

const { card } = copy.prayers;

// What the bottom spot needs to know besides the prayer (prompt 42): whether the phone can send now, and whether the AI permission
// is given. "Reflect on this" works only with both, and a prayer waiting on this phone says which one it waits for.
type Reach = { online: boolean | null; allowed: boolean };

// Prompt 44: Today's entry card hands its handlers the entry (ListedEntry), Prayers' cards the prayer.
type Handlers<P extends ListedPrayer = ListedPrayer> = {
  onOpen: (prayerId: string) => void;
  onOpenMenu: (prayer: P) => void;
  onReflect: (prayer: P) => void;
  onRetry: (prayer: P) => void;
};

// A union, so an answered card cannot be given an Active handler. A prayer card is a plain View: the text
// block is one button that opens the reflection, and every other control is its own button beside it, because a
// Pressable groups its children for a screen reader and a control inside it could not be reached. The title is one
// line that scrolls slowly when it is wider than its column (MarqueeText, 2026-11-01); `active` says whether it may move
// (the screen passes whether it is in front; default true). Prompt 42: a card holds the prayer's name and the person's own words
// (with no name, the words come first), and its bottom spot says what there is to do: "Reflect on this" for a saved prayer, the
// reflection being written, its passage once it exists, or where a prayer waiting on this phone stands. Only a card with a
// reflection opens one.
type PrayerCardProps =
  | ({
      variant: "active";
      prayer: ListedPrayer;
      now: Date;
      active?: boolean;
      onMarkAnswered: (prayer: ListedPrayer) => void;
    } & Reach &
      Handlers)
  | ({
      variant: "answered";
      prayer: ListedPrayer;
      active?: boolean;
      onAddNote: (prayer: ListedPrayer) => void;
    } & Reach &
      Handlers)
  // Today's card of an entry of the person's own with no reflection (prompt 44): the same card, with when it was saved and
  // where it stands on Prayers (selectors' toListedEntry), and the entry's own menu.
  | ({
      variant: "entry";
      prayer: ListedEntry;
      now: Date;
      active?: boolean;
    } & Reach &
      Handlers<ListedEntry>);

// The scripture reference both variants end with. DM Sans has no italic loaded, so it is Fraunces italic, like
// the Journal card's. Its width comes from the layout (flex-1), never from the text's own measure: an italic
// Text sized to its measured width wraps, and only its first word shows (found on Android). The group takes
// the free space of the row, and the button beside it drops under it when they do not both fit.
function Reference({ reference }: { reference: string }) {
  const colors = useColors();
  return (
    <View className="min-w-[120px] flex-1 flex-row items-center gap-1.5">
      <Icon name={icons.reference} size={16} color={colors.rosewood} />
      <Text className="flex-1 font-fraunces-italic text-[13px] leading-[19px] text-rosewood">{reference}</Text>
    </View>
  );
}

type BottomSpotProps<P extends ListedPrayer> = {
  prayer: P;
  entry?: boolean;
} & Reach &
  Pick<Handlers<P>, "onOpen" | "onReflect" | "onRetry">;

// The card's bottom spot (prompt 42, Decision 6), beside the card's own button. It takes the free space of the row. `entry`:
// Today's entry card (prompt 44), which says "entry" where Prayers' cards say "prayer".
function BottomSpot<P extends ListedPrayer>({
  prayer,
  entry = false,
  online,
  allowed,
  onOpen,
  onReflect,
  onRetry,
}: BottomSpotProps<P>) {
  const colors = useColors();
  const name = getPrayerName(prayer);
  const wording = entry ? card.entry : card;
  switch (prayer.stage) {
    case "reflected":
      return prayer.scriptureReference ? <Reference reference={prayer.scriptureReference} /> : null;
    case "reflecting":
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={card.reflectingLabel(name)}
          accessibilityHint={card.openHint}
          onPress={() => onOpen(prayer.id)}
          style={({ pressed }) => [styles.grow, pressed && styles.pressed]}
        >
          <View className="min-h-11 flex-row items-center gap-2">
            <ActivityIndicator size="small" color={colors.plum} />
            <Text className="flex-1 text-body-sm text-mauve">{card.reflecting}</Text>
          </View>
        </Pressable>
      );
    case "saved": {
      // Online only, and only with the AI permission: otherwise the link is dimmed and a calm line says why.
      const canReflect = online !== false && allowed;
      return (
        <View className="min-w-[150px] flex-1 gap-1">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={wording.reflectLabel(name)}
            accessibilityState={{ disabled: !canReflect }}
            disabled={!canReflect}
            onPress={() => onReflect(prayer)}
            style={({ pressed }) => [styles.alignStart, !canReflect && styles.disabled, pressed && styles.pressed]}
          >
            <View className="min-h-11 flex-row items-center gap-1.5">
              <Icon name={icons.reflect} size={16} color={colors.plum} />
              <Text className="btn-text__label text-plum">{card.reflect}</Text>
            </View>
          </Pressable>
          {canReflect ? null : (
            <Text className="text-body-sm text-mauve">
              {online === false ? wording.reflectOffline : card.permission}
            </Text>
          )}
        </View>
      );
    }
    case "failed":
      return (
        <View className="min-w-[150px] flex-1 flex-row flex-wrap items-center gap-x-3 gap-y-1">
          <Text className="shrink text-body-sm text-rosewood">{wording.failed}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={card.tryAgainLabel(name)}
            // The pill is about 28 tall, so 8 above and below makes a 44 touch area.
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            onPress={() => onRetry(prayer)}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <View className="shrink-0 flex-row items-center gap-1 rounded-full border border-petal bg-card px-3 py-1">
              <Icon name={icons.refresh} size={14} color={colors.ink} />
              <Text className="text-label-md text-ink">{card.tryAgain}</Text>
            </View>
          </Pressable>
        </View>
      );
    case "waiting": {
      // Waiting for a connection or for the permission: the hourglass. Being sent now, or about to be: a spinner.
      const line = online === false ? card.waiting : !allowed ? card.permission : card.saving;
      return (
        <View className="min-w-[150px] flex-1 flex-row items-center gap-2">
          {online !== false && allowed ? (
            <ActivityIndicator size="small" color={colors.plum} />
          ) : (
            <Icon name={icons.days} size={14} color={colors.mauve} />
          )}
          <Text className="flex-1 text-body-sm text-mauve">{line}</Text>
        </View>
      );
    }
  }
}

// The name (with none, nothing) and the person's own words, three lines at most. A reflection tracked before 1.1 has its title
// ("Prayer from Oct 2" when it has none) in place of a name.
function nameOf(prayer: ListedPrayer): string | null {
  if (!prayer.own) return getPrayerTitle(prayer);
  const title = prayer.title.trim();
  return title === "" ? null : title;
}

// A spoken prayer still waiting on this phone has no words yet: `spoken` says so ("Spoken prayer"; Today's card says
// "Spoken entry").
function wordsOf(prayer: ListedPrayer, spoken: string = card.spoken): string {
  return prayer.words !== "" ? prayer.words : prayer.own && prayer.inputType === "audio" ? spoken : "";
}

function MenuButton<P extends ListedPrayer>({ prayer, onOpenMenu }: { prayer: P; onOpenMenu: (prayer: P) => void }) {
  // A prayer whose reflection is being written has no menu (utils/prayerMenu.ts).
  const colors = useColors();
  if (prayer.stage === "reflecting") return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={card.more(getPrayerName(prayer))}
      onPress={() => onOpenMenu(prayer)}
      style={({ pressed }) => [styles.overflow, pressed && styles.pressed]}
    >
      <View className="size-11 items-center justify-center">
        <Icon name={icons.more} size={20} color={colors.mauve} />
      </View>
    </Pressable>
  );
}

// The text block: a button that opens the reflection when there is one, and otherwise text a screen reader reads as one.
function TextBlock({
  prayer,
  label,
  onOpen,
  children,
}: {
  prayer: ListedPrayer;
  label: string;
  onOpen: (prayerId: string) => void;
  children: ReactNode;
}) {
  if (prayer.stage === "reflected" || prayer.stage === "reflecting") {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={card.openHint}
        onPress={() => onOpen(prayer.id)}
        style={({ pressed }) => pressed && styles.pressed}
      >
        {children}
      </Pressable>
    );
  }
  return (
    <View accessible accessibilityLabel={label}>
      {children}
    </View>
  );
}

type ActiveCardProps = Extract<PrayerCardProps, { variant: "active" }>;

function ActiveCard({
  prayer,
  now,
  active = true,
  online,
  allowed,
  onOpen,
  onOpenMenu,
  onReflect,
  onRetry,
  onMarkAnswered,
}: ActiveCardProps) {
  const colors = useColors();
  const name = nameOf(prayer);
  const words = wordsOf(prayer);
  const days = card.days(getDaysSince(prayer.createdAt, now));
  // Mark Answered changes a prayer the server has, and not while its reflection is being written.
  const canMark = prayer.stage === "saved" || prayer.stage === "reflected";

  // With a name, it heads the card beside the days; with none, the words do.
  const lead =
    name !== null ? (
      <MarqueeText className="text-section text-plum-deep" active={active}>
        {name}
      </MarqueeText>
    ) : (
      <Text numberOfLines={3} className="text-body text-ink-80">
        {words}
      </Text>
    );

  return (
    <View className="card gap-4 p-6" style={shadows.card}>
      <TextBlock prayer={prayer} label={card.a11y([name, days, words])} onOpen={onOpen}>
        <View className="gap-4">
          {/* min-w-[150px] makes the days chip drop under the title when the title would get narrower than that, and pr-9 keeps both clear of the menu button in the corner (step 29b). */}
          <View className="flex-row flex-wrap items-start justify-between gap-x-2 gap-y-2 pr-9">
            <View className="min-w-[150px] flex-1 gap-1">{lead}</View>
            <View className="chip shrink-0 gap-1">
              <Icon name={icons.days} size={15} color={colors.mauve} />
              <Text className="chip__label">{days}</Text>
            </View>
          </View>
          {name !== null && words !== "" ? (
            <Text numberOfLines={3} className="text-body text-ink-80">
              {words}
            </Text>
          ) : null}
        </View>
      </TextBlock>
      <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <BottomSpot
          prayer={prayer}
          online={online}
          allowed={allowed}
          onOpen={onOpen}
          onReflect={onReflect}
          onRetry={onRetry}
        />
        {canMark ? (
          // The margin pushes the button to the right, also when the row wraps.
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={card.markAnsweredLabel(getPrayerName(prayer))}
            onPress={() => onMarkAnswered(prayer)}
            style={({ pressed }) => [styles.alignRight, pressed && styles.pressed]}
          >
            <View className="min-h-11 flex-row items-center gap-1.5 rounded-full border border-petal px-4">
              <Icon name={icons.markAnswered} size={16} color={colors.terracotta} />
              <Text className="text-label-md text-plum-deep">{card.markAnswered}</Text>
            </View>
          </Pressable>
        ) : null}
      </View>
      <MenuButton prayer={prayer} onOpenMenu={onOpenMenu} />
    </View>
  );
}

type AnsweredCardProps = Extract<PrayerCardProps, { variant: "answered" }>;

// The answered date and "After N days" are the timeline row above this card (PrayersScreen).
function AnsweredCard({
  prayer,
  active = true,
  online,
  allowed,
  onOpen,
  onOpenMenu,
  onReflect,
  onRetry,
  onAddNote,
}: AnsweredCardProps) {
  const colors = useColors();
  const name = nameOf(prayer);
  // A reflection tracked before 1.1 shows its title and note, as it always has; a prayer of the person's own shows its words.
  const words = prayer.own ? wordsOf(prayer) : "";
  const note = prayer.answeredNote?.trim() ?? "";
  const canAddNote = prayer.stage === "saved" || prayer.stage === "reflected";

  return (
    <View className="card gap-4 p-6" style={shadows.card}>
      <TextBlock
        prayer={prayer}
        label={card.a11y([name, words === "" ? null : words, note === "" ? null : card.note(note)])}
        onOpen={onOpen}
      >
        <View className="gap-2">
          {/* pr-11 keeps the title out from under the overflow button. */}
          <View className="pr-11">
            {name !== null ? (
              <MarqueeText className="text-section text-plum-deep" active={active}>
                {name}
              </MarqueeText>
            ) : (
              <Text numberOfLines={3} className="text-body text-ink-80">
                {words}
              </Text>
            )}
          </View>
          {name !== null && words !== "" ? (
            <Text numberOfLines={3} className="text-body text-ink-80">
              {words}
            </Text>
          ) : null}
          {note === "" ? null : (
            <View className="rounded border border-petal bg-linen p-2">
              <Text className="font-fraunces-italic text-[15px] leading-[23px] text-ink-80">{card.note(note)}</Text>
            </View>
          )}
        </View>
      </TextBlock>
      {note === "" && canAddNote ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={card.addNoteLabel(getPrayerName(prayer))}
          onPress={() => onAddNote(prayer)}
          style={({ pressed }) => [styles.alignStart, pressed && styles.pressed]}
        >
          <View className="min-h-11 justify-center">
            <Text className="btn-text__label text-plum">{card.addNote}</Text>
          </View>
        </Pressable>
      ) : null}
      <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <BottomSpot
          prayer={prayer}
          online={online}
          allowed={allowed}
          onOpen={onOpen}
          onReflect={onReflect}
          onRetry={onRetry}
        />
        <View className="ml-auto flex-row items-center gap-1">
          <Icon name={icons.answered} size={15} color={colors.terracotta} />
          <Text className="text-label-md text-mauve">{card.answered}</Text>
        </View>
      </View>
      <MenuButton prayer={prayer} onOpenMenu={onOpenMenu} />
    </View>
  );
}

type EntryCardProps = Extract<PrayerCardProps, { variant: "entry" }>;

// Today's card of an entry of the person's own with no reflection (prompt 44): when it was saved, a chip for where it stands on
// Prayers (a prayer request, an answered prayer, or none), its name, its words, and the bottom spot of Prayers' cards ("Reflect
// on this", the reflection being written, or where an entry waiting on this phone stands). Its ⋯ menu is the entry's own
// (utils/prayerMenu.ts). Only a card whose reflection is being written opens Reflection.
function EntryCard({
  prayer,
  now,
  active = true,
  online,
  allowed,
  onOpen,
  onOpenMenu,
  onReflect,
  onRetry,
}: EntryCardProps) {
  const colors = useColors();
  const name = nameOf(prayer);
  const words = wordsOf(prayer, card.entry.spoken);
  const timestamp = formatEntryTimestamp(prayer.createdAt, now);
  const mark = prayer.mark === null ? null : prayer.mark === "answered" ? card.answered : card.entry.request;

  return (
    <View className="card gap-4 p-6" style={shadows.card}>
      <TextBlock prayer={prayer} label={card.a11y([card.entry.from(timestamp), name, words, mark])} onOpen={onOpen}>
        <View className="gap-3">
          {/* The time and the chip share the first row; pr-9 keeps them clear of the menu button in the corner. */}
          <View className="flex-row flex-wrap items-center justify-between gap-x-2 gap-y-2 pr-9">
            <Text className="shrink text-body-sm text-mauve" numberOfLines={1}>
              {timestamp}
            </Text>
            {mark === null ? null : (
              <View className="chip shrink-0 gap-1">
                <Icon
                  name={prayer.mark === "answered" ? icons.answered : icons.request}
                  size={15}
                  color={prayer.mark === "answered" ? colors.terracotta : colors.mauve}
                />
                <Text className="chip__label">{mark}</Text>
              </View>
            )}
          </View>
          {name !== null ? (
            <MarqueeText className="text-section text-plum-deep" active={active}>
              {name}
            </MarqueeText>
          ) : null}
          {words !== "" ? (
            <Text numberOfLines={3} className="text-body text-ink-80">
              {words}
            </Text>
          ) : null}
        </View>
      </TextBlock>
      <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <BottomSpot
          prayer={prayer}
          entry
          online={online}
          allowed={allowed}
          onOpen={onOpen}
          onReflect={onReflect}
          onRetry={onRetry}
        />
      </View>
      <MenuButton prayer={prayer} onOpenMenu={onOpenMenu} />
    </View>
  );
}

export function PrayerCard(props: PrayerCardProps) {
  if (props.variant === "entry") return <EntryCard {...props} />;
  return props.variant === "active" ? <ActiveCard {...props} /> : <AnsweredCard {...props} />;
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
  grow: { flexGrow: 1, flexShrink: 1, minWidth: 150 },
  alignRight: { marginLeft: "auto" },
  alignStart: { alignSelf: "flex-start" },
  overflow: { position: "absolute", right: 8, top: 8 },
});
