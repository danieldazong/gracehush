import { useAuth } from "@clerk/expo";
import {
  createNativeStackNavigator,
  type NativeStackNavigationOptions,
} from "@react-navigation/native-stack";
import { useEffect, type ReactElement } from "react";
import { Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { useColors } from "@/hooks/useColors";
import { SignInScreen } from "@/screens/auth/SignInScreen";
import { BibleChapterScreen } from "@/screens/bible/BibleChapterScreen";
import { BibleMarksScreen } from "@/screens/bible/BibleMarksScreen";
import { BibleSearchScreen } from "@/screens/bible/BibleSearchScreen";
import { GuidedPrayerScreen } from "@/screens/bible/GuidedPrayerScreen";
import { AskPrayerScreen } from "@/screens/friends/AskPrayerScreen";
import { FriendInboxScreen } from "@/screens/friends/FriendInboxScreen";
import { FriendInviteScreen } from "@/screens/friends/FriendInviteScreen";
import { FriendSetupScreen } from "@/screens/friends/FriendSetupScreen";
import { GroupMembersScreen } from "@/screens/reading/GroupMembersScreen";
import { HeavyMomentScreen } from "@/screens/reading/HeavyMomentScreen";
import { ReadingDayScreen } from "@/screens/reading/ReadingDayScreen";
import { ReadingGroupCreateScreen } from "@/screens/reading/ReadingGroupCreateScreen";
import { ReadingGroupFindScreen } from "@/screens/reading/ReadingGroupFindScreen";
import { ReadingGroupJoinScreen } from "@/screens/reading/ReadingGroupJoinScreen";
import { ReadingGroupScreen } from "@/screens/reading/ReadingGroupScreen";
import { ReadingPlanFindScreen } from "@/screens/reading/ReadingPlanFindScreen";
import { ReadingPlanPreviewScreen } from "@/screens/reading/ReadingPlanPreviewScreen";
import { ReadingPlanScreen } from "@/screens/reading/ReadingPlanScreen";
import { ReadingPlanStartScreen } from "@/screens/reading/ReadingPlanStartScreen";
import { ConversationScreen } from "@/screens/scholar/ConversationScreen";
import { EntriesScreen } from "@/screens/journal/EntriesScreen";
import { NewEntryScreen } from "@/screens/journal/NewEntryScreen";
import { NowPlayingScreen } from "@/screens/journal/NowPlayingScreen";
import { ReflectionScreen } from "@/screens/journal/ReflectionScreen";
import { OnboardingScreen } from "@/screens/onboarding/OnboardingScreen";
import { GroupSharingScreen } from "@/screens/reading/GroupSharingScreen";
import { PaywallScreen } from "@/screens/paywall/PaywallScreen";
import { ProfileScreen } from "@/screens/profile/ProfileScreen";
import { useOnboardingStore } from "@/store/onboardingStore";

import { MainTabs } from "./MainTabs";
import type { RootStackParamList } from "./types";

const Stack = createNativeStackNavigator<RootStackParamList>();


// Now Playing is a full-screen page on iOS, not a sheet: a sheet's swipe-down gesture takes a sideways drag of the
// scrubber from the finger as soon as it drifts downward (seen on the iPhone in the step 26 walk-through), and nothing in
// the app can stop that gesture. Close closes it. Android has no such gesture, so it stays a modal there.
const nowPlayingOptions: NativeStackNavigationOptions = {
  presentation: Platform.OS === "ios" ? "fullScreenModal" : "modal",
  animation: "slide_from_bottom",
};

// Scholar's live talk (step 39) is a full-screen page with no swipe to close: End, Close and the back key end the talk first.
// The navigator loads its file only when the route opens, so Expo Go (which has no WebRTC) never loads the ElevenLabs package,
// which registers WebRTC the moment it is imported.
const talkOptions: NativeStackNavigationOptions = { presentation: "fullScreenModal", animation: "slide_from_bottom" };

function loadTalkScreen() {
  // A lazy require is React Navigation's documented way to load a screen on first use (getComponent).
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require("@/screens/scholar/ScholarTalkScreen") as typeof import("@/screens/scholar/ScholarTalkScreen"))
    .ScholarTalkScreen;
}

// Scholar's History is the one screen with the gesture library (a row's swipe), which brings Reanimated with it: loaded when the route
// first opens, so the app's start does not pay for them (2027-01-01).
function loadHistoryScreen() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require("@/screens/scholar/ScholarHistoryScreen") as typeof import("@/screens/scholar/ScholarHistoryScreen"))
    .ScholarHistoryScreen;
}

// A screen shown as a modal is presented outside the app's root view on iOS, so a SafeAreaView in it cannot find the root
// SafeAreaProvider: it reads its own insets once, often before the modal is in place, and the Close row then sat under the
// status bar (seen on the iPhone, 2026-10-27). A provider of its own follows the modal's real insets.
const modalLayout = ({ children }: { children: ReactElement }) => <SafeAreaProvider>{children}</SafeAreaProvider>;

// An invitation that a link opened (2026-12-30) comes up as a card over the screen the person was on: the route is presented over
// the app with nothing of its own behind the card (the linen of screenOptions would hide the screen under it), and the screen
// draws the card itself (InvitationCard). Presented so, it needs a SafeAreaProvider of its own, as modalLayout says. Opened
// without a code ("Have a code?", "Join a group", a found group's page) the route is the pushed screen it always was.
type InvitationRoute = { route: { params?: { code?: string } } };
const cardOptions: NativeStackNavigationOptions = {
  presentation: "transparentModal",
  animation: "slide_from_bottom",
  contentStyle: { backgroundColor: "transparent" },
};
const invitationOptions = ({ route }: InvitationRoute): NativeStackNavigationOptions =>
  route.params?.code === undefined ? {} : cardOptions;
const invitationLayout = ({ children, route }: InvitationRoute & { children: ReactElement }) =>
  route.params?.code === undefined ? children : <SafeAreaProvider>{children}</SafeAreaProvider>;

export function RootNavigator() {
  const { isLoaded, isSignedIn } = useAuth();
  const hasCompletedOnboarding = useOnboardingStore((state) => state.hasCompletedOnboarding);
  const completeOnboarding = useOnboardingStore((state) => state.completeOnboarding);
  const markSignedIn = useOnboardingStore((state) => state.markSignedIn);
  // The ground behind every screen is the page of the theme the app is in.
  const colors = useColors();
  const screenOptions: NativeStackNavigationOptions = { headerShown: false, contentStyle: { backgroundColor: colors.linen } };

  // A signed-in user has already been through the first screens (on another device, or before this
  // flag existed). Marking it done keeps Welcome from showing after they sign out, and the device now
  // counts as one that has signed in, so the next Sign In welcomes the person back (step 34b). Both
  // actions are idempotent.
  useEffect(() => {
    if (isLoaded && isSignedIn) {
      completeOnboarding();
      markSignedIn();
    }
  }, [isLoaded, isSignedIn, completeOnboarding, markSignedIn]);

  // The splash screen is still visible until Clerk has loaded.
  if (!isLoaded) {
    return null;
  }

  // React Navigation's auth flow: the first screen of the active branch is the initial one, and the
  // navigator switches branches by itself when the session becomes active or ends. Completing
  // onboarding removes Onboarding from the branch, so nothing navigates to SignIn afterwards.
  // Resetting it adds Onboarding back, but a screen that was only added never becomes the focused
  // one, so SignIn carries a key that changes with the flag: the change drops SignIn's route and the
  // navigator falls back to the first screen, Onboarding.
  return (
    <Stack.Navigator screenOptions={screenOptions}>
      {isSignedIn ? (
        // MainTabs comes first, so it is the initial route. The screens above it hide the tab
        // bar and the dock by covering them.
        <>
          <Stack.Screen name="MainTabs" component={MainTabs} />
          <Stack.Screen
            name="NewEntry"
            component={NewEntryScreen}
            options={{ presentation: "fullScreenModal" }}
            layout={modalLayout}
          />
          <Stack.Screen name="Reflection" component={ReflectionScreen} />
          <Stack.Screen name="Conversation" component={ConversationScreen} />
          <Stack.Screen name="ScholarHistory" getComponent={loadHistoryScreen} />
          <Stack.Screen name="Entries" component={EntriesScreen} />
          <Stack.Screen name="BibleSearch" component={BibleSearchScreen} />
          <Stack.Screen name="BibleMarks" component={BibleMarksScreen} />
          <Stack.Screen name="Profile" component={ProfileScreen} />
          {/* The Bible's chapter reader and the reading plans (prompt 45): pushed over the tabs, each with a back chevron. */}
          <Stack.Screen name="BibleChapter" component={BibleChapterScreen} />
          <Stack.Screen name="GuidedPrayer" component={GuidedPrayerScreen} />
          <Stack.Screen name="ReadingPlanStart" component={ReadingPlanStartScreen} />
          <Stack.Screen name="ReadingPlan" component={ReadingPlanScreen} />
          <Stack.Screen name="ReadingDay" component={ReadingDayScreen} />
          <Stack.Screen name="ReadingPlanFind" component={ReadingPlanFindScreen} />
          <Stack.Screen name="ReadingPlanPreview" component={ReadingPlanPreviewScreen} />
          {/* Reading groups (prompt 47): Create and Join, and a group's own space, pushed over the tabs. Join also opens from an
              invitation link, once the signed-in screens are up (services/groupLinks.ts). Prompt 48: one group is one screen
              (getId), so a tapped notification reaches a group already open; its Sharing and notifications is pushed over it.
              Prompt 50: Find a group, and a found group's page (Join by its id: one group's page is one screen). */}
          <Stack.Screen name="ReadingGroupCreate" component={ReadingGroupCreateScreen} />
          <Stack.Screen
            name="ReadingGroupJoin"
            component={ReadingGroupJoinScreen}
            getId={({ params }) => params?.code ?? params?.groupId}
            options={invitationOptions}
            layout={invitationLayout}
          />
          <Stack.Screen name="ReadingGroupFind" component={ReadingGroupFindScreen} />
          <Stack.Screen name="ReadingGroup" component={ReadingGroupScreen} getId={({ params }) => params.groupId} />
          <Stack.Screen name="GroupSharing" component={GroupSharingScreen} />
          {/* A group's members (2026-12-31), from its menu: one page a group, so a tapped request to join reaches one already open. */}
          <Stack.Screen name="GroupMembers" component={GroupMembersScreen} getId={({ params }) => params.groupId} />
          {/* A heavy moment's private sheet, over whatever screen is in front (services/leftAnswers.ts). */}
          <Stack.Screen name="HeavyMoment" component={HeavyMomentScreen} options={cardOptions} layout={modalLayout} />
          {/* Friends (prompt 55): the name friends will see, and adding someone; an invitation link opens it as a group's opens Join. */}
          <Stack.Screen name="FriendSetup" component={FriendSetupScreen} />
          <Stack.Screen
            name="FriendInvite"
            component={FriendInviteScreen}
            getId={({ params }) => params?.code}
            options={invitationOptions}
            layout={invitationLayout}
          />
          <Stack.Screen name="AskPrayer" component={AskPrayerScreen} />
          <Stack.Screen name="FriendInbox" component={FriendInboxScreen} />
          <Stack.Screen name="ScholarTalk" getComponent={loadTalkScreen} options={talkOptions} layout={modalLayout} />
          <Stack.Screen
            name="NowPlaying"
            component={NowPlayingScreen}
            options={nowPlayingOptions}
            layout={modalLayout}
          />
          <Stack.Screen
            name="Paywall"
            component={PaywallScreen}
            options={{ presentation: "modal", animation: "slide_from_bottom" }}
            layout={modalLayout}
          />
        </>
      ) : (
        <>
          {!hasCompletedOnboarding && <Stack.Screen name="Onboarding" component={OnboardingScreen} />}
          <Stack.Screen
            name="SignIn"
            component={SignInScreen}
            navigationKey={hasCompletedOnboarding ? "onboarded" : "onboarding"}
          />
        </>
      )}
    </Stack.Navigator>
  );
}
