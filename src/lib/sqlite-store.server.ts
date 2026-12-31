// SQLite fallback store — used automatically when no Supabase env is
// configured (local/self-hosted runs), or when SCYLLA_DB_MODE=sqlite.
// Mirrors the Supabase schema (users are in addition: the fallback has its
// own accounts + server-side sessions, since there is no Supabase Auth).
// Primary production path stays Supabase; see storyboard-api.server.ts.
//
// node:sqlite / node:fs are loaded with dynamic imports so the Cloudflare
// build (where this path is dormant) never tries to bundle them.
import type { DatabaseSync } from 'node:sqlite';
import { escapeLikePattern, normalizeNoteValign, type NoteRow } from './storyboard';

export type SqliteUser = {
  id: string;
  email: string;
  created_at: string;
  display_name: string;
  avatar_media_id: number | null;
};

export type SqliteNoteUpsert = {
  user_id: string;
  client_key: string;
  x: number;
  y: number;
  w: number;
  align: string;
  valign: string;
  color: string;
  text: string;
  date: string | null;
  date_show: boolean;
  locked: boolean;
  image_media_id: number | null;
  drawing_media_id: number | null;
  audio_media_id: number | null;
  deleted: boolean;
  updated_at: string;
  title: string;
  pinned: boolean;
  favorite: boolean;
};

export type SqliteMediaRow = {
  id: number;
  user_id: string;
  kind: string;
  filename: string;
  mime: string;
  size_bytes: number;
  storage_path: string;
  created_at: string;
};

const SESSION_DAYS = 30;
const PBKDF2_ITERATIONS = 210_000;

export function sqliteDbPath(): string {
  return (
    process.env['SCYLLA_SQLITE_PATH'] ||
    process.env['SQLITE_DB_PATH'] ||
    './data/scylla.sqlite3'
  );
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  avatar_media_id INTEGER REFERENCES media(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  filename TEXT NOT NULL DEFAULT '',
  mime TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  storage_path TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  client_key TEXT NOT NULL,
  x INTEGER NOT NULL DEFAULT 60,
  y INTEGER NOT NULL DEFAULT 70,
  w INTEGER NOT NULL DEFAULT 232,
  align TEXT NOT NULL DEFAULT 'left',
  valign TEXT NOT NULL DEFAULT 'top',
  color TEXT NOT NULL DEFAULT '#fff3a6',
  text TEXT NOT NULL DEFAULT '',
  date TEXT,
  date_show INTEGER NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0,
  image_media_id INTEGER REFERENCES media(id) ON DELETE SET NULL,
  drawing_media_id INTEGER REFERENCES media(id) ON DELETE SET NULL,
  audio_media_id INTEGER REFERENCES media(id) ON DELETE SET NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  pinned INTEGER NOT NULL DEFAULT 0,
  favorite INTEGER NOT NULL DEFAULT 0,
  UNIQUE(user_id, client_key)
);
CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL COLLATE NOCASE,
  created_at TEXT NOT NULL,
  UNIQUE(user_id, name)
);
CREATE TABLE IF NOT EXISTS note_tags (
  user_id TEXT NOT NULL,
  client_key TEXT NOT NULL,
  tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY(user_id, client_key, tag_id)
);
CREATE INDEX IF NOT EXISTS note_tags_tag_idx ON note_tags(tag_id);
CREATE INDEX IF NOT EXISTS tags_owner_idx ON tags(user_id, name);
CREATE INDEX IF NOT EXISTS notes_owner_idx ON notes(user_id, id);
CREATE INDEX IF NOT EXISTS notes_text_idx ON notes(user_id, text);
CREATE INDEX IF NOT EXISTS media_owner_idx ON media(user_id, id);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
`;

let cached: { path: string; db: DatabaseSync } | null = null;
let opening: Promise<DatabaseSync> | null = null;

// Variable specifiers: Vite/Rollup must not try to bundle Node builtins
// (the Cloudflare build has no node:sqlite); the Node runtime resolves
// them natively when the fallback path actually runs.
const SQLITE_SPECIFIER: string = 'node:sqlite';
const FS_SPECIFIER: string = 'node:fs';
const PATH_SPECIFIER: string = 'node:path';

async function openDb(path: string): Promise<DatabaseSync> {
  const sqlite: { DatabaseSync: typeof DatabaseSync } = await import(
    /* @vite-ignore */ SQLITE_SPECIFIER
  );
  if (path !== ':memory:') {
    const fs: typeof import('node:fs') = await import(/* @vite-ignore */ FS_SPECIFIER);
    const nodePath: typeof import('node:path') = await import(/* @vite-ignore */ PATH_SPECIFIER);
    fs.mkdirSync(nodePath.dirname(nodePath.resolve(path)), { recursive: true });
  }
  const db = new sqlite.DatabaseSync(path);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
  db.exec(SCHEMA);
  // Migrate DBs created before title/version existed (CREATE TABLE IF NOT
  // EXISTS above does not retrofit columns on existing notes tables).
  const columns = db.prepare('PRAGMA table_info(notes)').all();
  const names = new Set(columns.map((c) => String(c['name'] ?? '')));
  if (!names.has('title')) db.exec("ALTER TABLE notes ADD COLUMN title TEXT NOT NULL DEFAULT ''");
  if (!names.has('version')) db.exec('ALTER TABLE notes ADD COLUMN version INTEGER NOT NULL DEFAULT 1');
  if (!names.has('pinned')) db.exec('ALTER TABLE notes ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0');
  if (!names.has('favorite')) db.exec('ALTER TABLE notes ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0');
  const userColumns = db.prepare('PRAGMA table_info(users)').all();
  const userNames = new Set(userColumns.map((c) => String(c['name'] ?? '')));
  if (!userNames.has('display_name')) db.exec("ALTER TABLE users ADD COLUMN display_name TEXT NOT NULL DEFAULT ''");
  if (!userNames.has('avatar_media_id')) db.exec('ALTER TABLE users ADD COLUMN avatar_media_id INTEGER REFERENCES media(id) ON DELETE SET NULL');
  return db;
}

export async function getDb(): Promise<DatabaseSync> {
  const path = sqliteDbPath();
  if (cached && cached.path === path) return cached.db;
  if (opening) {
    const db = await opening;
    if (cached?.path === path) return db;
  }
  opening = openDb(path).then((db) => {
    cached = { path, db };
    opening = null;
    return db;
  });
  return opening;
}

/** Test hook: close + forget the cached connection (memory DBs per test). */
export async function resetSqliteStoreForTests(): Promise<void> {
  if (cached) {
    cached.db.close();
    cached = null;
  }
  opening = null;
}

/* ---------- small value converters (sqlite rows are untyped) ---------- */

export function toNum(v: unknown): number {
  const n = typeof v === 'bigint' ? Number(v) : typeof v === 'number' ? v : 0;
  return Number.isFinite(n) ? n : 0;
}
export function toStr(v: unknown): string {
  return typeof v === 'string' ? v : '';
}
function toBool(v: unknown): boolean {
  return v === 1 || v === 1n || v === true;
}
function toNullableNum(v: unknown): number | null {
  return v === null || v === undefined ? null : toNum(v);
}
function toNullableStr(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

type Row = Record<string, unknown>;

function rowToNote(row: Row): NoteRow {
  return {
    id: toNum(row['id']),
    client_key: toStr(row['client_key']),
    x: toNum(row['x']),
    y: toNum(row['y']),
    w: toNum(row['w']),
    align: row['align'] === 'center' || row['align'] === 'right' ? row['align'] : 'left',
    valign: normalizeNoteValign(row['valign']),
    color: toStr(row['color']) || '#fff3a6',
    text: toStr(row['text']),
    date: toNullableStr(row['date']),
    date_show: toBool(row['date_show']),
    locked: toBool(row['locked']),
    image_media_id: toNullableNum(row['image_media_id']),
    drawing_media_id: toNullableNum(row['drawing_media_id']),
    audio_media_id: toNullableNum(row['audio_media_id']),
    deleted: toBool(row['deleted']),
    title: toStr(row['title']),
    version: toNum(row['version']) || 1,
    pinned: toBool(row['pinned']),
    favorite: toBool(row['favorite']),
  };
}

function rowToUser(row: Row): SqliteUser {
  return {
    id: toStr(row['id']),
    email: toStr(row['email']),
    created_at: toStr(row['created_at']),
    display_name: toStr(row['display_name']),
    avatar_media_id: toNullableNum(row['avatar_media_id']),
  };
}

function rowToMedia(row: Row): SqliteMediaRow {
  return {
    id: toNum(row['id']),
    user_id: toStr(row['user_id']),
    kind: toStr(row['kind']),
    filename: toStr(row['filename']),
    mime: toStr(row['mime']),
    size_bytes: toNum(row['size_bytes']),
    storage_path: toStr(row['storage_path']),
    created_at: toStr(row['created_at']),
  };
}

/* ---------- password hashing (WebCrypto PBKDF2 — no node:crypto needed) ---------- */

const encoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(Math.floor(hex.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await globalThis.crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256,
  );
  return new Uint8Array(bits);
}

async function hashPassword(password: string): Promise<string> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt);
  return `pbkdf2:${bytesToHex(salt)}:${bytesToHex(hash)}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const expected = hexToBytes(parts[2] ?? '');
  const actual = await derive(password, hexToBytes(parts[1] ?? ''));
  if (expected.length !== actual.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= (expected[i] ?? 0) ^ (actual[i] ?? 0);
  return diff === 0;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

/* ---------- users ---------- */

/** Creates an account; returns null when the email is already registered. */
export async function createUser(email: string, password: string): Promise<SqliteUser | null> {
  const db = await getDb();
  const existing = db.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE').get(email);
  if (existing) return null;
  const user: SqliteUser = {
    id: globalThis.crypto.randomUUID(),
    email,
    created_at: new Date().toISOString(),
    display_name: '',
    avatar_media_id: null,
  };
  db.prepare('INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)').run(
    user.id,
    email,
    await hashPassword(password),
    user.created_at,
  );
  return user;
}

export async function verifyUser(email: string, password: string): Promise<SqliteUser | null> {
  const db = await getDb();
  const row = db
    .prepare('SELECT id, email, password_hash, created_at, display_name, avatar_media_id FROM users WHERE email = ? COLLATE NOCASE')
    .get(email);
  if (!row) return null;
  if (!(await verifyPassword(password, toStr(row['password_hash'])))) return null;
  return rowToUser(row);
}

export async function countUsers(): Promise<number> {
  const db = await getDb();
  const row = db.prepare('SELECT COUNT(*) AS n FROM users').get();
  return row ? toNum(row['n']) : 0;
}

/** The only account, when exactly one exists (board keypad pass-only login). */
export async function getSingleUser(): Promise<SqliteUser | null> {
  const db = await getDb();
  const rows = db.prepare('SELECT id, email, created_at, display_name, avatar_media_id FROM users LIMIT 2').all();
  return rows.length === 1 && rows[0] ? rowToUser(rows[0]) : null;
}

/* ---------- sessions ---------- */

export async function createSession(userId: string): Promise<string> {
  const db = await getDb();
  const token = bytesToHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    await sha256Hex(token),
    userId,
    expires.toISOString(),
    now.toISOString(),
  );
  return token;
}

export async function getUserBySessionToken(token: string): Promise<SqliteUser | null> {
  if (!token) return null;
  const db = await getDb();
  const hash = await sha256Hex(token);
  const row = db
    .prepare(
      'SELECT u.id, u.email, u.created_at, u.display_name, u.avatar_media_id, s.expires_at AS expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?',
    )
    .get(hash);
  if (!row) return null;
  if (Date.parse(toStr(row['expires_at'])) <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash);
    return null;
  }
  return rowToUser(row);
}

export async function deleteSession(token: string): Promise<void> {
  if (!token) return;
  const db = await getDb();
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(await sha256Hex(token));
}

/** Hash of a raw session token — the public id used to list/revoke sessions. */
export async function sessionTokenHash(rawToken: string): Promise<string> {
  return sha256Hex(rawToken);
}

export async function verifyUserPasswordById(userId: string, password: string): Promise<boolean> {
  const db = await getDb();
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId);
  if (!row) return false;
  return verifyPassword(password, toStr(row['password_hash']));
}

export async function setUserPassword(userId: string, password: string): Promise<void> {
  const db = await getDb();
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(password), userId);
}

/** Partial profile update; `undefined` leaves a field unchanged, null clears the avatar. */
export async function updateUserProfile(
  userId: string,
  patch: { displayName?: string; avatarMediaId?: number | null },
): Promise<SqliteUser | null> {
  const db = await getDb();
  if (patch.displayName !== undefined) {
    db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(patch.displayName, userId);
  }
  if (patch.avatarMediaId !== undefined) {
    db.prepare('UPDATE users SET avatar_media_id = ? WHERE id = ?').run(patch.avatarMediaId, userId);
  }
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  return row ? rowToUser(row) : null;
}

export type SqliteSessionRow = { id: string; created_at: string; expires_at: string };

export async function listSessions(userId: string): Promise<SqliteSessionRow[]> {
  const db = await getDb();
  const rows = db
    .prepare('SELECT token_hash AS id, created_at, expires_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId);
  return rows.map((r) => ({ id: toStr(r['id']), created_at: toStr(r['created_at']), expires_at: toStr(r['expires_at']) }));
}

/** Deletes one of the user's own sessions by its token-hash id. */
export async function deleteSessionById(userId: string, tokenHash: string): Promise<boolean> {
  const db = await getDb();
  const result = db.prepare('DELETE FROM sessions WHERE token_hash = ? AND user_id = ?').run(tokenHash, userId);
  return toNum(result.changes) > 0;
}

/** Signs out every session except the one keeping (raw token passed in). */
export async function deleteOtherSessions(userId: string, keepRawToken: string): Promise<void> {
  const db = await getDb();
  const keepHash = await sha256Hex(keepRawToken);
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(userId, keepHash);
}

/* ---------- notes ---------- */

/** node:sqlite builds vary in db.transaction() — explicit BEGIN/COMMIT is portable. */
function withTransaction(db: DatabaseSync, fn: () => void): void {
  db.exec('BEGIN');
  try {
    fn();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const NOTE_SELECT =
  'SELECT id, client_key, x, y, w, align, valign, color, text, date, date_show, locked, image_media_id, drawing_media_id, audio_media_id, deleted, title, version, pinned, favorite FROM notes';

/** Fills each note's `tags` (names sorted) from note_tags. */
async function attachTags(userId: string, notes: NoteRow[]): Promise<NoteRow[]> {
  if (!notes.length) return notes;
  const db = await getDb();
  const rows = db
    .prepare(
      'SELECT nt.client_key AS client_key, t.name AS name FROM note_tags nt JOIN tags t ON t.id = nt.tag_id WHERE nt.user_id = ? ORDER BY t.name COLLATE NOCASE',
    )
    .all(userId);
  const byKey = new Map<string, string[]>();
  for (const row of rows) {
    const key = toStr(row['client_key']);
    const name = toStr(row['name']);
    if (!key || !name) continue;
    const list = byKey.get(key) ?? [];
    list.push(name);
    byKey.set(key, list);
  }
  return notes.map((n) => ({ ...n, tags: byKey.get(n.client_key) ?? [] }));
}

/**
 * Upserts with optimistic-concurrency conflict detection: when the caller
 * provides a base version (>0) that no longer matches the stored version,
 * that note is skipped (not overwritten) and reported in `conflicts`, so a
 * stale device cannot clobber newer edits. Returns conflicted client_keys.
 */
export async function upsertNotesWithVersions(
  rows: SqliteNoteUpsert[],
  baseVersions: Map<string, number>,
): Promise<string[]> {
  if (!rows.length) return [];
  const db = await getDb();
  const userId = rows[0]?.user_id ?? '';
  const existing = new Map<string, number>();
  const placeholders = rows.map(() => '?').join(', ');
  const found = db
    .prepare(`SELECT client_key, version FROM notes WHERE user_id = ? AND client_key IN (${placeholders})`)
    .all(userId, ...rows.map((r) => r.client_key));
  for (const row of found) existing.set(toStr(row['client_key']), toNum(row['version']) || 1);

  const stmt = db.prepare(
    `INSERT INTO notes (user_id, client_key, x, y, w, align, valign, color, text, date, date_show, locked, image_media_id, drawing_media_id, audio_media_id, deleted, updated_at, title, version, pinned, favorite)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, client_key) DO UPDATE SET
       x = excluded.x, y = excluded.y, w = excluded.w, align = excluded.align,
       valign = excluded.valign, color = excluded.color, text = excluded.text,
       date = excluded.date, date_show = excluded.date_show, locked = excluded.locked,
       image_media_id = excluded.image_media_id, drawing_media_id = excluded.drawing_media_id,
       audio_media_id = excluded.audio_media_id, deleted = excluded.deleted,
       updated_at = excluded.updated_at, title = excluded.title, version = excluded.version,
       pinned = excluded.pinned, favorite = excluded.favorite`,
  );
  const conflicts: string[] = [];
  withTransaction(db, () => {
    for (const r of rows) {
      const current = existing.get(r.client_key);
      const base = baseVersions.get(r.client_key) ?? 0;
      if (current !== undefined && base > 0 && base !== current) {
        conflicts.push(r.client_key);
        continue;
      }
      const version = current === undefined ? 1 : current + 1;
      stmt.run(
        r.user_id, r.client_key, r.x, r.y, r.w, r.align, r.valign, r.color, r.text,
        r.date, r.date_show ? 1 : 0, r.locked ? 1 : 0,
        r.image_media_id, r.drawing_media_id, r.audio_media_id,
        r.deleted ? 1 : 0, r.updated_at, r.title, version, r.pinned ? 1 : 0, r.favorite ? 1 : 0,
      );
    }
  });
  return conflicts;
}

export async function upsertNotes(rows: SqliteNoteUpsert[]): Promise<void> {
  await upsertNotesWithVersions(rows, new Map());
}

export async function listNotes(userId: string, deleted: boolean): Promise<NoteRow[]> {
  const db = await getDb();
  const rows = db
    .prepare(
      `${NOTE_SELECT} WHERE user_id = ? AND deleted = ? ${deleted ? 'ORDER BY id DESC' : 'ORDER BY id ASC'}`,
    )
    .all(userId, deleted ? 1 : 0);
  return attachTags(userId, rows.map(rowToNote));
}

export async function markNotesDeleted(userId: string, clientKeys: string[]): Promise<void> {
  if (!clientKeys.length) return;
  const db = await getDb();
  const stmt = db.prepare(
    "UPDATE notes SET deleted = 1, updated_at = ? WHERE user_id = ? AND client_key = ? AND deleted = 0",
  );
  const now = new Date().toISOString();
  withTransaction(db, () => {
    for (const key of clientKeys) stmt.run(now, userId, key);
  });
}

export async function searchNotes(userId: string, term: string): Promise<NoteRow[]> {
  const db = await getDb();
  const rows = db
    .prepare(
      `${NOTE_SELECT} WHERE user_id = ? AND deleted = 0 AND text LIKE ? ESCAPE '\\' ORDER BY id DESC LIMIT 100`,
    )
    .all(userId, `%${escapeLikePattern(term)}%`);
  return attachTags(userId, rows.map(rowToNote));
}

/* ---------- media ---------- */

export async function insertMedia(input: {
  user_id: string;
  kind: string;
  filename: string;
  mime: string;
  size_bytes: number;
  storage_path: string;
}): Promise<number> {
  const db = await getDb();
  const result = db
    .prepare('INSERT INTO media (user_id, kind, filename, mime, size_bytes, storage_path, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(input.user_id, input.kind, input.filename, input.mime, input.size_bytes, input.storage_path, new Date().toISOString());
  return toNum(result.lastInsertRowid);
}

export async function getMedia(id: number, userId: string): Promise<SqliteMediaRow | null> {
  const db = await getDb();
  const row = db
    .prepare('SELECT id, user_id, kind, filename, mime, size_bytes, storage_path, created_at FROM media WHERE id = ? AND user_id = ?')
    .get(id, userId);
  return row ? rowToMedia(row) : null;
}

export async function ownedMediaIds(userId: string, ids: number[]): Promise<Set<number>> {
  if (!ids.length) return new Set();
  const db = await getDb();
  const placeholders = ids.map(() => '?').join(', ');
  const rows = db
    .prepare(`SELECT id FROM media WHERE user_id = ? AND id IN (${placeholders})`)
    .all(userId, ...ids);
  return new Set(rows.map((r) => toNum(r['id'])));
}

export type MediaDeleteResult =
  | { ok: true; storagePath: string }
  | { ok: false; reason: 'missing' | 'avatar' | 'in-use' };

/**
 * Hard-delete a media blob once nothing live points at it: not the user's
 * avatar and not referenced by any non-deleted note (attachment columns or
 * a drive-file: text marker). Trashed notes keep dangling refs (FK SET NULL
 * clears the columns; a drive-file marker would 404 if restored).
 */
export async function deleteMediaIfUnused(id: number, userId: string): Promise<MediaDeleteResult> {
  const db = await getDb();
  const media = await getMedia(id, userId);
  if (!media) return { ok: false, reason: 'missing' };
  const avatar = db.prepare('SELECT 1 FROM users WHERE id = ? AND avatar_media_id = ?').get(userId, id);
  if (avatar) return { ok: false, reason: 'avatar' };
  const refs = db
    .prepare(
      'SELECT COUNT(*) AS n FROM notes WHERE user_id = ? AND deleted = 0 AND (image_media_id = ? OR drawing_media_id = ? OR audio_media_id = ? OR text LIKE ?)',
    )
    .get(userId, id, id, id, `%drive-file:${id}:%`);
  if (toNum(refs?.['n'] ?? 0) > 0) return { ok: false, reason: 'in-use' };
  db.prepare('DELETE FROM media WHERE id = ? AND user_id = ?').run(id, userId);
  return { ok: true, storagePath: media.storage_path };
}

/**
 * Permanently delete notes (Trash "delete forever"): removes the rows and
 * returns every media id they referenced so the caller can clean up blobs
 * that are now unused.
 */
export async function hardDeleteNotes(
  userId: string,
  clientKeys: string[],
): Promise<{ deleted: number; mediaIds: number[] }> {
  if (!clientKeys.length) return { deleted: 0, mediaIds: [] };
  const db = await getDb();
  const placeholders = clientKeys.map(() => '?').join(', ');
  const rows = db
    .prepare(
      `SELECT image_media_id, drawing_media_id, audio_media_id, text FROM notes WHERE user_id = ? AND client_key IN (${placeholders})`,
    )
    .all(userId, ...clientKeys);
  const mediaIds = new Set<number>();
  for (const row of rows) {
    for (const field of ['image_media_id', 'drawing_media_id', 'audio_media_id']) {
      const id = toNullableNum(row[field]);
      if (id) mediaIds.add(id);
    }
    const text = typeof row['text'] === 'string' ? row['text'] : '';
    for (const m of text.matchAll(/drive-file:(\d+):/gi)) mediaIds.add(Number(m[1]));
  }
  let deleted = 0;
  withTransaction(db, () => {
    const info = db
      .prepare(`DELETE FROM notes WHERE user_id = ? AND client_key IN (${placeholders})`)
      .run(userId, ...clientKeys);
    deleted = toNum(info.changes);
  });
  return { deleted, mediaIds: [...mediaIds] };
}
