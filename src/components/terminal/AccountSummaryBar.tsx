"use client";
import { useState } from 'react';
import { RefreshCw, ChevronDown } from 'lucide-react';
import { useAccountMetrics } from '@/hooks/useAccountMetrics';
import { useAccountStore } from '@/store/useAccountStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { FeedStatus } from '@/components/Footer/FooterBar';

export function AccountSummaryBar() {
  const [expanded, setExpanded] = useState(false);
  // Owns account synchronization and the price subscriptions of open and pending orders.
  const m = useAccountMetrics({ syncAccount: true });
  const practice = usePracticeStore(s => s.mode === 'practice');
  const currency = useAccountStore(s => s.accounts.find(a => a.id === s.activeId)?.currency);
  const unit = practice ? 'USD' : currency || '';
  const pnl = m.equity !== undefined && m.balance !== undefined ? m.equity - m.balance : undefined;
  // Read left to right as in the portal: what you have, what it is worth, what is open, what is free.
  const values = [
    ['Balance', m.balance, 'secondary'], ['Equity', m.equity, 'primary'], ['Floating P&L', pnl, 'primary'],
    ['Used margin', m.margin, 'secondary'], ['Free margin', m.freeMargin, 'secondary'], ['Margin level', m.marginLevel, 'primary'],
  ] as const;
  return <section className="desktop-account-summary" data-expanded={expanded} aria-label="Account figures" aria-busy={m.loading}>
    <dl id="account-figures">{values.map(([label, value, weight]) => {
      const level = label === 'Margin level', signed = label === 'Floating P&L';
      return <div key={label} className={`figure-${weight}`}>
        <dt>{label}{!level && unit && <span> · {unit}</span>}</dt>
        <dd className={signed && value ? value > 0 ? 'positive' : 'negative' : ''}>
          {value !== undefined && Number.isFinite(value)
            ? `${signed && value > 0 ? '+' : ''}${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${level ? '%' : ''}`
            : '—'}
        </dd>
      </div>;
    })}</dl>
    <FeedStatus />
    <button className="account-figures-toggle" aria-label={expanded ? 'Show fewer account figures' : 'Show all account figures'} aria-expanded={expanded} aria-controls="account-figures" onClick={() => setExpanded(!expanded)}><ChevronDown /></button>
    {m.error && <div className="summary-state" role="status">
      <button onClick={m.refetch}><RefreshCw />Refresh figures</button>
    </div>}
  </section>;
}
