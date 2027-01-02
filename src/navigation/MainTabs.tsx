import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";

import { GracehushTabBar } from "@/components/GracehushTabBar";
import { useColors } from "@/hooks/useColors";
import { JournalFeedScreen } from "@/screens/journal/JournalFeedScreen";
import { BibleScreen } from "@/screens/bible/BibleScreen";
import { PlansScreen } from "@/screens/plans/PlansScreen";
import { PrayersScreen } from "@/screens/prayers/PrayersScreen";
import { ScholarScreen } from "@/screens/scholar/ScholarScreen";

import type { MainTabParamList } from "./types";

const Tab = createBottomTabNavigator<MainTabParamList>();

export function MainTabs() {
  const colors = useColors();
  return (
    <Tab.Navigator
      initialRouteName="Journal"
      tabBar={(props) => <GracehushTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        lazy: true,
        sceneStyle: { backgroundColor: colors.linen },
      }}
    >
      {/* The order is the owner's (2026-12-17), with Plans beside the Bible since 2026-12-28: five, as many as a phone's bar takes. */}
      <Tab.Screen name="Journal" component={JournalFeedScreen} />
      <Tab.Screen name="Bible" component={BibleScreen} />
      <Tab.Screen name="Plans" component={PlansScreen} />
      <Tab.Screen name="Scholar" component={ScholarScreen} />
      <Tab.Screen name="Prayers" component={PrayersScreen} />
    </Tab.Navigator>
  );
}
