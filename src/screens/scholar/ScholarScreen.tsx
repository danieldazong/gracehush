import { useIsFocused, useNavigation, useScrollToTop } from "@react-navigation/native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import type { SymbolViewProps } from "expo-symbols";
import { useEffect, useRef } from "react";
import { ScrollView, StyleSheet, Text, useWindowDimensions, View, type ScrollViewInstance } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { ScreenHeader } from "@/components/ScreenHeader";
import { AskBar } from "@/components/scholar/AskBar";
import { ScholarHero } from "@/components/scholar/ScholarHero";
import { ScholarTools } from "@/components/scholar/ScholarTools";
import { STARTER_CARD_WIDTH, StarterCard } from "@/components/scholar/StarterCard";
import { copy } from "@/constants/copy";
import { images } from "@/constants/images";
import { layout } from "@/constants/theme";
import { useColors, useDark, useGradients } from "@/hooks/useColors";
import { useEntitlement } from "@/hooks/useEntitlement";
import { useFreeConversation } from "@/hooks/useFreeConversation";
import { useTabBarClearance } from "@/hooks/useTabScreenBottomPadding";
import type { MainTabScreenProps, RootStackParamList } from "@/navigation/types";
import { voiceSupported } from "@/services/voiceSupport";
import { selectIsOnline, useOfflineStore } from "@/store/offlineStore";

type Starter = NonNullable<RootStackParamList["Conversation"]["starter"]>;

const offlineIcon = { android: "cloud_off", ios: "icloud.slash" } satisfies SymbolViewProps["name"];

// The starters' own drawn icons (images.ts), not stock symbols: an open book, a worried person and a sunrise. Their colours are
// drawn in, so the dark theme has its own drawings, with lighter lines.
const starterIcons: Record<Starter, number> = {
  verse: images.iconOpenBook,
  anxious: images.iconAnxious,
  pray: images.iconSunrise,
};
const starterIconsDark: Record<Starter, number> = {
  verse: images.iconOpenBookDark,
  anxious: images.iconAnxiousDark,
  pray: images.iconSunriseDark,
};

const STARTERS: Starter[] = ["verse", "anxious", "pray"];
const STARTER_GAP = 12;

// The Scholar tab (step 38; the hero and the swipeable starters 2026-11-16): a plum hero card, the three starters as cards and the ask
// bar pinned above the tab bar. Since 2027-01-01 (the lead) the conversations are behind the header's History button, and a microphone
// beside it starts the live talk, as the hero's button does (a free account goes to the Paywall, as with the Talk button). The ask bar
// is the one way to type a question.
export function ScholarScreen() {
  const colors = useColors();
  const gradients = useGradients();
  const dark = useDark();
  const navigation = useNavigation<MainTabScreenProps<"Scholar">["navigation"]>();
  const online = useOfflineStore(selectIsOnline);
  const { tier, known } = useEntitlement();
  const notPro = known && tier !== "pro";
  const freeConversation = useFreeConversation(notPro);
  // Scholar is part of Pro (2026-11-18), with one free conversation for every account (2026-11-20): while it is not claimed yet,
  // the talk opens it with no "Pro" mark; once it is, a free account and a trial see "Pro" on the hero's button. Only a plan
  // RevenueCat has reported counts, and only a free conversation that has been read as claimed; until both have answered, a tap
  // goes to the talk's own order, which the server enforces either way.
  const unclaimed = notPro && freeConversation === null;
  const free = known && tier === "free" && freeConversation != null;
  const showPro = notPro && !unclaimed;
  const barClearance = useTabBarClearance();
  // The ask bar is as wide as the cards and the tab bar: 20 from each edge, 16 on a narrow screen.
  const { width } = useWindowDimensions();
  const side = width < layout.narrowBreakpoint ? layout.screenPaddingNarrow : layout.screenPadding;
  const scrollRef = useRef<ScrollViewInstance>(null);
  useScrollToTop(scrollRef);

  // One conversation opens at a time: a second tap before the screen is covered does nothing (as the input dock).
  const isFocused = useIsFocused();
  const opening = useRef(false);
  useEffect(() => {
    if (isFocused) opening.current = false;
  }, [isFocused]);

  function open(params: RootStackParamList["Conversation"]) {
    if (opening.current) return;
    opening.current = true;
    navigation.navigate("Conversation", params);
  }

  function openHistory() {
    if (opening.current) return;
    opening.current = true;
    navigation.navigate("ScholarHistory");
  }

  // The hero's button and the header's microphone: a free account that has had its free conversation sees the plans at once (no empty
  // conversation to leave behind), and anyone else opens a new conversation that starts the talk's own order (the voice permission, the
  // microphone, the Talk screen; a trial is told there the day its plan begins once its free conversation is had).
  function talk() {
    if (!free) {
      open({ compose: "talk" });
      return;
    }
    if (opening.current) return;
    opening.current = true;
    navigation.navigate("Paywall", { source: "scholar", reason: "talk" });
  }

  const onTalk = voiceSupported() ? talk : null;
  // The page dissolves into the linen from here down, so the ask bar and the tab bar never sit over a line of words.
  const fadeHeight = barClearance + layout.dockOffset + layout.askBarHeight + 28;

  return (
    <SafeAreaView edges={["top"]} style={[styles.screen, { backgroundColor: colors.linen }]}>
      <ScreenHeader
        title={copy.tabs.scholar}
        tools={<ScholarTools onHistory={openHistory} onTalk={onTalk} showPro={showPro} />}
      />
      <ScrollView
        ref={scrollRef}
        scrollIndicatorInsets={{ bottom: barClearance + layout.askBarClearance }}
        contentContainerStyle={{ paddingBottom: barClearance + layout.askBarClearance }}
      >
        <View className="screen__content gap-3 pt-5">
          <ScholarHero onTalk={onTalk} showPro={showPro} />
          {/* The badge sits in a box as tall as one line of the text (19), so it is centred on the first line, also when the
              line wraps at large text. */}
          <View className="flex-row items-start gap-2 px-1">
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              className="h-[19px] justify-center"
            >
              <Image source={dark ? images.iconCheckBadgeDark : images.iconCheckBadge} contentFit="contain" style={styles.proofBadge} />
            </View>
            <Text className="flex-1 text-body-sm text-mauve">{copy.scholar.hero.proof}</Text>
          </View>
          {online === false ? (
            <View
              accessibilityLiveRegion="polite"
              className="flex-row items-center gap-2 rounded-card border border-petal bg-blush px-3 py-2.5"
            >
              <Icon name={offlineIcon} size={18} color={colors.rosewood} />
              <Text className="flex-1 text-body-sm text-ink">{copy.scholar.notices.offline}</Text>
            </View>
          ) : null}
        </View>

        <View className="mt-8 gap-3">
          <View className="screen__content">
            {/* The Journal's own section style (Fraunces Medium 20), so the tabs read as one app. */}
            <Text accessibilityRole="header" className="text-section tracking-[-0.5px] text-ink">
              {copy.scholar.groups.starters}
            </Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            snapToInterval={STARTER_CARD_WIDTH + STARTER_GAP}
            snapToAlignment="start"
            contentContainerStyle={{ paddingHorizontal: side, gap: STARTER_GAP }}
          >
            {STARTERS.map((starter) => (
              <StarterCard
                key={starter}
                icon={(dark ? starterIconsDark : starterIcons)[starter]}
                title={copy.scholar.starters[starter]}
                onPress={() => open({ starter })}
              />
            ))}
          </ScrollView>
        </View>

        <View className="screen__content mt-8">
          <Text className="px-4 text-center text-body-sm text-mauve">{copy.scholar.aiLine}</Text>
        </View>
      </ScrollView>
      <LinearGradient
        pointerEvents="none"
        colors={gradients.askFade.colors}
        locations={gradients.askFade.locations}
        style={[styles.fade, { height: fadeHeight }]}
      />
      <AskBar
        onAsk={() => open({ compose: "type" })}
        onSpeak={() => open({ compose: "speak" })}
        style={[styles.askBar, { left: side, right: side, bottom: barClearance + layout.dockOffset }]}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  askBar: { position: "absolute" },
  fade: { position: "absolute", left: 0, right: 0, bottom: 0 },
  proofBadge: { width: 16, height: 16 },
});
