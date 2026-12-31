import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/integrations/supabase/types'

export const MEDIA_BUCKET = 'storyboard-media'

/** client_key of the server-side pages-store row (hidden from sticky lists/search). */
export const PAGES_STORE_CLIENT_KEY = '__scylla_pages_store__'

export type NoteValign = 'top' | 'middle' | 'bottom' | 'left' | 'right'

export function normalizeNoteValign(value: unknown): NoteValign {
  return value === 'middle' || value === 'bottom' || value === 'left' || value === 'right' ? value : 'top'
}

export type NoteRow = {
  id: number
  client_key: string
  x: number
  y: number
  w: number
  align: 'left' | 'center' | 'right'
  valign: NoteValign
  color: string
  text: string
  date: string | null
  date_show: boolean
  locked: boolean
  image_media_id: number | null
  drawing_media_id: number | null
  audio_media_id: number | null
  deleted?: boolean
  /** Phase 1 / SQLite extras (absent in Supabase only until the schema lands). */
  title?: string
  pinned?: boolean
  favorite?: boolean
  version?: number
  workspace_id?: string | null
  board_id?: string | null
  tags?: string[]
}

// NOTE: note selects below use '*' during the Phase 1 schema transition.
// PostgREST returns every column that exists, so the same query works
// before and after the migration is applied in Lovable (explicit column
// lists would 400 pre-migration, and the generated Database types do not
// know the new columns yet). serializeNote picks the fields it exposes.
// Tighten back to an explicit column list after Lovable regenerates types.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function isIsoDate(value: string) {
  if (!DATE_RE.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function clampInt(value: unknown, fallback: number, min: number, max: number) {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

function toMediaId(value: unknown) {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : null
}

const url = (id: number | null) => (id ? `/api/media/${id}` : null);

export function serializeNote(row: NoteRow) {
  return {
    client_key: row.client_key,
    x: row.x,
    y: row.y,
    w: row.w,
    align: row.align,
    valign: row.valign,
    color: row.color,
    text: row.text,
    date: row.date,
    date_show: row.date_show,
    locked: row.locked,
    image_media_id: row.image_media_id,
    drawing_media_id: row.drawing_media_id,
    audio_media_id: row.audio_media_id,
    image_url: url(row.image_media_id),
    drawing_url: url(row.drawing_media_id),
    audio_url: url(row.audio_media_id),
    deleted: Boolean(row.deleted),
    z: row.id,
    // Title/pin/favourite/version/tags ride along only when the backend
    // provides them (SQLite always; Supabase once Phase 1 schema is applied).
    ...(row.title !== undefined ? { title: row.title } : {}),
    ...(row.version !== undefined ? { version: row.version } : {}),
    ...(row.tags !== undefined ? { tags: row.tags } : {}),
    ...(row.pinned !== undefined ? { pinned: row.pinned } : {}),
    ...(row.favorite !== undefined ? { favorite: row.favorite } : {}),
    ...(row.workspace_id !== undefined ? { workspace_id: row.workspace_id } : {}),
    ...(row.board_id !== undefined ? { board_id: row.board_id } : {}),
  }
}

export function normalizeNote(input: unknown, userId: string, ownedMedia: Set<number>) {
  if (!input || typeof input !== 'object') return null
  const parsed = z.record(z.string(), z.unknown()).safeParse(input);
  if (!parsed.success) return null;
  const raw = parsed.data;
  const clientKey = typeof raw['client_key'] === 'string' ? raw['client_key'].trim().slice(0, 100) : ''
  if (!clientKey) return null

  const align = raw['align'] === 'center' || raw['align'] === 'right' ? raw['align'] : 'left'
  const valign = normalizeNoteValign(raw['valign'])
  const date = typeof raw['date'] === 'string' && isIsoDate(raw['date']) ? raw['date'] : null
  const color =
    typeof raw['color'] === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(raw['color']) ? raw['color'] : '#fff3a6'

  const ownedOrNull = (value: unknown) => {
    const id = toMediaId(value)
    return id && ownedMedia.has(id) ? id : null
  }

  return {
    user_id: userId,
    client_key: clientKey,
    x: clampInt(raw['x'], 60, 0, 100000),
    y: clampInt(raw['y'], 70, 0, 100000),
    w: clampInt(raw['w'], 232, 120, 900),
    align,
    valign,
    color,
    text: typeof raw['text'] === 'string' ? raw['text'].slice(0, 20000) : '',
    date,
    date_show: Boolean(raw['date_show']),
    locked: Boolean(raw['locked']),
    title: typeof raw['title'] === 'string' ? raw['title'].slice(0, 200) : '',
    pinned: Boolean(raw['pinned']),
    favorite: Boolean(raw['favorite']),
    image_media_id: ownedOrNull(raw['image_media_id']),
    drawing_media_id: ownedOrNull(raw['drawing_media_id']),
    audio_media_id: ownedOrNull(raw['audio_media_id']),
    deleted: false,
    updated_at: new Date().toISOString(),
  }
}

export async function ownedMediaIds(supabase: SupabaseClient<Database>, userId: string, ids: number[]) {
  if (ids.length === 0) return new Set<number>()
  const { data, error } = await supabase.from('media').select('id').eq('user_id', userId).in('id', ids)
  if (error) throw error
  return new Set((data ?? []).map((row: { id: number }) => row.id))
}

async function selectNoteRows(
  supabase: SupabaseClient<Database>,
  userId: string,
  deleted: boolean,
): Promise<NoteRow[]> {
  const { data, error } = await supabase.from('notes').select('*')
    .eq('user_id', userId).eq('deleted', deleted)
    .neq('client_key', PAGES_STORE_CLIENT_KEY)
    .order('id', { ascending: !deleted })
  if (error) throw error
  return (data ?? []).map(row => ({
    ...row,
    align: row.align === 'center' || row.align === 'right' ? row.align : 'left',
    valign: normalizeNoteValign(row.valign),
  }))
}

function serializeRows(rows: NoteRow[]) {
  return rows.map(row => serializeNote(row))
}

export async function fetchNotes(supabase: SupabaseClient<Database>, userId: string) {
  const rows = await selectNoteRows(supabase, userId, false)
  await attachSupabaseTags(supabase, rows)
  return serializeRows(rows)
}

export async function fetchDeletedNotes(supabase: SupabaseClient<Database>, userId: string) {
  const rows = await selectNoteRows(supabase, userId, true)
  await attachSupabaseTags(supabase, rows)
  return serializeRows(rows)
}

/** Escape a user term for use inside a Postgres ILIKE pattern (in backslashes). */
export function escapeLikePattern(term: string) {
  return term.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

/**
 * Owner-scoped server-side text search over live notes (no schema change):
 * case-insensitive ILIKE on the note text, newest first, capped at 100.
 */
export async function searchNotesForUser(supabase: SupabaseClient<Database>, userId: string, term: string) {
  const pattern = `%${escapeLikePattern(term)}%`;
  const { data, error } = await supabase.from('notes').select('*')
    .eq('user_id', userId)
    .eq('deleted', false)
    .neq('client_key', PAGES_STORE_CLIENT_KEY)
    .ilike('text', pattern)
    .order('id', { ascending: false })
    .limit(100)
  if (error) throw error
  const rows: NoteRow[] = (data ?? []).map(row => ({
    ...row,
    align: row.align === 'center' || row.align === 'right' ? row.align : 'left',
    valign: normalizeNoteValign(row.valign),
  }))
  await attachSupabaseTags(supabase, rows)
  return serializeRows(rows)
}

// ---------------------------------------------------------------------------
// Phase 1 schema helpers (Supabase mode). These run on the untyped client
// because the generated Database types (Lovable-managed — do not hand-edit)
// only gain the new tables after the migration is applied in Lovable and
// types are regenerated there. Every helper degrades to null/false when the
// schema is absent, so the app keeps working on the legacy columns until
// then; responses are narrowed with Reflect.get like the rest of this file.
// ---------------------------------------------------------------------------

function rowField(row: unknown, field: string): unknown {
  return row && typeof row === 'object' ? Reflect.get(row, field) : undefined
}

function idString(value: unknown): string | null {
  if (typeof value === 'string') return value || null
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return null
}

/** Attach each note's tag names (Phase 1 note_tags). No-op pre-schema. */
async function attachSupabaseTags(supabase: SupabaseClient, rows: NoteRow[]): Promise<void> {
  if (!rows.length) return
  let data: unknown
  try {
    const result = await supabase.from('note_tags').select('note_id, tags(name)').in('note_id', rows.map(r => r.id))
    if (result.error) return
    data = result.data
  } catch {
    return // tag enrichment must never break note fetching
  }
  if (!Array.isArray(data)) return
  const byNote = new Map<number, string[]>()
  for (const join of data) {
    const noteId = rowField(join, 'note_id')
    const rawTag = rowField(join, 'tags')
    const tagName = rowField(Array.isArray(rawTag) ? rawTag[0] : rawTag, 'name')
    if (typeof noteId !== 'number' || typeof tagName !== 'string' || !tagName) continue
    const list = byNote.get(noteId) ?? []
    if (!list.includes(tagName)) list.push(tagName)
    byNote.set(noteId, list)
  }
  for (const row of rows) {
    const tags = byNote.get(row.id)
    if (tags) row.tags = tags
  }
}

async function selectDefaultWorkspaceId(supabase: SupabaseClient, userId: string, create: boolean): Promise<string | null> {
  const found = await supabase.from('workspaces').select('id').eq('owner_id', userId).eq('is_default', true).maybeSingle()
  if (found.error) return null
  const existing = idString(rowField(found.data, 'id'))
  if (existing) return existing
  if (!create) return null
  const created = await supabase.from('workspaces').insert({ owner_id: userId, name: 'Personal', is_default: true }).select('id').single()
  if (!created.error) return idString(rowField(created.data, 'id'))
  // One-default-per-owner index race: another request created it — reselect.
  const again = await supabase.from('workspaces').select('id').eq('owner_id', userId).eq('is_default', true).maybeSingle()
  return again.error ? null : idString(rowField(again.data, 'id'))
}

/** The user's default workspace + board, created on demand post-schema. */
export async function ensureDefaultWorkspaceBoard(supabase: SupabaseClient, userId: string): Promise<{ workspaceId: string; boardId: string } | null> {
  const workspaceId = await selectDefaultWorkspaceId(supabase, userId, true)
  if (!workspaceId) return null
  const found = await supabase.from('boards').select('id').eq('workspace_id', workspaceId).eq('is_default', true).maybeSingle()
  if (found.error) return null
  const existing = idString(rowField(found.data, 'id'))
  if (existing) return { workspaceId, boardId: existing }
  const created = await supabase.from('boards').insert({ workspace_id: workspaceId, owner_id: userId, name: 'Main board', is_default: true }).select('id').single()
  if (!created.error) {
    const boardId = idString(rowField(created.data, 'id'))
    return boardId ? { workspaceId, boardId } : null
  }
  const again = await supabase.from('boards').select('id').eq('workspace_id', workspaceId).eq('is_default', true).maybeSingle()
  const boardId = again.error ? null : idString(rowField(again.data, 'id'))
  return boardId ? { workspaceId, boardId } : null
}

/** Current server versions by client_key; null when the schema is absent. */
export async function fetchNoteVersions(supabase: SupabaseClient, userId: string, clientKeys: string[]): Promise<Map<string, number> | null> {
  if (!clientKeys.length) return new Map<string, number>()
  const { data, error } = await supabase.from('notes').select('client_key, version').eq('user_id', userId).in('client_key', clientKeys)
  if (error || !Array.isArray(data)) return null
  const versions = new Map<string, number>()
  for (const row of data) {
    const key = rowField(row, 'client_key')
    const version = rowField(row, 'version')
    if (typeof key === 'string' && typeof version === 'number') versions.set(key, version)
  }
  return versions
}

const LEGACY_UPSERT_KEYS: ReadonlySet<string> = new Set([
  'user_id', 'client_key', 'x', 'y', 'w', 'align', 'valign', 'color', 'text',
  'date', 'date_show', 'locked', 'image_media_id', 'drawing_media_id',
  'audio_media_id', 'deleted', 'updated_at',
])

/**
 * Upsert note rows; on any schema-mismatch error, retry once with only the
 * pre-Phase-1 columns so sync never hard-breaks while the migration is
 * pending in Lovable.
 */
export async function upsertNoteRows(supabase: SupabaseClient, rows: object[]): Promise<void> {
  if (!rows.length) return
  const first = await supabase.from('notes').upsert(rows, { onConflict: 'user_id,client_key' })
  if (!first.error) return
  const legacyRows = rows.map(row => Object.fromEntries(Object.entries(row).filter(([key]) => LEGACY_UPSERT_KEYS.has(key))))
  const second = await supabase.from('notes').upsert(legacyRows, { onConflict: 'user_id,client_key' })
  if (second.error) throw second.error
}

export type SupabaseTagRow = { id: string; name: string; count: number }

function findTagByName(data: unknown[], wantedLower: string): { id: string; name: string } | null {
  for (const row of data) {
    const id = idString(rowField(row, 'id'))
    const name = rowField(row, 'name')
    if (id && typeof name === 'string' && name.toLowerCase() === wantedLower) return { id, name }
  }
  return null
}

/** Tag list with live-note counts (mirrors SQLite listTags); null pre-schema. */
export async function listSupabaseTags(supabase: SupabaseClient, userId: string): Promise<SupabaseTagRow[] | null> {
  const workspaceId = await selectDefaultWorkspaceId(supabase, userId, false)
  if (!workspaceId) return null
  const { data, error } = await supabase.from('tags').select('id, name').eq('workspace_id', workspaceId).order('name')
  if (error || !Array.isArray(data)) return null
  const tags: SupabaseTagRow[] = []
  for (const row of data) {
    const id = idString(rowField(row, 'id'))
    const name = rowField(row, 'name')
    if (id && typeof name === 'string' && name) tags.push({ id, name, count: 0 })
  }
  if (!tags.length) return tags
  const { data: joins } = await supabase.from('note_tags').select('note_id, tag_id').in('tag_id', tags.map(t => t.id))
  if (!Array.isArray(joins) || !joins.length) return tags
  const noteIdsByTag = new Map<string, number[]>()
  const noteIds: number[] = []
  for (const join of joins) {
    const noteId = rowField(join, 'note_id')
    const tagId = idString(rowField(join, 'tag_id'))
    if (typeof noteId !== 'number' || !tagId) continue
    noteIds.push(noteId)
    const list = noteIdsByTag.get(tagId) ?? []
    list.push(noteId)
    noteIdsByTag.set(tagId, list)
  }
  const { data: live } = await supabase.from('notes').select('id').eq('user_id', userId).eq('deleted', false).in('id', [...new Set(noteIds)])
  const liveIds = new Set<number>()
  if (Array.isArray(live)) {
    for (const row of live) {
      const id = rowField(row, 'id')
      if (typeof id === 'number') liveIds.add(id)
    }
  }
  for (const tag of tags) tag.count = (noteIdsByTag.get(tag.id) ?? []).filter(id => liveIds.has(id)).length
  return tags
}

/** Case-insensitive get-or-create within a workspace; null when unavailable. */
export async function getOrCreateSupabaseTag(supabase: SupabaseClient, userId: string, workspaceId: string, name: string): Promise<{ id: string; name: string } | null> {
  const wanted = name.toLowerCase()
  const { data, error } = await supabase.from('tags').select('id, name').eq('workspace_id', workspaceId)
  if (error || !Array.isArray(data)) return null
  const existing = findTagByName(data, wanted)
  if (existing) return existing
  const created = await supabase.from('tags').insert({ workspace_id: workspaceId, owner_id: userId, name }).select('id, name').single()
  if (!created.error) {
    const id = idString(rowField(created.data, 'id'))
    const createdName = rowField(created.data, 'name')
    if (id && typeof createdName === 'string') return { id, name: createdName }
  }
  const again = await supabase.from('tags').select('id, name').eq('workspace_id', workspaceId)
  if (again.error || !Array.isArray(again.data)) return null
  return findTagByName(again.data, wanted)
}

export async function deleteSupabaseTag(supabase: SupabaseClient, userId: string, tagId: string): Promise<'deleted' | 'missing' | 'unavailable'> {
  const { data, error } = await supabase.from('tags').delete().eq('id', tagId).eq('owner_id', userId).select('id')
  if (error) return 'unavailable'
  return Array.isArray(data) && data.length > 0 ? 'deleted' : 'missing'
}

async function resolveNoteId(supabase: SupabaseClient, userId: string, clientKey: string): Promise<number | null> {
  const { data, error } = await supabase.from('notes').select('id').eq('user_id', userId).eq('client_key', clientKey).maybeSingle()
  if (error || !data) return null
  const id = rowField(data, 'id')
  return typeof id === 'number' ? id : null
}

/** Assign a tag by name (tag auto-created). False only when schema absent. */
export async function assignSupabaseTag(supabase: SupabaseClient, userId: string, clientKey: string, tagName: string): Promise<boolean> {
  const scope = await ensureDefaultWorkspaceBoard(supabase, userId)
  if (!scope) return false
  const tag = await getOrCreateSupabaseTag(supabase, userId, scope.workspaceId, tagName)
  if (!tag) return false
  const noteId = await resolveNoteId(supabase, userId, clientKey)
  if (noteId === null) return true
  await supabase.from('note_tags').insert({ note_id: noteId, tag_id: tag.id })
  return true
}

/** Remove a tag assignment by name. False only when schema absent. */
export async function unassignSupabaseTag(supabase: SupabaseClient, userId: string, clientKey: string, tagName: string): Promise<boolean> {
  const scope = await ensureDefaultWorkspaceBoard(supabase, userId)
  if (!scope) return false
  const { data, error } = await supabase.from('tags').select('id, name').eq('workspace_id', scope.workspaceId)
  if (error || !Array.isArray(data)) return false
  const tag = findTagByName(data, tagName.toLowerCase())
  if (!tag) return true
  const noteId = await resolveNoteId(supabase, userId, clientKey)
  if (noteId === null) return true
  await supabase.from('note_tags').delete().eq('note_id', noteId).eq('tag_id', tag.id)
  return true
}
