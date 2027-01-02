import { useNavigation } from "@react-navigation/native";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { UserAvatar } from "@/components/UserAvatar";
import { Wordmark } from "@/components/Wordmark";
import { copy } from "@/constants/copy";
import { usePlanTier } from "@/hooks/usePlanTier";
import type { MainTabScreenProps } from "@/navigation/types";

type ScreenHeaderProps = {
  title: string;
  // The tab's own buttons, before the picture (Scholar's History and live talk, 2027-01-01).
  tools?: ReactNode;
};

// The top safe-area inset is not applied here: each tab screen wraps the header in a top-edge
// SafeAreaView, with the header above its ScrollView. The picture opens Profile on every tab but the
// Bible, whose header is the chapter's own (2026-12-28): since prompt 43 a screen pushed on the root stack, with a back button.
export function ScreenHeader({ title, tools }: ScreenHeaderProps) {
  const navigation = useNavigation<MainTabScreenProps<"Journal">["navigation"]>();
  // The tag on the picture is drawn, so the button says the plan too (2026-11-19).
  const tier = usePlanTier();

  return (
    <View className="border-b border-petal bg-linen">
      <View className="screen__content h-16 flex-row items-center justify-between gap-3">
        {/* The lockup the Welcome step and Sign In also draw (2026-11-01); here it is the screen's header. */}
        <View className="shrink">
          <Wordmark accessibilityRole="header" accessibilityLabel={copy.header.a11y(title)} />
        </View>
        <View className="flex-row items-center gap-2">
          {tools}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              tier === null ? copy.header.openProfile : copy.header.openProfileWithPlan(copy.planTag.a11y[tier])
            }
            hitSlop={6}
            onPress={() => navigation.navigate("Profile")}
            style={({ pressed }) => pressed && styles.pressed}
          >
            {/* The same picture as Profile's account header, so the person sees themselves on every tab. */}
            <UserAvatar size={32} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
});
