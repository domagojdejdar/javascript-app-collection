import type { Env } from './env';
import { fail } from './http';

export default {
  async fetch(_request: Request, _env: Env): Promise<Response> {
    return fail(401, 'password_required');
  },
};
