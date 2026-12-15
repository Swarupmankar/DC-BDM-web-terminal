"use client";
import { useState } from 'react';
import { RefreshCw, ChevronDown } from 'lucide-react';
import { useAccountMetrics } from '@/hooks/useAccountMetrics';
import { useAccountStore } from '@/store/useAccountStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { FeedStatus } from '@/components/Footer/FooterBar';
import { AccountHealthChip } from './AccountHealthChip';

const money = (value: number | undefined, unit: string, signed = false) => value === undefined || !Number.isFinite(value) ? '—'
  : `${signed ? value > 0 ? '+' : value < 0 ? '−' : '' : value < 0 ? '−' : ''}${unit === 'USD' || !unit ? '$' : ''}${Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${unit && unit !== 'USD' ? ` ${unit}` : ''}`;

export function AccountSummaryBar() {
  const [expanded, setExpanded] = useState(false);
  // Owns account synchronization and the price subscriptions of open and pending orders.
  const m = useAccountMetrics({ syncAccount: true });
  const practice = usePracticeStore(s => s.mode === 'practice');
  const currency = useAccountStore(s => s.accounts.find(a => a.id === s.activeId)?.currency);
  const unit = practice ? 'USD' : currency || '';
  const pnl = m.equity !== undefined && m.balance !== undefined ? m.equity - m.balance : undefined;
  // Everyday words first; the trader's term is in the tooltip for anyone who knows it.
  const values = [
    ['Worth now', 'Equity: balance plus open trades', m.equity, false],
    ['Free to trade', 'Free margin', m.freeMargin, false],
    ['In use', 'Used margin: set aside for open trades', m.margin, false],
    ['Open trades', 'Floating profit or loss', pnl, true],
    ['Balance', 'Balance without open trades', m.balance, false],
  ] as const;
  return <section className="desktop-account-summary guided-summary" data-expanded={expanded} aria-label="Account figures" aria-busy={m.loading}>
    <AccountHealthChip detail />
    <dl id="account-figures">{values.map(([label, hint, value, signed]) => <div key={label} title={hint}>
      <dt>{label}</dt>
      <dd className={signed && value ? value > 0 ? 'positive' : 'negative' : ''}>{money(value, unit, signed)}</dd>
    </div>)}
      <div title="Equity divided by used margin"><dt>Margin level</dt><dd>{m.marginLevel !== undefined && Number.isFinite(m.marginLevel) && m.margin ? `${m.marginLevel.toLocaleString('en-US', { maximumFractionDigits: 0 })}%` : '—'}</dd></div>
    </dl>
    <FeedStatus />
    <button className="account-figures-toggle" aria-label={expanded ? 'Show fewer account figures' : 'Show all account figures'} aria-expanded={expanded} aria-controls="account-figures" onClick={() => setExpanded(!expanded)}><ChevronDown /></button>
    {m.error && <div className="summary-state" role="status">
      <button onClick={m.refetch}><RefreshCw />Refresh figures</button>
    </div>}
  </section>;
}
