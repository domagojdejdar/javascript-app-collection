/**
 * The database through Cloudflare's API instead of a binding. Rescue mode uses
 * it, because bindings from a local computer run through a Worker on
 * Cloudflare, which stops when the daily limit is reached.
 *
 * Covers what this app uses: bind, first, all, run and batch.
 */
interface Query {
  sql: string;
  params: unknown[];
}

interface Statement extends Query {
  bind(...params: unknown[]): Statement;
  first(column?: string): Promise<unknown>;
  all(): Promise<D1Result>;
  run(): Promise<D1Result>;
}

async function send(
  url: string,
  body: Query | { batch: Query[] }
): Promise<D1Result[]> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const answer = await response
    .json<{ success: boolean; result: D1Result[] }>()
    .catch(() => null);
  if (!response.ok || !answer?.success) {
    // The API's own message can contain private data
    throw new Error(`Database request failed: ${response.status}`);
  }
  return answer.result;
}

export function restDatabase(url: string): D1Database {
  const statement = (sql: string, params: unknown[]): Statement => {
    const run = async () => (await send(url, { sql, params }))[0];
    return {
      sql,
      params,
      bind: (...values) => statement(sql, values),
      all: run,
      run,
      first: async (column) => {
        const row = (await run()).results[0] as
          | Record<string, unknown>
          | undefined;
        if (!row) return null;
        return column === undefined ? row : (row[column] ?? null);
      },
    };
  };

  return {
    prepare: (sql: string) => statement(sql, []),
    batch: (statements: unknown) =>
      send(url, {
        batch: (statements as Statement[]).map(({ sql, params }) => ({
          sql,
          params,
        })),
      }),
  } as unknown as D1Database;
}
