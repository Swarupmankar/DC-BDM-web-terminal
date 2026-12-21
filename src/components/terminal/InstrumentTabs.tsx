"use client";
import { useEffect } from 'react';
import { Plus, X } from 'lucide-react';
import { useUIStore } from '@/store/useUIStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { viewInstrument } from '@/lib/tradingWorkflow';
import { useExecutableQuote } from '@/hooks/useExecutableQuote';
import { useMarketDisplay } from '@/hooks/useMarketDisplay';
import { subscribeSymbol, unsubscribeSymbol } from '@/services/priceSocket';
import { NO_PRICE_FEED } from '@/lib/market';

function TabPrice({ symbol }: { symbol: string }) {
  const quote = useExecutableQuote(symbol);
  const { formatPrice } = useMarketDisplay();
  return <span className="xt-tab-px">{formatPrice(quote?.bid, symbol)}</span>;
}

// The markets you have open, as tabs across the top. Picking a market anywhere opens it here.
export function InstrumentTabs() {
  const symbols = useUIStore(s => s.chartSymbols);
  const active = useUIStore(s => s.activeSymbol);
  const practice = usePracticeStore(s => s.mode === 'practice');
  const key = symbols.join(',');
  useEffect(() => {
    if (practice || NO_PRICE_FEED) return;
    const list = key.split(',').filter(Boolean);
    list.forEach(subscribeSymbol);
    return () => list.forEach(unsubscribeSymbol);
  }, [key, practice]);
  return <nav className="xt-tabs-bar" aria-label="Open markets">
    {symbols.map(symbol => <span className={`xt-tab ${symbol === active ? 'is-active' : ''}`} key={symbol}>
      <button type="button" aria-current={symbol === active ? 'page' : undefined} onClick={() => viewInstrument(symbol)} title={`Show ${symbol}`}><b>{symbol}</b><TabPrice symbol={symbol} /></button>
      {symbols.length > 1 && <button type="button" className="xt-tab-x" aria-label={`Close ${symbol} tab`} title="Close tab" onClick={() => useUIStore.getState().closeChartSymbol(symbol)}><X /></button>}
    </span>)}
    <button type="button" className="xt-tab-add" aria-label="Open another market" title="Open another market" onClick={() => useWorkspaceStore.getState().setInstrumentPickerOpen(true)}><Plus /></button>
  </nav>;
}
