"use client";
import { ChartColumn, CandlestickChart, ArrowLeftRight, ListChecks } from 'lucide-react';
import { useUIStore } from '@/store/useUIStore';
import { useWorkspaceStore, type WorkspacePanel } from '@/store/useWorkspaceStore';
import { useExecutableQuote } from '@/hooks/useExecutableQuote';
import { useMarketDisplay } from '@/hooks/useMarketDisplay';
import { composeOrder } from '@/lib/tradingWorkflow';

const TABS: readonly [WorkspacePanel, string, typeof ChartColumn][] = [
  ['markets', 'Markets', ChartColumn], ['chart', 'Chart', CandlestickChart], ['trade', 'Trade', ArrowLeftRight], ['activity', 'My trades', ListChecks],
];

// Phones show one area at a time; this bar switches between them. Hidden from 1000px up.
export function PhoneNav() {
  const panel = useWorkspaceStore(s => s.panel);
  return <nav className="phone-nav" aria-label="Terminal sections">
    {TABS.map(([key, label, Icon]) => <button key={key} type="button" aria-current={panel === key ? 'page' : undefined} onClick={() => {
      if (key === 'activity') useUIStore.getState().setBottomTab('positions');
      useWorkspaceStore.getState().setPanel(key);
      window.scrollTo({ top: 0 });
    }}><Icon aria-hidden="true" /><span>{label}</span></button>)}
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
