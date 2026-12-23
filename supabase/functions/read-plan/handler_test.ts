import { assert, assertEquals } from "../process-entry/testing/assert.ts";
import { installWorld, post, type World } from "../process-entry/testing/fakes.ts";
import type { ReadPlanError, ReadPlanResponse } from "../process-entry/contracts.ts";
import { PLAN_CATALOG } from "../_shared/plans/catalog.ts";
import { FIXTURE_CATALOG, fixtureBytes, fixtureJson } from "../_shared/plans/fixtures/catalog.ts";
import { makeHandler } from "./handler.ts";

// read-plan (prompt 45): one reading plan file, read from the private reading-plans bucket with the service role, checked,
// and served to a signed-in account. The fake world's bucket holds the made-up three-day fixtures; a handler made for the
// tests knows them as plans of three days.

const USER = "user_reader";
const encoder = new TextEncoder();

function flow(work: (world: World, handle: ReturnType<typeof makeHandler>) => Promise<void>) {
  return async () => {
    const world = installWorld();
    try {
      await work(world, makeHandler([...PLAN_CATALOG, ...FIXTURE_CATALOG]));
    } finally {
      world.restore();
    }
  };
}

const read = (
  world: World,
  handle: ReturnType<typeof makeHandler>,
  body: unknown,
  options: Parameters<typeof post>[3] = {},
) => post(world, handle, body, { sub: USER, ...options });
const answer = async (response: Response) => (await response.json()) as ReadPlanResponse;
const failure = async (response: Response) => (await response.json()) as ReadPlanError;
const lastLog = (world: World) => JSON.parse(world.logs.at(-1)!);
const upload = (world: World, name: string, planId: string) => world.plans.set(`${planId}.json`, fixtureBytes(name));

async function sha16(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

Deno.test(
  "a plan is served field for field: its id, a version from the file's bytes, the catalog's day count, no eras, and every day",
  flow(async (world, handle) => {
    upload(world, "three-day-whole", "fixture-whole");
    const response = await read(world, handle, { planId: "fixture-whole" });
    assertEquals(response.status, 200);
    const body = await answer(response);
    assertEquals(body.planId, "fixture-whole");
    assertEquals(body.version, await sha16(fixtureBytes("three-day-whole")));
    assertEquals(body.totalDays, 3);
    assertEquals(body.eras, null);
    assertEquals(body.days.length, 3);
    assertEquals(body.days[2], {
      day: 3,
      year: null,
      month: 1,
      dayOfMonth: 3,
      summary: "Genesis 4; Psalm 1",
      era: null,
      secondSlot: null,
      oldTestament: null,
      second: null,
      readings: [
        { slot: "old_testament", label: "Genesis 4", book: "GEN", chapter: 4, verses: null },
        { slot: "psalms", label: "Psalm 1", book: "PSA", chapter: 1, verses: null },
      ],
    });
    assertEquals(world.planDownloads, ["fixture-whole.json"]);
    assertEquals(
      world.requests.filter((request) => request.url.pathname.startsWith("/rest/")).length,
      0,
      "no table is touched",
    );
    assertEquals(world.geminiCalls.length, 0, "no model is asked");
    assertEquals(world.bibleCalls.length, 0, "the Bible API is not asked");
    assertEquals(lastLog(world).reason, "fetched");
  }),
);

Deno.test(
  "a verse range is served as a pair and the eras of a chronological plan with their first days",
  flow(async (world, handle) => {
    upload(world, "three-day-range", "fixture-range");
    upload(world, "three-day-chronological", "fixture-chronological");
    const range = await answer(await read(world, handle, { planId: "fixture-range" }));
    assertEquals(range.days.map((day) => day.readings[0].verses), [[1, 13], [14, 27], null]);
    const chronological = await answer(await read(world, handle, { planId: "fixture-chronological" }));
    assertEquals(chronological.eras, [{ name: "Beginnings", firstDay: 1 }, { name: "The patriarchs", firstDay: 3 }]);
    assertEquals(chronological.days.map((day) => day.era), ["Beginnings", "Beginnings", "The patriarchs"]);
  }),
);

Deno.test(
  "a short plan (prompt 54) is served with its days in order and their titles, with no date; the log holds neither the plan nor a word of it",
  flow(async (world, handle) => {
    upload(world, "three-day-short", "fixture-short");
    const response = await read(world, handle, { planId: "fixture-short" });
    assertEquals(response.status, 200);
    const body = await answer(response);
    assertEquals([body.planId, body.totalDays, body.eras], ["fixture-short", 3, null]);
    assertEquals(body.days.map((day) => [day.day, day.month, day.dayOfMonth, day.year, day.summary]), [
      [1, null, null, null, "A made-up first day"],
      [2, null, null, null, "Two readings"],
      [3, null, null, null, "The last one"],
    ]);
    assertEquals(body.days[1].readings.map((reading) => reading.label), ["Matthew 17:22–27", "Psalm 46"]);
    for (const line of world.logs) assert(!/fixture|short|Psalm|Matthew|readings/.test(line), line);
  }),
);

Deno.test(
  "a short plan's file that breaks a rule is PLAN_UNAVAILABLE, with the reason alone in the log",
  flow(async (world, handle) => {
    const plan = structuredClone(fixtureJson("three-day-short"));
    (plan.days as Record<string, unknown>[])[1].month = 1;
    world.plans.set("fixture-short.json", encoder.encode(JSON.stringify(plan)));
    const response = await read(world, handle, { planId: "fixture-short" });
    assertEquals([response.status, (await failure(response)).error.code], [503, "PLAN_UNAVAILABLE"]);
    assertEquals(lastLog(world).reason, "plan_invalid:date");
  }),
);

Deno.test(
  "a second call is answered from this instance's cache: one storage download, and the log says so",
  flow(async (world, handle) => {
    upload(world, "three-day-whole", "fixture-whole");
    const first = await answer(await read(world, handle, { planId: "fixture-whole" }));
    const second = await answer(await read(world, handle, { planId: "fixture-whole" }, { sub: "user_other" }));
    assertEquals(second, first);
    assertEquals(world.planDownloads.length, 1);
    assertEquals(lastLog(world).reason, "cached");
    // A fresh handler (another instance) reads the bucket again.
    await answer(await read(world, makeHandler([...PLAN_CATALOG, ...FIXTURE_CATALOG]), { planId: "fixture-whole" }));
    assertEquals(world.planDownloads.length, 2);
  }),
);

Deno.test(
  "a file with a fault is PLAN_UNAVAILABLE (503), with the fault's reason in the log and never the plan's id",
  flow(async (world, handle) => {
    const faults: [string, string, (plan: Record<string, unknown>) => void][] = [
      [
        "a day dated February 29",
        "date",
        (plan) => Object.assign((plan.days as Record<string, unknown>[])[2], { month: 2, day_of_month: 29 }),
      ],
      ["a missing day", "day_count", (plan) => void (plan.days as unknown[]).pop()],
      [
        "an unknown book",
        "book",
        (plan) =>
          void (((plan.days as Record<string, unknown>[])[0].readings as Record<string, unknown>[])[0].book = "XYZ"),
      ],
      [
        "a chapter past the book",
        "chapter",
        (plan) =>
          void (((plan.days as Record<string, unknown>[])[0].readings as Record<string, unknown>[])[0].chapter = 51),
      ],
      ["another plan's id", "plan_id", (plan) => void (plan.plan_id = "traditional-order")],
      ["schema version 2", "schema_version", (plan) => void (plan.schema_version = 2)],
    ];
    for (const [what, reason, fault] of faults) {
      const plan = structuredClone(fixtureJson("three-day-whole"));
      fault(plan);
      world.plans.set("fixture-whole.json", encoder.encode(JSON.stringify(plan)));
      const response = await read(world, makeHandler([...PLAN_CATALOG, ...FIXTURE_CATALOG]), {
        planId: "fixture-whole",
      });
      assertEquals(response.status, 503, what);
      assertEquals((await failure(response)).error.code, "PLAN_UNAVAILABLE", what);
      assertEquals(lastLog(world).reason, `plan_invalid:${reason}`, what);
    }
    // A range past the chapter, in the range fixture.
    const plan = structuredClone(fixtureJson("three-day-range"));
    ((plan.days as Record<string, unknown>[])[1].readings as Record<string, unknown>[])[0].verses = [14, 28];
    world.plans.set("fixture-range.json", encoder.encode(JSON.stringify(plan)));
    const response = await read(world, handle, { planId: "fixture-range" });
    assertEquals(response.status, 503);
    assertEquals(lastLog(world).reason, "plan_invalid:range");
    // A file that is not JSON at all.
    world.plans.set("fixture-whole.json", encoder.encode("{ not json"));
    assertEquals(
      (await read(world, makeHandler([...PLAN_CATALOG, ...FIXTURE_CATALOG]), { planId: "fixture-whole" })).status,
      503,
    );
    assertEquals(lastLog(world).reason, "plan_unreadable");
    // A faulty file is not kept: the next call reads the bucket again.
    const downloads = world.planDownloads.length;
    await read(world, handle, { planId: "fixture-range" });
    assertEquals(world.planDownloads.length, downloads + 1);
    for (const line of world.logs) {
      assert(!/fixture|GEN|Genesis|XYZ|traditional/.test(line), "the log names no plan, book or label");
    }
  }),
);

Deno.test(
  "a file missing from the bucket is PLAN_UNAVAILABLE; a plan the catalog does not have is NOT_FOUND before the bucket is read",
  flow(async (world, handle) => {
    let response = await read(world, handle, { planId: "fixture-whole" });
    assertEquals(response.status, 503);
    assertEquals((await failure(response)).error.code, "PLAN_UNAVAILABLE");
    assertEquals(lastLog(world).reason, "plan_missing");
    assertEquals(world.planDownloads, ["fixture-whole.json"]);
    response = await read(world, handle, { planId: "no-such-plan" });
    assertEquals(response.status, 404);
    assertEquals((await failure(response)).error.code, "NOT_FOUND");
    assertEquals(world.planDownloads.length, 1, "nothing more was read");
    for (const line of world.logs) {
      assert(!line.includes("no-such-plan") && !line.includes("fixture"), "the log names no plan");
    }
  }),
);

Deno.test(
  "the request is checked first: no token is 401, GET is 405, a body that is not { planId } is 400, an oversized body is 400",
  flow(async (world, handle) => {
    upload(world, "three-day-whole", "fixture-whole");
    let response = await read(world, handle, { planId: "fixture-whole" }, { token: null });
    assertEquals([response.status, (await failure(response)).error.code], [401, "UNAUTHORIZED"]);
    response = await read(world, handle, undefined, { method: "GET" });
    assertEquals([response.status, (await failure(response)).error.code], [405, "METHOD_NOT_ALLOWED"]);
    for (const body of [{}, { planId: 7 }, { planId: "" }, [], "plan"]) {
      response = await read(world, handle, body);
      assertEquals(
        [response.status, (await failure(response)).error.code],
        [400, "INVALID_REQUEST"],
        JSON.stringify(body),
      );
    }
    response = await read(world, handle, { planId: "fixture-whole", padding: "x".repeat(2_000) });
    assertEquals([response.status, (await failure(response)).error.code], [400, "INVALID_REQUEST"]);
    assertEquals(lastLog(world).reason, "body_size");
    assertEquals(world.planDownloads.length, 0, "nothing was read for a refused request");
    response = await read(world, handle, undefined, { method: "OPTIONS" });
    assertEquals(response.status, 204);
  }),
);

Deno.test(
  "the log line holds the allow-listed fields only: the hashed account, the status, the timings, and whether the plan was cached",
  flow(async (world, handle) => {
    upload(world, "three-day-whole", "fixture-whole");
    await read(world, handle, { planId: "fixture-whole" });
    const line = lastLog(world);
    assertEquals(line.status, 200);
    assertEquals(line.code, null);
    assertEquals(line.reason, "fetched");
    assertEquals(typeof line.user, "string");
    assert(line.user !== USER, "the account is hashed");
    assert(typeof line.authMs === "number" && typeof line.totalMs === "number");
    assert(!JSON.stringify(line).includes("fixture"), "no plan id");
  }),
);
