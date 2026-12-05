import { tradingTokenFor, useAccountStore } from '@/store/useAccountStore';

// Tells the backend when a web-terminal session ends, so its tokens stop working before they
// expire (backend services/web-session-revocation.ts). The terminal has no login of its own:
//  - logout:  Disconnect or the 15-minute idle lock; the session ends at once.
//  - closing: the tab is closing; the backend ends it after a short grace...
//  - resume:  ...unless the page loads again (a reload, or Back), which keeps it.
// Fire-and-forget with keepalive, so it survives the page going away; a failure changes nothing here.
export type SessionSignal = 'logout' | 'closing' | 'resume';

/** Sends the signal for the given accounts, or for every account still signed in to this tab. */
export function signalSessions(signal: SessionSignal, ids?: string[]) {
  if (typeof window === 'undefined') return;
  const held = ids ?? useAccountStore.getState().accounts.filter(a => !a.expired).map(a => a.id);
  const tokens = new Set(held.map(tradingTokenFor).filter((t): t is string => !!t));
  for (const token of tokens)
    void fetch(`/api/trading/v1/users/trading/web-session/${signal}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      keepalive: true,
      credentials: 'omit',
      cache: 'no-store',
    }).catch(() => undefined);
}

/** On load: keeps the tab's sessions alive. Sent twice, so a "closing" from the page being replaced cannot arrive last. */
export function resumeSessions() {
  signalSessions('resume');
  setTimeout(() => signalSessions('resume'), 5000);
}

let watching = false;
/** Closing the tab ends its sessions; coming back from the back-forward cache keeps them. */
export function watchPageLifecycle() {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  window.addEventListener('pagehide', () => signalSessions('closing'));
  window.addEventListener('pageshow', event => { if (event.persisted) resumeSessions(); });
}
