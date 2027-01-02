import { useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Image } from "expo-image";
import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/Icon";
import { PrivacyNoteCard } from "@/components/PrivacyNoteCard";
import { StepProgress, TOTAL_STEPS } from "@/components/StepProgress";
import { WelcomeScenes } from "@/components/WelcomeScenes";
import { Wordmark } from "@/components/Wordmark";
import { copy } from "@/constants/copy";
import { images, signInScenes } from "@/constants/images";
import { useAnnounce } from "@/hooks/useAnnounce";
import { useAuthActions } from "@/hooks/useAuthActions";
import { useColors, useDark } from "@/hooks/useColors";
import type { RootStackParamList } from "@/navigation/types";
import { useOnboardingStore } from "@/store/onboardingStore";

import { EmailSheet } from "./EmailSheet";

const { back, finalStep, welcomeBack, title, subtitle, fresh: freshCopy, apple, google, email, or, privacy } = copy.auth;
const { stepLabel } = copy.onboarding;

const icons = {
  back: { android: "chevron_left", ios: "chevron.left" },
  mail: { android: "mail", ios: "envelope" },
} as const;

// The cover of every Sign In (the one that ends onboarding since 2026-11-01, the returning one since 2026-11-21): the
// scene takes what the lockup, the title, the three buttons and the privacy card leave (about 260 dp on an 812-tall
// phone), never less than SCENE_MIN. Its bottom fade is shorter than the Welcome's because the scene is, so a face sits in
// the clear band between the two. The top fade follows the status bar, because a row sits just under it: at a fixed 90
// the progress pills fell to 1.16:1 over the darkest scene on the newest iPhones, and inset + 72 keeps them at 4.02:1 or
// better on every iPhone. The returning row's "Welcome back" sits in the middle of the scene, which is darker there than
// at the right edge where "Final step" sits, so its fade runs 12 points further: worked out from the picture files over
// the four scenes on nine iPhones, the label's average contrast then stays at 5.08:1 or better ("Final step" at
// inset + 72: 5.00:1) and the chevron's at 4.71:1, with the faces still clear of the fade.
const SCENE_MIN = 240;
const SCENE_FADE_BELOW_INSET = 72;
const RETURN_FADE_BELOW_INSET = 84;
const SCENE_FADE_BOTTOM = 100;
// The lockup overlaps the scene's bottom fade by this much, as on the Welcome.
const LOCKUP_OVERLAP = 48;

// The scenes' order is drawn once per launch, so a person who comes back to this screen meets a different face first:
// four moments, two men and two women, none of them the Welcome's. The draw happens here, at import, and not in render,
// which must stay pure.
function shuffled<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
const scenes = shuffled(signInScenes);

type AuthButtonProps = {
  label: string;
  icon: ReactNode;
  onPress: () => void;
  // Apple's own button: black on a light ground and white on a dark one, as Apple asks (its logo is drawn to match).
  dark?: boolean;
  gap?: "gap-3" | "gap-2.5";
  pending?: boolean;
  disabled?: boolean;
};

// Local to this screen: the three sign-in buttons share one shape and one set of states.
function AuthButton({
  label,
  icon,
  onPress,
  dark = false,
  gap = "gap-3",
  pending = false,
  disabled = false,
}: AuthButtonProps) {
  const colors = useColors();
  const darkTheme = useDark();
  const black = dark && !darkTheme;
  const white = dark && darkTheme;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy: pending }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [pressed && styles.pressed, disabled && !pending && styles.disabled]}
    >
      <View className={black ? `btn-ghost ${gap} border-black bg-black` : white ? `btn-ghost ${gap} border-white bg-white` : `btn-ghost ${gap}`}>
        {/* Decorative: the label already names the button. */}
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {pending ? <ActivityIndicator color={black ? colors.white : white ? colors.night : colors.plum} /> : icon}
        </View>
        <Text className={black ? "btn-ghost__label text-white" : white ? "btn-ghost__label text-black" : "btn-ghost__label"}>{label}</Text>
      </View>
    </Pressable>
  );
}

type SignInScreenProps = NativeStackScreenProps<RootStackParamList, "SignIn">;

export function SignInScreen({ navigation }: SignInScreenProps) {
  const colors = useColors();
  // Apple's logo is white on its black button and black on its white one.
  const darkTheme = useDark();
  const { continueWithApple, continueWithGoogle } = useAuthActions();
  const [pending, setPending] = useState<"apple" | "google" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  // The email sheet keeps a pending code across a dismiss (2026-11-09), so this key is what drops it on purpose: a tap on
  // Apple or Google remounts the sheet, because Clerk replaces the client's sign-in attempt with the provider's own and the
  // code could not be verified afterwards.
  const [emailSheetKey, setEmailSheetKey] = useState(0);
  const hasSignedIn = useOnboardingStore((state) => state.hasSignedIn);
  const insets = useSafeAreaInsets();
  // The scenes' motion runs only while this screen is in front.
  const focused = useIsFocused();
  // The sign-in that ends onboarding on a phone that has never signed in is the flow's last step, with its progress
  // carried over. Anyone else (after a sign-out, or "I already have an account") is welcomed back (step 34b).
  const fresh = !hasSignedIn && !navigation.canGoBack();

  useAnnounce(error);

  async function signInWith(provider: "apple" | "google") {
    setError(null);
    setPending(provider);
    setEmailSheetKey((key) => key + 1);
    const result = await (provider === "apple" ? continueWithApple() : continueWithGoogle());
    // On success the navigator replaces this screen once the session is active, so keep the spinner.
    if (result.ok) {
      return;
    }
    setPending(null);
    if (result.code !== "CANCELLED") {
      setError(result.message);
    }
  }

  const busy = pending !== null;

  return (
    // Every Sign In is a cover that runs under the status bar: the row over its scene applies the top inset itself.
    <SafeAreaView edges={["bottom"]} style={[styles.screen, { backgroundColor: colors.linen }]}>
      <ScrollView contentContainerStyle={styles.coverContent} showsVerticalScrollIndicator={false}>
        {/* The cover (2026-11-01): the last page of the story the Welcome began, and since 2026-11-21 what a person who
            signed out or already has an account meets too, so every way into the app looks the same. The scene is full
            width and under the status bar, a row sits over its top fade (below), and the lockup overlaps its bottom fade. */}
        <WelcomeScenes
          sources={scenes}
          minHeight={SCENE_MIN}
          active={focused}
          fadeTop={insets.top + (fresh ? SCENE_FADE_BELOW_INSET : RETURN_FADE_BELOW_INSET)}
          fadeBottom={SCENE_FADE_BOTTOM}
        />
        <View className="screen__content" style={styles.coverBody}>
          <View className="items-center">
            {/* The same lockup as the Welcome step and the tab header (2026-11-01), in place of the blush tile. */}
            <Wordmark />
            <Text className="mt-5 text-center text-title tracking-[-0.7px] text-ink">
              {fresh ? freshCopy.title : title}
            </Text>
            {fresh ? (
              // The hook (2026-11-01, the user's request): the pain most people feel at once, the one small thing asked of
              // them, and the payoff the app really gives, with no promised outcome. The free-plan line that stood here
              // went with it, and the three benefit rows before that went with the cover.
              <Text className="mt-2 text-center text-body text-mauve">{freshCopy.hook}</Text>
            ) : (
              <Text className="mt-2 max-w-[290px] text-center text-body text-mauve">{subtitle}</Text>
            )}
          </View>

          <View className="mt-6 gap-3">
            {/* The native Apple flow is iOS-only; App Store Guideline 4.8 applies to iOS only. */}
            {Platform.OS === "ios" ? (
              <AuthButton
                dark
                label={apple}
                icon={<Image source={images.appleLogo} contentFit="contain" tintColor={darkTheme ? colors.night : undefined} style={styles.logo} />}
                pending={pending === "apple"}
                disabled={busy}
                onPress={() => signInWith("apple")}
              />
            ) : null}
            <AuthButton
              label={google}
              icon={<Image source={images.googleG} contentFit="contain" style={styles.logo} />}
              pending={pending === "google"}
              disabled={busy}
              onPress={() => signInWith("google")}
            />
          </View>

          <View className="my-4 flex-row items-center gap-3">
            <View className="divider flex-1" />
            <Text className="text-body-sm text-mauve">{or}</Text>
            <View className="divider flex-1" />
          </View>

          <AuthButton
            gap="gap-2.5"
            label={email}
            icon={<Icon name={icons.mail} size={19} color={colors.rosewood} />}
            disabled={busy}
            onPress={() => setEmailOpen(true)}
          />
          {error ? (
            <Text
              accessibilityLiveRegion="polite"
              className="mt-3 text-center text-body-sm text-rosewood"
            >
              {error}
            </Text>
          ) : null}

          <View className="mt-6">
            <PrivacyNoteCard title={privacy.title} body={privacy.body} />
          </View>
        </View>
      </ScrollView>

      {/* A row sits over the scene's top fade, under the status bar, and takes no space of its own. At the end of
          onboarding it is the progress row with every pill filled: the flow goes on, it does not start over, and it takes
          no touches. For anyone else it is the back chevron, when there is a screen to go back to, and "Welcome back" in
          the progress row's on-image style; only the chevron takes touches, so a drag anywhere else reaches the page. */}
      {fresh ? (
        <View pointerEvents="none" className="screen__content" style={[styles.coverHeader, { paddingTop: insets.top }]}>
          <StepProgress
            step={TOTAL_STEPS - 1}
            total={TOTAL_STEPS}
            label={finalStep}
            accessibilityLabel={stepLabel(TOTAL_STEPS, TOTAL_STEPS)}
            tone="onImage"
          />
        </View>
      ) : (
        <View pointerEvents="box-none" className="screen__content" style={[styles.coverHeader, { paddingTop: insets.top }]}>
          <View pointerEvents="box-none" className="h-11 flex-row items-center justify-between">
            {navigation.canGoBack() ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={back}
                onPress={() => navigation.goBack()}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <View className="size-11 items-center justify-center">
                  <Icon name={icons.back} size={24} color={colors.ink} />
                </View>
              </Pressable>
            ) : (
              <View pointerEvents="none" className="size-11" />
            )}
            <Text
              pointerEvents="none"
              accessibilityLabel={welcomeBack}
              className="font-dm-semibold text-[12px] uppercase leading-[16px] tracking-[1.2px] text-plum-deep"
            >
              {welcomeBack}
            </Text>
            <View pointerEvents="none" className="size-11" />
          </View>
        </View>
      )}

      <EmailSheet key={emailSheetKey} visible={emailOpen} onClose={() => setEmailOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // The cover's content fills the viewport, so the scene (flex 1) takes what the text and the buttons leave.
  coverContent: { flexGrow: 1, paddingBottom: 24 },
  coverBody: { marginTop: -LOCKUP_OVERLAP },
  coverHeader: { position: "absolute", top: 0, left: 0, right: 0 },
  logo: { width: 16, height: 16 },
  pressed: { opacity: 0.9, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.5 },
});
