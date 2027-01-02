import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { FadeIn } from "@/components/FadeIn";
import { HelpLine } from "@/components/HelpLine";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Skeleton } from "@/components/Skeleton";
import { copy } from "@/constants/copy";
import { useColors } from "@/hooks/useColors";
import type { HelpKind } from "@/types";

const { states, footer } = copy.reflection;

// A calm message in the middle of the screen. A ScrollView, so it still scrolls at large text sizes.
function CenteredScroll({ children }: { children: ReactNode }) {
  return (
    <ScrollView contentContainerStyle={styles.centered}>
      <View className="screen__content">{children}</View>
    </ScrollView>
  );
}

type MessageViewProps = {
  title: string;
  body?: string;
  busy?: boolean;
  // A heavy moment's help line (2026-12-27), above the buttons: it never waits for the reflection.
  help?: HelpKind | null;
  // The buttons.
  children: ReactNode;
};

// "Still preparing", "failed", "not found" and "error" differ only in their strings and buttons.
export function MessageView({ title, body, busy = false, help = null, children }: MessageViewProps) {
  const colors = useColors();
  return (
    <CenteredScroll>
      <View className="items-center gap-3">
        {busy ? <ActivityIndicator size="small" color={colors.plum} /> : null}
        <Text accessibilityRole="header" className="text-center text-headline text-plum-deep">
          {title}
        </Text>
        {body ? <Text className="text-center text-body text-mauve">{body}</Text> : null}
        {help ? (
          <FadeIn duration={240}>
            <View className="pt-3">
              <HelpLine kind={help} />
            </View>
          </FadeIn>
        ) : null}
        <View className="mt-3 w-full max-w-[320px] gap-2">{children}</View>
      </View>
    </CenteredScroll>
  );
}

// The skeleton of the ready view: headline and subline, the player card, the scripture card and the carousel.
export function ReflectionLoading() {
  return (
    <View
      accessible
      accessibilityLabel={states.loading}
      accessibilityState={{ busy: true }}
      className="screen__content pt-4"
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="gap-4"
      >
        <View className="gap-2 pt-1">
          <Skeleton width="90%" height={30} radius={8} />
          <Skeleton width="65%" height={30} radius={8} />
          <Skeleton width="55%" height={14} radius={8} />
        </View>
        <Skeleton height={126} />
        <Skeleton height={200} />
        <Skeleton height={280} />
      </View>
    </View>
  );
}

type WaitingViewProps = {
  // The help line of a heavy moment (useReflection), or null.
  help: HelpKind | null;
  onReturn: () => void;
};

// Pending, uploading and processing entries. Reflection reads an entry that a server is preparing again every few seconds
// while it is in front (useReflection, step 25), and follows the sync engine for a reflection this phone handed to it
// (2026-11-10), so this view turns into the reflection by itself.
export function ReflectionPreparing({ help, onReturn }: WaitingViewProps) {
  return (
    <MessageView title={states.preparing.title} body={states.preparing.body} help={help} busy>
      <PrimaryButton label={footer.returnToJournal} onPress={onReturn} />
    </MessageView>
  );
}

// A reflection this phone handed to this screen that the server refused for a reason only the person can fix (2026-11-10):
// the reason, and the way back to Journal, where its card offers Review (edit and resend, or delete).
export function ReflectionRefused({ reason, help, onReturn }: WaitingViewProps & { reason: string }) {
  return (
    <MessageView title={states.refused.title} body={`${reason} ${states.refused.body}`} help={help}>
      <PrimaryButton label={footer.returnToJournal} onPress={onReturn} />
    </MessageView>
  );
}

// A failed entry, and a finished one without a devotional (which real data cannot produce).
export function ReflectionFailed({ help, onReturn }: WaitingViewProps) {
  return (
    <MessageView title={states.failed.title} body={states.failed.body} help={help}>
      <PrimaryButton label={footer.returnToJournal} onPress={onReturn} />
    </MessageView>
  );
}

// A reflection asked of a saved prayer ("Reflect on this", prompt 42) that could not be made: the server put the prayer back as it
// was, and it is on Prayers.
export function ReflectionPrayerKept({ onReturn }: { onReturn: () => void }) {
  return (
    <MessageView title={states.prayerKept.title} body={states.prayerKept.body}>
      <PrimaryButton label={states.prayerKept.back} onPress={onReturn} />
    </MessageView>
  );
}

export function ReflectionNotFound({ onReturn }: { onReturn: () => void }) {
  return (
    <MessageView title={states.notFound}>
      <PrimaryButton label={footer.returnToJournal} onPress={onReturn} />
    </MessageView>
  );
}

type ReflectionErrorProps = {
  onRetry: () => void;
  onReturn: () => void;
};

export function ReflectionError({ onRetry, onReturn }: ReflectionErrorProps) {
  return (
    <MessageView title={states.error.message}>
      <PrimaryButton label={states.error.retry} onPress={onRetry} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={footer.returnToJournal}
        className="min-h-11 items-center justify-center"
        onPress={onReturn}
      >
        <Text className="btn-text__label">{footer.returnToJournal}</Text>
      </Pressable>
    </MessageView>
  );
}

const styles = StyleSheet.create({
  centered: { flexGrow: 1, justifyContent: "center", paddingVertical: 24 },
});
