import { useNavigation } from "@react-navigation/native";
import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FadeIn } from "@/components/FadeIn";
import { ShareWithFriendsDialog } from "@/components/friends/ShareWithFriendsDialog";
import { Icon } from "@/components/Icon";
import { ShareSheet } from "@/components/ShareSheet";
import { Toast } from "@/components/Toast";
import { MARK_COLORS } from "@/constants/app";
import { copy } from "@/constants/copy";
import { penIcon } from "@/constants/icons";
import { playerScenes } from "@/constants/images";
import { layout, lightColors, markClasses, radii, shadows } from "@/constants/theme";
import type { VersePlace } from "@/constants/verseOfDay";
import { highlightVerses, saveVerses } from "@/data/marksRepository";
import { useAnnounce } from "@/hooks/useAnnounce";
import { useAskScholar } from "@/hooks/useAskScholar";
import { useChapterMarks } from "@/hooks/useChapterMarks";
import { useColors } from "@/hooks/useColors";
import { useToast, type SayToast } from "@/hooks/useToast";
import type { SelectedPassage, VerseSelection } from "@/hooks/useVerseSelection";
import { useVerseShare } from "@/hooks/useVerseShare";
import type { RootStackScreenProps } from "@/navigation/types";
import { copyText } from "@/services/clipboard";
import { openSystemShare } from "@/services/externalLinks";
import { selectInFriends, useFriendStore } from "@/store/friendStore";
import type { MarkColor } from "@/types";
import { bookIndex, passageReference } from "@/utils/bible";
import { quoteVerse } from "@/utils/format";
import { passageMark } from "@/utils/marks";

const words = copy.bible.marks;
const icons = {
  close: { android: "close", ios: "xmark" },
  check: { android: "check", ios: "checkmark" },
  save: { android: "bookmark_border", ios: "bookmark" },
  saved: { android: "bookmark_added", ios: "bookmark.fill" },
  scholar: { android: "forum", ios: "bubble.left.and.bubble.right" },
  share: { android: "share", ios: "square.and.arrow.up" },
  friends: { android: "group", ios: "person.2" },
  copy: { android: "content_copy", ios: "doc.on.doc" },
} satisfies Record<string, SymbolViewProps["name"]>;

const CELL_MIN = 48;
const LABEL_MAX_SCALE = 1.3;

// The actions stand in one row while each has CELL_MIN points for a unit of text size, and otherwise in rows of three.
export const actionsPerRow = (actions: number, width: number, fontScale: number): number =>
  width / actions >= CELL_MIN * Math.min(fontScale, LABEL_MAX_SCALE) ? actions : 3;

type Action = {
  key: string;
  icon: SymbolViewProps["name"];
  label: string;
  // What a screen reader says in place of the short word.
  spoken: string;
  pro?: boolean;
  busy?: boolean;
  onPress: () => void;
};

// What can be done with the selected verses (prompt 52), at the foot of the chapter reader and of a reading plan's day: a white bar
// over the page, with no scrim, so reading goes on above it. The reference, four colors, and the actions, all in sight. The
// screen adds this one element; the bar owns its toast, its share panel and (prompt 57) the question before a verse is shared with friends.
// An action ends the selection once it is done.
export function SelectionBar({ selection }: { selection: VerseSelection }) {
  const colors = useColors();
  const { passage, clear, barHeight } = selection;
  const insets = useSafeAreaInsets();
  const share = useVerseShare();
  const { toast, say } = useToast();
  // The verses about to be shared with friends, while the question is open.
  const [sharing, setSharing] = useState<VersePlace | null>(null);
  useAnnounce(passage === null ? null : words.a11y.selected(referenceOf(passage)));

  return (
    <>
      {passage !== null ? (
        <View style={styles.foot} onLayout={(event) => selection.onBarHeight(event.nativeEvent.layout.height)}>
          <FadeIn rise={12}>
            <View style={[styles.bar, { backgroundColor: colors.card, borderColor: colors.petal }, shadows.sheet]}>
              <Bar
                passage={passage}
                share={share}
                onFriends={() => setSharing(passage.place)}
                onDone={clear}
                onSay={say}
                bottomInset={insets.bottom}
              />
            </View>
          </FadeIn>
        </View>
      ) : null}
      <Toast {...toast} bottom={(passage === null ? insets.bottom : barHeight) + 12} />
      <ShareWithFriendsDialog
        what={sharing === null ? null : { kind: "verse", place: sharing }}
        onSay={say}
        onClose={(shared) => {
          setSharing(null);
          // "Not now", and what could not be sent, keep the selection.
          if (shared) clear();
        }}
      />
      <ShareSheet
        text={share.panel.text}
        whatsApp={share.panel.whatsApp}
        onClose={() => {
          share.panel.close();
          clear();
        }}
      />
    </>
  );
}

const referenceOf = ({ place }: SelectedPassage): string => passageReference(place.book, place.chapter, place.first, place.last);

type BarProps = {
  passage: SelectedPassage;
  share: ReturnType<typeof useVerseShare>;
  onFriends: () => void;
  // The action is done: the selection ends.
  onDone: () => void;
  onSay: SayToast;
  bottomInset: number;
};

function Bar({ passage, share, onFriends, onDone, onSay, bottomInset }: BarProps) {
  const colors = useColors();
  const { place, text, translation } = passage;
  const reference = referenceOf(passage);
  const navigation = useNavigation<RootStackScreenProps<"BibleChapter">["navigation"]>();
  const { width, fontScale } = useWindowDimensions();
  const mark = passageMark(useChapterMarks(place.book, place.chapter), place);
  const inFriends = useFriendStore(selectInFriends);
  const scholar = useAskScholar();
  const { refresh } = scholar;
  useEffect(() => refresh(), [refresh]);

  // A tap on the color every selected verse has takes it off.
  async function highlight(color: MarkColor) {
    if (await highlightVerses(place, mark.color === color ? null : color)) onDone();
    else onSay(words.failed, "note");
  }

  async function save() {
    if (!(await saveVerses(place, !mark.saved))) {
      onSay(words.failed, "note");
      return;
    }
    onSay(mark.saved ? words.removed : words.saved);
    onDone();
  }

  function askScholar() {
    onDone();
    scholar.ask(reference);
  }

  function write() {
    onDone();
    navigation.navigate("NewEntry", { mode: "write", origin: "today", title: reference, returnTo: "back" });
  }

  async function sharePassage() {
    const scene = bookIndex(place.book) % playerScenes.length;
    if (await share.share({ headline: words.pictureHeadline, text, reference, translation, scene })) onDone();
  }

  // One tap. A build whose React Native has no clipboard any more opens the iPhone's share menu, which has a Copy of its own.
  async function copyPassage() {
    const message = words.clipboard(quoteVerse(text), reference, translation);
    if (copyText(message)) onSay(words.copied);
    else await openSystemShare(message);
    onDone();
  }

  const actions: Action[] = [
    {
      key: "save",
      icon: mark.saved ? icons.saved : icons.save,
      label: mark.saved ? words.saved : words.save,
      spoken: mark.saved ? words.saved : words.save,
      onPress: () => void save(),
    },
    {
      key: "scholar",
      icon: icons.scholar,
      label: words.scholar,
      spoken: scholar.showPro ? copy.bible.a11y.askScholarPro : copy.bible.askScholar,
      pro: scholar.showPro,
      onPress: askScholar,
    },
    { key: "write", icon: penIcon, label: words.write, spoken: copy.bible.writeAbout, onPress: write },
    {
      key: "share",
      icon: icons.share,
      label: words.share,
      spoken: words.share,
      busy: share.preparing,
      onPress: () => void sharePassage(),
    },
    ...(inFriends
      ? [
          {
            key: "friends",
            icon: icons.friends,
            label: copy.friends.feed.cell,
            spoken: copy.friends.feed.share,
            onPress: onFriends,
          },
        ]
      : []),
    { key: "copy", icon: icons.copy, label: words.copy, spoken: words.copy, onPress: () => void copyPassage() },
  ];

  const side = width < layout.narrowBreakpoint ? layout.screenPaddingNarrow : layout.screenPadding;
  const inner = width - 2 * side;
  const perRow = actionsPerRow(actions.length, inner, fontScale);

  return (
    <View style={{ paddingBottom: Math.max(bottomInset, 12), paddingHorizontal: side, paddingTop: 12 }}>
      <View className="flex-row items-center justify-between gap-2">
        <Text accessibilityRole="header" className="shrink text-scripture-ref">
          {reference}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={words.a11y.clear}
          onPress={onDone}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <View className="-mr-3 size-11 items-center justify-center">
            <Icon name={icons.close} size={18} color={colors.mauve} />
          </View>
        </Pressable>
      </View>
      <View className="-ml-2 flex-row">
        {MARK_COLORS.map((color) => {
          const chosen = mark.color === color;
          return (
            <Pressable
              key={color}
              accessibilityRole="button"
              accessibilityLabel={words.a11y.color(words.colors[color], chosen)}
              accessibilityState={{ selected: chosen }}
              onPress={() => void highlight(color)}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <View className="size-11 items-center justify-center">
                <View className={`size-7 items-center justify-center rounded-full border border-mauve ${markClasses[color]}`}>
                  {chosen ? <Icon name={icons.check} size={14} color={lightColors.plumDeep} /> : null}
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View className="mt-2 flex-row flex-wrap" style={styles.rows}>
        {actions.map((action) => (
          <ActionCell key={action.key} action={action} width={inner / perRow} />
        ))}
      </View>
    </View>
  );
}

function ActionCell({ action, width }: { action: Action; width: number }) {
  const colors = useColors();
  const { icon, label, spoken, pro = false, busy = false, onPress } = action;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [{ width }, pressed && styles.pressed]}
    >
      <View className="items-center gap-1">
        <View className="size-11 items-center justify-center rounded-full bg-blush">
          {busy ? <ActivityIndicator size="small" color={colors.plum} /> : <Icon name={icon} size={20} color={colors.plum} />}
          {pro ? (
            <View className="absolute -right-2 -top-1 rounded-full bg-plum px-1.5">
              <Text allowFontScaling={false} className="font-dm-bold text-[10px] uppercase leading-[15px] tracking-[0.4px] text-white">
                {copy.bible.pro}
              </Text>
            </View>
          ) : null}
        </View>
        <Text numberOfLines={1} maxFontSizeMultiplier={LABEL_MAX_SCALE} className="text-label-md text-ink">
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Docked over the foot of the page.
  foot: { bottom: 0, left: 0, position: "absolute", right: 0 },
  // The sheets' corners, edge and shadow.
  bar: {
    borderTopLeftRadius: radii.sheet,
    borderTopRightRadius: radii.sheet,
    borderTopWidth: 1,
  },
  rows: { rowGap: 8 },
  pressed: { opacity: 0.6 },
});
