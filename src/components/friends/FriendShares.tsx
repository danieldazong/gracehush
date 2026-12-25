import type { LayoutChangeEvent } from "react-native";

import { CardList } from "@/components/friends/CardList";
import { SharedCard, type SharedThing } from "@/components/friends/SharedCard";
import { copy } from "@/constants/copy";
import { planById } from "@/constants/readingPlans";
import { useMarkedWords } from "@/hooks/useMarkedWords";
import type { Friend, FriendProfile, FriendShare } from "@/types";

type FriendSharesProps = {
  shares: FriendShare[];
  me: FriendProfile;
  friends: Friend[];
  onOpen: (what: SharedThing) => void;
  onHeart: (share: FriendShare) => void;
  // The menu of a friend's (`friend`), or of one's own (null).
  onMenu: (share: FriendShare, friend: Friend | null) => void;
  onLayout: (event: LayoutChangeEvent) => void;
};

// What a share is, or null for one this app cannot show: a plan that is newer than it.
function thingOf({ verse, planId }: FriendShare): SharedThing | null {
  if (verse !== null) return { kind: "verse", verse };
  const plan = planId === null ? null : planById(planId);
  return plan === null ? null : { kind: "plan", plan };
}

// "What friends shared" (prompt 57), between the prayers and the friends, because prayer comes first: the friends' and one's own, the newest
// first, and nothing while there is none. The words of the verses are read a chapter at a time, for the cards on show alone.
export function FriendShares({ shares, me, friends, onOpen, onHeart, onMenu, onLayout }: FriendSharesProps) {
  const { want, wordsOf } = useMarkedWords();
  const now = new Date();
  const byId = new Map(friends.map((friend) => [friend.userId, friend]));
  const items = shares.flatMap((share) => {
    // Only the person's own says who put a heart on it.
    const friend = share.hearts !== null ? null : byId.get(share.userId);
    const what = thingOf(share);
    return what === null || friend === undefined ? [] : [{ share, what, friend }];
  });
  return (
    <CardList
      title={copy.friends.feed.title}
      items={items}
      keyOf={({ share }) => share.shareId}
      onLayout={onLayout}
      card={({ share, what, friend }) => (
        <SharedCard
          share={share}
          what={what}
          person={{ name: (friend ?? me).displayName, pictureUrl: (friend ?? me).pictureUrl }}
          own={friend === null}
          nameOf={(userId) => byId.get(userId)?.displayName ?? null}
          now={now}
          chapterOf={wordsOf}
          want={want}
          onOpen={() => onOpen(what)}
          onHeart={() => onHeart(share)}
          onMenu={() => onMenu(share, friend)}
        />
      )}
    />
  );
}
