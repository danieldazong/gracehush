import { useNavigation } from "@react-navigation/native";
import { useState } from "react";

import { copy } from "@/constants/copy";
import { saveFriendName } from "@/data/friendRepository";
import { useAiPermission } from "@/hooks/useAiPermission";
import { useFriends } from "@/hooks/useFriends";
import { useDefaultGroupName } from "@/hooks/useReadingGroups";
import type { RootStackScreenProps } from "@/navigation/types";
import { showHeavyAway } from "@/services/leftAnswers";
import { getSupabaseUserId } from "@/services/supabaseClient";
import type { HelpKind } from "@/types";

// The name a person has among friends (prompt 55, Decision 4), typed on the setup screen, or on an invitation's by someone who is not
// in Friends yet: until they type another, the one they have, or their first name and last initial. Google's AI screens it, so the AI
// permission comes first and nothing is sent before "Allow". A heavy name opens the private sheet and does nothing else: no haptic,
// no sound, no event, no notice, no log line; when the person has left the screen meanwhile, the sheet comes up over the one they are
// on (2026-12-30). `onSaved` is what follows a name that was kept.
export function useFriendName(onSaved: () => void) {
  const navigation = useNavigation<RootStackScreenProps<"FriendSetup" | "FriendInvite">["navigation"]>();
  const { allowed, setAllowed } = useAiPermission();
  const defaultName = useDefaultGroupName();
  const current = useFriends().home?.me?.displayName;
  const [typed, setTyped] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [heavy, setHeavy] = useState<HelpKind | null>(null);
  const value = typed ?? current ?? defaultName;
  const name = value.trim();

  // `permitted` is true right after "Allow": until the screen draws again, `allowed` still holds the answer from before the tap.
  async function save(permitted = allowed) {
    if (name === "" || saving) return;
    if (!permitted) {
      setAsking(true);
      return;
    }
    setSaving(true);
    setNotice(null);
    const account = getSupabaseUserId();
    const outcome = await saveFriendName(name);
    setSaving(false);
    if (outcome.kind === "ok") onSaved();
    else if (outcome.kind === "heavy") {
      const { helpKind } = outcome;
      if (navigation.isFocused()) setHeavy(helpKind);
      else showHeavyAway(account, { helpKind, line: copy.friends.heavy, words: name, post: null });
    } else setNotice(outcome.kind === "refused" ? copy.friends.setup.refused : outcome.message);
  }

  return {
    value,
    setValue: setTyped,
    empty: name === "",
    saving,
    save: () => void save(),
    notice,
    setNotice,
    heavy,
    closeHeavy: () => setHeavy(null),
    // "Keep it in my journal": the name typed moves into a private entry, whose own path screens it again.
    keep: () => {
      setHeavy(null);
      navigation.navigate("NewEntry", { mode: "write", origin: "today", words: name, returnTo: "back" });
    },
    asking,
    allow: () => {
      setAllowed(true);
      setAsking(false);
      void save(true);
    },
    notNow: () => setAsking(false),
  };
}

export type FriendName = ReturnType<typeof useFriendName>;
