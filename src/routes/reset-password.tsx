import { useEffect, useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';

export const Route = createFileRoute('/reset-password')({
  head: () => ({ meta: [
    { title: 'Reset keypad password — story-board' },
    { name: 'description', content: 'Set a new numeric password for your private story-board.' },
    { property: 'og:title', content: 'Reset keypad password — story-board' },
    { property: 'og:description', content: 'Set a new numeric password for your private story-board.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
    { name: 'robots', content: 'noindex' },
    { name: 'referrer', content: 'no-referrer' },
  ] }),
  component: ResetPassword,
});

function ResetPassword() {
  const [link, setLink] = useState({ code: '', token_hash: '', flow_id: '' });
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const type = params.get('type') || hash.get('type');
    setLink({ code: params.get('code') || '', token_hash: type === 'recovery' ? params.get('token_hash') || hash.get('token_hash') || '' : '', flow_id: params.get('sb_flow_id') || '' });
    window.history.replaceState(null, '', '/reset-password');
    setReady(true);
  }, []);
  const validLink = Boolean(link.code || link.token_hash);
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!/^[0-9]{12,72}$/.test(password)) { setMessage('Choose a numeric password of 12–72 digits.'); return; }
    if (password !== confirmation) { setMessage('The passwords do not match.'); return; }
    setBusy(true);
    setMessage('Updating password…');
    try {
      const response = await fetch('/api/auth/reset-password', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...link, password }) });
      const result: unknown = await response.json();
      const text = result && typeof result === 'object' ? Reflect.get(result, response.ok ? 'message' : 'error') : null;
      setMessage(typeof text === 'string' ? text : 'Could not update the password. Request a new reset link.');
      if (response.ok) { setDone(true); setPassword(''); setConfirmation(''); setLink({ code: '', token_hash: '', flow_id: '' }); }
    } catch { setMessage('Could not reach the server. Request a new link if retrying fails.'); }
    finally { setBusy(false); }
  }
  return <main className="keypad-recovery">
    <div className="keypad-recovery-form">
      <h1>Set keypad password</h1>
      <p>Use 12–72 unique digits. Avoid dates and repeated numbers.</p>
      {!ready ? <p role="status">Checking reset link…</p> : !validLink && !done ? <p role="status">Open a new password reset link from your email in the same browser where you requested it.</p> : null}
      {ready && validLink && !done && <form onSubmit={submit}>
        <label htmlFor="newPassword">New numeric password</label>
        <input id="newPassword" type={visible ? 'text' : 'password'} inputMode="numeric" autoComplete="new-password" maxLength={72} value={password} onChange={event => setPassword(event.target.value)} required />
        <label htmlFor="confirmPassword">Confirm numeric password</label>
        <input id="confirmPassword" type={visible ? 'text' : 'password'} inputMode="numeric" autoComplete="new-password" maxLength={72} value={confirmation} onChange={event => setConfirmation(event.target.value)} required />
        <button type="button" onClick={() => setVisible(!visible)} aria-pressed={visible}>{visible ? 'Hide passwords' : 'Show passwords'}</button>
        <button type="submit" disabled={busy}>{busy ? 'Updating…' : 'Save keypad password'}</button>
      </form>}
      <p role="status">{message}</p>
      <Link to="/board" reloadDocument>Return to keypad</Link>
    </div>
  </main>;
}