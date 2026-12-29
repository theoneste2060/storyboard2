import { beforeEach, expect, it, vi } from 'vitest';

import { escapeLikePattern } from '../lib/storyboard';

const foundRow = {
  id: 42,
  user_id: 'owner',
  client_key: 'hit-1',
  x: 60,
  y: 70,
  w: 232,
  align: 'left',
  valign: 'top',
  color: '#fff3a6',
  text: 'Call about the invoice on Friday',
  date: '2026-12-29',
  date_show: true,
  locked: false,
  image_media_id: null,
  drawing_media_id: null,
  audio_media_id: null,
  deleted: false,
  updated_at: '2026-12-29T00:00:00.000Z',
};

const query = {
  select: vi.fn(() => query),
  eq: vi.fn(() => query),
  neq: vi.fn(() => query),
  ilike: vi.fn(() => query),
  order: vi.fn(() => query),
  limit: vi.fn(() => Promise.resolve({ data: [foundRow], error: null })),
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

it('escapes LIKE wildcards in the search term', () => {
  expect(escapeLikePattern('50%_off\\now')).toBe('50\\%\\_off\\\\now');
});

it('returns owner-scoped live matches for a query', async () => {
  owner();
  const response = await storyboardApi(new Request('http://localhost:8080/api/search?q=invoice'));
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.notes).toHaveLength(1);
  expect(body.notes[0]).toMatchObject({ client_key: 'hit-1', deleted: false });
  expect(query.eq).toHaveBeenCalledWith('user_id', 'owner');
  expect(query.eq).toHaveBeenCalledWith('deleted', false);
  // The hidden pages-store row must never surface as a searchable sticky.
  expect(query.neq).toHaveBeenCalledWith('client_key', '__scylla_pages_store__');
  expect(query.ilike).toHaveBeenCalledWith('text', '%invoice%');
});

it('escapes wildcards before querying (no pattern injection)', async () => {
  owner();
  await storyboardApi(new Request('http://localhost:8080/api/search?q=100%25'));
  expect(query.ilike).toHaveBeenCalledWith('text', '%100\\%%');
});

it('returns an empty list for a blank query without hitting the DB', async () => {
  owner();
  const response = await storyboardApi(new Request('http://localhost:8080/api/search?q='));
  expect(response.status).toBe(200);
  expect((await response.json()).notes).toEqual([]);
  expect(query.ilike).not.toHaveBeenCalled();
});

it('rejects a different account session', async () => {
  auth.getUser.mockResolvedValue({
    data: { user: { id: 'other', email: 'other@example.com' } },
  });
  const response = await storyboardApi(new Request('http://localhost:8080/api/search?q=invoice'));
  expect(response.status).toBe(403);
});

it('rejects signed-out requests', async () => {
  auth.getUser.mockResolvedValue({ data: { user: null } });
  const response = await storyboardApi(new Request('http://localhost:8080/api/search?q=invoice'));
  expect(response.status).toBe(401);
});
