import { useRef, useState } from "react";
import { Platform } from "react-native";

import type { ReflectSheetProps } from "@/components/prayers/ReflectSheet";
import { MODAL_HANDOFF_FALLBACK_MS, NEW_ENTRY_WAIT_MS } from "@/constants/app";
import { markReflecting, type ReflectOutcome } from "@/data/journalRepository";
import { requestAffirmationReschedule } from "@/services/affirmationScheduler";
import { track } from "@/services/analytics";
import type { ListedPrayer } from "@/types";

export type ReflectSheetOptions = {
  // Asks the server for the reflection (the screen's data hook).
  reflect: (prayer: ListedPrayer) => Promise<ReflectOutcome>;
  // Where the screen goes once the sheet has gone: Reflection for the entry, or the Paywall for the free limit.
  openReflection: (entryId: string) => void;
  openPaywall: () => void;
  // The reflection could not be made: the screen says so, and the card stays as it was.
  onFailed: () => void;
  // Before the sheet opens: a screen clears its notice.
  onAsk?: () => void;
};

function wait(ms: number): Promise<"waited"> {
  return new Promise((resolve) => setTimeout(() => resolve("waited"), ms));
}

// "Reflect on this" (prompt 42), shared by Prayers and Today (prompt 44). `ask(prayer)` opens the sheet that asks first; "Make
// Reflection" then runs the handoff of New Entry (up to NEW_ENTRY_WAIT_MS) in the same sheet. Ready, or still being written:
// Reflection for this entry, which turns into the reflection when the server has it. The free limit: the Paywall. Any other
// failure: `onFailed`, and the card as it was. What happens after waits for the sheet to close (iOS presents one Modal at a time).
// An answer that comes after the handoff let go is not shown here: Reflection follows the server, and only the free limit still
// opens the Paywall. `sheet` is what ReflectSheet takes, less the free line, which is the screen's.
export function useReflectSheet(options: ReflectSheetOptions): {
  ask: (prayer: ListedPrayer) => void;
  sheet: Omit<ReflectSheetProps, "free">;
} {
  const [target, setTarget] = useState<ListedPrayer | null>(null);
  const [visible, setVisible] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const afterClose = useRef<(() => void) | null>(null);

  function ask(prayer: ListedPrayer) {
    options.onAsk?.();
    setPreparing(false);
    setTarget(prayer);
    setVisible(true);
  }

  function runAfterClose() {
    const run = afterClose.current;
    afterClose.current = null;
    run?.();
  }

  // Closes the sheet, then goes on once it has gone (iOS), or at once (Android).
  function close(then: (() => void) | null) {
    setVisible(false);
    afterClose.current = then;
    if (Platform.OS === "ios") setTimeout(runAfterClose, MODAL_HANDOFF_FALLBACK_MS);
    else runAfterClose();
  }

  // A reflection from the entry was made (now, or after the handoff let go): the affirmation notifications are planned again, and
  // analytics hears of it like any reflection, never of a heavy one.
  function reflected(outcome: Extract<ReflectOutcome, { kind: "ready" }>) {
    requestAffirmationReschedule();
    if (!outcome.isCrisis) {
      track("reflection_ready", {
        input: outcome.inputType === "audio" ? "voice" : "text",
        scripture_verified: outcome.scriptureVerified,
      });
    }
  }

  async function make() {
    if (target === null || preparing) return;
    const prayer = target;
    setPreparing(true);
    const request = options.reflect(prayer);
    const first = await Promise.race([request, wait(NEW_ENTRY_WAIT_MS)]);
    if (first === "waited") {
      void request.then((late) => {
        if (late.kind === "ready") reflected(late);
        else if (late.kind === "limit") options.openPaywall();
      });
    } else if (first.kind === "ready") {
      reflected(first);
    }
    const outcome = first === "waited" ? null : first;
    if (outcome?.kind === "limit") {
      close(() => options.openPaywall());
    } else if (outcome?.kind === "failed") {
      close(null);
      options.onFailed();
    } else {
      // Ready, still being written here, or already being written elsewhere: Reflection never opens on an entry the phone still
      // holds as only saved.
      await markReflecting(prayer.id);
      close(() => options.openReflection(prayer.id));
    }
  }

  return {
    ask,
    sheet: {
      visible,
      preparing,
      onConfirm: () => void make(),
      onClose: () => setVisible(false),
      onDismiss: runAfterClose,
    },
  };
}
