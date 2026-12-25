import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { copy } from "@/constants/copy";
import { shareWithFriends, type Shareable } from "@/data/friendFeedRepository";
import type { SayToast } from "@/hooks/useToast";
import { passageReference } from "@/utils/bible";
import { planName } from "@/utils/planName";

const words = copy.friends.feed;

type ShareWithFriendsDialogProps = {
  // What is about to be shared, or null while nothing is.
  what: Shareable | null;
  // The line that says how it went, for the screen's own Toast.
  onSay: SayToast;
  onClose: (shared: boolean) => void;
};

// The yes before anything goes to friends (prompt 57, Decision 2). It is headed by the thing itself, a verse's reference or a plan's name, so
// the person reads it before their friends do; under it, what friends will see and for how long. It goes to every friend.
export function ShareWithFriendsDialog({ what, onSay, onClose }: ShareWithFriendsDialogProps) {
  const [sending, setSending] = useState(false);
  // Known at once: a second tap in the same moment still holds the drawing from before the first.
  const busy = useRef(false);
  // The words stay while the dialog fades.
  const [shown, setShown] = useState(what);
  if (what !== null && what !== shown) setShown(what);

  async function share() {
    if (what === null || busy.current) return;
    busy.current = true;
    setSending(true);
    const outcome = await shareWithFriends(what);
    busy.current = false;
    setSending(false);
    const shared = outcome.kind === "ok";
    onClose(shared);
    if (shared) onSay(words.shared);
    else if (outcome.kind === "error") onSay(outcome.message, "note");
  }

  let title = "";
  let body = "";
  if (shown?.kind === "verse") {
    const { book, chapter, first, last } = shown.place;
    title = passageReference(book, chapter, first, last);
    body = words.verseBody(last > first);
  } else if (shown !== null) {
    title = planName(shown.plan);
    body = words.planBody;
  }
  return (
    <ConfirmDialog
      visible={what !== null}
      title={title}
      body={body}
      confirmLabel={words.share}
      cancelLabel={words.notNow}
      loading={sending}
      onConfirm={() => void share()}
      onCancel={() => onClose(false)}
    />
  );
}
