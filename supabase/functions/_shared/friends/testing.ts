import type { World } from "../../process-entry/testing/fakes.ts";
import { seedCode } from "../groups/testing.ts";

// Friends for the tests (prompt 55): a person in Friends, a friendship, a request and a phone, as the function and the migration
// would leave them. Test files only.

type Row = Record<string, unknown>;

const DAY_MS = 24 * 60 * 60 * 1000;
export const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();

// A person in Friends, whose account is 30 days old unless the fields say otherwise.
export function seedFriend(world: World, userId: string, fields: Row = {}): Row {
  world.seedUser(userId);
  (world.users.find((row) => row.id === userId) as Row).created_at = daysAgo(30);
  const profile: Row = {
    user_id: userId,
    display_name: `Friend ${userId.slice(-4)}`,
    picture_url: null,
    code: seedCode(),
    notifications_on: true,
    created_at: daysAgo(3),
    inbox_seen_at: daysAgo(3),
    ...fields,
  };
  world.friendProfiles.push(profile);
  return profile;
}

// Two friends since yesterday; `a` asked.
export function befriend(world: World, a: string, b: string, fields: Row = {}): Row {
  const [user_low, user_high] = a < b ? [a, b] : [b, a];
  const friendship: Row = { user_low, user_high, asked_by: a, created_at: daysAgo(1), ...fields };
  world.friendships.push(friendship);
  return friendship;
}

// Something shared an hour ago: John 3:16, unless the fields say otherwise.
export function seedShare(world: World, userId: string, fields: Row = {}): Row {
  const share: Row = {
    id: crypto.randomUUID(),
    user_id: userId,
    ...("plan_id" in fields
      ? { book: null, chapter: null, first_verse: null, last_verse: null }
      : { book: "JHN", chapter: 3, first_verse: 16, last_verse: 16 }),
    plan_id: null,
    created_at: daysAgo(1 / 24),
    ...fields,
  };
  world.friendShares.push(share);
  return share;
}

export function seedHeart(world: World, share: Row, userId: string, fields: Row = {}): Row {
  const heart: Row = { share_id: share.id, user_id: userId, created_at: daysAgo(1 / 48), ...fields };
  world.shareHearts.push(heart);
  return heart;
}

export function seedAsked(world: World, from: string, to: string, fields: Row = {}): Row {
  const request: Row = { from_id: from, to_id: to, created_at: daysAgo(1), passed_at: null, ...fields };
  world.friendRequests.push(request);
  return request;
}

// A link sent an hour ago that nobody has accepted, unless the fields say otherwise.
export function seedLink(world: World, userId: string, fields: Row = {}): Row {
  const link: Row = { code: seedCode(), user_id: userId, created_at: daysAgo(1 / 24), used_by: null, ...fields };
  world.friendLinks.push(link);
  return link;
}

export function seedPhone(world: World, userId: string): string {
  const token = `ExponentPushToken[phone-${userId}]`;
  world.pushTokens.push({
    token,
    user_id: userId,
    platform: "ios",
    updated_at: world.now(),
    last_ticket_id: null,
    last_ticket_at: null,
  });
  return token;
}

export function withFriendsOn<T>(work: () => Promise<T>): Promise<T> {
  Deno.env.set("FRIENDS_ENABLED", "true");
  return work().finally(() => Deno.env.delete("FRIENDS_ENABLED"));
}
