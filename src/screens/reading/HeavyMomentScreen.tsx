import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SheetFrame } from "@/components/BottomSheet";
import { GroupHeavyWords } from "@/components/groups/GroupHeavySheet";
import type { RootStackScreenProps } from "@/navigation/types";
import { openHeavyMoment } from "@/services/leftAnswers";
import { useLeftAnswerStore } from "@/store/leftAnswerStore";

// How the person closes the page: its buttons, the veil, the scrub, and Android's back key.
const CLOSED_BY_PERSON = ["GO_BACK", "POP", "REPLACE"];

// The private sheet of a heavy moment (GroupHeavySheet's own words and help line) for someone who had left the page they wrote it on
// before the answer came (2026-12-30): it comes up over the screen they are on, as an invitation's card does. "Keep it in my journal"
// goes on to a private New Entry with the words; "Close", the veil, the back key and VoiceOver's scrub leave a comment's words
// waiting in its day's writing box. No haptic, no sound, no event and no log line, and no screen of this name is ever sent.
export function HeavyMomentScreen({ navigation }: RootStackScreenProps<"HeavyMoment">) {
  const { top, bottom } = useSafeAreaInsets();
  const heavy = useLeftAnswerStore((state) => state.heavy);
  // It keeps saying what it said while it slides away.
  const [shown, setShown] = useState(heavy);
  if (heavy !== null && heavy !== shown) setShown(heavy);
  // Closed by the person, it has been read. A page under it that leaves by itself (an entry just saved goes back to its tab) takes this
  // one along: it was not, and opens again over the screen that is there then.
  useEffect(
    () =>
      navigation.addListener("beforeRemove", ({ data }) => {
        if (CLOSED_BY_PERSON.includes(data.action.type)) useLeftAnswerStore.getState().setHeavy(null);
      }),
    [navigation],
  );
  useEffect(() => openHeavyMoment, []);
  if (shown === null) return null;
  const { helpKind, line, words, post } = shown;

  function keep() {
    if (post !== null) useLeftAnswerStore.getState().dropPost(post);
    navigation.replace("NewEntry", { mode: "write", origin: "today", words, returnTo: "back" });
  }

  return (
    // accessibilityViewIsModal keeps VoiceOver on the sheet and off the screen under it.
    <View style={styles.screen} accessibilityViewIsModal onAccessibilityEscape={() => navigation.goBack()}>
      <SheetFrame top={top} bottom={bottom} onClose={() => navigation.goBack()}>
        <GroupHeavyWords helpKind={helpKind} line={line} onKeep={keep} onClose={() => navigation.goBack()} />
      </SheetFrame>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
});
