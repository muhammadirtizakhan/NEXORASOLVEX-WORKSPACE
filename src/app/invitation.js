export const inviteKey = 'nexora-invitation';
export function captureInvitation() {
  if (window.location.pathname === '/accept-invitation' && /^#[a-f0-9]{64}$/.test(window.location.hash)) {
    sessionStorage.setItem(inviteKey, window.location.hash.slice(1));
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

