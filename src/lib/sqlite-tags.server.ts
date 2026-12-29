import { getDb, toNum, toStr } from './sqlite-store.server';

/* ---------- tags ---------- */

export type SqliteTag = { id: number; name: string; count: number };

export async function listTags(userId: string): Promise<SqliteTag[]> {
  const db = await getDb();
  const rows = db
    .prepare(
      `SELECT t.id AS id, t.name AS name, COUNT(n.id) AS count
       FROM tags t
       LEFT JOIN note_tags nt ON nt.tag_id = t.id AND nt.user_id = t.user_id
       LEFT JOIN notes n ON n.user_id = t.user_id AND n.client_key = nt.client_key AND n.deleted = 0
       WHERE t.user_id = ?
       GROUP BY t.id, t.name
       ORDER BY t.name COLLATE NOCASE`,
    )
    .all(userId);
  return rows.map((r) => ({ id: toNum(r['id']), name: toStr(r['name']), count: toNum(r['count']) }));
}

export async function getOrCreateTagId(userId: string, name: string): Promise<number> {
  const db = await getDb();
  db.prepare('INSERT OR IGNORE INTO tags (user_id, name, created_at) VALUES (?, ?, ?)').run(
    userId,
    name,
    new Date().toISOString(),
  );
  const row = db.prepare('SELECT id FROM tags WHERE user_id = ? AND name = ? COLLATE NOCASE').get(userId, name);
  return row ? toNum(row['id']) : 0;
}

export async function assignTag(userId: string, clientKey: string, tagName: string): Promise<void> {
  const tagId = await getOrCreateTagId(userId, tagName);
  if (!tagId) return;
  const db = await getDb();
  db.prepare('INSERT OR IGNORE INTO note_tags (user_id, client_key, tag_id) VALUES (?, ?, ?)').run(
    userId,
    clientKey,
    tagId,
  );
}

export async function unassignTag(userId: string, clientKey: string, tagName: string): Promise<void> {
  const db = await getDb();
  const row = db.prepare('SELECT id FROM tags WHERE user_id = ? AND name = ? COLLATE NOCASE').get(userId, tagName);
  if (!row) return;
  db.prepare('DELETE FROM note_tags WHERE user_id = ? AND client_key = ? AND tag_id = ?').run(
    userId,
    clientKey,
    toNum(row['id']),
  );
}

export async function deleteTag(userId: string, tagId: number): Promise<boolean> {
  const db = await getDb();
  const result = db.prepare('DELETE FROM tags WHERE id = ? AND user_id = ?').run(tagId, userId);
  return toNum(result.changes) > 0;
}
