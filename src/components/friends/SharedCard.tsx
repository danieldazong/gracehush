import type { SymbolViewProps } from "expo-symbols";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { CardMenuButton } from "@/components/friends/CardMenuButton";
import { MemberAvatar } from "@/components/groups/MemberAvatar";
import { Icon } from "@/components/Icon";
import { Skeleton } from "@/components/Skeleton";
import { FRIEND_NAMES_SHOWN } from "@/constants/app";
import { copy } from "@/constants/copy";
import type { ReadingPlanInfo } from "@/constants/readingPlans";
import { useColors } from "@/hooks/useColors";
import type { ChapterWords } from "@/hooks/useMarkedWords";
import type { FriendShare, SharedVerse } from "@/types";
import { passageReference } from "@/utils/bible";
import { flowVerse, formatEntryTimestamp } from "@/utils/format";
import { markedText } from "@/utils/marks";
import { planName } from "@/utils/planName";

const words = copy.friends.feed;
const icons = {
  heart: { android: "favorite_border", ios: "heart" },
  hearted: { android: "favorite", ios: "heart.fill" },
} satisfies Record<string, SymbolViewProps["name"]>;

export type SharedThing = { kind: "verse"; verse: SharedVerse } | { kind: "plan"; plan: ReadingPlanInfo };

type SharedCardProps = {
  share: FriendShare;
  what: SharedThing;
  // Who shared it, by the name they have among friends: a friend, or the person themselves ("You").
  person: { name: string; pictureUrl: string | null };
  own: boolean;
  // A friend's name by their id, or null for someone the friends list does not hold.
  nameOf: (userId: string) => string | null;
  now: Date;
  // The chapter a verse stands in, in the person's translation, once it has been read; `want` asks for it while the card is drawn.
  chapterOf: (book: string, chapter: number) => ChapterWords | null;
  want: (book: string, chapter: number) => () => void;
  onOpen: () => void;
  onHeart: () => void;
  onMenu: () => void;
};

// Something shared with friends (prompt 57): a verse, or a plan someone finished, with who and when. A tap opens it. Under a friend's stands
// the heart, which fills for this person alone; under one's own, the friends who put one, by their names. No number, to anyone.
export function SharedCard({ share, what, person, own, nameOf, now, chapterOf, want, onOpen, onHeart, onMenu }: SharedCardProps) {
  const colors = useColors();
  const verse = what.kind === "verse" && !share.referenceOnly ? what.verse : null;
  const book = verse?.book;
  const chapter = verse?.chapter;
  useEffect(() => (book === undefined || chapter === undefined ? undefined : want(book, chapter)), [want, book, chapter]);

  const time = formatEntryTimestamp(share.sharedAt, now);
  const who = own ? words.you : person.name;
  const eyebrow = what.kind === "plan" ? words.plan : words.verse(what.verse.last > what.verse.first);
  const read = verse === null ? null : chapterOf(verse.book, verse.chapter);
  const thing = what.kind === "plan" ? { title: planName(what.plan), line: null, faint: false, translation: null } : passageOf(what.verse, read);
  const names = (share.hearts ?? []).map(nameOf).filter((name) => name !== null);
  const named = names.slice(0, FRIEND_NAMES_SHOWN);
  const hearts = names.length === 0 ? null : words.hearts(named, names.length - named.length);

  return (
    <View className="card">
      {/* Who and when at the top, and the words under them across the whole card: beside the picture a verse would have half of it. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[words.a11y.card(who, eyebrow, time), thing.line, thing.title, thing.translation].filter(Boolean).join(" ")}
        accessibilityHint={what.kind === "plan" ? copy.reading.a11y.planHint : words.a11y.verseHint}
        onPress={onOpen}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <View className="gap-0.5">
          <View className="flex-row items-center gap-3 pr-9">
            <MemberAvatar name={person.name} pictureUrl={person.pictureUrl} size={40} />
            <View className="flex-1 gap-0.5">
              <Text className="text-label-lg text-ink">{who}</Text>
              <Text className="text-label-md text-mauve">{time}</Text>
            </View>
          </View>
          <Text className="eyebrow mt-3">{eyebrow}</Text>
          {thing.line !== null ? (
            <Text numberOfLines={6} className={thing.faint ? "mt-1 text-body-sm text-mauve" : "mt-1 text-body text-ink"}>
              {thing.line}
            </Text>
          ) : verse !== null && read === null ? (
            <View className="mt-1">
              <Skeleton height={16} width="90%" radius={6} />
            </View>
          ) : null}
          <Text className={what.kind === "plan" ? "mt-0.5 text-label-lg text-plum-deep" : "mt-1 text-scripture-ref"}>
            {thing.title}
          </Text>
          {thing.translation !== null ? <Text className="text-label-md text-mauve">{thing.translation}</Text> : null}
        </View>
      </Pressable>
      <View style={styles.menu}>
        <CardMenuButton label={own ? words.a11y.menu : copy.groups.a11y.memberMenu(person.name)} onPress={onMenu} />
      </View>
      {own ? (
        hearts !== null ? (
          <Text className="mt-2 text-label-md text-plum">{hearts}</Text>
        ) : null
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={words.a11y.heart(person.name, share.hearted)}
          accessibilityState={{ selected: share.hearted }}
          onPress={onHeart}
          style={({ pressed }) => [styles.heart, pressed && styles.pressed]}
        >
          {/* The touch area reaches into the card's own padding, so the air under the heart is even. */}
          <View className="-mb-2 -ml-3 size-11 items-center justify-center">
            <Icon
              name={share.hearted ? icons.hearted : icons.heart}
              size={20}
              color={share.hearted ? colors.rosewood : colors.mauve}
            />
          </View>
        </Pressable>
      )}
    </View>
  );
}

// A verse as the card shows it: its words in the person's translation, once they are read, over its reference. A verse the translation leaves
// out says so; a place shown by its reference alone, and one that cannot be read now, is its reference and nothing else.
function passageOf({ book, chapter, first, last }: SharedVerse, read: ChapterWords | null) {
  const title = passageReference(book, chapter, first, last);
  if (read?.status !== "ready") return { title, line: null, faint: false, translation: null };
  const translation = copy.bible.translations.names[read.translation];
  const text = markedText(read.blocks, { book, chapter, first, last });
  return text === null
    ? { title, line: copy.bible.marks.notIn(translation), faint: true, translation: null }
    : { title, line: flowVerse(text), faint: false, translation };
}

const styles = StyleSheet.create({
  // Over the card's top corner, where the other cards have theirs: the card's own padding from each edge.
  menu: { position: "absolute", right: 16, top: 16 },
  heart: { alignSelf: "flex-start" },
  pressed: { opacity: 0.6 },
});
