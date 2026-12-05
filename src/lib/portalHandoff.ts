import { useAccountStore } from '@/store/useAccountStore';
import { useUIStore } from '@/store/useUIStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { switchTradingAccount } from '@/lib/accountSwitching';
import { accountKindLabel, handoffCheck } from '@/lib/accountSessions';
import { CLIENT_PORTAL } from '@/lib/market';
import { resumeSessions, watchPageLifecycle } from '@/lib/webSessionEnd';

// The terminal has no login of its own. Users sign in to the client portal and press Trade
// on an account; the portal opens the terminal at `/#handoff=<one-time code>`. The fragment
// never reaches a server or an access log; the code is single use and valid for about a minute.
const PARAM = 'handoff';
const CODE = /^[A-Za-z0-9_-]{43}$/;

/** Where a visitor without a session goes: the portal's accounts page, behind its login. */
export const PORTAL_SIGN_IN = `${CLIENT_PORTAL.replace(/\/+$/, '')}/accounts`;
export function goToPortalSignIn() {
  window.location.replace(PORTAL_SIGN_IN);
}

/** Reads and removes a hand-off code from the URL. Returns '' when there is none. */
export function takeHandoffCode(): string {
  if (typeof window === 'undefined' || !window.location.hash) return '';
  const params = new URLSearchParams(window.location.hash.slice(1));
  const code = params.get(PARAM) ?? '';
  if (!params.has(PARAM)) return '';
  params.delete(PARAM);
  const rest = params.toString();
  // Strip it before anything async so a reload, bookmark or second effect run cannot replay it.
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}${rest ? `#${rest}` : ''}`);
  return CODE.test(code) ? code : 'invalid';
}

function message(body: unknown, fallback: string) {
  const m = body && typeof body === 'object' ? (body as { message?: unknown }).message : undefined;
  return typeof m === 'string' && m.trim() ? m : fallback;
}

const FAILED = 'We could not open your trading account. Press Trade on the account in your client portal again.';

// The client portal opens the terminal itself, so its origin is the referrer of a real Trade click.
const fromPortal = () => {
  try { return !!document.referrer && new URL(document.referrer).origin === new URL(CLIENT_PORTAL).origin; } catch { return false; }
};
let pending: unknown;

/** The client confirmed the account a hand-off link opens (BB-12). */
export function acceptHandoff() {
  const body = pending;
  pending = undefined;
  if (body === undefined) return;
  const id = useAccountStore.getState().connectHandoff(body);
  enterAccount(id);
  const account = useAccountStore.getState().accounts.find(a => a.id === id);
  useWorkspaceStore.getState().notify(account ? `Signed in to ${accountKindLabel(account.kind)} account ${account.username}.` : 'Signed in from your client portal.', 'success');
}

/** The client refused it: nothing from the link is kept. */
export function declineHandoff() {
  pending = undefined;
  const resume = resumableAccount();
  if (resume) resumeAccount(resume);
  else useUIStore.getState().welcome();
}

/** Redeems a hand-off code. Returns the chosen account id, a question for the client, or an error message. */
async function redeem(code: string): Promise<{ id: string } | { confirm: string } | { error: string }> {
  if (code === 'invalid') return { error: FAILED };
  try {
    const response = await fetch('/api/trading/v1/users/trading/web-session/redeem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
      cache: 'no-store',
      credentials: 'omit',
    });
    const body = await response.json().catch(() => undefined);
    if (!response.ok) return { error: message(body, FAILED) };
    const check = handoffCheck(body, useAccountStore.getState().accounts, fromPortal());
    if (check.ask) { pending = body; return { confirm: check.message }; }
    return { id: useAccountStore.getState().connectHandoff(body) };
  } catch (error) {
    return { error: error instanceof Error && error.message ? error.message : FAILED };
  }
}

/** Opens a signed-in account and lets the terminal render. */
export function enterAccount(id: string) {
  switchTradingAccount(id);
  useUIStore.getState().grantAccess();
}

/**
 * Opens an account the client did not pick just now (a reload, or after cancelling a link). A Real
 * account is real money, so say so instead of leaving the order review as the only reminder (NB-08).
 */
function resumeAccount(account: { id: string; kind: string; username: string }) {
  enterAccount(account.id);
  if (account.kind === 'real') useWorkspaceStore.getState().notify(`You are on Real account ${account.username}. Orders use real money.`, 'info');
}

/** The account this tab was last using, or any other one still signed in. */
export function resumableAccount() {
  const { accounts, activeId } = useAccountStore.getState();
  return accounts.find(a => a.id === activeId && !a.expired) ?? accounts.find(a => !a.expired);
}

let starting: Promise<void> | undefined;

/**
 * Decides what this tab shows on load: the account chosen in the client portal, the
 * account this tab already had open (a reload), or the account-entry screen linking to the client portal.
 */
export function startTerminalSession() {
  starting ??= (async () => {
    useUIStore.getState().checkAuthSession();
    // A reload loads here too: cancel the "closing" the old page sent, then watch for the real close.
    resumeSessions();
    watchPageLifecycle();
    const code = takeHandoffCode();
    const notify = useWorkspaceStore.getState().notify;
    if (code) {
      const result = await redeem(code);
      if ('confirm' in result) { useUIStore.getState().confirmHandoff(result.confirm); return; }
      if ('id' in result) {
        enterAccount(result.id);
        const account = useAccountStore.getState().accounts.find(a => a.id === result.id);
        notify(account ? `Signed in to ${accountKindLabel(account.kind)} account ${account.username}.` : 'Signed in from your client portal.', 'success');
        return;
      }
      const fallback = resumableAccount();
      if (fallback) { enterAccount(fallback.id); notify(result.error, 'error', { sticky: true }); return; }
      useUIStore.getState().endSession(result.error);
      return;
    }
    // A tab left in practice reloads into practice, not into a broker account (WT-05).
    const { practice, accounts } = useAccountStore.getState();
    if (practice && accounts.some(a => !a.expired)) { switchTradingAccount('practice'); useUIStore.getState().grantAccess(); return; }
    const resume = resumableAccount();
    if (resume) resumeAccount(resume);
    else if (process.env.NODE_ENV === 'development'
      && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
      && new URLSearchParams(window.location.search).get('practice') === '1') {
      switchTradingAccount('practice');
      useUIStore.getState().grantAccess();
    }
    else useUIStore.getState().welcome();
  })();
  return starting;
}
