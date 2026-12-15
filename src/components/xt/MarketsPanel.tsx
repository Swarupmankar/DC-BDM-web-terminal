"use client";
import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Star, RefreshCw, X } from 'lucide-react';
import { useUIStore } from '@/store/useUIStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { usePriceStore } from '@/store/usePriceStore';
import { useGetWatchlistQuery, useGetAllStocksQuery, useToggleFavoriteWatchlistMutation } from '@/store/api/tradingApi';
import { subscribeSymbol, unsubscribeSymbol } from '@/services/priceSocket';
import { INSTRUMENTS, SAMPLE_QUOTES, PREVIEW_FEED, errorMessage } from '@/lib/market';
import { enrichWatchlist, filterWatchlist, isPopular, plainName } from '@/lib/watchlistView';
import { viewInstrument } from '@/lib/tradingWorkflow';
import { useMarketDisplay } from '@/hooks/useMarketDisplay';
import { InstrumentIcon } from '@/components/terminal/InstrumentIcon';
import type { SymbolItem } from '@/types/trading';

function extract(data: unknown): SymbolItem[] {
  if (Array.isArray(data)) return data;
  const r = data as { stocks?: SymbolItem[]; data?: SymbolItem[] };
  return r?.stocks || r?.data || [];
}

/** The trader's markets with favourites marked: the saved watchlist when connected, the catalogue in practice. */
export function useMarkets() {
  const practice = usePracticeStore(s => s.mode === 'practice');
  const authenticated = useUIStore(s => s.isAuthenticated);
  const connected = authenticated && !practice;
  const watch = useGetWatchlistQuery(undefined, { skip: !connected });
  const all = useGetAllStocksQuery(undefined, { skip: !connected });
  const localFavorites = useWorkspaceStore(s => s.practiceFavorites);
  const items = useMemo(() => {
    if (!connected) return INSTRUMENTS.map(i => ({ ...i, isFavorite: localFavorites.includes(i.symbol) }) as SymbolItem);
    const saved = new Map(extract(watch.data).map(item => [item.symbol.trim().toUpperCase(), item]));
    return enrichWatchlist(extract(watch.data), extract(all.data)).map(item => ({ ...item, isFavorite: saved.get(item.symbol.trim().toUpperCase())?.isFavorite ?? false }));
  }, [connected, watch.data, all.data, localFavorites]);
  return { items, connected, practice, query: watch };
}

/** Star or unstar a market: saved on the account when connected, in this browser otherwise. */
export function useFavorite() {
  const practice = usePracticeStore(s => s.mode === 'practice');
  const authenticated = useUIStore(s => s.isAuthenticated);
  const [toggle] = useToggleFavoriteWatchlistMutation();
  const busy = useRef(new Set<string>());
  return async (symbol: string) => {
    if (!authenticated || practice) {
      const w = useWorkspaceStore.getState();
      w.setPracticeFavorites(w.practiceFavorites.includes(symbol) ? w.practiceFavorites.filter(s => s !== symbol) : [...w.practiceFavorites, symbol]);
      return;
    }
    if (busy.current.has(symbol)) return;
    busy.current.add(symbol);
    try { await toggle({ symbol }).unwrap(); }
    catch (e) { useWorkspaceStore.getState().notify(errorMessage(e, 'Could not update favourites. Please try again.'), 'error'); }
    finally { busy.current.delete(symbol); }
  };
}

function MarketRow({ item, selected, preview, onFavorite }: { item: SymbolItem; selected: boolean; preview: boolean; onFavorite: () => void }) {
  const { formatPrice } = useMarketDisplay();
  const practice = usePracticeStore(s => s.mode === 'practice');
  const practiceTick = usePracticeStore(s => s.quotes[item.symbol]);
  const live = usePriceStore(s => s.prices[item.symbol]);
  const tick = practice ? practiceTick : preview ? SAMPLE_QUOTES[item.symbol] : live;
  const change = tick?.change24h == null ? undefined : Math.round(tick.change24h * 100) / 100 || 0;
  const hasChange = change != null && Number.isFinite(change);
  return <div className={`xt-mrow ${selected ? 'is-selected' : ''}`} data-symbol={item.symbol}>
    <button type="button" className="xt-mrow-main" aria-label={`View ${item.symbol}`} aria-pressed={selected} onClick={() => viewInstrument(item.symbol)}>
      <InstrumentIcon symbol={item.symbol} size="sm" />
      <span className="xt-mrow-name"><strong>{plainName(item.symbol, item.name)}</strong><small>{item.symbol}</small></span>
      <span className="xt-mrow-price">{formatPrice(tick?.bid, item.symbol)}</span>
      <span className={`xt-mrow-change ${hasChange ? change > 0 ? 'is-up' : change < 0 ? 'is-down' : '' : ''}`}>{hasChange ? `${change > 0 ? '+' : change < 0 ? '−' : ''}${Math.abs(change).toFixed(2)}%` : '—'}</span>
    </button>
    <button type="button" className={`xt-mrow-star ${item.isFavorite ? 'is-on' : ''}`} aria-label={`${item.isFavorite ? 'Remove' : 'Add'} ${item.symbol} ${item.isFavorite ? 'from' : 'to'} favourites`} aria-pressed={!!item.isFavorite} onClick={onFavorite}><Star /></button>
  </div>;
}

type Scope = 'all' | 'popular' | 'favorites';

// The markets list: search, three scopes and one row per market (name, price, today's change).
export function MarketsPanel() {
  const { items, connected, practice, query } = useMarkets();
  const favorite = useFavorite();
  const active = useUIStore(s => s.activeSymbol);
  const reveal = useWorkspaceStore(s => s.watchlistReveal);
  const [scope, setScope] = useState<Scope>('all');
  const [search, setSearch] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const preview = practice || PREVIEW_FEED;
  useEffect(() => { if (reveal) { setScope('all'); setSearch(''); } }, [reveal]);
  const scoped = search.trim() ? items : scope === 'popular' ? items.filter(i => isPopular(i.symbol)) : items;
  const rows = filterWatchlist(scoped, 'All', !search.trim() && scope === 'favorites', search, reveal?.symbol).slice(0, 80);
  const key = rows.map(r => r.symbol).sort().join(',');
  useEffect(() => {
    if (preview) return;
    const symbols = key.split(',').filter(Boolean);
    symbols.forEach(subscribeSymbol);
    return () => symbols.forEach(unsubscribeSymbol);
  }, [key, preview]);
  useEffect(() => {
    if (!reveal) return;
    const frame = requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-symbol="${CSS.escape(reveal.symbol)}"]`)?.scrollIntoView({ block: 'nearest' }));
    return () => cancelAnimationFrame(frame);
  }, [reveal, key]);
  const loading = connected && query.isFetching && !items.length;
  const failed = connected && query.isError && !items.length;
  return <div className="xt-markets-panel">
    <div className="xt-panel-head">
      <label className="xt-filter"><Search aria-hidden="true" /><input id="market-search" type="search" aria-label="Filter markets" placeholder="Filter markets" value={search} onChange={e => setSearch(e.target.value)} />{search && <button type="button" aria-label="Clear filter" onClick={() => setSearch('')}><X /></button>}</label>
    </div>
    <div className="xt-scope" role="group" aria-label="Which markets">
      {([['all', 'All'], ['popular', 'Popular'], ['favorites', 'Favourites']] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={scope === k} onClick={() => setScope(k)}>{label}</button>)}
    </div>
    <div className="xt-mhead" aria-hidden="true"><span>Market</span><span>Price</span><span>Today</span></div>
    <div className="xt-mlist" ref={list}>
      {loading ? <p className="xt-empty"><RefreshCw className="spin" />Loading markets…</p>
        : failed ? <p className="xt-empty">Markets couldn’t be loaded.<button type="button" className="xt-link" onClick={() => query.refetch()}>Try again</button></p>
        : rows.length ? rows.map(item => <MarketRow key={item.symbol} item={item} selected={active === item.symbol} preview={preview} onFavorite={() => void favorite(item.symbol)} />)
        : <p className="xt-empty">{scope === 'favorites' && !search ? 'Star a market to keep it here.' : 'No markets match.'}<button type="button" className="xt-link" onClick={() => { setSearch(''); setScope('all'); }}>Show all markets</button></p>}
    </div>
  </div>;
}
