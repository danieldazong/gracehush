import { useRef } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";
import { MODAL_HANDOFF_FALLBACK_MS } from "@/constants/app";
import { shadows } from "@/constants/theme";
import { useColors } from "@/hooks/useColors";
import type { ListedPrayer } from "@/types";
import { getPrayerName } from "@/utils/format";
import type { PrayerMenuAction, PrayerMenuItem } from "@/utils/prayerMenu";

type PrayerMenuSheetProps<A extends string> = {
  visible: boolean;
  // Whose menu it is: its name heads the sheet. Null draws no caption.
  prayer?: ListedPrayer | null;
  // A caption of its own in place of a prayer's name (prompt 47: a group member's name). Null draws none.
  caption?: string | null;
  // The rows, in order (utils/prayerMenu.ts).
  items: PrayerMenuItem<A>[];
  // The choice, once the sheet has gone (iOS) or at once (Android).
  onPick: (action: A) => void;
  onClose: () => void;
};

// The ⋯ menu of a prayer (step 29b) or of Today's entry card (prompt 44): the app's own sheet on both platforms, not the
// iPhone's native action sheet: that one draws system blue and system red, which are not in the palette (DESIGN.md: sheets are
// blush, and the destructive colour is Crisis Red). Most choices open another Modal (a dialog, the Mark Answered sheet), and iOS
// cannot present one while another is still on its way out, so there the choice goes on from the sheet's onDismiss (or from a
// timer, if iOS never reports it). Android overlaps its dialogs fine and goes on at once. Since prompt 47 it is also a group's
// post, member and group menu, with a caption of its own. Since 2026-12-31 (the lead) its rows stand at the card's left edge, as
// Profile's do; until then each stood in the middle of the card.
export function PrayerMenuSheet<A extends string = PrayerMenuAction>({
  visible,
  prayer = null,
  caption = null,
  items,
  onPick,
  onClose,
}: PrayerMenuSheetProps<A>) {
  const colors = useColors();
  const heading = prayer !== null ? getPrayerName(prayer) : caption;
  // What was chosen, waiting for the sheet to finish closing.
  const afterClose = useRef<(() => void) | null>(null);

  function runAfterClose() {
    const run = afterClose.current;
    afterClose.current = null;
    run?.();
  }

  function pick(action: A) {
    onClose();
    afterClose.current = () => onPick(action);
    if (Platform.OS === "ios") setTimeout(runAfterClose, MODAL_HANDOFF_FALLBACK_MS);
    else runAfterClose();
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} onDismiss={runAfterClose} closeButton>
      {heading !== null ? (
        <Text numberOfLines={2} className="mb-3 text-center text-body-sm text-mauve">
          {heading}
        </Text>
      ) : null}
      {/* The rows sit in one white card with a hairline between them, like Profile's groups (DESIGN.md: cards are white with a
          petal outline and rows are at least 56 high). The shadow and the clipping are on different views: with both on
          one view, iOS clips the shadow. */}
      <View className="rounded-card border border-petal bg-card" style={shadows.card}>
        <View className="overflow-hidden rounded-card">
          {items.map((item, index) => (
            <View key={item.action}>
              {index > 0 ? <View className="divider mx-4" /> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={item.label}
                onPress={() => pick(item.action)}
                style={({ pressed }) => pressed && styles.pressed}
              >
                {/* The icon sits in a soft circle as on Profile's rows: linen for a normal row, a Crisis Red tint for the
                    delete. A long label wraps. */}
                <View className="list-row gap-4 px-4">
                  <View
                    className={
                      item.destructive
                        ? "size-9 items-center justify-center rounded-full bg-crisis/12"
                        : "size-9 items-center justify-center rounded-full bg-linen-deep"
                    }
                  >
                    <Icon name={item.icon} size={18} color={item.destructive ? colors.crisis : colors.plum} />
                  </View>
                  <Text className={item.destructive ? "flex-1 text-body text-crisis" : "flex-1 text-body text-ink"}>
                    {item.label}
                  </Text>
                </View>
              </Pressable>
            </View>
          ))}
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
});
