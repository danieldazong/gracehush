import { getDb } from "@/db/database";
import { decryptText, encryptText } from "@/db/fieldCrypto";

// The person's own reading groups on this phone (prompt 47, schema version 9), so a plan read with a group says "With {group
// name}" offline: the id, the name (sealed like an entry's words), the plan, the start and whether they lead it. The members,
// the posts and the hearts are never kept here: what other members wrote stays in memory (data/groupRepository.ts). Every
// query binds its values; everything throws when the database is not open, and the repository treats that as nothing kept.

export type KeptGroup = { id: string; name: string; planId: string; startsOn: string; isLeader: boolean };

type Row = { id: string; name: string; plan_id: string; starts_on: string; is_leader: number };

// The kept groups. A name that cannot be unsealed (another key) is left out, as a cached entry is.
export async function listGroups(): Promise<KeptGroup[]> {
  const rows = await getDb().getAllAsync<Row>(
    "SELECT id, name, plan_id, starts_on, is_leader FROM reading_groups ORDER BY id ASC",
  );
  const groups: KeptGroup[] = [];
  for (const row of rows) {
    const name = await decryptText(row.name);
    if (name === null) continue;
    groups.push({ id: row.id, name, planId: row.plan_id, startsOn: row.starts_on, isLeader: row.is_leader === 1 });
  }
  return groups;
}

// The server's list of the person's groups takes the place of the kept one.
export async function keepGroups(groups: readonly KeptGroup[]): Promise<void> {
  const db = getDb();
  for (const group of groups) {
    await db.runAsync(
      `INSERT INTO reading_groups (id, name, plan_id, starts_on, is_leader) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET name = excluded.name, plan_id = excluded.plan_id, starts_on = excluded.starts_on,
         is_leader = excluded.is_leader`,
      group.id,
      await encryptText(group.name),
      group.planId,
      group.startsOn,
      group.isLeader ? 1 : 0,
    );
  }
  const kept = new Set(groups.map((group) => group.id));
  const rows = await db.getAllAsync<{ id: string }>("SELECT id FROM reading_groups");
  for (const row of rows) {
    if (!kept.has(row.id)) await db.runAsync("DELETE FROM reading_groups WHERE id = ?", row.id);
  }
}

// One group the person left, was removed from, or deleted.
export async function forgetGroup(id: string): Promise<void> {
  await getDb().runAsync("DELETE FROM reading_groups WHERE id = ?", id);
}
