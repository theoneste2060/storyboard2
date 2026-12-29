import { beforeEach, expect, it, vi } from 'vitest';

const deletedRow = {
  id: 99,
  user_id: 'owner',
  client_key: 'gone-1',
  x: 60,
  y: 70,
  w: 232,
  align: 'left',
  valign: 'top',
  color: '#ffd6e7',
  text: 'Deleted thought',
  date: '2026-12-01',
  date_show: true,
  locked: false,
  image_media_id: null,
  drawing_media_id: null,
  audio_media_id: null,
  deleted: true,
  updated_at: '2026-12-29T00:00:00.000Z',
};

const query = {
  select: vi.fn(() => query),
  eq: vi.fn(() => query),
  neq: vi.fn(() => query),
  order: vi.fn(() => Promise.resolve({ data: [deletedRow], error: null })),
};

const auth = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock('@supabase/ssr', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@supabase/ssr')>()),
  createServerClient: () => ({ auth, from: () => query }),
}));

import { storyboardApi } from '../lib/storyboard-api.server';

beforeEach(() => vi.resetAllMocks());

function getTrash() {
  return storyboardApi(new Request('http://localhost:8080/api/trash'));
}

it('returns only the signed-in owner’s deleted notes, flagged deleted', async () => {
  auth.getUser.mockResolvedValue({
    data: { user: { id: 'owner', email: 'theonestedev@gmail.com' } },
  });
  const response = await getTrash();
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.data).toBe(1);
  expect(body.notes).toHaveLength(1);
  expect(body.notes[0]).toMatchObject({
    client_key: 'gone-1',
    text: 'Deleted thought',
    deleted: true,
    image_url: null,
  });
  // Soft-delete scope is enforced in the query itself, not just in the UI.
  expect(query.eq).toHaveBeenCalledWith('deleted', true);
  expect(query.eq).toHaveBeenCalledWith('user_id', 'owner');
  expect(query.neq).toHaveBeenCalledWith('client_key', '__scylla_pages_store__');
});

it('rejects a different account session', async () => {
  auth.getUser.mockResolvedValue({
    data: { user: { id: 'other', email: 'other@example.com' } },
  });
  expect((await getTrash()).status).toBe(403);
});

it('rejects signed-out requests', async () => {
  auth.getUser.mockResolvedValue({ data: { user: null } });
  expect((await getTrash()).status).toBe(401);
});
