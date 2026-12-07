import { http, HttpResponse } from 'msw';
import { z } from 'zod';

import { apiUrl, problem, server } from '@/testing/server';

import { api, setAccessToken } from '../client';
import { ApiError, getErrorMessage } from '../errors';

const thingSchema = z.object({ id: z.string(), count: z.number() });

describe('api client', () => {
  beforeEach(() => setAccessToken('old'));

  it('returns data validated and typed by the schema', async () => {
    server.use(http.get(apiUrl('/thing'), () => HttpResponse.json({ id: 'a', count: 1 })));
    await expect(api.get('/thing', thingSchema)).resolves.toEqual({ id: 'a', count: 1 });
  });

  it('turns a response that breaks the contract into an ApiError', async () => {
    server.use(http.get(apiUrl('/thing'), () => HttpResponse.json({ id: 'a' })));
    const error = await api.get('/thing', thingSchema).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'contract' });
  });

  it('reads the status, code and detail of a problem response', async () => {
    server.use(http.get(apiUrl('/thing'), () => problem(403, 'SOME_RULE', 'Nope')));
    const error = await api.get('/thing', thingSchema).catch((e: unknown) => e);

    expect(error).toMatchObject({
      code: 'http',
      status: 403,
      problem: 'SOME_RULE',
      message: 'Nope',
      isClientError: true,
    });
    expect(getErrorMessage(error)).toBe('Nope'); // no translation for this code
  });

  it('translates the error codes the app knows', async () => {
    server.use(http.get(apiUrl('/thing'), () => problem(403, 'CANNOT_MODIFY_SELF', 'Server text')));
    const error = await api.get('/thing', thingSchema).catch((e: unknown) => e);

    expect(getErrorMessage(error)).toBe('You cannot do this to your own account');
  });

  it('refreshes the session once on a 401 and retries the request', async () => {
    let refreshes = 0;
    server.use(
      http.post(apiUrl('/auth/refresh'), () => {
        refreshes++;
        return HttpResponse.json({ accessToken: 'new' });
      }),
      http.get(apiUrl('/thing'), ({ request }) =>
        request.headers.get('Authorization') === 'Bearer new'
          ? HttpResponse.json({ id: 'a', count: 1 })
          : problem(401, 'INVALID_ACCESS_TOKEN', 'Expired'),
      ),
    );

    const results = await Promise.all([
      api.get('/thing', thingSchema),
      api.get('/thing', thingSchema),
    ]);
    expect(results).toHaveLength(2);
    expect(refreshes).toBe(1);
  });
});
