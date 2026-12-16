"use client";
import { ArrowUp, ArrowDown, Keyboard } from 'lucide-react';
import { useAccountMetrics } from '@/hooks/useAccountMetrics';
import { accountHealth } from '@/lib/accountHealth';
import { useAccountPanel } from '@/components/terminal/AccountPanel';
import { FeedStatus } from '@/components/Footer/FooterBar';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { CLIENT_PORTAL } from '@/lib/market';

const money = (n?: number, signed = false, symbol = true) => n === undefined || !Number.isFinite(n) ? '—'
  : `${n < 0 ? '−' : signed && n > 0 ? '+' : ''}${symbol ? '$' : ''}${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const portal = (path: string) => `${CLIENT_PORTAL.replace(/\/+$/, '')}/${path}`;

// The account under the order form: worth now, health, the figures that matter, and funding in the client portal.
export function AccountCard() {
  const m = useAccountMetrics();
  const h = accountHealth(m.equity, m.margin, m.marginLevel);
  const pnl = m.equity !== undefined && m.balance !== undefined ? m.equity - m.balance : undefined;
  const used = m.equity && m.margin ? Math.min(100, (m.margin / m.equity) * 100) : 0;
  const rows: [string, string, string][] = [
    ['Balance', 'Money in the account, without open trades', money(m.balance, false, false)],
    ['Margin in use', 'Set aside for open trades', money(m.margin, false, false)],
    ['Free to trade', 'Available for new trades (free margin)', money(m.freeMargin, false, false)],
    ['Margin level', 'Equity divided by margin in use', m.margin && m.marginLevel !== undefined && Number.isFinite(m.marginLevel) ? `${m.marginLevel.toLocaleString('en-US', { maximumFractionDigits: 1 })}%` : '—'],
  ];
  return <section className="xt-account" aria-label="Account" aria-busy={m.loading}>
    <div className="xt-account-head">
      <span>Account</span>
      <button type="button" className="xt-link" onClick={() => useAccountPanel.getState().setOpen(true)}>Details</button>
    </div>
    <div className="xt-account-worth" title="Equity: balance plus open trades"><strong>{money(m.equity)}</strong>{pnl !== undefined && Number.isFinite(pnl) && pnl !== 0 && <small className={pnl > 0 ? 'is-up' : 'is-down'}>{money(pnl, true, false)}</small>}</div>
    <div className={`xt-health is-${h.tone}`} title={`${h.label}: ${h.detail}`}>
      <span className="xt-health-bar"><i style={{ width: `${Math.max(used, used ? 2 : 0)}%` }} /></span>
      <span><b>{h.label}</b>, {h.detail}</span>
    </div>
    <dl className="xt-kv">{rows.map(([label, hint, value]) => <div key={label} title={hint}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {m.error && <button type="button" className="xt-link" onClick={m.refetch}>Figures didn’t load. Refresh</button>}
    <div className="xt-money">
      <a className="xt-btn" href={portal('deposit')} target="_blank" rel="noopener" title="Add funds in your client portal"><ArrowUp />Add funds</a>
      <a className="xt-btn" href={portal('withdraw')} target="_blank" rel="noopener" title="Withdraw in your client portal"><ArrowDown />Withdraw</a>
    </div>
  </section>;
}

/** Account figures in one line under the trades, as on a desktop platform. Owns account sync and the price feed for open trades. */
export function TradesSummary() {
  const m = useAccountMetrics({ syncAccount: true });
  const pnl = m.equity !== undefined && m.balance !== undefined ? m.equity - m.balance : undefined;
  const level = m.margin && m.marginLevel !== undefined && Number.isFinite(m.marginLevel) ? `${m.marginLevel.toLocaleString('en-US', { maximumFractionDigits: 1 })}%` : '—';
  return <dl className="xt-summary" aria-label="Account figures" aria-busy={m.loading}>
    <div title="Money in the account, without open trades"><dt>Balance</dt><dd>{money(m.balance, false, false)}</dd></div>
    <div title="Balance plus open trades"><dt>Equity</dt><dd>{money(m.equity, false, false)}</dd></div>
    <div title="Set aside for open trades"><dt>Margin</dt><dd>{money(m.margin, false, false)}</dd></div>
    <div title="Available for new trades"><dt>Free margin</dt><dd>{money(m.freeMargin, false, false)}</dd></div>
    <div title="Equity divided by margin"><dt>Margin level</dt><dd>{level}</dd></div>
    <div className="xt-summary-end" title="Profit or loss on open trades right now"><dt>Open profit</dt><dd className={pnl ? pnl > 0 ? 'is-up' : 'is-down' : ''}>{money(pnl, true, false)}</dd></div>
  </dl>;
}

// One quiet line at the bottom: price connection, practice note, shortcuts and server time.
export function StatusBar() {
  const practice = usePracticeStore(s => s.mode === 'practice');
  return <footer className="xt-status">
    <FeedStatus />
    {practice && <span className="xt-status-note">No real money</span>}
    <span className="xt-status-end">
      <button type="button" onClick={() => useWorkspaceStore.getState().setHelpOpen(true)}><Keyboard aria-hidden="true" />Shortcuts</button>
    </span>
  </footer>;
}
