import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, setCsrf } from '@/full/client';

const answer = (
  body: string | null,
  status: number,
  type = 'application/json'
) =>
  vi
    .mocked(fetch)
    .mockResolvedValue(
      new Response(body, { status, headers: { 'Content-Type': type } })
    );
const headers = () =>
  vi.mocked(fetch).mock.calls[0][1]?.headers as Record<string, string>;

describe('talking to the backend', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    setCsrf(null);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the answer', async () => {
    answer('{"users":[]}', 200);
    expect(await api('GET', '/api/users')).toEqual({ users: [] });
    answer(null, 204);
    expect(await api('POST', '/api/logout')).toBeUndefined();
  });

  it('sends the CSRF token only with changes', async () => {
    setCsrf('token');
    answer(null, 204);
    await api('PUT', '/api/x', { a: 1 });
    expect(headers()).toMatchObject({ 'X-CSRF-Token': 'token' });
    vi.mocked(fetch).mockClear();
    answer('{}', 200);
    await api('GET', '/api/x');
    expect(headers()).not.toHaveProperty('X-CSRF-Token');
    expect(JSON.stringify({ ...localStorage })).not.toContain('token');
  });

  it.each([
    ['{"error":"wrong_code"}', 401, 'application/json', 'wrong_code'],
    [
      '{"error":"too_many_attempts"}',
      429,
      'application/json',
      'too_many_attempts',
    ],
    ['<html>Too many requests</html>', 429, 'text/html', 'daily_limit'],
    ['error code: 1027', 429, 'text/plain', 'daily_limit'],
    ['<html>Error 1027</html>', 503, 'text/html', 'daily_limit'],
    ['<html>Bad gateway</html>', 502, 'text/html', 'unavailable'],
    ['<!DOCTYPE html>', 200, 'text/html', 'unavailable'],
    ['not json', 200, 'application/json', 'unavailable'],
  ])('understands %s', async (body, status, type, code) => {
    answer(body, status, type);
    await expect(api('GET', '/api/x')).rejects.toMatchObject({ code, status });
  });

  it('notices a missing connection', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(api('GET', '/api/x')).rejects.toMatchObject({
      code: 'offline',
    });
  });
});
