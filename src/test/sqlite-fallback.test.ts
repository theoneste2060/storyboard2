import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { storyboardApi } from '../lib/storyboard-api.server';
import { recordField } from '../lib/dashboard';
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

  it('refuses media delete while in use, deletes the blob once trashed, and permanently deletes trash', async () => {
    const cookie = await signup(uniqEmail('mediadel'));
    const upload = await storyboardApi(
      req('/api/media/upload', {
        method: 'POST',
        cookie,
        body: { kind: 'photo', mime: 'image/png', size: 4, filename: 'del.png' },
      }),
    );
    expect(upload.status).toBe(200);
    const uploadBody: unknown = await upload.json();
    const mediaId = JSON.stringify(uploadBody).match(/"media_id":(\d+)/)?.[1] ?? '';
    const uploadUrl = JSON.stringify(uploadBody).match(/"upload_url":"([^"]+)"/)?.[1] ?? '';
    expect(mediaId).not.toBe('');
    await storyboardApi(
      new Request(`${ORIGIN}${uploadUrl}`, {
        method: 'PUT',
        headers: { Origin: ORIGIN, Cookie: cookie, 'Content-Type': 'image/png' },
        body: new Uint8Array([137, 80, 78, 71]),
      }),
    );
    const note = {
      client_key: 'k-media-del',
      text: 'photo sticky',
      x: 10, y: 20, w: 220, color: '#ffffff',
      image_media_id: Number(mediaId),
    };
    const post = await storyboardApi(
      req('/api/storyboard', { method: 'POST', body: { notes: [note], deleted: [] }, cookie }),
    );
    expect(post.status).toBe(200);

    // Still referenced by a live sticky → refused.
    const blocked = await storyboardApi(req(`/api/media/${mediaId}`, { method: 'DELETE', cookie }));
    expect(blocked.status).toBe(409);

    // Trash the sticky → blob deletable, then gone for everyone.
    await storyboardApi(
      req('/api/storyboard', { method: 'POST', body: { notes: [], deleted: ['k-media-del'] }, cookie }),
    );
    const gone = await storyboardApi(req(`/api/media/${mediaId}`, { method: 'DELETE', cookie }));
    expect(gone.status).toBe(200);
    const got = await storyboardApi(req(`/api/media/${mediaId}`, { cookie }));
    expect(got.status).toBe(404);

    // Permanent delete removes the trashed row for good.
    const perm = await storyboardApi(
      req('/api/trash/delete', { method: 'POST', body: { client_keys: ['k-media-del'] }, cookie }),
    );
    expect(perm.status).toBe(200);
    const trash = await storyboardApi(req('/api/trash', { cookie }));
    expect(JSON.stringify(await trash.json())).not.toContain('k-media-del');

    // Empty-trash form clears whatever is trashed now.
    await storyboardApi(
      req('/api/storyboard', {
        method: 'POST',
        body: { notes: [{ client_key: 'k-media-del-2', text: 'bye', x: 0, y: 0, w: 220, color: '#ffffff' }], deleted: [] },
        cookie,
      }),
    );
    await storyboardApi(
      req('/api/storyboard', { method: 'POST', body: { notes: [], deleted: ['k-media-del-2'] }, cookie }),
    );
    const emptied = await storyboardApi(
      req('/api/trash/delete', { method: 'POST', body: { all: true }, cookie }),
    );
    expect(emptied.status).toBe(200);
    const trashAfter = await storyboardApi(req('/api/trash', { cookie }));
    expect(JSON.stringify(await trashAfter.json())).not.toContain('k-media-del-2');
  });
});

function asRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) out[key] = entry;
  return out;
}

function notesOf(body: Record<string, unknown>): Record<string, unknown>[] {
  const value = body['notes'];
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const row = asRecord(item);
    return row['client_key'] ? [row] : [];
  });
}

async function postNotes(
  cookie: string,
  notes: unknown[],
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await storyboardApi(
    req('/api/storyboard', { method: 'POST', body: { notes, deleted: [] }, cookie }),
  );
  const parsed: unknown = await response.json();
  return { status: response.status, body: asRecord(parsed) };
}

function sessionsOf(payload: unknown): { id: string; current: boolean }[] {
  const raw = recordField(payload, 'sessions');
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    const id = recordField(item, 'id');
    return typeof id === 'string' && id ? [{ id, current: recordField(item, 'current') === true }] : [];
  });
}

describe('SQLite account security', () => {

  it('changes password, revokes other sessions, and lists/revokes sessions', async () => {
    const email = uniqEmail('acct');
    const cookieA = await signup(email, 'first-password-1');
    const loginB = await storyboardApi(
      req('/api/auth/login', { method: 'POST', body: { email, pass: 'first-password-1' } }),
    );
    expect(loginB.status).toBe(200);
    const cookieB = sessionCookieOf(loginB);

    const change = (cookie: string | undefined, body: unknown) =>
      storyboardApi(
        req('/api/auth/change-password', cookie ? { method: 'POST', body, cookie } : { method: 'POST', body }),
      );

    expect((await change(undefined, { current: 'first-password-1', pass: 'second-password-2' })).status).toBe(401);
    expect((await change(cookieA, { current: 'wrong-password', pass: 'second-password-2' })).status).toBe(401);
    expect((await change(cookieA, { current: 'first-password-1', pass: 'short' })).status).toBe(400);
    expect((await change(cookieA, { current: 'first-password-1', pass: 'first-password-1' })).status).toBe(400);

    const changed = await change(cookieA, { current: 'first-password-1', pass: 'second-password-2' });
    expect(changed.status).toBe(200);
    expect(recordField(await changed.json(), 'data')).toBe(1);

    // Other session revoked, current session kept.
    expect((await storyboardApi(req('/api/me', { cookie: cookieB }))).status).toBe(401);
    expect((await storyboardApi(req('/api/me', { cookie: cookieA }))).status).toBe(200);

    // Old password no longer works; new one does.
    const oldLogin = await storyboardApi(
      req('/api/auth/login', { method: 'POST', body: { email, pass: 'first-password-1' } }),
    );
    expect(oldLogin.status).toBe(401);
    const newLogin = await storyboardApi(
      req('/api/auth/login', { method: 'POST', body: { email, pass: 'second-password-2' } }),
    );
    expect(newLogin.status).toBe(200);
    const cookieC = sessionCookieOf(newLogin);

    // Session list from A: A (current) + C, exactly one current.
    const list = await storyboardApi(req('/api/auth/sessions', { cookie: cookieA }));
    expect(list.status).toBe(200);
    const sessions = sessionsOf(await list.json());
    expect(sessions).toHaveLength(2);
    expect(sessions.filter((s) => s.current)).toHaveLength(1);

    // Revoke C from A; C is dead afterwards. Bogus id → 404.
    const targetC = sessions.find((s) => !s.current);
    const revokeC = await storyboardApi(
      req('/api/auth/revoke-session', { method: 'POST', body: { id: targetC?.id ?? '' }, cookie: cookieA }),
    );
    expect(revokeC.status).toBe(200);
    expect((await storyboardApi(req('/api/me', { cookie: cookieC }))).status).toBe(401);
    const bogus = await storyboardApi(
      req('/api/auth/revoke-session', { method: 'POST', body: { id: 'deadbeef'.repeat(8) }, cookie: cookieA }),
    );
    expect(bogus.status).toBe(404);

    // Revoking your own current session clears the cookie and signs you out.
    const revokeSelf = await storyboardApi(
      req('/api/auth/revoke-session', {
        method: 'POST',
        body: { id: sessions.find((s) => s.current)?.id ?? '' },
        cookie: cookieA,
      }),
    );
    expect(revokeSelf.status).toBe(200);
    expect(revokeSelf.headers.get('set-cookie') ?? '').toContain('Max-Age=0');
    expect((await storyboardApi(req('/api/me', { cookie: cookieA }))).status).toBe(401);
  });
});

describe('SQLite titles, versions, tags and conflicts', () => {
  const baseNote = { client_key: 'k-ver-1', text: 'versioned note', x: 5, y: 6, w: 220, color: '#ffe9a8' };

  it('stores an explicit title and bumps the version on each save', async () => {
    const cookie = await signup(uniqEmail('titles'));
    const first = await postNotes(cookie, [{ ...baseNote, title: 'Trip budget', version: 0 }]);
    expect(first.status).toBe(200);
    expect(first.body['conflicts']).toBeUndefined();
    const firstNote = notesOf(first.body).find((n) => n['client_key'] === 'k-ver-1');
    expect(firstNote?.['title']).toBe('Trip budget');
    expect(firstNote?.['version']).toBe(1);

    const second = await postNotes(cookie, [{ ...baseNote, text: 'edited', title: 'Trip budget v2', version: 1 }]);
    const secondNote = notesOf(second.body).find((n) => n['client_key'] === 'k-ver-1');
    expect(secondNote?.['text']).toBe('edited');
    expect(secondNote?.['title']).toBe('Trip budget v2');
    expect(secondNote?.['version']).toBe(2);
  });

  it('skips a stale overwrite and reports the conflict instead of clobbering', async () => {
    const cookie = await signup(uniqEmail('conflict'));
    await postNotes(cookie, [{ ...baseNote, text: 'from device A', version: 0 }]);
    const fresh = await postNotes(cookie, [{ ...baseNote, text: 'from device B', version: 1 }]);
    expect(notesOf(fresh.body).find((n) => n['client_key'] === 'k-ver-1')?.['version']).toBe(2);

    // Device A retries with its stale base version (1): must not overwrite.
    const stale = await postNotes(cookie, [{ ...baseNote, text: 'stale overwrite', version: 1 }]);
    expect(stale.body['conflicts']).toEqual(['k-ver-1']);
    const kept = notesOf(stale.body).find((n) => n['client_key'] === 'k-ver-1');
    expect(kept?.['text']).toBe('from device B');
    expect(kept?.['version']).toBe(2);
  });

  it('assigns, lists and removes proper tags', async () => {
    const cookie = await signup(uniqEmail('tags'));
    await postNotes(cookie, [{ ...baseNote, client_key: 'k-tag-1', version: 0 }]);

    const created = await storyboardApi(
      req('/api/tags', { method: 'POST', body: { name: 'Finance' }, cookie }),
    );
    expect(created.status).toBe(200);
    const createdParsed: unknown = await created.json();
    const createdTag = asRecord(asRecord(createdParsed)['tag']);
    const tagId = Number(createdTag['id']);
    expect(tagId).toBeGreaterThan(0);

    const assigned = await storyboardApi(
      req('/api/note-tags', { method: 'POST', body: { client_key: 'k-tag-1', tag: 'Finance' }, cookie }),
    );
    expect(assigned.status).toBe(200);

    const board = await storyboardApi(req('/api/storyboard', { cookie }));
    const boardParsed: unknown = await board.json();
    const boardBody = asRecord(boardParsed);
    const note = notesOf(boardBody).find((n) => n['client_key'] === 'k-tag-1');
    expect(note?.['tags']).toEqual(['Finance']);

    const listed = await storyboardApi(req('/api/tags', { cookie }));
    const listedParsed: unknown = await listed.json();
    const listedTags = asRecord(listedParsed)['tags'];
    const listedRows = Array.isArray(listedTags) ? listedTags.map((item) => asRecord(item)) : [];
    expect(listedRows).toContainEqual({ id: tagId, name: 'Finance', count: 1 });

    const removed = await storyboardApi(
      req('/api/note-tags/remove', { method: 'POST', body: { client_key: 'k-tag-1', tag: 'finance' }, cookie }),
    );
    expect(removed.status).toBe(200);
    const after = await storyboardApi(req('/api/storyboard', { cookie }));
    const afterParsed: unknown = await after.json();
    const afterBody = asRecord(afterParsed);
    expect(notesOf(afterBody).find((n) => n['client_key'] === 'k-tag-1')?.['tags']).toEqual([]);

    const deletedTag = await storyboardApi(
      req('/api/tags/delete', { method: 'POST', body: { id: tagId }, cookie }),
    );
    expect(deletedTag.status).toBe(200);
    const gone = await storyboardApi(
      req('/api/tags/delete', { method: 'POST', body: { id: tagId }, cookie }),
    );
    expect(gone.status).toBe(404);
  });

  it('rejects tag writes without a session', async () => {
    const response = await storyboardApi(
      req('/api/note-tags', { method: 'POST', body: { client_key: 'k-tag-1', tag: 'Finance' } }),
    );
    expect(response.status).toBe(401);
  });
});

async function uploadMedia(cookie: string, kind: string, mime: string, filename: string): Promise<number> {
  const upload = await storyboardApi(
    req('/api/media/upload', { method: 'POST', cookie, body: { kind, mime, size: 4, filename } }),
  );
  expect(upload.status).toBe(200);
  const body = asRecord(await upload.json());
  const mediaId = Number(body['media_id']);
  const uploadUrl = typeof body['upload_url'] === 'string' ? body['upload_url'] : '';
  const put = await storyboardApi(
    new Request(`${ORIGIN}${uploadUrl}`, {
      method: 'PUT',
      headers: { cookie, 'Content-Type': mime },
      body: new Uint8Array([137, 80, 78, 71]),
    }),
  );
  expect(put.status).toBe(200);
  return mediaId;
}

async function getProfile(cookie?: string): Promise<{ status: number; profile: Record<string, unknown> }> {
  const response = await storyboardApi(req('/api/profile', cookie ? { cookie } : {}));
  const parsed: unknown = await response.json();
  return { status: response.status, profile: asRecord(asRecord(parsed)['profile']) };
}


describe('SQLite profile (display name + avatar)', () => {
  it('defaults to an empty profile and requires a session', async () => {
    expect((await getProfile()).status).toBe(401);
    const cookie = await signup(uniqEmail('profile'));
    const { status, profile } = await getProfile(cookie);
    expect(status).toBe(200);
    expect(profile['displayName']).toBe('');
    expect(profile['avatarMediaId']).toBeNull();
    expect(profile['avatarUrl']).toBeNull();
    expect(profile['storage']).toBe('sqlite');
    expect(String(profile['createdAt'])).toContain('T');
  });

  it('saves a trimmed display name and mirrors it on /api/me', async () => {
    const cookie = await signup(uniqEmail('profilename'));
    const save = await storyboardApi(
      req('/api/profile', { method: 'POST', cookie, body: { display_name: '  Aline Mukasa  ' } }),
    );
    expect(save.status).toBe(200);
    expect((await getProfile(cookie)).profile['displayName']).toBe('Aline Mukasa');
    const me = await storyboardApi(req('/api/me', { cookie }));
    const meBody = asRecord(await me.json());
    const meUser = asRecord(meBody['user']);
    expect(meUser['display_name']).toBe('Aline Mukasa');
    expect(meUser['avatar_media_id']).toBeNull();
  });

  it('sets, validates and clears an avatar photo', async () => {
    const cookie = await signup(uniqEmail('profileavatar'));
    const otherCookie = await signup(uniqEmail('profileother'));
    const photoId = await uploadMedia(cookie, 'photo', 'image/png', 'me.png');
    const foreignId = await uploadMedia(otherCookie, 'photo', 'image/png', 'notmine.png');
    const audioId = await uploadMedia(cookie, 'audio', 'audio/webm', 'voice.webm');

    const foreign = await storyboardApi(
      req('/api/profile', { method: 'POST', cookie, body: { avatar_media_id: foreignId } }),
    );
    expect(foreign.status).toBe(400);
    const audio = await storyboardApi(
      req('/api/profile', { method: 'POST', cookie, body: { avatar_media_id: audioId } }),
    );
    expect(audio.status).toBe(400);

    const set = await storyboardApi(
      req('/api/profile', { method: 'POST', cookie, body: { avatar_media_id: photoId } }),
    );
    expect(set.status).toBe(200);
    const after = (await getProfile(cookie)).profile;
    expect(after['avatarMediaId']).toBe(photoId);
    expect(after['avatarUrl']).toBe(`/api/media/${photoId}`);

    const cleared = await storyboardApi(
      req('/api/profile', { method: 'POST', cookie, body: { avatar_media_id: null } }),
    );
    expect(cleared.status).toBe(200);
    expect((await getProfile(cookie)).profile['avatarMediaId']).toBeNull();
  });

  it('rejects empty updates', async () => {
    const cookie = await signup(uniqEmail('profileempty'));
    const response = await storyboardApi(req('/api/profile', { method: 'POST', cookie, body: {} }));
    expect(response.status).toBe(400);
  });
});

describe('SQLite assistant endpoint', () => {
  it('requires auth and degrades to search-only without a provider key', async () => {
    const anon = await storyboardApi(req('/api/assistant', { method: 'POST', body: { question: 'cost?' } }));
    expect(anon.status).toBe(401);

    const savedKeys = ['GROQ_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'OPENROUTER_API_KEY', 'SCYLLA_AI_PROVIDER', 'SCYLLA_AI_MODEL'];
    const stash = new Map(savedKeys.map((k) => [k, process.env[k]]));
    for (const k of savedKeys) delete process.env[k];
    try {
      const cookie = await signup(uniqEmail('assistant'));
      const res = await storyboardApi(
        req('/api/assistant', { method: 'POST', cookie, body: { question: 'cost?', context: [{ key: 'k', text: '450k' }] } }),
      );
      expect(res.status).toBe(200);
      const jsonBody: unknown = await res.json();
      expect(JSON.stringify(jsonBody)).toContain('"search-only"');
      expect(JSON.stringify(jsonBody)).toContain('"answer":null');
    } finally {
      for (const [k, v] of stash) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});
