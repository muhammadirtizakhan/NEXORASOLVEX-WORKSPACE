import { ClerkLoaded, ClerkLoading, SignIn, SignUp, SignOutButton, useAuth } from '@clerk/react';
import { ClipboardList, FolderKanban, Layers3, FileCheck2, Moon, ShieldCheck, Sun, UserRound } from 'lucide-react';
import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { toggleTheme } from '../features/themeSlice';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useApi, useAction } from '../app/api';
import { button, input, muted, secondary } from '../app/ui';
import './access.css';

import { inviteKey } from '../app/invitation';

function AccessFrame({ children }) {
  const theme = useSelector(state => state.theme.theme);
  const dispatch = useDispatch();
  return <main className="access-page">
    <aside className="access-brand" aria-label="About Nexora Solvex">
      <div className="access-wordmark">
        <span className="access-mark"><Layers3 size={24} aria-hidden="true" /></span>
        <span>Nexora Solvex<small>Company workspace</small></span>
      </div>
      <div className="access-intro">
        <h2>Manage work from plan to delivery.</h2>
        <p>Plan projects, track assignments, and review work with your team.</p>
      </div>
      <ul className="access-capabilities" aria-label="Workspace features">
        <li><FolderKanban size={15} aria-hidden="true" /> Projects</li>
        <li><ClipboardList size={15} aria-hidden="true" /> Task tracking</li>
        <li><FileCheck2 size={15} aria-hidden="true" /> Work reviews</li>
      </ul>
    </aside>
    <section className="access-content">
      <button className="access-theme" type="button" aria-label="Toggle theme" onClick={() => dispatch(toggleTheme())}>
        {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
      </button>
      <div className="access-form">{children}</div>
    </section>
  </main>;
}

const clerkAppearance = {
  variables: {
    colorBackground: 'var(--glass-solid)',
    colorForeground: 'var(--ink)',
    colorMutedForeground: 'var(--ink-muted)',
    colorInput: 'var(--control)',
    colorInputForeground: 'var(--ink)',
    colorPrimary: 'var(--accent)',
    colorPrimaryForeground: 'var(--access-button-ink)',
    colorBorder: 'var(--line)',
    colorDanger: 'var(--access-danger)',
    fontFamily: 'Outfit, sans-serif',
    borderRadius: '10px',
  },
  elements: {
    rootBox: 'access-clerk-shell',
    cardBox: 'access-clerk-shell',
    card: 'access-clerk-card',
    formButtonPrimary: 'access-clerk-action',
    formFieldInput: 'access-clerk-input',
    formFieldLabel: 'access-clerk-label',
    socialButtonsBlockButton: 'access-clerk-social',
    footer: { background: 'transparent' },
  },
};

const initialSignInAppearance = {
  ...clerkAppearance,
  elements: {
    ...clerkAppearance.elements,
    headerTitle: { display: 'none' },
    headerSubtitle: { display: 'none' },
  },
};

export function LoginPath({ admin = false }) {
  const { isSignedIn } = useAuth();
  const [params] = useSearchParams();
  const { hash } = useLocation();
  const fromInvite = params.get('invite') === '1';
  const destination = fromInvite ? '/accept-invitation' : '/';
  const inviteQuery = fromInvite ? '?invite=1' : '';
  if (isSignedIn) return <Navigate to={destination} replace />;
  return <AccessFrame>
    <h1>Sign in to your workspace</h1>
    <p className="access-description">{fromInvite
      ? 'Use the email address that received the invitation.'
      : admin ? 'Manage projects, teams, and workspace access.' : 'Open your assigned projects and tasks.'}</p>
    <nav className="access-roles" aria-label="Sign-in options">
      <Link className="access-role" to={'/login/admin' + inviteQuery} aria-label="Login as Admin" aria-current={admin ? 'page' : undefined}>
        <ShieldCheck size={17} aria-hidden="true" /> Admin
      </Link>
      <Link className="access-role" to={'/login/employee' + inviteQuery} aria-label="Login as Employee" aria-current={admin ? undefined : 'page'}>
        <UserRound size={17} aria-hidden="true" /> Employee
      </Link>
    </nav>
    <ClerkLoading><p className="access-description" role="status">Loading sign-in…</p></ClerkLoading>
    <ClerkLoaded>
      <SignIn
        key={admin ? 'admin' : 'employee'}
        appearance={!hash || hash === '#/' ? initialSignInAppearance : clerkAppearance}
        routing="hash"
        forceRedirectUrl={destination}
        signUpUrl="/accept-invitation"
      />
    </ClerkLoaded>
    <p className="access-help">Have an invitation? <Link to="/accept-invitation">Accept it here</Link>.</p>
  </AccessFrame>;
}

export function Invitation() {
  const { isLoaded, isSignedIn } = useAuth();
  const [token, setToken] = useState(() => sessionStorage.getItem(inviteKey) || '');
  const [saved, setSaved] = useState(() => Boolean(sessionStorage.getItem(inviteKey)));
  const api = useApi();
  const { busy, run } = useAction();
  const navigate = useNavigate();
  if (!isLoaded) return <AccessFrame><p className="access-description" role="status">Loading identity verification…</p></AccessFrame>;
  return <AccessFrame>
    {!isSignedIn && saved ? <>
      <h1 className="mb-5">Verify your invited email</h1>
      <ClerkLoading><p>Loading sign-up…</p></ClerkLoading>
      <ClerkLoaded><SignUp appearance={clerkAppearance} routing="hash" forceRedirectUrl="/accept-invitation" signInUrl="/login/employee?invite=1" /></ClerkLoaded>
      <button className={secondary + ' mt-4'} onClick={() => { setSaved(false); sessionStorage.removeItem(inviteKey); }}>Use a different invitation</button>
    </> : <form className="space-y-4" onSubmit={event => {
      event.preventDefault();
      const code = token.trim();
      if (!isSignedIn) {
        sessionStorage.setItem(inviteKey, code);
        setSaved(true);
        return;
      }
      void run(async () => {
        await api('/accept-invitation', { method: 'POST', body: { token: code } });
        sessionStorage.removeItem(inviteKey);
        navigate('/', { replace: true });
      }, 'Workspace access activated');
    }}>
      <h1>Accept your invitation</h1>
      <label className="block text-sm">Invitation code
        <input className={input + ' access-clerk-input mt-1'} autoComplete="off" spellCheck={false} value={token} onChange={e => setToken(e.target.value)} required pattern="[a-f0-9]{64}" />
      </label>
      <button className={button + ' access-primary w-full'} disabled={busy}>{isSignedIn ? 'Accept invitation' : 'Verify email and continue'}</button>
      {isSignedIn && <SignOutButton redirectUrl="/accept-invitation"><button type="button" className={secondary + ' w-full'}>Switch account</button></SignOutButton>}
    </form>}
    <p className="access-help">Use the email address that received the invitation. <Link to="/login">Back to sign in</Link>.</p>
  </AccessFrame>;
}

export function AccessError({ error, retry }) {
  const unavailable = error.status >= 500 || error instanceof TypeError;
  return <AccessFrame><div className="space-y-4">
    <h1>{unavailable ? 'Workspace unavailable' : 'Workspace access'}</h1>
    <p className="access-description" role="alert">
      {unavailable
        ? (import.meta.env.DEV ? 'The local workspace API did not respond. Check the PowerShell window running the app, then retry.'
          : 'The workspace is temporarily unavailable. Please try again shortly.')
        : error.message}
    </p>
    {error.status === 403 && <Link className="block" to="/accept-invitation">Accept an invitation</Link>}
    <div className="flex flex-wrap gap-2">
      <button className={button + ' access-primary'} onClick={retry}>Retry connection</button>
      <SignOutButton redirectUrl="/login"><button className={secondary}>Sign out</button></SignOutButton>
    </div>
  </div></AccessFrame>;
}

export function MissingKey() {
  return <main className="p-10"><h1 className="text-xl font-semibold">Workspace setup required</h1>
    <p className={muted}>Set VITE_CLERK_PUBLISHABLE_KEY using the setup guide, then restart or rebuild the application.</p></main>;
}
