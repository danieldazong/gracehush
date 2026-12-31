import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SheetFrame } from "@/components/BottomSheet";
import { PrimaryButton } from "@/components/PrimaryButton";
import { copy } from "@/constants/copy";

type InvitationCardProps = {
  // What the invitation is to ("Add a friend", "Join a group").
  title: string;
  onClose: () => void;
  // The invitation's own button, with what stands over it. With none there is nothing to take, and the way out says "Close".
  footer?: ReactNode;
  // What the card opens over itself and is drawn inside the screen (the AI permission).
  over?: ReactNode;
  children: ReactNode;
};

// An invitation that a link opened (2026-12-30, the owner's request): a card that comes up over the screen the person was on, in the
// look of every sheet (SheetFrame), with whose invitation it is, its one button and a quiet way out. It is a screen of its own, which the
// navigator presents over the app with the screen under it still showing (RootNavigator's invitationOptions), and not a Modal: what the
// card opens in turn (the AI permission, the private sheet, the group it joins) then never meets iOS's one Modal at a time. The veil,
// the quiet button, Android's back key and VoiceOver's two-finger scrub close it.
export function InvitationCard({ title, onClose, footer = null, over, children }: InvitationCardProps) {
  const { top, bottom } = useSafeAreaInsets();
  return (
    // accessibilityViewIsModal keeps VoiceOver on the card and off the screen under it.
    <View style={styles.screen} accessibilityViewIsModal onAccessibilityEscape={onClose}>
      <SheetFrame
        top={top}
        bottom={bottom}
        onClose={onClose}
        footer={
          <View className="gap-3 pt-4">
            {footer}
            <PrimaryButton
              label={footer === null ? copy.common.close : copy.common.notNow}
              tone="ghost"
              onPress={onClose}
            />
          </View>
        }
      >
        <View className="gap-5">
          <Text accessibilityRole="header" className="text-center text-label-md text-mauve">
            {title}
          </Text>
          {children}
        </View>
      </SheetFrame>
      {over}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});
