import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { storyboardApi } from '../lib/storyboard-api.server';
import {
  countUsers,
  createUser,
  getSingleUser,
  resetSqliteStoreForTests,
  verifyUser,
} from '../lib/sqlite-store.server';

// Exercises the SQLite fallback path end-to-end through the real dispatcher:
// SCYLLA_DB_MODE=sqlite forces it even though setup.ts provides fake
// Supabase env for the mocked primary-path tests.
const ORIGIN = 'http://localhost:8080';
let mediaDir = '';
let savedEnv: Record<string, string | undefined> = {};
let counter = 0;

beforeAll(async () => {
  savedEnv = {
    SCYLLA_DB_MODE: process.env['SCYLLA_DB_MODE'],
    SCYLLA_SQLITE_PATH: process.env['SCYLLA_SQLITE_PATH'],
    SCYLLA_MEDIA_DIR: process.env['SCYLLA_MEDIA_DIR'],
  };
  mediaDir = await mkdtemp(join(tmpdir(), 'scylla-media-'));
  process.env['SCYLLA_DB_MODE'] = 'sqlite';
  process.env['SCYLLA_SQLITE_PATH'] = ':memory:';
  process.env['SCYLLA_MEDIA_DIR'] = mediaDir;
  await resetSqliteStoreForTests();
});

afterAll(async () => {
  await resetSqliteStoreForTests();
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  await rm(mediaDir, { recursive: true, force: true });
});

function uniqEmail(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}@example.com`;
}

function req(path: string, init: { method?: string; body?: unknown; cookie?: string; origin?: string } = {}) {
  const requestInit: RequestInit = {
    method: init.method ?? 'GET',
    headers: {
      Origin: init.origin ?? ORIGIN,
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(init.cookie ? { Cookie: init.cookie } : {}),
    },
  };
  if (init.body !== undefined) requestInit.body = JSON.stringify(init.body);
  return new Request(`${ORIGIN}${path}`, requestInit);
}

function sessionCookieOf(response: Response): string {
  const setCookie = response.headers.get('set-cookie') ?? '';
  const match = setCookie.match(/scylla_session=[^;]+/);
  if (!match) throw new Error(`no session cookie in: ${setCookie}`);
  return match[0];
}

async function signup(email: string, pass = 'correct horse battery'): Promise<string> {
  const response = await storyboardApi(req('/api/auth/signup', { method: 'POST', body: { email, pass } }));
  expect(response.status).toBe(200);
  expect(response.headers.get('x-scylla-db')).toBe('sqlite-fallback');
  return sessionCookieOf(response);
}

describe('SQLite store (fallback auth primitives)', () => {
  it('creates users, rejects duplicates, and verifies passwords', async () => {
    const email = uniqEmail('store');
    const user = await createUser(email, 'store-password-1');
    expect(user?.email).toBe(email);
    expect(await createUser(email, 'store-password-1')).toBeNull();
    expect((await verifyUser(email, 'store-password-1'))?.id).toBe(user?.id);
    expect(await verifyUser(email, 'wrong-password')).toBeNull();
    expect(await verifyUser('nobody@example.com', 'store-password-1')).toBeNull();
    expect(await countUsers()).toBeGreaterThanOrEqual(1);
  });
});

describe('SQLite fallback API', () => {
  it('rejects cross-site POSTs and unauthenticated reads', async () => {
    const crossSite = await storyboardApi(
      req('/api/auth/login', { method: 'POST', body: { email: 'a@b.co', pass: 'whatever-1' }, origin: 'http://evil.example' }),
    );
    expect(crossSite.status).toBe(403);
    const me = await storyboardApi(req('/api/me'));
    expect(me.status).toBe(401);
    const board = await storyboardApi(req('/api/storyboard'));
    expect(board.status).toBe(401);
  });

  it('signs up, signs in (incl. pass-only for the single account), and logs out', async () => {
    const email = uniqEmail('auth');
    const cookie = await signup(email);
    const me = await storyboardApi(req('/api/me', { cookie }));
    expect(me.status).toBe(200);
    const meBody: unknown = await me.json();
    expect(JSON.stringify(meBody)).toContain(email);

    const duplicate = await storyboardApi(
      req('/api/auth/signup', { method: 'POST', body: { email, pass: 'correct horse battery' } }),
    );
    expect(duplicate.status).toBe(409);

    const wrong = await storyboardApi(
      req('/api/auth/login', { method: 'POST', body: { email, pass: 'not-the-password' } }),
    );
    expect(wrong.status).toBe(401);

    const single = await getSingleUser();
    // Pass-only login is only unambiguous with exactly one account; the
    // store test above created one, so expect either path to be sane:
    // with >1 users it must ask for an email, with 1 it signs in.
    const passOnly = await storyboardApi(
      req('/api/auth/login', { method: 'POST', body: { pass: 'correct horse battery' } }),
    );
    if (single) expect(passOnly.status).toBe(200);
    else expect(passOnly.status).toBe(400);

    const login = await storyboardApi(
      req('/api/auth/login', { method: 'POST', body: { email, pass: 'correct horse battery' } }),
    );
    expect(login.status).toBe(200);
    const loginCookie = sessionCookieOf(login);

    const logout = await storyboardApi(req('/api/auth/logout', { method: 'POST', body: {}, cookie: loginCookie }));
    expect(logout.status).toBe(200);
    const afterLogout = await storyboardApi(req('/api/me', { cookie: loginCookie }));
    expect(afterLogout.status).toBe(401);
    // The signup cookie is a different session and still works.
    expect((await storyboardApi(req('/api/me', { cookie }))).status).toBe(200);
  });

  it('round-trips notes, search, trash and the pages store', async () => {
    const cookie = await signup(uniqEmail('notes'));
    const note = { client_key: 'k-sqlite-1', text: 'hello sqlite fallback', x: 10, y: 20, w: 220, color: '#a6ffa6' };
    const post = await storyboardApi(
      req('/api/storyboard', { method: 'POST', body: { notes: [note], deleted: [] }, cookie }),
    );
    expect(post.status).toBe(200);
    const postBody: unknown = await post.json();
    expect(JSON.stringify(postBody)).toContain('hello sqlite fallback');

    const get = await storyboardApi(req('/api/storyboard', { cookie }));
    const getBody: unknown = await get.json();
    expect(JSON.stringify(getBody)).toContain('k-sqlite-1');

    const search = await storyboardApi(req('/api/search?q=sqlite', { cookie }));
    expect(search.status).toBe(200);
    expect(JSON.stringify(await search.json())).toContain('k-sqlite-1');

    const store = JSON.stringify({ pages: [{ id: 'p1', name: 'Main' }], updatedAt: 123 });
    const putStore = await storyboardApi(
      req('/api/pages-store', { method: 'POST', body: { store }, cookie }),
    );
    expect(putStore.status).toBe(200);
    const gotStore = await storyboardApi(req('/api/pages-store', { cookie }));
    expect(await gotStore.json()).toEqual({ data: 1, store });
    // Pages-store row stays hidden from the sticky list.
    const afterStore = await storyboardApi(req('/api/storyboard', { cookie }));
    expect(JSON.stringify(await afterStore.json())).not.toContain('__scylla_pages_store__');

    const del = await storyboardApi(
      req('/api/storyboard', { method: 'POST', body: { notes: [], deleted: ['k-sqlite-1'] }, cookie }),
    );
    expect(del.status).toBe(200);
    const trash = await storyboardApi(req('/api/trash', { cookie }));
    expect(JSON.stringify(await trash.json())).toContain('k-sqlite-1');
  });

  it('uploads media blobs locally, serves them back, and keeps them owner-only', async () => {
    const cookie = await signup(uniqEmail('media'));
    const otherCookie = await signup(uniqEmail('media-other'));
    const upload = await storyboardApi(
      req('/api/media/upload', {
        method: 'POST',
        cookie,
        body: { kind: 'photo', mime: 'image/png', size: 4, filename: 'dot.png' },
      }),
    );
    expect(upload.status).toBe(200);
    const uploadBody: unknown = await upload.json();
    expect(JSON.stringify(uploadBody)).toContain('media_id');
    const mediaId = JSON.stringify(uploadBody).match(/"media_id":(\d+)/)?.[1] ?? '';
    const uploadUrl = JSON.stringify(uploadBody).match(/"upload_url":"([^"]+)"/)?.[1] ?? '';
    expect(mediaId).not.toBe('');
    expect(uploadUrl).toBe(`/api/media/blob/${mediaId}`);

    const bytes = new Uint8Array([137, 80, 78, 71]);
    const put = await storyboardApi(
      new Request(`${ORIGIN}${uploadUrl}`, {
        method: 'PUT',
        headers: { Origin: ORIGIN, Cookie: cookie, 'Content-Type': 'image/png' },
        body: bytes,
      }),
    );
    expect(put.status).toBe(200);

    const got = await storyboardApi(req(`/api/media/${mediaId}`, { cookie }));
    expect(got.status).toBe(200);
    expect(got.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(bytes);

    const stranger = await storyboardApi(req(`/api/media/${mediaId}`, { cookie: otherCookie }));
    expect(stranger.status).toBe(404);
  });
});
