import type { SymbolViewProps } from "expo-symbols";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { EmotionBadge } from "@/components/EmotionBadge";
import { Icon } from "@/components/Icon";
import { copy } from "@/constants/copy";
import { shadows } from "@/constants/theme";
import { isAudioPending } from "@/data/selectors";
import { useColors } from "@/hooks/useColors";
import type { HomeEntry, JournalEntry } from "@/types";
import {
  formatDuration,
  formatDurationSpoken,
  formatEntryTimestamp,
  formatResetDay,
} from "@/utils/format";

const icons = {
  play: { android: "play_arrow", ios: "play.fill" },
  hourglass: { android: "hourglass_top", ios: "hourglass" },
  refresh: { android: "refresh", ios: "arrow.clockwise" },
} satisfies Record<string, SymbolViewProps["name"]>;

// Every status has its own card. A heavy moment is a reflection like any other since 2026-11-08 and gets the same card. One
// saved before then has no devotional, so its card is the person's words only ("words"). A finished reflection whose spoken
// devotional is still being made behind the server's answer (2026-11-09) is "audioPending" until the audio lands.
type CardKind = "ready" | "audioPending" | "textOnly" | "words" | "processing" | "uploading" | "pending" | "failed";

function getKind(entry: JournalEntry, nowMs: number): CardKind {
  switch (entry.status) {
    case "ready":
      if (entry.devotional === null) return "words";
      if (entry.devotional.audioPath) return "ready";
      return isAudioPending(entry, nowMs) ? "audioPending" : "textOnly";
    case "processing":
    case "uploading":
    case "pending":
    case "failed":
      return entry.status;
    case "prayer":
      // A saved prayer (prompt 42) is never listed on Today; were one shown, it would be the person's words only.
      return "words";
  }
}

// The status line of a reflection that is saved on this phone and not prepared yet (entry.pending). The card shows it
// and a screen reader speaks it, so it is one string. A reflection being sent says only that it is being prepared: its
// progress is shown once, on New Entry's overlay, and never as a bar or a narration here (2026-11-10, the owner's request).
function getPendingLine(entry: HomeEntry, online: boolean | null, heldForPermission: boolean): string | null {
  const { pending } = entry;
  if (!pending) return null;
  // Nothing is being sent, whatever the network says.
  if (pending.status === "queued" && heldForPermission) return copy.journal.card.pendingPermission;
  const resetDay = pending.resetsAt === null ? null : formatResetDay(pending.resetsAt);
  return copy.journal.card.pendingLine(pending.status, online, resetDay);
}

// One summary for a screen reader, built from the parts the card shows. The transcript is not part of it.
function getLabel(entry: HomeEntry, kind: CardKind, timestamp: string, pendingLine: string | null): string {
  const { a11y } = copy.journal.card;
  const parts = [a11y.from(timestamp)];
  if (pendingLine !== null) {
    parts.push(pendingLine);
    return `${parts.join(". ")}.`;
  }
  switch (kind) {
    case "ready":
    case "audioPending":
    case "textOnly": {
      if (entry.dominantEmotion) parts.push(a11y.emotion(entry.dominantEmotion.toLowerCase()));
      if (entry.scripture) parts.push(entry.scripture.reference);
      const durationMs = entry.devotional?.durationMs;
      if (kind === "textOnly") {
        parts.push(copy.journal.card.textOnly);
      } else if (kind === "audioPending") {
        parts.push(a11y.audioPending);
      } else {
        parts.push(
          durationMs ? a11y.devotional(formatDurationSpoken(durationMs)) : a11y.devotionalAudio,
        );
      }
      break;
    }
    case "processing":
      parts.push(a11y.preparing);
      break;
    case "uploading":
      parts.push(a11y.saving);
      break;
    case "pending":
      parts.push(copy.journal.card.waiting);
      break;
    case "failed":
      parts.push(a11y.failed);
      break;
    case "words":
      break;
  }
  return `${parts.join(". ")}.`;
}

// The two lines of the card's body. An audio entry has no transcript until the server has processed
// it. A reflection that is only on this phone never shows its words (the screen can be seen by someone
// else), so a written one says only that it is one.
function Excerpt({ entry }: { entry: HomeEntry }) {
  const transcript = entry.transcript?.trim();
  if (!transcript) {
    return (
      <Text className="text-body text-mauve" numberOfLines={2}>
        {entry.inputType === "text"
          ? copy.journal.card.writtenReflection
          : copy.journal.card.voiceReflection}
      </Text>
    );
  }
  return (
    <Text className="text-body text-ink" numberOfLines={2}>
      {copy.journal.card.quote(transcript)}
    </Text>
  );
}

// durationMs is nullable (audio can exist without a measured length), so then it shows the icon alone.
// With onPlay it is a button of its own: it opens the reflection and starts the devotional (the rest of the card only
// opens it). For a screen reader the card stays the one element and "Play devotional" is an action on it (see
// JournalCard), so the pill is not a second stop.
function DurationPill({
  durationMs,
  onPlay,
}: {
  durationMs: number | null | undefined;
  onPlay?: () => void;
}) {
  const pill = (
    <View className="min-h-[26px] flex-row items-center gap-1.5 rounded-full bg-plum-deep px-3 py-1">
      <Icon name={icons.play} size={14} color="white" />
      {durationMs ? (
        <Text
          className="font-dm-semibold text-[12px] leading-[18px] text-white"
          style={styles.tabular}
        >
          {formatDuration(durationMs)}
        </Text>
      ) : null}
    </View>
  );
  if (onPlay === undefined) return pill;
  return (
    <Pressable
      accessible={false}
      // The pill is 26 tall, so 9 above and below makes a 44 touch area.
      hitSlop={{ top: 9, bottom: 9, left: 8, right: 8 }}
      onPress={onPlay}
      style={({ pressed }) => pressed && styles.pressedSoft}
    >
      {pill}
    </Pressable>
  );
}

// A small outlined button on a card: "Review", "See plans".
function PillButton({
  label,
  accessibilityLabel,
  icon,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  icon?: SymbolViewProps["name"];
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      // The pill is about 28 tall, so 8 above and below makes a 44 touch area.
      hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressedSoft}
    >
      <View className="shrink-0 flex-row items-center gap-1 rounded-full border border-petal bg-card px-3 py-1">
        {icon ? <Icon name={icon} size={14} color={colors.ink} /> : null}
        <Text className="text-label-md text-ink">{label}</Text>
      </View>
    </Pressable>
  );
}

type PendingFooterProps = {
  entry: HomeEntry;
  line: string;
  online: boolean | null;
  heldForPermission: boolean;
  onReview?: (entry: HomeEntry) => void;
  onUnlock?: (entry: HomeEntry) => void;
};

// The footer of a reflection that is saved on this phone and not prepared yet.
function PendingFooter({ entry, line, online, heldForPermission, onReview, onUnlock }: PendingFooterProps) {
  const colors = useColors();
  const { card } = copy.journal;
  const status = entry.pending?.status;
  if (status === "needs_action") {
    return (
      <View className="flex-row items-center gap-3 pt-0.5">
        <Text className="flex-1 text-body-sm text-rosewood">{line}</Text>
        {onReview ? (
          <PillButton
            label={card.review}
            accessibilityLabel={card.reviewLabel}
            onPress={() => onReview(entry)}
          />
        ) : null}
      </View>
    );
  }
  if (status === "limit_reached") {
    return (
      <View className="flex-row items-center gap-3 pt-0.5">
        <Text className="flex-1 text-body-sm text-mauve">{line}</Text>
        {onUnlock ? (
          <PillButton
            label={card.seePlans}
            accessibilityLabel={card.seePlansLabel}
            onPress={() => onUnlock(entry)}
          />
        ) : null}
      </View>
    );
  }
  // Being sent now, or about to be: a spinner. Waiting for the phone to connect, a sign-in or the person's permission: the
  // hourglass.
  if (status === "sending" || (status === "queued" && online !== false && !heldForPermission)) {
    return (
      <View className="flex-row items-center gap-2 pt-0.5">
        <ActivityIndicator size="small" color={colors.plum} />
        <Text className="flex-1 text-body-sm text-mauve">{line}</Text>
      </View>
    );
  }
  return (
    <View className="flex-row items-center gap-2 pt-0.5">
      <Icon name={icons.hourglass} size={14} color={colors.mauve} />
      <Text className="flex-1 text-body-sm text-mauve">{line}</Text>
    </View>
  );
}

function CardFooter({
  entry,
  kind,
  pendingLine,
  online,
  heldForPermission,
  onReview,
  onUnlock,
  onPlay,
}: {
  entry: HomeEntry;
  kind: CardKind;
  pendingLine: string | null;
  online: boolean | null;
  heldForPermission: boolean;
  onReview?: (entry: HomeEntry) => void;
  onUnlock?: (entry: HomeEntry) => void;
  onPlay?: (entry: HomeEntry) => void;
}) {
  const colors = useColors();
  const { card } = copy.journal;
  if (pendingLine !== null) {
    return (
      <PendingFooter
        entry={entry}
        line={pendingLine}
        online={online}
        heldForPermission={heldForPermission}
        onReview={onReview}
        onUnlock={onUnlock}
      />
    );
  }
  switch (kind) {
    case "ready":
    case "audioPending":
    case "textOnly":
      return (
        <View className="flex-row items-center justify-end pt-0.5">
          {entry.scripture ? (
            <Text
              className="mr-3 flex-1 font-fraunces-italic text-[15px] leading-[20px] text-rosewood"
              numberOfLines={1}
            >
              {entry.scripture.reference}
            </Text>
          ) : null}
          {kind === "ready" ? (
            <DurationPill
              durationMs={entry.devotional?.durationMs}
              onPlay={onPlay === undefined ? undefined : () => onPlay(entry)}
            />
          ) : kind === "audioPending" ? (
            // The spoken devotional is on its way (2026-11-09): the chip stands where the play pill will be.
            <View className="chip gap-1.5">
              <ActivityIndicator size="small" color={colors.mauve} style={styles.chipSpinner} />
              <Text className="chip__label">{card.audioPending}</Text>
            </View>
          ) : (
            <View className="chip">
              <Text className="chip__label">{card.textOnly}</Text>
            </View>
          )}
        </View>
      );
    case "processing":
    case "uploading":
      return (
        <View className="flex-row items-center gap-2 pt-0.5">
          <ActivityIndicator size="small" color={colors.plum} />
          <Text className="flex-1 text-body-sm text-mauve">
            {kind === "processing" ? card.preparing : card.saving}
          </Text>
        </View>
      );
    case "pending":
      return (
        <View className="flex-row pt-0.5">
          <View className="chip gap-1.5">
            <Icon name={icons.hourglass} size={12} color={colors.mauve} />
            <Text className="chip__label">{card.waiting}</Text>
          </View>
        </View>
      );
    case "failed":
      // An entry the server marked failed, which has no copy of its words on this phone to send again. Only the mock data
      // lists one: the real Journal does not list failed entries (step 25), and a refused or retrying reflection that is
      // still on this phone has `pending`, with the Review button in PendingFooter.
      return (
        <View className="flex-row items-center gap-3 pt-0.5">
          <Text className="flex-1 text-body-sm text-rosewood">{card.failed}</Text>
          <Pressable
            disabled
            accessibilityRole="button"
            accessibilityLabel={card.tryAgain}
            accessibilityState={{ disabled: true }}
            style={styles.disabled}
          >
            <View className="shrink-0 flex-row items-center gap-1 rounded-full border border-petal bg-card px-3 py-1">
              <Icon name={icons.refresh} size={14} color={colors.ink} />
              <Text className="text-label-md text-ink">{card.tryAgain}</Text>
            </View>
          </Pressable>
        </View>
      );
    case "words":
      // A heavy moment saved before 2026-11-08: the person's words, and nothing under them.
      return null;
  }
}

type JournalCardProps = {
  entry: HomeEntry;
  now: Date;
  // false when the phone has no connection, null before NetInfo has answered.
  online: boolean | null;
  // The account has not allowed Google's AI, so a reflection waiting on this phone is not being sent.
  heldForPermission?: boolean;
  onOpen: (entryId: string) => void;
  // A refused reflection on this phone: "Review" opens what can be done with it.
  onReview?: (entry: HomeEntry) => void;
  // A reflection the free limit is holding back: "See plans" opens the Paywall.
  onUnlock?: (entry: HomeEntry) => void;
  // The play pill of a finished devotional (step 26): open the reflection and start playing.
  onPlay?: (entry: HomeEntry) => void;
};

export function JournalCard({
  entry,
  now,
  online,
  heldForPermission = false,
  onOpen,
  onReview,
  onUnlock,
  onPlay,
}: JournalCardProps) {
  const kind = getKind(entry, now.getTime());
  const timestamp = formatEntryTimestamp(entry.createdAt, now);
  const pendingLine = getPendingLine(entry, online, heldForPermission);
  const label = getLabel(entry, kind, timestamp, pendingLine);
  const isFinished = kind === "ready" || kind === "audioPending" || kind === "textOnly" || kind === "words";
  // A card with a button of its own is not one grouped element: a button inside it must be reachable on its own.
  const hasButton =
    entry.pending?.status === "needs_action" || entry.pending?.status === "limit_reached";
  // Only a devotional that has audio can be played from its card.
  const play = kind === "ready" ? onPlay : undefined;

  const card = (
    <View className="card gap-2.5" style={shadows.card}>
      <View className="flex-row items-center justify-between gap-3">
        <Text className="flex-1 text-body-sm text-mauve" numberOfLines={1}>
          {timestamp}
        </Text>
        {isFinished && entry.dominantEmotion ? (
          <EmotionBadge emotion={entry.dominantEmotion} />
        ) : null}
      </View>
      <Excerpt entry={entry} />
      <CardFooter
        entry={entry}
        kind={kind}
        pendingLine={pendingLine}
        online={online}
        heldForPermission={heldForPermission}
        onReview={onReview}
        onUnlock={onUnlock}
        onPlay={play}
      />
    </View>
  );

  // Only a finished entry opens Reflection. The others are one labelled element and not a button. The
  // Pressable carries only the style function: classes go on the inner View.
  if (!isFinished) {
    return (
      <View accessible={!hasButton} accessibilityLabel={hasButton ? undefined : label}>
        {card}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityActions={play ? [{ name: "play", label: copy.journal.card.playAction }] : undefined}
      onAccessibilityAction={
        play
          ? (event) => {
              if (event.nativeEvent.actionName === "play") play(entry);
            }
          : undefined
      }
      onPress={() => onOpen(entry.id)}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {card}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { transform: [{ scale: 0.98 }] },
  pressedSoft: { opacity: 0.6 },
  disabled: { opacity: 0.5 },
  tabular: { fontVariant: ["tabular-nums"] },
  // A small spinner inside a chip: drawn at 14 of its 20 points, so the chip keeps the height of its text-only twin.
  chipSpinner: { width: 14, height: 14, transform: [{ scale: 0.7 }] },
});
