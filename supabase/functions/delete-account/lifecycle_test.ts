import { createAdmin } from "../_shared/admin.ts";
import { assertEquals, expectAppError } from "../process-entry/testing/assert.ts";
import {
  installWorld,
  seedDeletedDevotional,
  seedDevotional,
  unscopedRequests,
  unscopedStorage,
  type World,
} from "../process-entry/testing/fakes.ts";
import { deleteUserRows, removeUserFiles } from "./lifecycle.ts";

// The storage and database halves of delete-account (step 31): every file of the person in both buckets, and every row, with the
// rows a cascade should have taken counted and deleted by hand.

const USER = "user_test";

// One Scholar conversation of the person's (step 38), with one message, a day of usage and (step 39) the record of one live talk.
// Prompt 45: one reading plan with two ticks.
function seedReading(world: World, userId: string): void {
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
    assertEquals(await deleteUserRows(createAdmin(), USER), { profiles: 1, leftover: 0 });
    assertEquals(world.users.map((row) => row.id), ["user_other"]);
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
    assertEquals(await deleteUserRows(createAdmin(), USER), { profiles: 0, leftover: 0 });
    assertEquals(unscopedRequests(world, USER), []);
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
    world.cascade = false;
    assertEquals(await deleteUserRows(createAdmin(), USER), { profiles: 1, leftover: 12 });
    assertEquals([world.entries.length, world.affirmations.length, world.deletedDevotionals.length], [0, 0, 0]);
    assertEquals([world.conversations.length, world.messages.length, world.scholarUsage.length], [0, 0, 0]);
    assertEquals([world.scholarCredits.length, world.scholarFree.length, world.voiceSessions.length], [0, 0, 0]);
    assertEquals([world.journeys.length, world.readingTicks.length], [0, 0]);
    // A message goes before its conversation, a plan's ticks before the plan, and an affirmation before its entry.
    const deletes = world.requests.filter((request) => request.method === "DELETE").map((request) =>
      request.url.pathname.replace("/rest/v1/", "")
    );
    assertEquals(deletes, [
      "users_profile",
      "scholar_messages",
      "scholar_conversations",
      "scholar_usage",
      "scholar_credits",
      "scholar_free_use",
      "scholar_voice_sessions",
      "reading_progress",
      "reading_journeys",
      "daily_affirmations",
      "journal_entries",
      "deleted_devotionals",
    ]);

    world.seedUser(USER);
    world.fail.profileDelete = 1;
    await expectAppError(() => deleteUserRows(createAdmin(), USER), "INTERNAL", "db:delete_profile");
    assertEquals(world.users.length, 1);
  }),
);
