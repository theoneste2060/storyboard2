import { beforeEach, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  getUser: vi.fn(),
  signOut: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  verifyOtp: vi.fn(),
  updateUser: vi.fn(),
}));
const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('@supabase/ssr', async (importOriginal) => ({
  ...await importOriginal<typeof import('@supabase/ssr')>(),
  createServerClient: () => ({ auth, from: db.from }),
}));
import { storyboardApi } from '../lib/storyboard-api.server';

beforeEach(() => vi.resetAllMocks());

function post(path: string, body: object) {
  return storyboardApi(new Request(`http://localhost:8080/api/auth/${path}`, {
    method: 'POST',
    headers: { Origin: 'http://localhost:8080', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }));
}

it('uses the fixed email when only a password is submitted', async () => {
  auth.signInWithPassword.mockResolvedValue({ data: { user: { id: 'owner', email: 'theonestedev@gmail.com' } }, error: null });
  const response = await post('login', { pass: 'test-only-input' });
  expect(response.status).toBe(200);
  expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'theonestedev@gmail.com', password: 'test-only-input' });
});

for (const path of ['login', 'signup']) {
  it(`rejects a different email for ${path} before contacting auth`, async () => {
    expect((await post(path, { email: 'other@example.com', pass: 'test-only-input' })).status).toBe(403);
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    expect(auth.signUp).not.toHaveBeenCalled();
  });
}

it('still requires a password', async () => {
  expect((await post('login', {})).status).toBe(400);
  expect(auth.signInWithPassword).not.toHaveBeenCalled();
});

it('does not expose board access to an existing different account session', async () => {
  auth.getUser.mockResolvedValue({ data: { user: { id: 'other', email: 'other@example.com' } } });
  expect((await storyboardApi(new Request('http://localhost:8080/api/storyboard'))).status).toBe(403);
});

it('allows the fixed account session', async () => {
  auth.getUser.mockResolvedValue({ data: { user: { id: 'owner', email: 'theonestedev@gmail.com' } } });
  const response = await storyboardApi(new Request('http://localhost:8080/api/me'));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ data: 5, user: { id: 'owner', email: 'theonestedev@gmail.com', display_name: '', avatar_media_id: null } });
});

it('sends reset links only to the default email, ignoring supplied email and redirect', async () => {
  auth.resetPasswordForEmail.mockResolvedValue({ error: null });
  expect((await post('reset-request', { email: 'other@example.com', redirect: 'https://other.example' })).status).toBe(200);
  expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('theonestedev@gmail.com', { redirectTo: 'http://localhost:8080/reset-password' });
});

for (const password of ['1'.repeat(8), '1'.repeat(11), '1'.repeat(73), 'a'.repeat(12)]) {
  it(`rejects an invalid numeric password with length ${password.length} before verifying a link`, async () => {
    expect((await post('reset-password', { password, code: 'test-code' })).status).toBe(400);
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
}

it('does not let an ordinary sign-in code change the password', async () => {
  auth.exchangeCodeForSession.mockResolvedValue({ data: { user: { email: 'theonestedev@gmail.com' }, redirectType: null }, error: null });
  expect((await post('reset-password', { password: '1'.repeat(12), code: 'test-code' })).status).toBe(403);
  expect(auth.updateUser).not.toHaveBeenCalled();
});

it('rejects an invalid recovery link', async () => {
  auth.exchangeCodeForSession.mockResolvedValue({ data: { user: null, redirectType: null }, error: { message: 'expired' } });
  expect((await post('reset-password', { password: '1'.repeat(12), code: 'test-code' })).status).toBe(403);
  expect(auth.updateUser).not.toHaveBeenCalled();
});

it('rejects recovery for a different email', async () => {
  auth.verifyOtp.mockResolvedValue({ data: { user: { email: 'other@example.com' } }, error: null });
  expect((await post('reset-password', { password: '1'.repeat(12), token_hash: 'test-hash' })).status).toBe(403);
  expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: 'test-hash', type: 'recovery' });
  expect(auth.updateUser).not.toHaveBeenCalled();
});

for (const length of [12, 72]) {
  it(`updates a ${length}-digit password only after fixed-account recovery and signs out`, async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ data: { user: { email: 'theonestedev@gmail.com' }, redirectType: 'recovery' }, error: null });
    auth.updateUser.mockResolvedValue({ error: null });
    const password = '1'.repeat(length);
    expect((await post('reset-password', { password, code: 'test-code', flow_id: 'test-flow' })).status).toBe(200);
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('test-code', { flowId: 'test-flow' });
    expect(auth.updateUser).toHaveBeenCalledWith({ password });
    expect(auth.signOut).toHaveBeenCalled();
  });
}

it('cannot change a password with a session but no recovery link', async () => {
  expect((await post('reset-password', { password: '1'.repeat(12) })).status).toBe(400);
  expect(auth.updateUser).not.toHaveBeenCalled();
});

it('change-password verifies the current password before updating (Supabase mode)', async () => {
  auth.getUser.mockResolvedValue({ data: { user: { id: 'owner', email: 'theonestedev@gmail.com' } } });
  auth.signInWithPassword.mockResolvedValue({ data: { user: null }, error: { message: 'bad credentials' } });
  const wrong = await post('change-password', { current: 'nope-nope-1', pass: 'new-password-2' });
  expect(wrong.status).toBe(401);
  expect(auth.updateUser).not.toHaveBeenCalled();

  auth.signInWithPassword.mockResolvedValue({ data: { user: { id: 'owner', email: 'theonestedev@gmail.com' } }, error: null });
  auth.updateUser.mockResolvedValue({ data: { user: { id: 'owner' } }, error: null });
  const ok = await post('change-password', { current: 'old-password-1', pass: 'new-password-2' });
  expect(ok.status).toBe(200);
  expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'theonestedev@gmail.com', password: 'old-password-1' });
  expect(auth.updateUser).toHaveBeenCalledWith({ password: 'new-password-2' });
});

it('change-password rejects short or unchanged new passwords (Supabase mode)', async () => {
  auth.getUser.mockResolvedValue({ data: { user: { id: 'owner', email: 'theonestedev@gmail.com' } } });
  expect((await post('change-password', { current: 'old-password-1', pass: 'short' })).status).toBe(400);
  expect((await post('change-password', { current: 'old-password-1', pass: 'old-password-1' })).status).toBe(400);
  expect(auth.updateUser).not.toHaveBeenCalled();
});

it('sessions list is empty in Supabase mode (session mgmt is SQLite-only)', async () => {
  auth.getUser.mockResolvedValue({ data: { user: { id: 'owner', email: 'theonestedev@gmail.com' } } });
  const response = await storyboardApi(new Request('http://localhost:8080/api/auth/sessions'));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ data: 1, sessions: [], storage: 'supabase' });
  const revoke = await post('revoke-session', { id: 'whatever' });
  expect(revoke.status).toBe(501);
});
function profileCall(method: string, body?: object) {
  return storyboardApi(new Request('http://localhost:8080/api/profile', {
    method,
    headers: { Origin: 'http://localhost:8080', 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }));
}

function mockOwnedMedia(id: number | null) {
  const maybeSingle = vi.fn().mockResolvedValue({ data: id === null ? null : { id }, error: null });
  const secondEq = vi.fn(() => ({ maybeSingle }));
  const firstEq = vi.fn(() => ({ eq: secondEq, maybeSingle }));
  db.from.mockReturnValue({ select: vi.fn(() => ({ eq: firstEq })) });
}

const ownerWithMeta = {
  id: 'owner',
  email: 'theonestedev@gmail.com',
  created_at: '2026-01-01T00:00:00.000Z',
  user_metadata: { scylla_display_name: 'Aline', scylla_avatar_media_id: 7 },
};

it('reads the profile from user metadata (Supabase mode)', async () => {
  auth.getUser.mockResolvedValue({ data: { user: ownerWithMeta } });
  const response = await profileCall('GET');
  expect(response.status).toBe(200);
  const body: unknown = await response.json();
  expect(JSON.stringify(body)).toContain('"displayName":"Aline"');
  expect(JSON.stringify(body)).toContain('"avatarMediaId":7');
  expect(JSON.stringify(body)).toContain('"avatarUrl":"/api/media/7"');
  expect(JSON.stringify(body)).toContain('"storage":"supabase"');
});

it('updates the display name via updateUser metadata (Supabase mode)', async () => {
  auth.getUser.mockResolvedValue({ data: { user: ownerWithMeta } });
  auth.updateUser.mockResolvedValue({
    data: { user: { ...ownerWithMeta, user_metadata: { scylla_display_name: 'Bob', scylla_avatar_media_id: 7 } } },
    error: null,
  });
  const response = await profileCall('POST', { display_name: 'Bob' });
  expect(response.status).toBe(200);
  expect(auth.updateUser).toHaveBeenCalledWith({ data: { scylla_display_name: 'Bob' } });
  expect(JSON.stringify(await response.json())).toContain('"displayName":"Bob"');
});

it('sets an owned avatar and rejects an unowned one (Supabase mode)', async () => {
  auth.getUser.mockResolvedValue({ data: { user: ownerWithMeta } });
  mockOwnedMedia(null);
  const denied = await profileCall('POST', { avatar_media_id: 999 });
  expect(denied.status).toBe(400);
  expect(auth.updateUser).not.toHaveBeenCalled();

  mockOwnedMedia(9);
  auth.updateUser.mockResolvedValue({
    data: { user: { ...ownerWithMeta, user_metadata: { scylla_display_name: 'Aline', scylla_avatar_media_id: 9 } } },
    error: null,
  });
  const ok = await profileCall('POST', { avatar_media_id: 9 });
  expect(ok.status).toBe(200);
  expect(auth.updateUser).toHaveBeenCalledWith({ data: { scylla_avatar_media_id: 9 } });
});

it('rejects empty profile updates (Supabase mode)', async () => {
  auth.getUser.mockResolvedValue({ data: { user: ownerWithMeta } });
  expect((await profileCall('POST', {})).status).toBe(400);
  expect(auth.updateUser).not.toHaveBeenCalled();
});
