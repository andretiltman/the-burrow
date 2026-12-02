import { useEffect, useState } from 'react';
import { api, type SessionPayload } from '../api.ts';
import { appHref } from '../base.ts';
import { Masthead } from '../ui.tsx';

const LAST_USERNAME = 'burrow:last-username';

/** What came back from Home Assistant's login page (server/app.ts haSignIn), in words. */
const HA_WORDS: Record<string, string> = {
  ha_expired: 'That sign-in took too long. Try again.',
  ha_failed: "Home Assistant couldn't sign you in just now. Try again.",
  ha_unlinked: "Your Home Assistant user isn't linked to anyone in The Burrow yet. A parent links it in Home Assistant (a person entity named after your Burrow username).",
};

export function SignIn({ onDone }: { onDone: () => void }) {
  const [username, setUsername] = useState(() => localStorage.getItem(LAST_USERNAME) ?? '');
  const [password, setPassword] = useState('');
  const [note, setNote] = useState(() =>
    typeof window === 'undefined' ? '' : HA_WORDS[new URLSearchParams(window.location.search).get('signin') ?? ''] ?? '');
  const [busy, setBusy] = useState(false);
  const [signIn, setSignIn] = useState<SessionPayload['sign_in']>();
  const [password_, setPasswordShown] = useState(false);

  useEffect(() => {
    let live = true;
    api.session().then((s) => { if (live) setSignIn(s.sign_in); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  const ha = signIn?.ha === true;
  const showForm = !ha || password_;

  async function attempt() {
    if (busy) return;
    const normalizedUsername = username.trim().toLowerCase();
    setBusy(true);
    setNote('');
    try {
      await api.signIn(normalizedUsername, password);
      localStorage.setItem(LAST_USERNAME, normalizedUsername);
      onDone();
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'that did not work');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <div className="weave" />
      <div className="inner touch">
        <Masthead sub="sign in" />
        <div className="signin">
          {signIn?.unlinked ? (
            <p className="notice">Home Assistant says you're signed in, but your Home Assistant user isn't linked to anyone in The Burrow yet. A parent links it with a person entity named after your Burrow username.</p>
          ) : null}
          {ha ? (
            <button className="cta" type="button" onClick={() => window.location.assign(appHref('/api/auth/ha/start'))}>
              Sign in with Home Assistant
            </button>
          ) : null}
          {ha && !password_ ? (
            <button className="linkish" type="button" onClick={() => setPasswordShown(true)}>Use a Burrow password instead</button>
          ) : null}
          {showForm ? <form
            aria-busy={busy}
            onSubmit={(event) => {
              event.preventDefault();
              void attempt();
            }}
          >
            <label className="label" htmlFor="signin-username">Username</label>
            <input
              className="field"
              id="signin-username"
              name="username"
              type="text"
              autoFocus
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="first.last"
              required
              value={username}
              onChange={(event) => setUsername(event.currentTarget.value)}
            />
            <label className="label" htmlFor="signin-password">Password</label>
            <input
              className="field"
              id="signin-password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="password"
              required
              value={password}
              onChange={(event) => setPassword(event.currentTarget.value)}
            />
            <button className="cta" type="submit" disabled={busy}>
              {busy ? 'Coming in…' : 'Come in'}
            </button>
          </form> : null}
          <p className="notice" aria-live="polite">{note}</p>
        </div>
      </div>
    </div>
  );
}
