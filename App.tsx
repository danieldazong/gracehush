import "./global.css";

import { ClerkProvider, useAuth } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { DMSans_400Regular } from "@expo-google-fonts/dm-sans/400Regular";
import { DMSans_500Medium } from "@expo-google-fonts/dm-sans/500Medium";
import { DMSans_600SemiBold } from "@expo-google-fonts/dm-sans/600SemiBold";
import { DMSans_700Bold } from "@expo-google-fonts/dm-sans/700Bold";
import { Fraunces_400Regular } from "@expo-google-fonts/fraunces/400Regular";
import { Fraunces_400Regular_Italic } from "@expo-google-fonts/fraunces/400Regular_Italic";
import { Fraunces_500Medium } from "@expo-google-fonts/fraunces/500Medium";
import { Fraunces_600SemiBold } from "@expo-google-fonts/fraunces/600SemiBold";
import { DarkTheme, NavigationContainer } from "@react-navigation/native";
import { isRunningInExpoGo } from "expo";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { LogBox } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { SupabaseAuthBridge } from "@/components/SupabaseAuthBridge";
import { analyticsEnv, supabaseEnv } from "@/constants/env";
import { darkColors, fonts } from "@/constants/theme";
import { useDark } from "@/hooks/useColors";
import { useStoreHydrated } from "@/hooks/useStoreHydrated";
import { RootNavigator } from "@/navigation/RootNavigator";
import { navigationRef } from "@/navigation/navigationRef";
import { startAnalytics, trackCurrentScreen } from "@/services/analytics";
import { startAppearance } from "@/services/appearance";
import { openPendingInvite, startGroupLinks } from "@/services/groupLinks";
import { openPendingTap, startNotificationRouting } from "@/services/notificationRouting";
import { useAppearanceStore } from "@/store/appearanceStore";
import { useOnboardingStore } from "@/store/onboardingStore";
import { useProfilePrefsStore } from "@/store/profilePrefsStore";

SplashScreen.preventAutoHideAsync();
// The light or the dark theme (2027-01-01), from before the first screen is drawn.
startAppearance();
// The launch screen fades into the first screen rather than cutting to it. Expo Go has no launch screen of ours, and warns.
if (!isRunningInExpoGo()) SplashScreen.setOptions({ fade: true, duration: 400 });

// PostHog's SDK reports a send that failed with console.error, whatever its debug setting. With no connection that is
// expected: it keeps the events and sends them later. So it gets no red toast over the tab bar in a development build. A
// release build has no such toasts.
LogBox.ignoreLogs(["Error while flushing PostHog"]);

const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;

// What React Navigation draws by itself in the dark theme (the ground behind a screen while it slides in). The light theme keeps
// the navigator's own, as before there was a choice.
const darkNavigation = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: darkColors.plum,
    background: darkColors.linen,
    card: darkColors.card,
    text: darkColors.ink,
    border: darkColors.petal,
  },
};

// The navigator, ready or changed: a tapped notification waiting for the signed-in screens opens (step 28), and so does a reading
// group's invitation link (prompt 47), and the screen is counted when the person shares usage data (step 34).
function onNavigationChange() {
  openPendingTap();
  openPendingInvite();
  trackCurrentScreen();
}

function AppShell() {
  const { isLoaded } = useAuth();
  const hydrated = useStoreHydrated(useOnboardingStore);
  const prefsHydrated = useStoreHydrated(useProfilePrefsStore);
  const themeHydrated = useStoreHydrated(useAppearanceStore);
  const dark = useDark();
  const [loaded, error] = useFonts({
    [fonts.fraunces]: Fraunces_400Regular,
    [fonts.frauncesMedium]: Fraunces_500Medium,
    [fonts.frauncesSemibold]: Fraunces_600SemiBold,
    [fonts.frauncesItalic]: Fraunces_400Regular_Italic,
    [fonts.dm]: DMSans_400Regular,
    [fonts.dmMedium]: DMSans_500Medium,
    [fonts.dmSemibold]: DMSans_600SemiBold,
    [fonts.dmBold]: DMSans_700Bold,
  });

  // The gate below opens on a font error too, so a font that will not load never holds the app,
  // but every text then draws in the system font: say so in development.
  useEffect(() => {
    if (__DEV__ && error) console.warn(`[fonts] ${error.message}`);
  }, [error]);

  // From the very start, so the tap on a notification that opened the app is not lost: the reflection opens once the
  // signed-in screens are up (step 28).
  useEffect(() => startNotificationRouting(), []);

  // A reading group's invitation link (prompt 47): the one that opened the app, and any while it is open. Its code waits until
  // the signed-in screens are up.
  useEffect(() => startGroupLinks(), []);

  // Analytics follow the saved answer once the onboarding store has loaded it (step 34). Nothing reaches PostHog before the
  // person says yes.
  useEffect(() => startAnalytics(), []);

  // The fonts, Clerk and the saved stores (the theme's among them, so the first screen is drawn in the theme chosen) load in parallel. Waiting for all of them means the
  // navigator first renders with everything known: a signed-in user never sees Onboarding flash by, a
  // finished onboarding never shows Welcome, and the profile sync never writes to a store that is
  // still loading (step 17).
  const ready = Boolean((loaded || error) && isLoaded && hydrated && prefsHydrated && themeHydrated);
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  // Nothing is rendered while waiting: the splash screen is still visible.
  if ((!loaded && !error) || !hydrated || !prefsHydrated || !themeHydrated) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <SupabaseAuthBridge />
      <NavigationContainer
        ref={navigationRef}
        theme={dark ? darkNavigation : undefined}
        onReady={onNavigationChange}
        onStateChange={onNavigationChange}
      >
        <RootNavigator />
      </NavigationContainer>
      {/* Dark over the linen launch screen and over the app's linen (the launch screen was plum, under a light clock, until
          2026-12-29), and light over the dark theme's black. */}
      <StatusBar style={dark ? "light" : "dark"} animated />
    </SafeAreaProvider>
  );
}

export default function App() {
  if (!publishableKey) {
    throw new Error(
      "Missing EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY. Add it to .env.local (see .env.example) and restart Expo with `npx expo start -c`.",
    );
  }

  // A wrong Supabase value always stops the app (a secret key in an EXPO_PUBLIC_ variable would ship inside it).
  // A missing one stops a release build only: in development the profile falls back to the mock, so the app runs
  // before the Supabase project exists (getProfileSource).
  if (supabaseEnv.status === "invalid" || (supabaseEnv.status === "missing" && !__DEV__)) {
    throw new Error(supabaseEnv.message);
  }
  // A personal PostHog key, a token that is not a project token or a wrong host stops the app in development; a release
  // build keeps analytics off instead (step 34).
  if (__DEV__ && analyticsEnv.status === "invalid") {
    throw new Error(analyticsEnv.message);
  }
  if (__DEV__ && supabaseEnv.status === "missing") {
    console.info(`[supabase] ${supabaseEnv.message} Until then the profile uses the mock.`);
  }

  return (
    <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
      <AppShell />
    </ClerkProvider>
  );
}
