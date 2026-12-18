import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";

import { GracehushTabBar } from "@/components/GracehushTabBar";
import { colors } from "@/constants/theme";
import { JournalFeedScreen } from "@/screens/journal/JournalFeedScreen";
import { BibleScreen } from "@/screens/bible/BibleScreen";
import { PrayersScreen } from "@/screens/prayers/PrayersScreen";
import { ScholarScreen } from "@/screens/scholar/ScholarScreen";

import type { MainTabParamList } from "./types";

const Tab = createBottomTabNavigator<MainTabParamList>();

export function MainTabs() {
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
      {/* The order of the tabs is the owner's (2026-12-17): Today, Bible, Scholar, Prayers. */}
      <Tab.Screen name="Journal" component={JournalFeedScreen} />
      <Tab.Screen name="Bible" component={BibleScreen} />
      <Tab.Screen name="Scholar" component={ScholarScreen} />
      <Tab.Screen name="Prayers" component={PrayersScreen} />
    </Tab.Navigator>
  );
}
