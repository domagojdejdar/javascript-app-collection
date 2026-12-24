/**
 * Counts emails per provider and UTC day, as the providers do
 */
const today = () => new Date().toISOString().slice(0, 10);

/** One statement, so simultaneous batches cannot pass the cap together */
export async function takeQuota(
  db: D1Database,
  provider: string,
  count: number,
  cap: number,
  evenIfUsedUp: boolean
): Promise<boolean> {
  const taken = await db
    .prepare(
      `INSERT INTO provider_usage (provider, day, count)
       SELECT ?1, ?2, ?3 WHERE ?3 <= CAST(?4 AS INTEGER)
       ON CONFLICT (provider, day) DO UPDATE SET count = count + ?3
         WHERE count + ?3 <= CAST(?4 AS INTEGER)
           AND (used_up = 0 OR ?5 = 'yes')
       RETURNING count`
    )
    .bind(provider, today(), count, cap, evenIfUsedUp ? 'yes' : 'no')
    .first();
  return taken !== null;
}

/** Gives back what was not sent, and remembers a used up provider */
export async function settleQuota(
  db: D1Database,
  provider: string,
  notSent: number,
  isUsedUp: boolean
): Promise<void> {
  await db
    .prepare(
      `UPDATE provider_usage
       SET count = max(0, count - ?3), used_up = max(used_up, ?4)
       WHERE provider = ?1 AND day = ?2`
    )
    .bind(provider, today(), notSent, isUsedUp ? 1 : 0)
    .run();
}
