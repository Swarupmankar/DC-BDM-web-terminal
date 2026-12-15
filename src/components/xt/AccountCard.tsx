"use client";
import { useAccountMetrics } from '@/hooks/useAccountMetrics';
import { accountHealth } from '@/lib/accountHealth';
import { useAccountPanel } from '@/components/terminal/AccountPanel';
import { FeedStatus } from '@/components/Footer/FooterBar';

const money = (n?: number, signed = false) => n === undefined || !Number.isFinite(n) ? '—'
  : `${n < 0 ? '−' : signed && n > 0 ? '+' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// The account at a glance, under the order form: worth now, profit on open trades and what is free to trade.
export function AccountCard() {
  const m = useAccountMetrics();
  const h = accountHealth(m.equity, m.margin, m.marginLevel);
  const pnl = m.equity !== undefined && m.balance !== undefined ? m.equity - m.balance : undefined;
  const used = m.equity && m.margin ? Math.min(100, (m.margin / m.equity) * 100) : 0;
  const rows: [string, string, string, string?][] = [
    ['Balance', 'Money in the account, without open trades', money(m.balance)],
    ['Open trades', 'Profit or loss on open trades right now', money(pnl, true), pnl ? pnl > 0 ? 'is-up' : 'is-down' : undefined],
    ['In use', 'Set aside for open trades (margin)', money(m.margin)],
    ['Free to trade', 'Available for new trades (free margin)', money(m.freeMargin)],
    ['Margin level', 'Worth now divided by in use', m.margin && m.marginLevel !== undefined && Number.isFinite(m.marginLevel) ? `${Math.round(m.marginLevel).toLocaleString('en-US')}%` : '—'],
  ];
  return <section className="xt-account" aria-label="Account" aria-busy={m.loading}>
    <div className="xt-account-head">
      <span>Account</span>
      <button type="button" className="xt-link" onClick={() => useAccountPanel.getState().setOpen(true)}>Details</button>
    </div>
    <div className="xt-account-worth"><small title="Balance plus open trades (equity)">Worth now</small><strong>{money(m.equity)}</strong></div>
    <div className={`xt-health is-${h.tone}`} title={`${h.label}: ${h.detail}`}>
      <span className="xt-health-bar"><i style={{ width: `${Math.max(used, used ? 2 : 0)}%` }} /></span>
      <span><b>{h.label}</b> · {h.detail}</span>
    </div>
    <dl className="xt-kv">{rows.map(([label, hint, value, tone]) => <div key={label} title={hint}><dt>{label}</dt><dd className={tone}>{value}</dd></div>)}</dl>
    {m.error && <button type="button" className="xt-link" onClick={m.refetch}>Figures didn’t load. Refresh</button>}
  </section>;
}

// One quiet line at the bottom: price connection and server time.
export function StatusBar() {
  return <footer className="xt-status"><FeedStatus /></footer>;
}
