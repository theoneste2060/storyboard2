import { z } from 'zod';
import type { Database } from '@/integrations/supabase/types';
import { createServerClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr';
import { fetchDeletedNotes, fetchNotes, normalizeNote, ownedMediaIds, searchNotesForUser, MEDIA_BUCKET, PAGES_STORE_CLIENT_KEY, ensureDefaultWorkspaceBoard, fetchNoteVersions, upsertNoteRows, listSupabaseTags, getOrCreateSupabaseTag, deleteSupabaseTag, assignSupabaseTag, unassignSupabaseTag } from './storyboard';
import { signupErrorMessage } from './signup-error';
import { handleAssistant } from './assistant-api.server';

const BOARD_EMAIL = 'theonestedev@gmail.com';

// Profile fields live in auth user_metadata in Supabase mode
// (scylla_display_name / scylla_avatar_media_id) until a profiles table
// lands with the Phase 1 schema. Mirrors the SQLite users columns.
function profileFields(u: { user_metadata?: Record<string, unknown> } | null | undefined) {
  const meta = u?.user_metadata ?? {};
  const avatar = Number(meta['scylla_avatar_media_id']);
  return {
    display_name: typeof meta['scylla_display_name'] === 'string' ? meta['scylla_display_name'] : '',
    avatar_media_id: Number.isInteger(avatar) && avatar > 0 ? avatar : null,
  };
}

export async function storyboardApi(request: Request): Promise<Response> {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  const url = new URL(request.url);
  const key = process.env['SUPABASE_PUBLISHABLE_KEY'] || import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'];
  const backend = process.env['SUPABASE_URL'] || import.meta.env['VITE_SUPABASE_URL'];
  // Fallback DB: no Supabase configured (local/self-hosted) → SQLite with
  // built-in accounts/sessions. SCYLLA_DB_MODE=sqlite|supabase overrides.
  const dbMode = process.env['SCYLLA_DB_MODE'];
  if (dbMode === 'sqlite' || (dbMode !== 'supabase' && (!backend || !key))) {
    const { sqliteStoryboardApi } = await import('./sqlite-api.server');
    return sqliteStoryboardApi(request);
  }
  const supabase = createServerClient<Database>(backend, key, {
    cookies: {
      getAll: () => parseCookieHeader(request.headers.get('cookie') || '').map(({ name, value }) => ({ name, value: value || '' })),
      setAll: (cookies) => cookies.forEach(({ name, value, options }) => headers.append('Set-Cookie', serializeCookieHeader(name, value, { ...options, httpOnly: true, sameSite: url.protocol === 'https:' ? 'none' : 'lax', secure: url.protocol === 'https:', partitioned: url.protocol === 'https:', path: '/' }))),
    },
    global: { fetch: (input, init) => {
      const h = new Headers(init?.headers);
      if (key.startsWith('sb_') && h.get('Authorization') === `Bearer ${key}`) h.delete('Authorization');
      h.set('apikey', key);
      return fetch(input, { ...init, headers: h });
    } },
  });
  const json = (value: unknown, status = 200) => {
    headers.set('Content-Type', 'application/json');
    return new Response(JSON.stringify(value), { status, headers });
  };
  try {
    if (request.method !== 'GET' && request.headers.get('origin') !== url.origin) return json({ error: 'Request not allowed' }, 403);
    if (url.pathname === '/auth/callback') {
      const code = url.searchParams.get('code');
      const hash = url.searchParams.get('token_hash');
      const result = code ? await supabase.auth.exchangeCodeForSession(code) : hash ? await supabase.auth.verifyOtp({ token_hash: hash, type: 'email' }) : null;
      if (result && !result.error && result.data.user?.email?.toLowerCase() !== BOARD_EMAIL) {
        await supabase.auth.signOut();
        headers.set('Location', '/board?auth=error');
        return new Response(null, { status: 303, headers });
      }
      headers.set('Location', result && !result.error ? '/dashboard' : '/board?auth=error');
      return new Response(null, { status: 303, headers });
    }
    const bodyText = request.method === 'POST' ? await request.text() : '';
    if (new TextEncoder().encode(bodyText).length > 2 * 1024 * 1024) return json({ error: 'Request too large' }, 413);
    let body: Record<string, unknown> = {};
    if (bodyText) {
      const parsed: unknown = JSON.parse(bodyText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return json({ error: 'Bad request' }, 400);
      body = z.record(z.string(), z.unknown()).parse(parsed);
    }
    if (url.pathname === '/api/auth/reset-request') {
      const { error } = await supabase.auth.resetPasswordForEmail(BOARD_EMAIL, { redirectTo: `${url.origin}/reset-password` });
      if (error) return json({ error: 'Could not send the reset link. Please try again later.' }, 400);
      return json({ message: 'If the account exists, a reset link has been sent to theonestedev@gmail.com. Open it in this same browser.' });
    }
    if (url.pathname === '/api/auth/reset-password') {
      const password = typeof body['password'] === 'string' ? body['password'] : '';
      if (!/^[0-9]{12,72}$/.test(password)) return json({ error: 'Choose a numeric password of 12–72 digits.' }, 400);
      const code = typeof body['code'] === 'string' ? body['code'] : '';
      const hash = typeof body['token_hash'] === 'string' ? body['token_hash'] : '';
      const flowId = typeof body['flow_id'] === 'string' ? body['flow_id'] : '';
      if (!code && !hash) return json({ error: 'Open a new password reset link from your email.' }, 400);
      const result = code
        ? await supabase.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined)
        : await supabase.auth.verifyOtp({ token_hash: hash, type: 'recovery' });
      const recovery = !code || ('redirectType' in result.data && result.data.redirectType === 'recovery');
      if (result.error || !recovery || result.data.user?.email?.toLowerCase() !== BOARD_EMAIL) {
        await supabase.auth.signOut();
        return json({ error: 'This reset link is invalid or expired. Request a new link and open it in the same browser.' }, 403);
      }
      const { error } = await supabase.auth.updateUser({ password });
      await supabase.auth.signOut();
      if (error) return json({ error: error.code === 'weak_password'
        ? 'This password is too easy to guess or has appeared in a data breach. Request a new link and choose different, unique digits.'
        : 'Could not change the password. Request a new reset link and try again.' }, 400);
      return json({ message: 'Password updated. Return to the keypad and unlock with your new password.' });
    }
    if (url.pathname === '/api/auth/login' || url.pathname === '/api/auth/signup') {
      const email = BOARD_EMAIL;
      if (body['email'] !== undefined && (typeof body['email'] !== 'string' || body['email'].trim().toLowerCase() !== BOARD_EMAIL)) return json({ data: 0, error: 'This board uses a fixed account.' }, 403);
      const password = typeof body['pass'] === 'string' ? body['pass'] : '';
      if (!password) return json({ data: 0, error: 'Enter your password.' }, 400);
      if (url.pathname.endsWith('signup')) {
        if (password.length < 8 || password.length > 72) return json({ data: 0, error: 'Password must be between 8 and 72 characters.' }, 400);
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${url.origin}/auth/callback` } });
        if (error) return json({ data: 0, error: signupErrorMessage(error) }, 400);
        if (!data.session) return json({ data: 2, message: 'Check your email to confirm your account, then sign in.' });
        return json({ data: 5, user: { id: data.user?.id, email: data.user?.email, ...profileFields(data.user) } });
      }
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.user) return json({ data: 0, error: 'Wrong email or password, or email not yet confirmed.' }, 401);
      return json({ data: 5, user: { id: data.user.id, email: data.user.email, ...profileFields(data.user) } });
    }
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return json({ data: 0, error: 'Not signed in' }, 401);
    if (url.pathname === '/api/auth/logout') {
      await supabase.auth.signOut();
      return json({ data: 1 });
    }
    if (url.pathname === '/api/auth/change-password') {
      const current = typeof body['current'] === 'string' ? body['current'] : typeof body['current_pass'] === 'string' ? body['current_pass'] : '';
      const next = typeof body['pass'] === 'string' ? body['pass'] : typeof body['password'] === 'string' ? body['password'] : '';
      if (!current) return json({ data: 0, error: 'Enter your current password.' }, 400);
      if (next.length < 8 || next.length > 72) return json({ data: 0, error: 'New password must be between 8 and 72 characters.' }, 400);
      if (next === current) return json({ data: 0, error: 'Choose a different password.' }, 400);
      const { error: verifyError } = await supabase.auth.signInWithPassword({ email: BOARD_EMAIL, password: current });
      if (verifyError) return json({ data: 0, error: 'Current password is wrong.' }, 401);
      const { error } = await supabase.auth.updateUser({ password: next });
      if (error) return json({ data: 0, error: signupErrorMessage(error) }, 400);
      return json({ data: 1, message: 'Password changed.' });
    }
    if (url.pathname === '/api/auth/sessions') return json({ data: 1, sessions: [], storage: 'supabase' });
    if (url.pathname === '/api/auth/revoke-session') return json({ error: 'Session management is only available in local (SQLite) mode.' }, 501);
    if (user.email?.toLowerCase() !== BOARD_EMAIL) return json({ data: 0, error: 'This board uses a fixed account.' }, 403);
    if (url.pathname === '/api/profile') {
      const profileBody = (u: typeof user) => {
        const fields = profileFields(u);
        return {
          email: u.email ?? '',
          displayName: fields.display_name,
          avatarMediaId: fields.avatar_media_id,
          avatarUrl: fields.avatar_media_id ? `/api/media/${fields.avatar_media_id}` : null,
          createdAt: u.created_at ?? '',
          storage: 'supabase',
        };
      };
      if (request.method === 'POST') {
        const data: Record<string, unknown> = {};
        if ('display_name' in body) {
          if (typeof body['display_name'] !== 'string') return json({ data: 0, error: 'Bad display name.' }, 400);
          data['scylla_display_name'] = body['display_name'].trim().slice(0, 60);
        }
        if ('avatar_media_id' in body) {
          const rawAvatar = body['avatar_media_id'];
          if (rawAvatar === null) {
            data['scylla_avatar_media_id'] = null;
          } else {
            const avatarId = Number(rawAvatar);
            if (!Number.isInteger(avatarId) || avatarId <= 0) return json({ data: 0, error: 'Bad avatar image.' }, 400);
            const { data: owned } = await supabase.from('media').select('id').eq('user_id', user.id).eq('id', avatarId).maybeSingle();
            if (!owned) return json({ data: 0, error: 'That image does not belong to your account.' }, 400);
            data['scylla_avatar_media_id'] = avatarId;
          }
        }
        if (!Object.keys(data).length) return json({ data: 0, error: 'Nothing to update.' }, 400);
        const { data: updated, error } = await supabase.auth.updateUser({ data });
        if (error) return json({ data: 0, error: signupErrorMessage(error) }, 400);
        return json({ data: 1, profile: profileBody(updated.user ?? user) });
      }
      return json({ data: 1, profile: profileBody(user) });
    }
    if (url.pathname === '/api/me') return json({ data: 5, user: { id: user.id, email: user.email, ...profileFields(user) } });
    if (url.pathname === '/api/assistant') {
      if (request.method !== 'POST') return json({ data: 0, error: 'Method not allowed.' }, 405);
      const reply = await handleAssistant(body);
      return json(reply.payload, reply.status);
    }
    if (url.pathname === '/api/trash/delete' && request.method === 'POST') {
      // Permanent delete: hard-remove rows, then drop now-unused media blobs.
      let keys = (Array.isArray(body['client_keys']) ? body['client_keys'] : [])
        .filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 100)
        .slice(0, 1000);
      if (body['all'] === true) {
        const trashed = await fetchDeletedNotes(supabase, user.id);
        keys = trashed.map((n) => n.client_key).filter((k) => k !== PAGES_STORE_CLIENT_KEY);
      }
      const { data: doomed } = keys.length
        ? await supabase.from('notes').select('client_key,image_media_id,drawing_media_id,audio_media_id,text').eq('user_id', user.id).in('client_key', keys)
        : { data: [] as { image_media_id: number | null; drawing_media_id: number | null; audio_media_id: number | null; text: string | null }[] };
      const mediaIds = new Set<number>();
      for (const row of doomed ?? []) {
        for (const refId of [row.image_media_id, row.drawing_media_id, row.audio_media_id])
          if (refId) mediaIds.add(refId);
        for (const m of (row.text ?? '').matchAll(/drive-file:(\d+):/gi)) mediaIds.add(Number(m[1]));
      }
      if (keys.length) await supabase.from('notes').delete().eq('user_id', user.id).in('client_key', keys);
      for (const mediaId of mediaIds) {
        if (profileFields(user).avatar_media_id === mediaId) continue;
        const { data: refs } = await supabase.from('notes').select('client_key').eq('user_id', user.id).eq('deleted', false).or(`image_media_id.eq.${mediaId},drawing_media_id.eq.${mediaId},audio_media_id.eq.${mediaId}`).limit(1);
        if (refs?.length) continue;
        const { data: textRefs } = await supabase.from('notes').select('client_key').eq('user_id', user.id).eq('deleted', false).like('text', `%drive-file:${mediaId}:%`).limit(1);
        if (textRefs?.length) continue;
        const { data: media } = await supabase.from('media').select('storage_path').eq('id', mediaId).eq('user_id', user.id).maybeSingle();
        if (!media) continue;
        await supabase.storage.from(MEDIA_BUCKET).remove([media.storage_path]);
        await supabase.from('media').delete().eq('id', mediaId).eq('user_id', user.id);
      }
      return json({ data: 1, deleted: (doomed ?? []).length });
    }
    if (url.pathname === '/api/trash') return json({ data: 1, notes: await fetchDeletedNotes(supabase, user.id) });
    if (url.pathname === '/api/search') {
      const term = (url.searchParams.get('q') ?? '').trim().slice(0, 200);
      if (!term) return json({ data: 1, notes: [] });
      return json({ data: 1, notes: await searchNotesForUser(supabase, user.id, term) });
    }
    if (url.pathname === '/api/pages-store') {
      // Board pages (Main/Kilanja/... + per-sticky assignments) synced across
      // devices as one JSON blob in a hidden notes row; last-write-wins is
      // decided client-side by the embedded updatedAt timestamp.
      if (request.method === 'POST') {
        const raw = typeof body['store'] === 'string' ? body['store'] : ''
        if (!raw || raw.length > 200000) return json({ error: 'Bad pages store' }, 400)
        try { JSON.parse(raw) } catch { return json({ error: 'Bad pages store' }, 400) }
        const row = normalizeNote({ client_key: PAGES_STORE_CLIENT_KEY, text: raw }, user.id, new Set<number>())
        if (!row) return json({ error: 'Bad pages store' }, 400)
        await upsertNoteRows(supabase, [row])
        return json({ data: 1, store: raw })
      }
      const { data, error } = await supabase.from('notes').select('text').eq('user_id', user.id).eq('client_key', PAGES_STORE_CLIENT_KEY).eq('deleted', false).maybeSingle()
      if (error) throw error
      return json({ data: 1, store: data && typeof data.text === 'string' ? data.text : null })
    }
    if (url.pathname === '/api/tags' || url.pathname === '/api/tags/delete' || url.pathname === '/api/note-tags' || url.pathname === '/api/note-tags/remove') {
      // Phase 1 tags (tags/note_tags), workspace-scoped. Until the schema is
      // applied in Lovable the helpers report unavailable and we keep the
      // previous graceful behaviour (empty list on GET, 501 on writes).
      const tagsUnavailable = () => json({ error: 'Tags are only available in local (SQLite) mode until the Phase 1 schema is applied.' }, 501);
      if (url.pathname === '/api/tags' && request.method === 'GET') {
        const tags = await listSupabaseTags(supabase, user.id);
        return json({ data: 1, tags: tags ?? [], storage: 'supabase' });
      }
      if (url.pathname === '/api/tags' && request.method === 'POST') {
        const name = typeof body['name'] === 'string' ? body['name'].trim().slice(0, 40) : '';
        if (!name) return json({ error: 'Enter a tag name.' }, 400);
        const scope = await ensureDefaultWorkspaceBoard(supabase, user.id);
        if (!scope) return tagsUnavailable();
        const tag = await getOrCreateSupabaseTag(supabase, user.id, scope.workspaceId, name);
        if (!tag) return tagsUnavailable();
        return json({ data: 1, tag: { id: tag.id, name: tag.name } });
      }
      if (url.pathname === '/api/tags/delete') {
        const rawId = body['id'];
        const id = typeof rawId === 'string' && rawId ? rawId : (typeof rawId === 'number' && Number.isFinite(rawId) ? String(rawId) : '');
        if (!id) return json({ error: 'Bad tag id' }, 400);
        const result = await deleteSupabaseTag(supabase, user.id, id);
        if (result === 'unavailable') return tagsUnavailable();
        if (result === 'missing') return json({ error: 'Tag not found' }, 404);
        return json({ data: 1 });
      }
      const clientKey = typeof body['client_key'] === 'string' ? body['client_key'].slice(0, 100) : '';
      const tagName = typeof body['tag'] === 'string' ? body['tag'].trim().slice(0, 40) : '';
      if (!clientKey || !tagName) return json({ error: 'Bad tag assignment' }, 400);
      const ok = url.pathname.endsWith('/remove')
        ? await unassignSupabaseTag(supabase, user.id, clientKey, tagName)
        : await assignSupabaseTag(supabase, user.id, clientKey, tagName);
      if (!ok) return tagsUnavailable();
      return json({ data: 1 });
    }
    if (url.pathname === '/api/storyboard') {
      const storyboardConflicts: string[] = [];
      if (request.method === 'POST') {
        const input = Array.isArray(body['notes']) ? body['notes'].slice(0, 1000) : [];
        const deleted = Array.isArray(body['deleted']) ? body['deleted'].filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 100).slice(0, 1000) : [];
        const referenced = input.flatMap((item: unknown) => {
          if (!item || typeof item !== 'object') return [];
          return ['image_media_id','drawing_media_id','audio_media_id'].map(field => Number(Reflect.get(item, field))).filter(id => Number.isInteger(id) && id > 0);
        });
        const owned = await ownedMediaIds(supabase, user.id, referenced);
        if (deleted.length) {
          const { error } = await supabase.from('notes').update({ deleted: true }).eq('user_id', user.id).in('client_key', deleted);
          if (error) throw error;
        }
        const rows = input.map(item => normalizeNote(item, user.id, owned)).filter(row => row !== null);
        if (rows.length) {
          // Optimistic concurrency (mirrors SQLite mode): clients echo the
          // version they last saw; a stale base version means another device
          // saved first — skip the overwrite and report the conflict. When
          // the Phase 1 schema is absent (versions unavailable) we fall back
          // to the plain upsert, exactly like pre-schema behaviour.
          const baseVersions = new Map<string, number>();
          for (const item of input) {
            if (!item || typeof item !== 'object') continue;
            const key = Reflect.get(item, 'client_key');
            const ver = Number(Reflect.get(item, 'version'));
            if (typeof key === 'string' && Number.isFinite(ver) && ver > 0) baseVersions.set(key, Math.floor(ver));
          }
          const currentVersions = await fetchNoteVersions(supabase, user.id, rows.map(r => r.client_key));
          if (currentVersions) {
            const scope = await ensureDefaultWorkspaceBoard(supabase, user.id);
            const accepted: object[] = [];
            for (const row of rows) {
              const current = currentVersions.get(row.client_key);
              const base = baseVersions.get(row.client_key) ?? 0;
              if (current !== undefined && base > 0 && base !== current) {
                storyboardConflicts.push(row.client_key);
                continue;
              }
              accepted.push({ ...row, version: current === undefined ? 1 : current + 1, ...(scope ? { workspace_id: scope.workspaceId, board_id: scope.boardId } : {}) });
            }
            if (accepted.length) await upsertNoteRows(supabase, accepted);
          } else {
            await upsertNoteRows(supabase, rows);
          }
        }
      }
      const storyboardNotes = await fetchNotes(supabase, user.id);
      return json(storyboardConflicts.length > 0 ? { data: 1, notes: storyboardNotes, conflicts: storyboardConflicts } : { data: 1, notes: storyboardNotes });
    }
    if (url.pathname === '/api/media/upload') {
      const imageMimes = ['image/png','image/jpeg','image/webp','image/gif','image/bmp','image/avif'];
      const audioMimes = ['audio/webm','audio/mp4','audio/mpeg','audio/ogg','audio/wav','audio/x-wav','audio/aac','audio/m4a','audio/x-m4a'];
      const videoMimes = ['video/mp4','video/webm','video/quicktime','video/x-msvideo','video/3gpp','video/mpeg'];
      const fileMimes = [
        'application/pdf','text/plain','text/csv','text/markdown','application/json',
        'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'application/vnd.oasis.opendocument.text','application/vnd.oasis.opendocument.spreadsheet','application/vnd.oasis.opendocument.presentation',
        'application/rtf','application/zip','application/x-zip-compressed','application/vnd.rar','application/x-rar-compressed','application/x-7z-compressed',
      ];
      const kind = body['kind'] === 'audio' ? 'audio' : body['kind'] === 'drawing' ? 'drawing' : body['kind'] === 'video' ? 'video' : body['kind'] === 'file' ? 'file' : 'photo';
      const mime = typeof body['mime'] === 'string' ? (body['mime'].split(';')[0] || '').toLowerCase() : '';
      const allowed = kind === 'audio' ? audioMimes : kind === 'video' ? videoMimes : kind === 'file' ? fileMimes : imageMimes;
      if (!allowed.includes(mime)) return json({ error: 'Unsupported file type' }, 400);
      const size = Number(body['size']);
      if (!Number.isInteger(size) || size <= 0 || size > 25*1024*1024) return json({ error: 'File too large (25 MB max)' }, 413);
      const path = `${user.id}/${crypto.randomUUID()}`;
      const filename = typeof body['filename'] === 'string' ? body['filename'].slice(0,120) : '';
      const { data, error } = await supabase.from('media').insert({ user_id: user.id, kind, filename, mime, size_bytes: size, storage_path: path }).select('id').single();
      if (error || !data) throw error;
      const { data: signed, error: signError } = await supabase.storage.from(MEDIA_BUCKET).createSignedUploadUrl(path);
      if (signError || !signed) {
        await supabase.from('media').delete().eq('id', data.id).eq('user_id',user.id);
        throw signError;
      }
      return json({ ok: true, media_id: data.id, upload_url: signed.signedUrl });
    }
    if (url.pathname.startsWith('/api/media/')) {
      const id = Number(url.pathname.split('/').pop());
      if (!Number.isInteger(id) || id <= 0) return json({ error: 'Not found' }, 404);
      if (request.method === 'DELETE') {
        // Hard-delete the blob once nothing live points at it (see SQLite path).
        const { data: owned } = await supabase.from('media').select('storage_path').eq('id', id).eq('user_id', user.id).maybeSingle();
        if (!owned) return json({ error: 'Not found' }, 404);
        if (profileFields(user).avatar_media_id === id) return json({ error: 'That file is your profile photo — change it first.' }, 409);
        const { data: refs } = await supabase.from('notes').select('client_key').eq('user_id', user.id).eq('deleted', false).or(`image_media_id.eq.${id},drawing_media_id.eq.${id},audio_media_id.eq.${id}`).limit(1);
        const { data: textRefs } = refs?.length ? { data: [] as { client_key: string }[] } : await supabase.from('notes').select('client_key').eq('user_id', user.id).eq('deleted', false).like('text', `%drive-file:${id}:%`).limit(1);
        if (refs?.length || textRefs?.length) return json({ error: 'That file is still used by another sticky.' }, 409);
        await supabase.storage.from(MEDIA_BUCKET).remove([owned.storage_path]);
        await supabase.from('media').delete().eq('id', id).eq('user_id', user.id);
        return json({ data: 1 });
      }
      const { data } = await supabase.from('media').select('storage_path').eq('id',id).eq('user_id',user.id).maybeSingle();
      if (!data) return json({ error: 'Not found' },404);
      const { data: signed, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrl(data.storage_path, 60);
      if (error || !signed) return json({ error: 'Not found' },404);
      headers.set('Location', signed.signedUrl);
      return new Response(null, { status: 302, headers });
    }
    return json({ error: 'Not found' }, 404);
  } catch (error) {
    console.error('Storyboard request failed', error instanceof Error ? error.message : 'Service error');
    return json({ error: 'Could not complete this request. Please try again.' }, 500);
  }
}
