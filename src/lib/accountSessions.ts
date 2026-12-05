export type AccountKind = 'real' | 'demo' | 'unknown';
export interface TradingAccount {
  id: string;
  username: string;
  kind: AccountKind;
  brokerId: string;
  serverId: string;
  brokerName: string;
  serverName: string;
  currency?: string;
  nickname?: string;
  tradingAccountId?: number;
  // Last balance reported by the account service, for the account menu. Live figures come from the API.
  balance?: number;
  leverage?: number;
  // The trading session ended; the account stays listed so it can be reconnected in one step.
  expired?: boolean;
}
export interface AccountLogin {
  username: string;
  brokerId: string;
  serverId: string;
  brokerName: string;
  serverName: string;
}
type Session = { account: TradingAccount; token: string };
const record = (v: unknown): Record<string, any> => v && typeof v === 'object' ? v as Record<string, any> : {};
const text = (v: unknown) => typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
const amount = (v: unknown) => { const t = text(v); const n = t ? Number(t) : NaN; return Number.isFinite(n) ? n : undefined; };
export function accountKind(value: unknown, isDemo?: unknown): AccountKind {
  const kind = text(value).toUpperCase();
  if (kind === 'REAL' || kind === 'LIVE') return 'real';
  if (kind === 'DEMO') return 'demo';
  return isDemo === true ? 'demo' : isDemo === false ? 'real' : 'unknown';
}
export const accountKindLabel = (kind: AccountKind) => kind === 'unknown' ? 'Trading' : kind === 'real' ? 'Real' : 'Demo';
export function accountDetails(value: unknown, previous: TradingAccount): TradingAccount {
  const root = record(value), a = record(root.account ?? value);
  const currency = text(a.currency ?? a.baseCurrency).toUpperCase();
  const kind = accountKind(a.accountType, a.isDemo);
  return {
    ...previous,
    // The login identity stays stable, even when an account response omits it.
    kind: kind === 'unknown' ? previous.kind : kind,
    nickname: text(a.nickname) || previous.nickname,
    tradingAccountId: amount(a.id) ?? previous.tradingAccountId,
    currency: /^[A-Z]{3}$/.test(currency) ? currency : previous.currency,
    serverName: text(a.serverName) || previous.serverName,
    brokerName: text(a.brokerName) || previous.brokerName,
    balance: amount(a.fundsAvailable ?? a.balance) ?? previous.balance,
    leverage: amount(a.leverage) ?? previous.leverage,
  };
}
export function loginSession(value: unknown, login: AccountLogin): Session {
  const r = record(value), a = record(r.account);
  const token = text(r.tokens?.access?.token ?? r.token ?? a.token).replace(/^Bearer\s+/i, '');
  if (!token) throw new Error('The account service did not return a trading session. Please try again.');
  const username = text(a.tradingUsername) || login.username;
  const account = accountDetails(r, {
    ...login, username, kind: 'unknown',
    id: JSON.stringify([login.brokerId, login.serverId, username]),
  });
  return { account, token };
}

/**
 * Client-portal hand-off response: one trading session per account of the signed-in user.
 * Shape: { activeAccountId, sessions: [{ account: { id, tradingUsername, brokerId, serverId, ... }, tokens }] }
 */
export function handoffSessions(value: unknown): { sessions: Session[]; activeId: string } {
  const r = record(value);
  const list = Array.isArray(r.sessions) ? r.sessions : [];
  let activeId = '';
  const sessions: Session[] = [];
  for (const item of list.slice(0, 20)) {
    const a = record(record(item).account);
    const username = text(a.tradingUsername);
    if (!username) continue;
    try {
      const session = loginSession(item, {
        username, brokerId: text(a.brokerId), serverId: text(a.serverId),
        brokerName: text(a.brokerName), serverName: text(a.serverName),
      });
      sessions.push(session);
      if (text(a.id) && text(a.id) === text(r.activeAccountId)) activeId = session.account.id;
    } catch { /* An account without a token is skipped; the rest still connect. */ }
  }
  if (!activeId) throw new Error('The client portal did not return the selected trading account. Please try again.');
  return { sessions, activeId };
}

/** Tokens are isolated to this terminal tab, never included in account menu state. */
export class AccountSessionVault {
  private sessions = new Map<string, Session>();
  activeId = '';
  generation = 0;
  get accounts() { return [...this.sessions.values()].map(s => ({ ...s.account })); }
  get token() { return this.sessions.get(this.activeId)?.token || undefined; }
  tokenFor(id: string) { return this.sessions.get(id)?.token || undefined; }
  has(id: string) { return this.sessions.has(id); }
  add(session: Session) {
    this.sessions.set(session.account.id, session);
    this.activate(session.account.id);
  }
  // Adds or refreshes sessions without changing the active account.
  merge(sessions: Session[]) {
    for (const s of sessions) this.sessions.set(s.account.id, s);
  }
  activate(id: string) {
    if (!this.sessions.get(id)?.token) throw new Error('Reconnect this trading account to continue.');
    this.activeId = id;
    this.practice = false;
    this.generation++;
  }
  // Practice: no broker account stays active; its token is kept for switching back.
  // Remembered for the tab so a reload stays in practice (WT-05).
  practice = false;
  invalidate() { this.activeId = ''; this.practice = true; this.generation++; }
  // Drops the token but keeps broker, server and username, marked expired.
  expire(id: string) {
    const current = this.sessions.get(id);
    if (!current) return;
    this.sessions.set(id, { token: '', account: { ...current.account, expired: true } });
    if (this.activeId === id) { this.activeId = ''; this.generation++; }
  }
  remove(id: string) {
    this.sessions.delete(id);
    if (this.activeId === id) { this.activeId = ''; this.generation++; }
  }
  update(id: string, data: unknown) {
    const current = this.sessions.get(id);
    if (current) this.sessions.set(id, { ...current, account: accountDetails(data, current.account) });
  }
  serialize() { return JSON.stringify({ version: 1, activeId: this.activeId, practice: this.practice, sessions: [...this.sessions.values()] }); }
  restore(raw: string | null) {
    if (!raw) return;
    try {
      const v = JSON.parse(raw);
      if (v.version !== 1 || !Array.isArray(v.sessions)) return;
      for (const s of v.sessions.slice(0, 20)) {
        const a = record(s.account);
        if (typeof s.token !== 'string' || !text(a.username) || !text(a.id)) continue;
        const seed = { username: text(a.username), brokerId: text(a.brokerId), serverId: text(a.serverId), brokerName: text(a.brokerName), serverName: text(a.serverName) };
        // Expired rows are restored without a token and can never authenticate.
        const expired = !s.token;
        const restored = loginSession({ token: s.token || 'expired', account: { id: a.tradingAccountId, accountType: a.kind, nickname: a.nickname, currency: a.currency, balance: a.balance, leverage: a.leverage } }, seed);
        this.sessions.set(restored.account.id, expired ? { token: '', account: { ...restored.account, expired: true } } : restored);
      }
      this.activeId = this.sessions.get(v.activeId)?.token ? v.activeId : '';
      this.practice = v.practice === true;
      this.generation++;
    } catch { /* Invalid storage never creates an authenticated account. */ }
  }
}

/**
 * Whether a redeemed hand-off must be confirmed before it is used (BB-12). A code is not tied
 * to the browser that asked for it, so a link someone else sent could open their account in
 * this tab. Ask when the link did not come from the client portal, or when this tab is signed
 * in to other accounts and the link is for none of them. A normal Trade click opens directly.
 */
export function handoffCheck(response: unknown, held: TradingAccount[], fromPortal: boolean): { ask: false } | { ask: true; message: string } {
  const { sessions, activeId } = handoffSessions(response);
  const active = sessions.find(s => s.account.id === activeId)!.account;
  const signedIn = held.filter(a => !a.expired);
  const otherUser = signedIn.length > 0 && !sessions.some(s => signedIn.some(a => a.id === s.account.id));
  if (fromPortal && !otherUser) return { ask: false };
  const name = `${accountKindLabel(active.kind)} account ${active.nickname || active.username}`;
  return { ask: true, message: otherUser
    ? `This link opens ${name}, which is not one of the accounts signed in here. Open it only if you pressed Trade in your own client portal.`
    : `This link did not come from your client portal. It opens ${name}. Open it only if you pressed Trade in your own client portal.` };
}
