import type { SymbolViewProps } from "expo-symbols";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { FadeIn } from "@/components/FadeIn";
import { Icon } from "@/components/Icon";
import { HeroPill, ReadingHeroFrame } from "@/components/reading/ReadingHeroFrame";
import { ReadingPicture } from "@/components/reading/ReadingPicture";
import { copy } from "@/constants/copy";
import { colors } from "@/constants/theme";
import { useGroupThoughts } from "@/hooks/useReadingGroups";
import type { JourneyView } from "@/hooks/useReadingPlans";
import { selectGroupsOpen, useGroupStore } from "@/store/groupStore";
import { journeyDates } from "@/utils/planName";
import { type JourneyGlance, journeyGlance } from "@/utils/planProgress";

const words = copy.reading.finish;
const icons = {
  days: { android: "calendar_today", ios: "calendar" },
  books: { android: "library_books", ios: "books.vertical" },
  chapters: { android: "menu_book", ios: "book" },
  thoughts: { android: "chat_bubble", ios: "bubble.left" },
  earlier: { android: "history", ios: "clock.arrow.circlepath" },
  chevron: { android: "chevron_right", ios: "chevron.right" },
  close: { android: "close", ios: "xmark" },
} satisfies Record<string, SymbolViewProps["name"]>;

type FinishCardProps = {
  view: JourneyView;
  // "home": the Bible tab's hero, the finish painting melting into plum-deep, with the journey at a glance and the earlier
  // journeys under it. "today": in place of Today's reading card, white, with the painting and a close button. "plan": on a
  // finished plan's screen, a blush card with no painting.
  variant: "home" | "today" | "plan";
  // Whether each way on shows (Decision 4): the same plan again while no journey of it runs, another plan while fewer than
  // three run. With neither, the card says a person can follow up to three plans at a time.
  again: boolean;
  another: boolean;
  onAgain: () => void;
  onAnother: () => void;
  onEarlier?: () => void;
  onClose?: () => void;
  // A journey read with a group (prompt 47, Decision 21): its group's space. With it, and while groups are open, the card takes
  // the group's look.
  onOpenGroup?: (groupId: string) => void;
  // "Share with friends" (prompt 57), under the ways on: in the Bible tab alone, for someone in Friends, and never for a plan on what a
  // person carries (constants/readingPlans.ts, mayShareFinish).
  onShare?: () => void;
};

type ActionsProps = Pick<FinishCardProps, "again" | "another" | "onAgain" | "onAnother" | "onShare"> & {
  tone: "dark" | "light";
  // The group's way on in place of the two (Decision 21): the member's next journey has already started with the group.
  group: (() => void) | null;
  // A short plan is read again, not begun as a next journey.
  short: boolean;
};

// A journey completed (prompt 49): "What a beautiful journey.", "You’ve read the whole Bible." and when it ran, the journey at
// a glance in three true numbers (the plan's days, and the Bible's books and chapters from the book list), and the ways on,
// which open the plan again and Find a plan. It fades in over half a second when it first shows and is there at once under
// Reduce Motion: no confetti, no sound and no haptic. It starts nothing itself. A journey read with a group (prompt 47,
// Decision 21) says its group reads on, counts the person's own posts there as "thoughts shared" in place of the chapters (the
// chapters again while the count cannot be read), and offers the group in place of the two ways on: its next journey started
// with the finish. A short plan's finish is quiet (prompt 54, Decision 12): "All 7 days read.", the plan's title and its dates,
// and no numbers, because seven days of grief are no "beautiful journey" and not the whole Bible.
export function FinishCard({
  view,
  variant,
  again,
  another,
  onAgain,
  onAnother,
  onEarlier,
  onClose,
  onOpenGroup,
  onShare,
}: FinishCardProps) {
  const groupsOpen = useGroupStore(selectGroupsOpen);
  const groupId = groupsOpen && onOpenGroup !== undefined ? view.journey.groupId : null;
  const thoughts = useGroupThoughts(groupId);
  const dates = journeyDates(view);
  const groupLine = groupId === null ? null : words.groupLine;
  const short = view.plan.kind === "short";
  const title = short ? words.shortTitle(view.plan.totalDays) : words.title;
  const body = short ? view.name : words.body;
  const spoken = [title, short ? `${body}.` : body, groupLine, dates].filter((part): part is string => part !== null).join(" ");
  const group = groupId === null || onOpenGroup === undefined ? null : () => onOpenGroup(groupId);
  const actions = { again, another, onAgain, onAnother, onShare, group, short };
  const glance = view.plan.kind === "calendar" ? journeyGlance(view.plan) : null;
  const said = { spoken, title, body, dates, groupLine };

  if (variant === "home") {
    return (
      <FadeIn duration={500}>
        <View className="gap-6">
          <ReadingHeroFrame picture="finish">
            <View accessible accessibilityRole="header" accessibilityLabel={spoken}>
              <Text className="text-headline text-white">{title}</Text>
              <Text className="mt-1.5 text-body text-white/80">{body}</Text>
              {groupLine !== null ? <Text className="mt-1 text-body text-white/80">{groupLine}</Text> : null}
              {dates !== null ? <Text className="mt-1 text-body-sm text-white/70">{dates}</Text> : null}
            </View>
            <Actions {...actions} tone="dark" />
          </ReadingHeroFrame>
          <View className="gap-3">
            {glance !== null ? (
              <>
                <Text accessibilityRole="header" className="text-section text-plum-deep">
                  {words.glance}
                </Text>
                <View className="card px-2 py-4">
                  <Glance glance={glance} onBlush={false} thoughts={thoughts} />
                </View>
              </>
            ) : null}
            {onEarlier !== undefined ? <EarlierJourneysRow label={words.viewEarlier} onPress={onEarlier} /> : null}
          </View>
        </View>
      </FadeIn>
    );
  }

  if (variant === "today") {
    return (
      <FadeIn duration={500}>
        <View className="card card--hero p-0">
          <View>
            <ReadingPicture picture="finish" height={132} shape="top" />
            {onClose !== undefined ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={words.close}
                accessibilityHint={words.closeHint}
                onPress={onClose}
                style={({ pressed }) => [styles.close, pressed && styles.pressed]}
              >
                <View className="size-11 items-center justify-center">
                  <View className="size-8 items-center justify-center rounded-full bg-plum-deep/60">
                    <Icon name={icons.close} size={16} color={colors.card} />
                  </View>
                </View>
              </Pressable>
            ) : null}
          </View>
          <View className="gap-4 p-4">
            <Words {...said} />
            <Actions {...actions} tone="light" />
            {glance !== null ? <Glance glance={glance} onBlush={false} thoughts={thoughts} /> : null}
          </View>
          {onEarlier !== undefined ? (
            <>
              <View className="divider" />
              <EarlierJourneysRow label={words.viewEarlier} onPress={onEarlier} flat />
            </>
          ) : null}
        </View>
      </FadeIn>
    );
  }

  return (
    <FadeIn duration={500}>
      <View className="gap-4 rounded-card bg-blush p-4">
        <Words {...said} />
        {glance !== null ? <Glance glance={glance} onBlush thoughts={thoughts} /> : null}
        <Actions {...actions} tone="light" />
      </View>
    </FadeIn>
  );
}

// The card's words on a white or blush card, one element for a screen reader.
type WordsProps = { spoken: string; title: string; body: string; dates: string | null; groupLine: string | null };

function Words({ spoken, title, body, dates, groupLine }: WordsProps) {
  return (
    <View accessible accessibilityLabel={spoken}>
      <Text className="text-section text-plum-deep">{title}</Text>
      <Text className="mt-1 text-body text-ink">{body}</Text>
      {groupLine !== null ? <Text className="mt-1 text-body text-ink">{groupLine}</Text> : null}
      {dates !== null ? <Text className="mt-1 text-body-sm text-mauve">{dates}</Text> : null}
    </View>
  );
}

// The ways on: "Begin the next journey" as the card's pill, then "Choose another plan" as a text button; with neither, the
// three-plans line. A group journey's finish has one: "You’re already part of it." with "Open the group". "Share with friends" follows
// whichever there are.
function Actions({ again, another, onAgain, onAnother, onShare, tone, group, short }: ActionsProps) {
  const dark = tone === "dark";
  const share = onShare === undefined ? null : <TextAction label={copy.friends.feed.share} dark={dark} onPress={onShare} />;
  if (group !== null) {
    return (
      <View className={dark ? "mt-4 items-start gap-2" : "items-start gap-2"}>
        <Text className={dark ? "text-body-sm text-white/80" : "text-body-sm text-mauve"}>{words.partOf}</Text>
        <HeroPill label={words.openGroup} tone={tone} onPress={group} hint={words.openGroupHint} />
        {share}
      </View>
    );
  }
  if (!again && !another) {
    return (
      <View className={dark ? "mt-4 items-start gap-1" : "items-start gap-1"}>
        <Text className={dark ? "text-body-sm text-white/80" : "text-body-sm text-mauve"}>
          {copy.reading.home.threePlans}
        </Text>
        {share}
      </View>
    );
  }
  return (
    <View className={dark ? "mt-4 items-start gap-1" : "items-start gap-1"}>
      {again ? (
        <HeroPill
          label={short ? words.shortAgain : words.again}
          tone={tone}
          onPress={onAgain}
          hint={short ? words.shortAgainHint : words.againHint}
        />
      ) : null}
      {another ? <TextAction label={words.another} hint={words.anotherHint} dark={dark} onPress={onAnother} /> : null}
      {share}
    </View>
  );
}

function TextAction({ label, hint, dark, onPress }: { label: string; hint?: string; dark: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View className="min-h-11 justify-center">
        <Text className={dark ? "text-label-lg text-white/80" : "text-label-lg text-plum"}>{label}</Text>
      </View>
    </Pressable>
  );
}

// The journey at a glance (Decision 3): three equal columns, each an icon in a 36 circle, its number on one line (shrinking to
// fit) and its label, said as one element ("181 days read"). Hairlines part the columns on a white card.
// A group journey's third tile is the person's own posts in the group (Decision 21), while that count is known.
function Glance({ glance, onBlush, thoughts }: { glance: JourneyGlance; onBlush: boolean; thoughts: number | null }) {
  const tiles = [
    { key: "days", icon: icons.days, value: glance.days, label: words.labels.days },
    { key: "books", icon: icons.books, value: glance.books, label: words.labels.books },
    thoughts === null
      ? { key: "chapters", icon: icons.chapters, value: glance.chapters, label: words.labels.chapters }
      : { key: "thoughts", icon: icons.thoughts, value: thoughts, label: words.thoughts },
  ];
  return (
    <View className="flex-row">
      {tiles.map((tile, index) => {
        const number = tile.value.toLocaleString("en-US");
        return (
          <View
            key={tile.key}
            accessible
            accessibilityLabel={words.tile(number, tile.label)}
            className={
              index > 0 && !onBlush
                ? "flex-1 items-center gap-1 border-l border-petal px-1"
                : "flex-1 items-center gap-1 px-1"
            }
          >
            <View
              className={
                onBlush
                  ? "size-9 items-center justify-center rounded-full bg-card"
                  : "size-9 items-center justify-center rounded-full bg-blush"
              }
            >
              <Icon name={tile.icon} size={18} color={colors.plum} />
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit className="mt-1 text-section text-plum-deep">
              {number}
            </Text>
            <Text className="text-center text-body-sm text-mauve">{tile.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

// "View earlier journeys" under the finish, and "Earlier journeys" at the end of Your reading plans (Decision 5): a row like the
// Bible home's, with the clock, to the finished journeys. A card of its own on the page; flat as a card's last row.
// Also a plan page's group rows (prompt 47: "Open the group", "Read this plan with others"), with the people symbol and a hint of
// their own.
export function EarlierJourneysRow({
  label,
  onPress,
  flat = false,
  icon = icons.earlier,
  hint = words.earlierHint,
}: {
  label: string;
  onPress: () => void;
  flat?: boolean;
  icon?: SymbolViewProps["name"];
  hint?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <View
        className={
          flat
            ? "min-h-[60px] flex-row items-center gap-3 px-4 py-2.5"
            : "card min-h-[60px] flex-row items-center gap-3 px-3 py-2.5"
        }
      >
        <View className="size-10 items-center justify-center rounded-full bg-blush">
          <Icon name={icon} size={20} color={colors.plum} />
        </View>
        <Text className="flex-1 text-label-lg text-ink">{label}</Text>
        <Icon name={icons.chevron} size={18} color={colors.mauve} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  close: { position: "absolute", top: 4, right: 4 },
  pressed: { opacity: 0.7 },
});
