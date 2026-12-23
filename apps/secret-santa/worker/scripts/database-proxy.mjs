/**
 * Passes database queries from rescue mode on to Cloudflare's API and adds the
 * owner's sign-in, so that never has to be written to a file.
 */
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

export async function startDatabaseProxy({ target, getToken }) {
  // Other programs and web pages on this computer cannot guess the path
  const path = `/${randomBytes(32).toString('hex')}`;

  const server = createServer(async (request, response) => {
    if (request.method !== 'POST' || request.url !== path) {
      response.writeHead(404).end();
      return;
    }
    try {
      const parts = [];
      for await (const part of request) parts.push(part);
      const answer = await fetch(target, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${getToken()}`,
          'Content-Type': 'application/json',
        },
        body: Buffer.concat(parts),
      });
      const text = await answer.text();
      response.writeHead(answer.status, { 'Content-Type': 'application/json' });
      response.end(text);
    } catch {
      response.writeHead(502).end();
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}${path}`,
    close: () => server.close(),
  };
}
