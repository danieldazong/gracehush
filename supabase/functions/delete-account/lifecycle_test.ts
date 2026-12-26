import { createAdmin } from "../_shared/admin.ts";
import { assert, assertEquals, expectAppError } from "../process-entry/testing/assert.ts";
import {
  installWorld,
  seedDeletedDevotional,
  seedDevotional,
  unscopedRequests,
  unscopedStorage,
  type World,
} from "../process-entry/testing/fakes.ts";
import { befriend, seedAsked, seedFriend } from "../_shared/friends/testing.ts";
import { hoursAgo, seedGroup, seedMember, seedPost, seedRequest, seedWaiting } from "../_shared/groups/testing.ts";
import { deleteUserRows, removeUserFiles } from "./lifecycle.ts";

// The storage and database halves of delete-account (step 31): every file of the person in both buckets, and every row, with the
// rows a cascade should have taken counted and deleted by hand.

const USER = "user_test";

// One Scholar conversation of the person's (step 38), with one message, a day of usage and (step 39) the record of one live talk.
// Prompt 45: one reading plan with two ticks. Prompt 54: one plan saved for later. Prompt 52: one marked verse. Prompt 59: one day
// with the Bible.
function seedReading(world: World, userId: string): void {
  world.planBookmarks.push({ user_id: userId, plan_id: "short-05", created_at: world.now() });
  world.bibleMarks.push({
    user_id: userId,
    book: "JHN",
    chapter: 3,
    verse: 16,
    color: "rose",
    saved_at: world.now(),
  });
  world.bibleDays.push({ user_id: userId, day: "2026-12-24" });
  const journeyId = crypto.randomUUID();
  world.journeys.push({
    id: journeyId,
    user_id: userId,
    plan_id: "traditional-order",
    starts_on: "2026-03-14",
    created_at: world.now(),
    finished_at: null,
  });
  for (const position of [0, 1]) {
    world.readingTicks.push({ journey_id: journeyId, user_id: userId, day: 73, position, read_at: world.now() });
  }
}

// Prompt 47: the person leads a group with another member in it and a group of their own alone, is a member of another's
// group, has posted, hearted, reported and blocked, and was reported and blocked. Two people who are not the person have a
// group, a post, a heart, a report and a block of their own. Answers the groups.
function seedGroups(world: World, userId: string): { led: Record<string, unknown>; alone: Record<string, unknown> } {
  const led = seedGroup(world, userId);
  seedMember(world, String(led.id), "user_other", { joined_at: hoursAgo(5) });
  const alone = seedGroup(world, userId);
  const theirs = seedGroup(world, "user_other");
  seedMember(world, String(theirs.id), userId);
  seedMember(world, String(theirs.id), "user_third");
  const mine = seedPost(world, String(theirs.id), userId);
  const reply = seedPost(world, String(theirs.id), "user_other", { parent_id: mine.id });
  const other = seedPost(world, String(theirs.id), "user_other");
  const third = seedPost(world, String(theirs.id), "user_third");
  const at = world.now();
  world.groupHearts.push({ post_id: other.id, user_id: userId, created_at: at });
  world.groupHearts.push({ post_id: mine.id, user_id: "user_other", created_at: at });
  world.groupHearts.push({ post_id: third.id, user_id: "user_other", created_at: at });
  const report = (fields: Record<string, unknown>) =>
    world.groupReports.push({
      id: crypto.randomUUID(),
      group_id: theirs.id,
      post_id: null,
      reported_user_id: null,
      reason: "unkind",
      created_at: at,
      resolved_at: null,
      ...fields,
    });
  report({ reporter_id: userId, post_id: other.id });
  report({ reporter_id: "user_other", reported_user_id: userId });
  report({ reporter_id: "user_third", post_id: reply.id });
  report({ reporter_id: "user_third", post_id: other.id });
  world.userBlocks.push({ blocker_id: userId, blocked_id: "user_other", blocked_name: "Reader ther", created_at: at });
  world.userBlocks.push({ blocker_id: "user_third", blocked_id: userId, blocked_name: "Reader test", created_at: at });
  world.userBlocks.push({
    blocker_id: "user_third",
    blocked_id: "user_other",
    blocked_name: "Reader ther",
    created_at: at,
  });
  // Prompt 50c: a post that waits for another's leader, one the person's own group's leader (they themselves) has to answer, and one
  // left behind in a group they had already left (which the database's trigger never leaves).
  seedWaiting(world, String(theirs.id), userId);
  seedWaiting(world, String(led.id), "user_other");
  const past = seedGroup(world, "user_third");
  seedMember(world, String(past.id), userId, { left_at: at });
  seedWaiting(world, String(past.id), userId);
  // Prompt 48: encouragement sent and received, and a push token each.
  const cheer = (sender: string, recipient: string) =>
    world.encouragements.push({
      id: crypto.randomUUID(),
      group_id: theirs.id,
      sender_id: sender,
      recipient_id: recipient,
      line: "praying",
      sent_at: at,
    });
  cheer(userId, "user_other");
  cheer("user_third", userId);
  cheer("user_third", "user_other");
  const token = (owner: string, n: number) =>
    world.pushTokens.push({
      token: `ExponentPushToken[deletetest-${n}]`,
      user_id: owner,
      platform: "ios",
      updated_at: at,
      last_ticket_id: null,
      last_ticket_at: null,
    });
  token(userId, 1);
  token("user_other", 2);
  // Prompt 50: a request the person once sent to join another's group (declined; they joined it later by its code), and
  // one a third person sent to the group the person leads.
  seedRequest(world, String(theirs.id), userId, {
    created_at: hoursAgo(72),
    decided_at: hoursAgo(70),
    decision: "declined",
  });
  seedRequest(world, String(led.id), "user_third");
  return { led, alone };
}

function seedScholar(world: World, userId: string): void {
  world.seedUser(userId);
  const conversation = crypto.randomUUID();
  world.conversations.push({
    id: conversation,
    user_id: userId,
    entry_id: null,
    title: null,
    is_heavy: false,
    last_message_at: world.now(),
    created_at: world.now(),
  });
  world.messages.push({
    id: crypto.randomUUID(),
    conversation_id: conversation,
    user_id: userId,
    role: "user",
    reply_to: null,
    input_type: "text",
    status: "ready",
    error_code: null,
    content: { blocks: [{ type: "text", text: "A question." }] },
    is_heavy: false,
    claimed_at: null,
    created_at: world.now(),
  });
  world.scholarUsage.push({ user_id: userId, day: "2026-11-11", messages: 2, listens: 1 });
  world.scholarFree.push({
    user_id: userId,
    conversation_id: conversation,
    messages: 3,
    created_at: world.now(),
    updated_at: world.now(),
  });
  world.scholarCredits.push({
    user_id: userId,
    used: 12,
    allowance: 400,
    renews_at: new Date(Date.now() + 3_600_000).toISOString(),
    updated_at: world.now(),
  });
  world.voiceSessions.push({
    id: crypto.randomUUID(),
    user_id: userId,
    conversation_id: conversation,
    voice: "warm",
    started_at: world.now(),
    last_turn_at: null,
    ended_at: world.now(),
    cap_seconds: 600,
    seconds: 95,
    turns: 3,
    is_heavy: false,
  });
}

function flow(work: (world: World) => Promise<void>) {
  return async () => {
    const world = installWorld();
    try {
      await work(world);
    } finally {
      world.restore();
    }
  };
}

Deno.test(
  "files: every file of the person in journal_media and exports goes, at any depth; the count is how many went",
  flow(async (world) => {
    for (
      const path of [
        `${USER}/raw/a.m4a`,
        `${USER}/devotionals/b.wav`,
        `${USER}/deeper/still/c.m4a`,
        "user_other/raw/d.m4a",
      ]
    ) {
      world.storage.set(path, new Uint8Array(2));
    }
    world.exports.set(`${USER}/e.zip`, { bytes: new Uint8Array(3), createdAt: world.now() });
    world.exports.set("user_other/f.zip", { bytes: new Uint8Array(3), createdAt: world.now() });
    assertEquals(await removeUserFiles(createAdmin(), USER), 4);
    assertEquals([...world.storage.keys()], ["user_other/raw/d.m4a"]);
    assertEquals([...world.exports.keys()], ["user_other/f.zip"]);
    assertEquals(unscopedStorage(world, USER), []);
    // Nothing left: nothing more to remove.
    assertEquals(await removeUserFiles(createAdmin(), USER), 0);
  }),
);

Deno.test(
  "rows: the profile goes with everything under it; a person with no profile is no error",
  flow(async (world) => {
    seedDevotional(world, USER);
    seedDeletedDevotional(world, USER, world.now());
    seedDevotional(world, "user_other");
    seedScholar(world, USER);
    seedScholar(world, "user_other");
    seedReading(world, USER);
    seedReading(world, "user_other");
    const { led, alone } = seedGroups(world, USER);
    assertEquals(await deleteUserRows(createAdmin(), USER), { profiles: 1, leftover: 0 });
    assertEquals(world.users.map((row) => row.id), ["user_other", "user_third"]);
    assertEquals(world.entries.map((row) => row.user_id), ["user_other"]);
    assertEquals(world.deletedDevotionals.length, 0);
    // Scholar (step 38): the person's conversations, messages and usage go too, and nobody else's.
    assertEquals(world.conversations.map((row) => row.user_id), ["user_other"]);
    assertEquals(world.messages.map((row) => row.user_id), ["user_other"]);
    assertEquals(world.scholarUsage.map((row) => row.user_id), ["user_other"]);
    // Credits (2026-11-18): the person's row goes too, and nobody else's.
    assertEquals(world.scholarCredits.map((row) => row.user_id), ["user_other"]);
    // Live talk (step 39): the record of the person's talks goes with the account, and nobody else's.
    assertEquals(world.voiceSessions.map((row) => row.user_id), ["user_other"]);
    assertEquals(world.journeys.map((row) => row.user_id), ["user_other"]);
    assertEquals(world.readingTicks.map((row) => row.user_id), ["user_other", "user_other"]);
    assertEquals(world.planBookmarks.map((row) => row.user_id), ["user_other"]);
    // The verses they highlighted or saved (prompt 52) go with the profile, and the table is counted after it like the others.
    assertEquals(world.bibleMarks.map((row) => row.user_id), ["user_other"]);
    // And so do the days they spent with the Bible (prompt 59).
    assertEquals(world.bibleDays.map((row) => row.user_id), ["user_other"]);
    for (const table of ["bible_marks", "bible_days"]) {
      const counted = world.requests.filter((request) =>
        request.method === "HEAD" && request.url.pathname === `/rest/v1/${table}`
      );
      assertEquals(counted.map((request) => request.url.searchParams.get("user_id")), [`eq.${USER}`], table);
    }
    // Reading groups (prompt 47): the groups the person led are handed to the member who joined first, or deleted when no one
    // else is in them, before anything else; then everything of theirs goes, with the replies to their posts and the
    // reports of those posts, and nothing of anyone else's.
    const release = world.requests.findIndex((request) =>
      request.url.pathname === "/rest/v1/rpc/release_reading_groups"
    );
    const profile = world.requests.findIndex((request) => request.url.pathname === "/rest/v1/users_profile");
    assert(release >= 0 && release < profile, "the groups are released before the profile goes");
    assertEquals(world.rpcCalls.find((call) => call.name === "release_reading_groups")?.args, { p_user: USER });
    assertEquals(led.leader_id, "user_other");
    assert(world.groups.includes(led) && !world.groups.includes(alone));
    const mentions = (row: Record<string, unknown>) => Object.values(row).includes(USER);
    for (
      const [name, rows] of Object.entries({
        groups: world.groups,
        members: world.groupMembers,
        posts: world.groupPosts,
        hearts: world.groupHearts,
        reports: world.groupReports,
        blocks: world.userBlocks,
        encouragements: world.encouragements,
        tokens: world.pushTokens,
        requests: world.groupRequests,
        waiting: world.groupWaiting,
      })
    ) {
      assertEquals(rows.filter(mentions).length, 0, name);
    }
    // The group handed on keeps its other member, the group the person was alone in is gone, another's keeps its two, and the one
    // they had already left its leader.
    assertEquals(world.groupMembers.length, 4, "the other members stay");
    assertEquals(world.groupPosts.length, 2, "the replies to the person's posts went with them");
    assertEquals(world.groupHearts.length, 1);
    assertEquals(world.groupReports.length, 1, "the report of a reply that went went with it");
    assertEquals(world.userBlocks.map((row) => [row.blocker_id, row.blocked_id]), [["user_third", "user_other"]]);
    // Prompt 48: the person's push tokens and their encouragements went with the profile, and nobody else's.
    assertEquals(world.encouragements.map((row) => [row.sender_id, row.recipient_id]), [["user_third", "user_other"]]);
    assertEquals(world.pushTokens.map((row) => row.user_id), ["user_other"]);
    // Prompt 50: the requests the person sent went; a request to the group they handed on stays with its new leader.
    assertEquals(world.groupRequests.map((row) => [row.group_id, row.user_id]), [[led.id, "user_third"]]);
    // Prompt 50c: so does another member's post that waits in it, and the group's switch is off for its new leader.
    assertEquals(world.groupWaiting.map((row) => [row.group_id, row.user_id]), [[led.id, "user_other"]]);
    assertEquals(await deleteUserRows(createAdmin(), USER), { profiles: 0, leftover: 0 });
    assertEquals(unscopedRequests(world, USER), []);
  }),
);

Deno.test(
  "rows (prompt 55): the person's place among friends goes, the requests and reports either way too, and other people's friends stay",
  flow(async (world) => {
    const others = ["user_anna", "user_zoe"];
    for (const id of [USER, ...others]) seedFriend(world, id);
    befriend(world, USER, "user_anna");
    befriend(world, "user_zoe", USER);
    befriend(world, "user_anna", "user_zoe");
    seedAsked(world, USER, "user_ben");
    seedAsked(world, "user_anna", USER);
    seedAsked(world, "user_anna", "user_ben");
    const report = (reporter_id: string, reported_user_id: string) =>
      world.friendReports.push({
        id: crypto.randomUUID(),
        reporter_id,
        reported_user_id,
        reason: "spam",
        created_at: world.now(),
        resolution: "noted",
        overturned_at: null,
      });
    report(USER, "user_zoe");
    report("user_zoe", USER);
    report("user_anna", "user_zoe");
    // Without the profile's cascade, so what is gone went by the function's own deletes.
    world.cascade = false;
    await deleteUserRows(createAdmin(), USER);
    assertEquals(world.friendProfiles.map((row) => row.user_id), others);
    assertEquals(world.friendships.map((row) => [row.user_low, row.user_high]), [["user_anna", "user_zoe"]]);
    assertEquals(world.friendRequests.map((row) => [row.from_id, row.to_id]), [["user_anna", "user_ben"]]);
    assertEquals(world.friendReports.map((row) => [row.reporter_id, row.reported_user_id]), [[
      "user_anna",
      "user_zoe",
    ]]);
  }),
);

Deno.test(
  "rows: when the cascade did not happen, the rows left behind are counted and deleted; a refused delete is db:delete_profile",
  flow(async (world) => {
    const entry = seedDevotional(world, USER);
    world.affirmations.push({
      id: crypto.randomUUID(),
      user_id: USER,
      entry_id: entry.id,
      time_slot: "morning",
      headline: "h",
      affirmation_text: "t",
      is_delivered: false,
      is_favorite: false,
      scheduled_for: null,
      created_at: world.now(),
    });
    seedDeletedDevotional(world, USER, world.now());
    seedScholar(world, USER);
    seedReading(world, USER);
    seedGroups(world, USER);
    world.cascade = false;
    assertEquals(await deleteUserRows(createAdmin(), USER), { profiles: 1, leftover: 15 });
    assertEquals([world.entries.length, world.affirmations.length, world.deletedDevotionals.length], [0, 0, 0]);
    assertEquals([world.conversations.length, world.messages.length, world.scholarUsage.length], [0, 0, 0]);
    assertEquals([world.scholarCredits.length, world.scholarFree.length, world.voiceSessions.length], [0, 0, 0]);
    assertEquals([world.journeys.length, world.readingTicks.length, world.planBookmarks.length], [0, 0, 0]);
    assertEquals([world.bibleMarks.length, world.bibleDays.length], [0, 0]);
    // Reading groups (prompt 47) are cleared before the profile goes: hearts, posts, the reports the person made and the
    // reports of them, the blocks either way, the requests to join (prompt 50), then the memberships, and since prompt 55 their
    // place among friends. They were not left behind, so they are no leftover.
    // A message goes before its conversation, a plan's ticks before the plan, and an affirmation before its entry.
    assertEquals(world.groupMembers.filter((row) => row.user_id === USER).length, 0);
    assertEquals(world.groupRequests.filter((row) => row.user_id === USER).length, 0);
    assertEquals(world.groupWaiting.filter((row) => row.user_id === USER).length, 0);
    const deletes = world.requests.filter((request) => request.method === "DELETE").map((request) =>
      `${request.url.pathname.replace("/rest/v1/", "")}${
        [...request.url.searchParams.keys()].filter((key) => key.endsWith("_id")).map((key) => `:${key}`).join("")
      }`
    );
    assertEquals(deletes, [
      "reading_group_waiting_posts:user_id",
      "reading_group_hearts:user_id",
      "reading_group_posts:user_id",
      "reading_group_reports:reporter_id",
      "reading_group_reports:reported_user_id",
      "user_blocks:blocker_id",
      "user_blocks:blocked_id",
      "reading_group_requests:user_id",
      "reading_group_members:user_id",
      "friend_requests:to_id",
      "friend_reports:reporter_id",
      "friend_reports:reported_user_id",
      "friend_profiles:user_id",
      "users_profile",
      "scholar_messages:user_id",
      "scholar_conversations:user_id",
      "scholar_usage:user_id",
      "scholar_credits:user_id",
      "scholar_free_use:user_id",
      "scholar_voice_sessions:user_id",
      "reading_progress:user_id",
      "reading_journeys:user_id",
      "plan_bookmarks:user_id",
      "bible_marks:user_id",
      "bible_days:user_id",
      "daily_affirmations:user_id",
      "journal_entries:user_id",
      "deleted_devotionals:user_id",
    ]);

    world.seedUser(USER);
    world.fail.profileDelete = 1;
    await expectAppError(() => deleteUserRows(createAdmin(), USER), "INTERNAL", "db:delete_profile");
    assertEquals(world.users.filter((row) => row.id === USER).length, 1);
  }),
);
