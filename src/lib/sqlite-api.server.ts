// SQLite fallback API — same endpoint contract as storyboard-api.server.ts
// (board JS + dashboard depend on it), backed by sqlite-store.server.ts.
// Activated only when Supabase env is absent (or SCYLLA_DB_MODE=sqlite):
// accounts, server-side sessions (httpOnly cookie), notes, pages-store,
// search, trash and locally-stored media files.
import { z } from 'zod';
import {
  normalizeNote,
  serializeNote,
  PAGES_STORE_CLIENT_KEY,
} from './storyboard';
import { handleAssistant } from './assistant-api.server';
import {
  createSession,
  createUser,
  deleteOtherSessions,
  deleteSession,
  deleteSessionById,
  deleteMediaIfUnused,
  getMedia,
  hardDeleteNotes,
  getSingleUser,
  getUserBySessionToken,
  insertMedia,
  listNotes,
  listSessions,
  markNotesDeleted,
  ownedMediaIds,
  searchNotes,
  sessionTokenHash,
  setUserPassword,
  updateUserProfile,
  upsertNotes,
  upsertNotesWithVersions,
  verifyUser,
  verifyUserPasswordById,
  type SqliteNoteUpsert,
  type SqliteUser,
} from './sqlite-store.server';
import { assignTag, deleteTag, getOrCreateTagId, listTags, unassignTag } from './sqlite-tags.server';

function sqliteProfileBody(target: SqliteUser) {
  return {
    email: target.email,
    displayName: target.display_name,
    avatarMediaId: target.avatar_media_id,
    avatarUrl: target.avatar_media_id ? `/api/media/${target.avatar_media_id}` : null,
    createdAt: target.created_at,
    storage: 'sqlite',
  };
}

const SESSION_COOKIE = 'scylla_session';
const SESSION_MAX_AGE = 30 * 24 * 60 * 60;

// Keep in sync with the Supabase path in storyboard-api.server.ts.
const IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/avif'];
const AUDIO_MIMES = ['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/aac', 'audio/m4a', 'audio/x-m4a'];
const VIDEO_MIMES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo', 'video/3gpp', 'video/mpeg'];
const FILE_MIMES = [
  'application/pdf', 'text/plain', 'text/csv', 'text/markdown', 'application/json',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.presentation',
  'application/rtf', 'application/zip', 'application/x-zip-compressed', 'application/vnd.rar',
  'application/x-rar-compressed', 'application/x-7z-compressed',
];

/* ---------- cookies / session ---------- */

function cookieToken(request: Request): string {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === SESSION_COOKIE) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return '';
}

function sessionCookie(request: Request, token: string): string {
  const secure = new URL(request.url).protocol === 'https:';
  const base = `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; Max-Age=${SESSION_MAX_AGE}`;
  return secure ? `${base}; SameSite=None; Secure; Partitioned` : `${base}; SameSite=Lax`;
}

function clearSessionCookie(request: Request): string {
  const secure = new URL(request.url).protocol === 'https:';
  const base = `${SESSION_COOKIE}=; HttpOnly; Path=/; Max-Age=0`;
  return secure ? `${base}; SameSite=None; Secure; Partitioned` : `${base}; SameSite=Lax`;
}

async function sessionUser(request: Request): Promise<SqliteUser | null> {
  return getUserBySessionToken(cookieToken(request));
}

/* ---------- local media files ---------- */

// Variable specifiers keep Vite/Rollup out of Node builtins (see
// sqlite-store.server.ts); the Node runtime resolves them at call time.
const FS_PROMISES_SPECIFIER: string = 'node:fs/promises';
const PATH_SPECIFIER: string = 'node:path';

async function mediaFilePath(storagePath: string): Promise<string> {
  const nodePath: typeof import('node:path') = await import(/* @vite-ignore */ PATH_SPECIFIER);
  const root = process.env['SCYLLA_MEDIA_DIR'] || './data/media';
  // storage_path is server-generated (`<userId>/<uuid>`); split-join keeps
  // it separator-safe without any client-controlled segments.
  return nodePath.join(root, ...storagePath.split('/'));
}

async function writeMediaFile(storagePath: string, bytes: Uint8Array): Promise<void> {
  const fs: typeof import('node:fs/promises') = await import(/* @vite-ignore */ FS_PROMISES_SPECIFIER);
  const nodePath: typeof import('node:path') = await import(/* @vite-ignore */ PATH_SPECIFIER);
  const target = await mediaFilePath(storagePath);
  await fs.mkdir(nodePath.dirname(target), { recursive: true });
  await fs.writeFile(target, bytes);
}

async function readMediaFile(storagePath: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const fs: typeof import('node:fs/promises') = await import(/* @vite-ignore */ FS_PROMISES_SPECIFIER);
  try {
    return new Uint8Array(await fs.readFile(await mediaFilePath(storagePath)));
  } catch {
    return null;
  }
}

async function removeMediaFile(storagePath: string): Promise<void> {
  const fs: typeof import('node:fs/promises') = await import(/* @vite-ignore */ FS_PROMISES_SPECIFIER);
  try {
    await fs.rm(await mediaFilePath(storagePath), { force: true });
  } catch {
    /* blob already gone — the row deletion is what counts */
  }
}

/* ---------- main handler ---------- */

export async function sqliteStoryboardApi(request: Request): Promise<Response> {
  const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Scylla-DB': 'sqlite-fallback' });
  const url = new URL(request.url);
  const json = (value: unknown, status = 200) => {
    headers.set('Content-Type', 'application/json');
    return new Response(JSON.stringify(value), { status, headers });
  };
  try {
    if (request.method !== 'GET' && request.method !== 'PUT' && request.headers.get('origin') !== url.origin) {
      return json({ error: 'Request not allowed' }, 403);
    }
    if (url.pathname === '/auth/callback') {
      headers.set('Location', '/login');
      return new Response(null, { status: 303, headers });
    }

    // Media blob upload (PUT from the client after /api/media/upload).
    const blobMatch = url.pathname.match(/^\/api\/media\/blob\/(\d+)$/);
    if (blobMatch && request.method === 'PUT') {
      const user = await sessionUser(request);
      if (!user) return json({ data: 0, error: 'Not signed in' }, 401);
      const media = await getMedia(Number(blobMatch[1]), user.id);
      if (!media) return json({ error: 'Not found' }, 404);
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (bytes.length === 0 || bytes.length > 25 * 1024 * 1024) return json({ error: 'File too large (25 MB max)' }, 413);
      await writeMediaFile(media.storage_path, bytes);
      return json({ ok: true });
    }

    const bodyText = request.method === 'POST' ? await request.text() : '';
    if (new TextEncoder().encode(bodyText).length > 2 * 1024 * 1024) return json({ error: 'Request too large' }, 413);
    let body: Record<string, unknown> = {};
    if (bodyText) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(bodyText);
      } catch {
        return json({ error: 'Bad request' }, 400);
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return json({ error: 'Bad request' }, 400);
      const checked = z.record(z.string(), z.unknown()).safeParse(parsed);
      if (!checked.success) return json({ error: 'Bad request' }, 400);
      body = checked.data;
    }

    /* ----- auth: signup / login / logout ----- */
    if (url.pathname === '/api/auth/signup' || url.pathname === '/api/auth/login') {
      const password = typeof body['pass'] === 'string' ? body['pass'] : typeof body['password'] === 'string' ? body['password'] : '';
      if (!password) return json({ data: 0, error: 'Enter your password.' }, 400);
      const suppliedEmail = typeof body['email'] === 'string' ? body['email'].trim().toLowerCase() : '';
      if (url.pathname.endsWith('signup')) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(suppliedEmail)) {
          return json({ data: 0, error: 'Enter a valid email address.' }, 400);
        }
        if (password.length < 8 || password.length > 72) {
          return json({ data: 0, error: 'Password must be between 8 and 72 characters.' }, 400);
        }
        const user = await createUser(suppliedEmail, password);
        if (!user) return json({ data: 0, error: 'An account with this email already exists. Sign in instead.' }, 409);
        const token = await createSession(user.id);
        headers.append('Set-Cookie', sessionCookie(request, token));
        return json({ data: 5, user: { id: user.id, email: user.email } });
      }
      // Login: explicit email wins; pass-only works when exactly one
      // account exists (the board keypad submits password only).
      let email = suppliedEmail;
      if (!email) {
        const single = await getSingleUser();
        if (!single) return json({ data: 0, error: 'Enter your email.' }, 400);
        email = single.email;
      }
      const user = await verifyUser(email, password);
      if (!user) return json({ data: 0, error: 'Wrong email or password.' }, 401);
      const token = await createSession(user.id);
      headers.append('Set-Cookie', sessionCookie(request, token));
      return json({ data: 5, user: { id: user.id, email: user.email } });
    }

    if (url.pathname === '/api/auth/reset-request' || url.pathname === '/api/auth/reset-password') {
      return json(
        { error: 'Email password reset is not available in SQLite fallback mode (no email is configured).' },
        400,
      );
    }

    /* ----- everything below requires a session ----- */
    const user = await sessionUser(request);
    if (!user) return json({ data: 0, error: 'Not signed in' }, 401);

    if (url.pathname === '/api/auth/logout') {
      await deleteSession(cookieToken(request));
      headers.append('Set-Cookie', clearSessionCookie(request));
      return json({ data: 1 });
    }
    if (url.pathname === '/api/auth/change-password') {
      const current = typeof body['current'] === 'string' ? body['current'] : typeof body['current_pass'] === 'string' ? body['current_pass'] : '';
      const next = typeof body['pass'] === 'string' ? body['pass'] : typeof body['password'] === 'string' ? body['password'] : '';
      if (!current) return json({ data: 0, error: 'Enter your current password.' }, 400);
      if (next.length < 8 || next.length > 72) return json({ data: 0, error: 'New password must be between 8 and 72 characters.' }, 400);
      if (next === current) return json({ data: 0, error: 'Choose a different password.' }, 400);
      if (!(await verifyUserPasswordById(user.id, current))) return json({ data: 0, error: 'Current password is wrong.' }, 401);
      await setUserPassword(user.id, next);
      await deleteOtherSessions(user.id, cookieToken(request));
      return json({ data: 1, message: 'Password changed. Other sessions were signed out.' });
    }
    if (url.pathname === '/api/auth/sessions') {
      const currentHash = await sessionTokenHash(cookieToken(request));
      const sessions = (await listSessions(user.id)).map((s) => ({ ...s, current: s.id === currentHash }));
      return json({ data: 1, sessions });
    }
    if (url.pathname === '/api/auth/revoke-session') {
      const id = typeof body['id'] === 'string' ? body['id'] : '';
      if (!id) return json({ data: 0, error: 'Missing session id.' }, 400);
      const removed = await deleteSessionById(user.id, id);
      if (!removed) return json({ data: 0, error: 'Session not found.' }, 404);
      if (id === (await sessionTokenHash(cookieToken(request)))) {
        headers.append('Set-Cookie', clearSessionCookie(request));
      }
      return json({ data: 1 });
    }
    if (url.pathname === '/api/me') {
      return json({
        data: 5,
        user: { id: user.id, email: user.email, display_name: user.display_name, avatar_media_id: user.avatar_media_id },
        storage: 'sqlite',
      });
    }
    if (url.pathname === '/api/assistant') {
      if (request.method !== 'POST') return json({ data: 0, error: 'Method not allowed.' }, 405);
      const reply = await handleAssistant(body);
      return json(reply.payload, reply.status);
    }
    if (url.pathname === '/api/profile') {
      if (request.method === 'POST') {
        const patch: { displayName?: string; avatarMediaId?: number | null } = {};
        if ('display_name' in body) {
          if (typeof body['display_name'] !== 'string') return json({ data: 0, error: 'Bad display name.' }, 400);
          patch.displayName = body['display_name'].trim().slice(0, 60);
        }
        if ('avatar_media_id' in body) {
          const rawAvatar = body['avatar_media_id'];
          if (rawAvatar === null) {
            patch.avatarMediaId = null;
          } else {
            const avatarId = Number(rawAvatar);
            if (!Number.isInteger(avatarId) || avatarId <= 0) return json({ data: 0, error: 'Bad avatar image.' }, 400);
            const media = await getMedia(avatarId, user.id);
            if (!media || media.kind !== 'photo') return json({ data: 0, error: 'That image does not belong to your account.' }, 400);
            patch.avatarMediaId = avatarId;
          }
        }
        if (patch.displayName === undefined && patch.avatarMediaId === undefined) {
          return json({ data: 0, error: 'Nothing to update.' }, 400);
        }
        const updated = await updateUserProfile(user.id, patch);
        return json({ data: 1, profile: sqliteProfileBody(updated ?? user) });
      }
      return json({ data: 1, profile: sqliteProfileBody(user) });
    }
    if (url.pathname === '/api/trash/delete' && request.method === 'POST') {
      // Permanent delete ("delete forever" / empty trash): hard-remove the
      // rows, then drop any media blobs that are now unused.
      let keys = (Array.isArray(body['client_keys']) ? body['client_keys'] : [])
        .filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 100)
        .slice(0, 1000);
      if (body['all'] === true) {
        const trashed = await listNotes(user.id, true);
        keys = trashed.map((n) => n.client_key).filter((k) => k !== PAGES_STORE_CLIENT_KEY);
      }
      const { deleted, mediaIds } = await hardDeleteNotes(user.id, keys);
      for (const mediaId of mediaIds) {
        const gone = await deleteMediaIfUnused(mediaId, user.id);
        if (gone.ok) await removeMediaFile(gone.storagePath);
      }
      return json({ data: 1, deleted });
    }
    if (url.pathname === '/api/trash') {
      return json({ data: 1, notes: (await listNotes(user.id, true)).map(serializeNote) });
    }
    if (url.pathname === '/api/search') {
      const term = (url.searchParams.get('q') ?? '').trim().slice(0, 200);
      if (!term) return json({ data: 1, notes: [] });
      return json({ data: 1, notes: (await searchNotes(user.id, term)).map(serializeNote) });
    }
    if (url.pathname === '/api/pages-store') {
      if (request.method === 'POST') {
        const raw = typeof body['store'] === 'string' ? body['store'] : '';
        if (!raw || raw.length > 200000) return json({ error: 'Bad pages store' }, 400);
        try {
          JSON.parse(raw);
        } catch {
          return json({ error: 'Bad pages store' }, 400);
        }
        const row = normalizeNote({ client_key: PAGES_STORE_CLIENT_KEY, text: raw }, user.id, new Set<number>());
        if (!row) return json({ error: 'Bad pages store' }, 400);
        await upsertNotes([{ ...row, title: '' }]);
        return json({ data: 1, store: raw });
      }
      const rows = await listNotes(user.id, false);
      const stored = rows.find((r) => r.client_key === PAGES_STORE_CLIENT_KEY);
      return json({ data: 1, store: stored ? stored.text : null });
    }
    let storyboardConflicts: string[] | null = null;
    if (url.pathname === '/api/storyboard') {
      if (request.method === 'POST') {
        const input = Array.isArray(body['notes']) ? body['notes'].slice(0, 1000) : [];
        const deleted = Array.isArray(body['deleted'])
          ? body['deleted'].filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 100).slice(0, 1000)
          : [];
        const referenced = input.flatMap((item: unknown) => {
          if (!item || typeof item !== 'object') return [];
          return ['image_media_id', 'drawing_media_id', 'audio_media_id']
            .map((field) => Number(Reflect.get(item, field)))
            .filter((id) => Number.isInteger(id) && id > 0);
        });
        const owned = await ownedMediaIds(user.id, referenced);
        if (deleted.length) await markNotesDeleted(user.id, deleted);
        const rows: SqliteNoteUpsert[] = input.flatMap((item: unknown) => {
          const row = normalizeNote(item, user.id, owned);
          if (!row) return [];
          const rawTitle = item && typeof item === 'object' ? Reflect.get(item, 'title') : undefined;
          return [{ ...row, title: typeof rawTitle === 'string' ? rawTitle.slice(0, 200) : '' }];
        });
        // Optimistic concurrency: clients echo the version they last saw;
        // a stale base version means another device saved first — skip the
        // overwrite and report the conflict with the server-truth response.
        const baseVersions = new Map<string, number>();
        for (const item of input) {
          if (!item || typeof item !== 'object') continue;
          const key = Reflect.get(item, 'client_key');
          const ver = Number(Reflect.get(item, 'version'));
          if (typeof key === 'string' && Number.isFinite(ver) && ver > 0) baseVersions.set(key, Math.floor(ver));
        }
        storyboardConflicts = await upsertNotesWithVersions(rows, baseVersions);
      }
      const rows = (await listNotes(user.id, false)).filter((r) => r.client_key !== PAGES_STORE_CLIENT_KEY);
      const serialized = rows.map(serializeNote);
      return storyboardConflicts && storyboardConflicts.length > 0
        ? json({ data: 1, notes: serialized, conflicts: storyboardConflicts })
        : json({ data: 1, notes: serialized });
    }
    if (url.pathname === '/api/tags') {
      if (request.method === 'POST') {
        const name = typeof body['name'] === 'string' ? body['name'].trim().slice(0, 40) : '';
        if (!name) return json({ error: 'Enter a tag name.' }, 400);
        const id = await getOrCreateTagId(user.id, name);
        return json({ data: 1, tag: { id, name } });
      }
      return json({ data: 1, tags: await listTags(user.id) });
    }
    if (url.pathname === '/api/tags/delete') {
      const id = Number(body['id']);
      if (!Number.isInteger(id) || id <= 0) return json({ error: 'Bad tag id' }, 400);
      const removed = await deleteTag(user.id, id);
      return removed ? json({ data: 1 }) : json({ error: 'Tag not found' }, 404);
    }
    if (url.pathname === '/api/note-tags' || url.pathname === '/api/note-tags/remove') {
      const clientKey = typeof body['client_key'] === 'string' ? body['client_key'].slice(0, 100) : '';
      const name = typeof body['tag'] === 'string' ? body['tag'].trim().slice(0, 40) : '';
      if (!clientKey || !name) return json({ error: 'Bad tag assignment' }, 400);
      if (url.pathname.endsWith('/remove')) await unassignTag(user.id, clientKey, name);
      else await assignTag(user.id, clientKey, name);
      return json({ data: 1 });
    }
    if (url.pathname === '/api/media/upload') {
      const kind = body['kind'] === 'audio' ? 'audio' : body['kind'] === 'drawing' ? 'drawing' : body['kind'] === 'video' ? 'video' : body['kind'] === 'file' ? 'file' : 'photo';
      const mime = typeof body['mime'] === 'string' ? (body['mime'].split(';')[0] || '').toLowerCase() : '';
      const allowed = kind === 'audio' ? AUDIO_MIMES : kind === 'video' ? VIDEO_MIMES : kind === 'file' ? FILE_MIMES : IMAGE_MIMES;
      if (!allowed.includes(mime)) return json({ error: 'Unsupported file type' }, 400);
      const size = Number(body['size']);
      if (!Number.isInteger(size) || size <= 0 || size > 25 * 1024 * 1024) return json({ error: 'File too large (25 MB max)' }, 413);
      const filename = typeof body['filename'] === 'string' ? body['filename'].slice(0, 120) : '';
      const mediaId = await insertMedia({
        user_id: user.id,
        kind,
        filename,
        mime,
        size_bytes: size,
        storage_path: `${user.id}/${globalThis.crypto.randomUUID()}`,
      });
      return json({ ok: true, media_id: mediaId, upload_url: `/api/media/blob/${mediaId}` });
    }
    if (url.pathname.startsWith('/api/media/') && request.method === 'DELETE') {
      const id = Number(url.pathname.split('/').pop());
      if (!Number.isInteger(id) || id <= 0) return json({ error: 'Not found' }, 404);
      const gone = await deleteMediaIfUnused(id, user.id);
      if (!gone.ok) {
        if (gone.reason === 'missing') return json({ error: 'Not found' }, 404);
        return json(
          { error: gone.reason === 'avatar' ? 'That file is your profile photo — change it first.' : 'That file is still used by another sticky.' },
          409,
        );
      }
      await removeMediaFile(gone.storagePath);
      return json({ data: 1 });
    }
    if (url.pathname.startsWith('/api/media/') && request.method === 'GET') {
      const id = Number(url.pathname.split('/').pop());
      if (!Number.isInteger(id) || id <= 0) return json({ error: 'Not found' }, 404);
      const media = await getMedia(id, user.id);
      if (!media) return json({ error: 'Not found' }, 404);
      const bytes = await readMediaFile(media.storage_path);
      if (!bytes) return json({ error: 'Not found' }, 404);
      headers.set('Content-Type', media.mime);
      headers.set('Content-Disposition', media.filename ? `inline; filename="${media.filename.replace(/"/g, '')}"` : 'inline');
      headers.set('Cache-Control', 'private, max-age=300');
      return new Response(bytes, { status: 200, headers });
    }
    return json({ error: 'Not found' }, 404);
  } catch (error) {
    console.error('SQLite fallback request failed', error instanceof Error ? error.message : 'Service error');
    return json({ error: 'Could not complete this request. Please try again.' }, 500);
  }
}
