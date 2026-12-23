/**
 * Counts one use and says if it is still within the limit.
 * One statement, so simultaneous requests cannot slip past it.
 */
export async function takeLimit(
  db: D1Database,
  key: string,
  max: number,
  windowSeconds: number,
  now: number
): Promise<boolean> {
  const windowMs = windowSeconds * 1000;
  const count = await db
    .prepare(
      `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT (key, window_start) DO UPDATE SET count = count + 1
       RETURNING count`
    )
    .bind(key, Math.floor(now / windowMs) * windowMs)
    .first<number>('count');
  return count !== null && count <= max;
}
