import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { startDatabaseProxy } from './database-proxy.mjs';

let upstream;
let proxy;
const seen = [];

before(async () => {
  upstream = createServer(async (request, response) => {
    let body = '';
    for await (const part of request) body += part;
    seen.push({ url: request.url, auth: request.headers.authorization, body });
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end('{"success":true}');
  });
  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  let calls = 0;
  proxy = await startDatabaseProxy({
    target: `http://127.0.0.1:${upstream.address().port}/query`,
    getToken: () => `token-${++calls}`,
  });
});
after(() => {
  proxy.close();
  upstream.close();
});

test('adds the sign-in and passes the query on', async () => {
  const answer = await fetch(proxy.url, {
    method: 'POST',
    body: '{"sql":"x"}',
  });
  assert.deepEqual(await answer.json(), { success: true });
  assert.deepEqual(seen, [
    { url: '/query', auth: 'Bearer token-1', body: '{"sql":"x"}' },
  ]);
});

test('only serves this computer, and only with the secret path', async () => {
  assert.match(proxy.url, /^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{64}$/);
  const { origin } = new URL(proxy.url);
  for (const [url, method] of [
    [`${origin}/`, 'POST'],
    [`${origin}/${'0'.repeat(64)}`, 'POST'],
    [proxy.url, 'GET'],
  ]) {
    assert.equal((await fetch(url, { method })).status, 404);
  }
  assert.equal(seen.length, 1);
});
