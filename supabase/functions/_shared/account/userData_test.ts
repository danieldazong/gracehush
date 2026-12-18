import { createAdmin } from "../admin.ts";
import { assert, assertEquals, expectAppError } from "../../process-entry/testing/assert.ts";
import { installWorld, seedDevotional, unscopedRequests, type World } from "../../process-entry/testing/fakes.ts";
import { collectUserData } from "./userData.ts";

// Reading everything of one person for the export (step 31): the profile, every entry oldest first in pages of 500, and each
// entry's affirmations under it, with every query filtered by that person.

const USER = "user_test";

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

function affirm(world: World, userId: string, entryId: string, slots: string[]) {
  for (const slot of slots) {
    world.affirmations.push({
      id: crypto.randomUUID(),
      user_id: userId,
      entry_id: entryId,
      time_slot: slot,
      headline: `${slot} headline`,
      affirmation_text: `${slot} words`,
      is_delivered: false,
      is_favorite: false,
      scheduled_for: null,
      created_at: world.now(),
    });
  }
}

Deno.test(
  "collect: the profile, 1,203 entries oldest first in pages of 500, and the affirmations under their own entry",
  flow(async (world) => {
    world.seedUser(USER);
    const ids: string[] = [];
    for (let index = 0; index < 1203; index += 1) ids.push(String(seedDevotional(world, USER).id));
    // Affirmations in the order evening, morning, afternoon: they come back morning, afternoon, evening.
    for (const id of ids.slice(0, 400)) affirm(world, USER, id, ["evening", "morning", "afternoon"]);
    const theirs = seedDevotional(world, "user_other");
    affirm(world, "user_other", String(theirs.id), ["morning"]);

    const data = await collectUserData(createAdmin(), USER);
    assertEquals(data.profile?.id, USER);
    assertEquals(data.entries.length, 1203);
    assertEquals(data.entries.map((entry) => entry.id), ids, "oldest first, every one once");
    assert(data.entries.every((entry) => entry.user_id === USER));
    assertEquals(data.entries[0].affirmations.map((row) => row.time_slot), ["morning", "afternoon", "evening"]);
    assertEquals(data.entries[399].affirmations.length, 3);
    assertEquals(data.entries[400].affirmations, []);

    const pages = world.requests.filter((request) => request.url.pathname === "/rest/v1/journal_entries");
    assertEquals(pages.map((request) => request.url.searchParams.get("offset")), ["0", "500", "1000"]);
    assert(pages.every((request) => request.url.searchParams.get("limit") === "500"));
    assert(pages.every((request) => request.url.searchParams.get("order") === "created_at.asc,id.asc"));
    const affirmationPages = world.requests.filter((request) => request.url.pathname === "/rest/v1/daily_affirmations");
    assertEquals(affirmationPages.map((request) => request.url.searchParams.get("offset")), ["0", "500", "1000"]);
    assertEquals(unscopedRequests(world, USER), []);
  }),
);

Deno.test(
  "collect: a person with no profile row and no entries reads as nothing, after one request per table",
  flow(async (world) => {
    const data = await collectUserData(createAdmin(), USER);
    assertEquals(data, { profile: null, entries: [], conversations: [], readingPlans: [] });
    assertEquals(world.requests.length, 7);
  }),
);

Deno.test(
  "collect: the person's Scholar conversations oldest first, each with its messages in order, and nobody else's",
  flow(async (world) => {
    world.seedUser(USER);
    world.seedUser("user_other");
    const conversation = (userId: string) => {
      const id = crypto.randomUUID();
      world.conversations.push({
        id,
        user_id: userId,
        entry_id: null,
        title: null,
        is_heavy: false,
        last_message_at: world.now(),
        created_at: world.now(),
      });
      return id;
    };
    const message = (userId: string, conversationId: string, text: string) =>
      world.messages.push({
        id: crypto.randomUUID(),
        conversation_id: conversationId,
        user_id: userId,
        role: "user",
        reply_to: null,
        input_type: "text",
        status: "ready",
        error_code: null,
        content: { blocks: [{ type: "text", text }] },
        is_heavy: false,
        claimed_at: null,
        created_at: world.now(),
      });
    const first = conversation(USER);
    const second = conversation(USER);
    const theirs = conversation("user_other");
    message(USER, second, "Second, first message.");
    message(USER, first, "First, first message.");
    message("user_other", theirs, "Not yours.");
    message(USER, first, "First, second message.");

    const data = await collectUserData(createAdmin(), USER);
    assertEquals(data.conversations.map((row) => row.id), [first, second]);
    const texts = (index: number) =>
      data.conversations[index].messages.map((row) => (row.content as { blocks: { text: string }[] }).blocks[0].text);
    assertEquals(texts(0), ["First, first message.", "First, second message."]);
    assertEquals(texts(1), ["Second, first message."]);
    assertEquals(unscopedRequests(world, USER), []);
  }),
);

Deno.test(
  "collect (prompt 45): the person's reading plans oldest first, each with its ticks by day and position in pages of 500, and nobody else's",
  flow(async (world) => {
    world.seedUser(USER);
    world.seedUser("user_other");
    const journey = (userId: string, planId: string, startsOn: string) => {
      const id = crypto.randomUUID();
      world.journeys.push({
        id,
        user_id: userId,
        plan_id: planId,
        starts_on: startsOn,
        created_at: world.now(),
        finished_at: null,
      });
      return id;
    };
    const first = journey(USER, "traditional-order", "2026-01-01");
    const second = journey(USER, "balanced-4-year", "2026-03-14");
    const theirs = journey("user_other", "traditional-order", "2026-01-01");
    // 1,203 ticks on the first plan, pushed out of order, and three on the second: they come back by day and position.
    const days: number[] = [];
    for (let day = 1; day <= 1203; day += 1) days.push(day);
    days.sort((a, b) => (a % 2) - (b % 2) || a - b);
    for (const day of days) {
      world.readingTicks.push({ journey_id: first, user_id: USER, day, position: 0, read_at: world.now() });
    }
    world.readingTicks.push({ journey_id: second, user_id: USER, day: 2, position: 1, read_at: world.now() });
    world.readingTicks.push({ journey_id: second, user_id: USER, day: 2, position: 0, read_at: world.now() });
    world.readingTicks.push({ journey_id: second, user_id: USER, day: 1, position: 0, read_at: world.now() });
    world.readingTicks.push({ journey_id: theirs, user_id: "user_other", day: 1, position: 0, read_at: world.now() });

    const data = await collectUserData(createAdmin(), USER);
    assertEquals(data.readingPlans.map((row) => row.id), [first, second], "oldest first, as read");
    assertEquals(data.readingPlans[0].ticks.length, 1203);
    assertEquals(data.readingPlans[0].ticks.map((row) => row.day).slice(0, 5), [1, 2, 3, 4, 5]);
    assertEquals(data.readingPlans[1].ticks.map((row) => [row.day, row.position]), [[1, 0], [2, 0], [2, 1]]);
    assert(data.readingPlans.every((row) => row.ticks.every((tick) => tick.user_id === USER)));

    const pages = world.requests.filter((request) => request.url.pathname === "/rest/v1/reading_progress");
    assertEquals(pages.map((request) => request.url.searchParams.get("offset")), ["0", "500", "1000"]);
    assert(pages.every((request) => request.url.searchParams.get("order") === "journey_id.asc,day.asc,position.asc"));
    const journeys = world.requests.filter((request) => request.url.pathname === "/rest/v1/reading_journeys");
    assertEquals(journeys.length, 1);
    assertEquals(journeys[0].url.searchParams.get("order"), "created_at.asc,id.asc");
    assertEquals(unscopedRequests(world, USER), []);
  }),
);

Deno.test(
  "collect: a read the database refuses is db:export_read",
  flow(async (world) => {
    seedDevotional(world, USER);
    world.fail.rowsRead = 1;
    await expectAppError(() => collectUserData(createAdmin(), USER), "INTERNAL", "db:export_read");
  }),
);
