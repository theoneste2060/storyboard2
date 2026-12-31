import { beforeEach, expect, it, vi } from 'vitest';

const STORE_RAW = JSON.stringify({
  pages: [{ id: 'main', name: 'Main' }, { id: 'kilanja', name: 'Kilanja' }],
  assignments: { s1: 'kilanja' },
  updatedAt: '2026-12-29T00:00:00.000Z',
});

const query = {
  select: vi.fn(() => query),
  eq: vi.fn(() => query),
  maybeSingle: vi.fn(async (): Promise<{ data: { text: string } | null; error: null }> => ({ data: { text: STORE_RAW }, error: null })),
  upsert: vi.fn<(...args: unknown[]) => Promise<{ error: null }>>(async () => ({ error: null })),
};

const auth = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock('@supabase/ssr', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@supabase/ssr')>()),
  createServerClient: () => ({ auth, from: () => query }),
}));

import { storyboardApi } from '../lib/storyboard-api.server';

beforeEach(() => vi.resetAllMocks());

function owner() {
  auth.getUser.mockResolvedValue({
    data: { user: { id: 'owner', email: 'theonestedev@gmail.com' } },
  });
}

function postPages(store: unknown) {
  return storyboardApi(new Request('http://localhost:8080/api/pages-store', {
    method: 'POST',
    headers: { Origin: 'http://localhost:8080', 'Content-Type': 'application/json' },
    body: JSON.stringify({ store }),
  }));
}

it('returns the stored pages blob for the owner', async () => {
  owner();
  const response = await storyboardApi(new Request('http://localhost:8080/api/pages-store'));
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.store).toBe(STORE_RAW);
  expect(query.eq).toHaveBeenCalledWith('client_key', '__scylla_pages_store__');
});

it('returns null when no store has been synced yet', async () => {
  owner();
  query.maybeSingle.mockResolvedValue({ data: null, error: null });
  const response = await storyboardApi(new Request('http://localhost:8080/api/pages-store'));
  expect(response.status).toBe(200);
  expect((await response.json()).store).toBeNull();
});

it('upserts the hidden pages-store row on POST', async () => {
  owner();
  const response = await postPages(STORE_RAW);
  expect(response.status).toBe(200);
  expect(query.upsert).toHaveBeenCalledTimes(1);
  const firstCall = query.upsert.mock.calls[0];
  expect(firstCall?.[0]).toMatchObject([{ user_id: 'owner', client_key: '__scylla_pages_store__', text: STORE_RAW }]);
  expect(firstCall?.[1]).toEqual({ onConflict: 'user_id,client_key' });
});

it('rejects malformed or oversized stores', async () => {
  owner();
  expect((await postPages('not json{')).status).toBe(400);
  expect((await postPages('x'.repeat(200001))).status).toBe(400);
  expect(query.upsert).not.toHaveBeenCalled();
});

it('rejects signed-out requests', async () => {
  auth.getUser.mockResolvedValue({ data: { user: null } });
  expect((await postPages(STORE_RAW)).status).toBe(401);
});
