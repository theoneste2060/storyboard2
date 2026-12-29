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
  /** SQLite-fallback extras (absent in Supabase mode until Phase 1 schema). */
  title?: string
  version?: number
  tags?: string[]
}

const NOTE_COLUMNS =
  'id, client_key, x, y, w, align, valign, color, text, date, date_show, locked, image_media_id, drawing_media_id, audio_media_id'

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
    // Title/version/tags ride along only when the backend provides them
    // (SQLite fallback today; Supabase after the Phase 1 schema lands).
    ...(row.title !== undefined ? { title: row.title } : {}),
    ...(row.version !== undefined ? { version: row.version } : {}),
    ...(row.tags !== undefined ? { tags: row.tags } : {}),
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

export async function fetchNotes(supabase: SupabaseClient<Database>, userId: string) {
  const { data, error } = await supabase
    .from('notes')
    .select(NOTE_COLUMNS)
    .eq('user_id', userId)
    .eq('deleted', false)
    .neq('client_key', PAGES_STORE_CLIENT_KEY)
    .order('id', { ascending: true })
  if (error) throw error
  return (data ?? []).map(row => serializeNote({
    ...row,
    align: row.align === 'center' || row.align === 'right' ? row.align : 'left',
    valign: normalizeNoteValign(row.valign),
  }))
}

export async function fetchDeletedNotes(supabase: SupabaseClient<Database>, userId: string) {
  const { data, error } = await supabase
    .from('notes')
    .select(`${NOTE_COLUMNS}, deleted`)
    .eq('user_id', userId)
    .eq('deleted', true)
    .neq('client_key', PAGES_STORE_CLIENT_KEY)
    .order('id', { ascending: false })
  if (error) throw error
  return (data ?? []).map(row => serializeNote({
    ...row,
    align: row.align === 'center' || row.align === 'right' ? row.align : 'left',
    valign: normalizeNoteValign(row.valign),
  }))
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
  const { data, error } = await supabase
    .from('notes')
    .select(`${NOTE_COLUMNS}, deleted`)
    .eq('user_id', userId)
    .eq('deleted', false)
    .neq('client_key', PAGES_STORE_CLIENT_KEY)
    .ilike('text', pattern)
    .order('id', { ascending: false })
    .limit(100)
  if (error) throw error
  return (data ?? []).map(row => serializeNote({
    ...row,
    align: row.align === 'center' || row.align === 'right' ? row.align : 'left',
    valign: normalizeNoteValign(row.valign),
  }))
}
