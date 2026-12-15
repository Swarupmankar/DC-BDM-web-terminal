"use client";
import { ChartCandlestick, Search, ListChecks, Wallet } from 'lucide-react';
import { useAccountPanel } from './AccountPanel';
import { useUIStore } from '@/store/useUIStore';
import { useWorkspaceStore, type WorkspacePanel } from '@/store/useWorkspaceStore';
import { useExecutableQuote } from '@/hooks/useExecutableQuote';
import { useMarketDisplay } from '@/hooks/useMarketDisplay';
import { composeOrder } from '@/lib/tradingWorkflow';

const TABS: readonly [WorkspacePanel, string, typeof ChartCandlestick][] = [
  ['chart', 'Trade', ChartCandlestick], ['markets', 'Markets', Search], ['activity', 'Trades', ListChecks],
];

// Phones show one area at a time; this bar switches between them. Hidden from 1000px up.
// Trade covers the chart and the trade steps; Account opens the account sheet.
export function PhoneNav() {
  const panel = useWorkspaceStore(s => s.panel);
  const accountOpen = useAccountPanel(s => s.open);
  const current = accountOpen ? 'account' : panel === 'trade' ? 'chart' : panel;
  return <nav className="phone-nav" aria-label="Terminal sections">
    {TABS.map(([key, label, Icon]) => <button key={key} type="button" aria-current={current === key ? 'page' : undefined} onClick={() => {
      if (key === 'activity') useUIStore.getState().setBottomTab('positions');
      useAccountPanel.getState().setOpen(false);
      useWorkspaceStore.getState().setPanel(key);
      window.scrollTo({ top: 0 });
    }}><Icon aria-hidden="true" /><span>{label}</span></button>)}
    <button type="button" aria-current={current === 'account' ? 'page' : undefined} onClick={() => useAccountPanel.getState().setOpen(true)}><Wallet aria-hidden="true" /><span>Account</span></button>
  </nav>;
}

// Large Sell / Buy under the phone chart. They only open the trade steps with that side chosen; nothing is sent.
export function PhoneTradeBar() {
  const symbol = useUIStore(s => s.activeSymbol);
  const quote = useExecutableQuote(symbol);
  const { formatPrice } = useMarketDisplay();
  return <div className="phone-trade-bar" role="group" aria-label={`Trade ${symbol}`}>
    <button type="button" className="sell" aria-label={`Start a sell order for ${symbol}`} onClick={() => composeOrder(symbol, 'SELL')}><span>Sell</span><strong>{formatPrice(quote?.bid, symbol)}</strong></button>
    <button type="button" className="buy" aria-label={`Start a buy order for ${symbol}`} onClick={() => composeOrder(symbol, 'BUY')}><span>Buy</span><strong>{formatPrice(quote?.ask, symbol)}</strong></button>
  </div>;
}
