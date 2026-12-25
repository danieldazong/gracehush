import type { LayoutChangeEvent } from "react-native";

import { CardList } from "@/components/friends/CardList";
import { AskedCard, OwnRequestCard } from "@/components/friends/PrayerRequestCard";
import { PrimaryButton } from "@/components/PrimaryButton";
import { copy } from "@/constants/copy";
import { todayCalendar } from "@/hooks/useReadingPlans";
import { useFriendStore } from "@/store/friendStore";
import type { Friend, FriendPrayer, FriendsHomeResponse, OwnPrayerRequest } from "@/types";
import { isoDate } from "@/utils/planCalendar";

const words = copy.friends.prayer;

type PrayerRequestsProps = {
  prayers: FriendsHomeResponse["prayers"];
  friends: Friend[];
  // An answer is on its way: no button of the lists can be pressed.
  busy: boolean;
  onAsk: () => void;
  onPray: (prayer: FriendPrayer, today: string) => void;
  onAskedMenu: (prayer: FriendPrayer, friend: Friend) => void;
  onAnswer: (request: OwnPrayerRequest) => void;
  onOwnMenu: (request: OwnPrayerRequest) => void;
  // Where each of the two lists begins in the view.
  onPlace: (part: "asked" | "mine") => (event: LayoutChangeEvent) => void;
};

// Praying for each other, on the Friends view (prompt 56): what friends ask of the person, "Ask friends to pray" once they have a friend,
// and what they asked themselves. The view holds the sheets and the answers.
export function PrayerRequests({
  prayers,
  friends,
  busy,
  onAsk,
  onPray,
  onAskedMenu,
  onAnswer,
  onOwnMenu,
  onPlace,
}: PrayerRequestsProps) {
  // A request whose screen was left while it is still being checked: the way back in waits for its answer.
  const sharing = useFriendStore((state) => state.sharing);
  const now = new Date();
  const today = isoDate(todayCalendar());
  const byId = new Map(friends.map((friend) => [friend.userId, friend]));
  return (
    <>
      <CardList
        title={words.askedTitle}
        items={prayers.asked}
        keyOf={(prayer) => prayer.requestId}
        onLayout={onPlace("asked")}
        card={(prayer) => {
          const friend = byId.get(prayer.userId);
          return friend === undefined ? null : (
            <AskedCard
              prayer={prayer}
              name={friend.displayName}
              pictureUrl={friend.pictureUrl}
              now={now}
              today={today}
              disabled={busy}
              onPray={() => onPray(prayer, today)}
              onMenu={() => onAskedMenu(prayer, friend)}
            />
          );
        }}
      />
      {friends.length > 0 ? <PrimaryButton label={words.ask} loading={sharing} onPress={onAsk} /> : null}
      <CardList
        title={words.mineTitle}
        items={prayers.mine}
        keyOf={(request) => request.requestId}
        onLayout={onPlace("mine")}
        card={(request) => (
          <OwnRequestCard
            request={request}
            nameOf={(userId) => byId.get(userId)?.displayName ?? null}
            now={now}
            disabled={busy}
            onAnswer={() => onAnswer(request)}
            onMenu={() => onOwnMenu(request)}
          />
        )}
      />
    </>
  );
}
