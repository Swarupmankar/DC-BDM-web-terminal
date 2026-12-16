"use client";
import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Star, RefreshCw, X, Plus, Check, Minus, ChevronDown } from 'lucide-react';
import { useUIStore } from '@/store/useUIStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { usePriceStore } from '@/store/usePriceStore';
import { useAccountStore } from '@/store/useAccountStore';
import { useGetWatchlistQuery, useGetAllStocksQuery, useToggleFavoriteWatchlistMutation, useAddStockWatchlistMutation, useDeleteStockWatchlistMutation } from '@/store/api/tradingApi';
import { subscribeSymbol, unsubscribeSymbol } from '@/services/priceSocket';
import { INSTRUMENTS, SAMPLE_QUOTES, PREVIEW_FEED, errorMessage } from '@/lib/market';
import { enrichWatchlist, filterWatchlist, plainName } from '@/lib/watchlistView';
import { viewInstrument } from '@/lib/tradingWorkflow';
import { useMarketDisplay } from '@/hooks/useMarketDisplay';
import { InstrumentIcon } from '@/components/terminal/InstrumentIcon';
import type { SymbolItem } from '@/types/trading';
import { useExecutableQuote } from '@/hooks/useExecutableQuote';
import { isMarketClosed } from '@/lib/freshness';
import { serverNow } from '@/lib/serverClock';
import { quoteSpread } from '@/lib/marketPresentation';
import { watchlistCategory } from '@/lib/watchlistView';
import { PRACTICE_CONTRACTS } from '@/lib/practice';
import { PRACTICE_VOLUME, formatLots } from '@/lib/volume';

function extract(data: unknown): SymbolItem[] {
  if (Array.isArray(data)) return data;
  const r = data as { stocks?: SymbolItem[]; data?: SymbolItem[] };
  return r?.stocks || r?.data || [];
}
const key = (symbol: string) => symbol.trim().toUpperCase();

/**
 * The trader's list and the full catalogue, favourites marked.
 * Connected: the saved watchlist and every market the broker offers. Practice: a list kept in this browser
 * and every market practice can price.
 */
export function useMarkets() {
  const practice = usePracticeStore(s => s.mode === 'practice');
  const authenticated = useUIStore(s => s.isAuthenticated);
  const connected = authenticated && !practice;
  const watch = useGetWatchlistQuery(undefined, { skip: !connected });
  const all = useGetAllStocksQuery(undefined, { skip: !connected });
  const localFavorites = useWorkspaceStore(s => s.practiceFavorites);
  const localList = useWorkspaceStore(s => s.practiceWatchlist);
  return useMemo(() => {
    if (!connected) {
      const catalogue = INSTRUMENTS.map(i => ({ ...i, isFavorite: localFavorites.includes(i.symbol) }) as SymbolItem);
      const bySymbol = new Map(catalogue.map(i => [i.symbol, i]));
      const items = localList.map(s => bySymbol.get(s)).filter((i): i is SymbolItem => !!i);
      return { items, catalogue, saved: new Set(items.map(i => i.symbol)), connected, practice, query: watch, catalogueQuery: all };
    }
    const savedRows = extract(watch.data);
    const favorites = new Map(savedRows.map(item => [key(item.symbol), !!item.isFavorite]));
    const items = enrichWatchlist(savedRows, extract(all.data)).map(item => ({ ...item, isFavorite: favorites.get(key(item.symbol)) ?? false }));
    const catalogue = extract(all.data).map(item => ({ ...item, isFavorite: favorites.get(key(item.symbol)) ?? false }));
    return { items, catalogue, saved: new Set(savedRows.map(i => key(i.symbol))), connected, practice, query: watch, catalogueQuery: all };
  }, [connected, practice, watch, all, localFavorites, localList]);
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

/** Add a market to the list or take it off. Connected lists are saved on the account and re-read after each change. */
function useListActions(markets: ReturnType<typeof useMarkets>) {
  const [addStock] = useAddStockWatchlistMutation();
  const [removeStock] = useDeleteStockWatchlistMutation();
  const [busy, setBusy] = useState<string>();
  const notify = (text: string, tone?: 'error') => useWorkspaceStore.getState().notify(text, tone);
  const add = async (item: SymbolItem) => {
    if (!markets.connected) {
      const w = useWorkspaceStore.getState();
      if (!w.practiceWatchlist.includes(item.symbol)) w.setPracticeWatchlist([...w.practiceWatchlist, item.symbol]);
      notify(`${plainName(item.symbol, item.name)} added to your list.`);
      return;
    }
    const generation = useAccountStore.getState().generation;
    setBusy(item.symbol);
    try {
      await addStock({ symbol: item.symbol, stockId: item.stockId ?? (typeof item.id === 'number' ? item.id : undefined) }).unwrap();
      if (generation !== useAccountStore.getState().generation) return;
      // Show what the account now holds; never invent a saved row from the catalogue.
      try { await markets.query.refetch().unwrap(); } catch { /* the list shows its own retry */ }
      notify(`${plainName(item.symbol, item.name)} added to your list.`);
    } catch (e) { notify(errorMessage(e, 'Could not add this market. Please try again.'), 'error'); }
    finally { setBusy(undefined); }
  };
  const remove = async (item: SymbolItem) => {
    if (!markets.connected) {
      const w = useWorkspaceStore.getState();
      w.setPracticeWatchlist(w.practiceWatchlist.filter(s => s !== item.symbol));
      return;
    }
    if (typeof item.id !== 'number') return;
    setBusy(item.symbol);
    try { await removeStock(Number(item.id)).unwrap(); notify(`${plainName(item.symbol, item.name)} removed from your list.`); }
    catch (e) { notify(errorMessage(e, 'Could not remove this market. Please try again.'), 'error'); }
    finally { setBusy(undefined); }
  };
  return { add, remove, busy };
}

type RowAction = { kind: 'add' | 'added' | 'manage'; busy: boolean; onAdd?: () => void; onRemove?: () => void; onFavorite?: () => void };

function MarketRow({ item, selected, preview, action }: { item: SymbolItem; selected: boolean; preview: boolean; action: RowAction }) {
  const { formatPrice, instrument } = useMarketDisplay();
  const practice = usePracticeStore(s => s.mode === 'practice');
  const practiceTick = usePracticeStore(s => s.quotes[item.symbol]);
  const live = usePriceStore(s => s.prices[item.symbol]);
  const tick = practice ? practiceTick : preview ? SAMPLE_QUOTES[item.symbol] : live;
  const change = tick?.change24h == null ? undefined : Math.round(tick.change24h * 100) / 100 || 0;
  const hasChange = change != null && Number.isFinite(change);
  const name = plainName(item.symbol, item.name);
  const digits = item.digits ?? instrument(item.symbol).digits ?? 5;
  // Spread in points: the smallest price step, as MetaTrader shows it.
  const spread = tick && tick.ask >= tick.bid ? Math.round((tick.ask - tick.bid) * 10 ** digits) : undefined;
  const dir = tick?.direction === 'up' ? 'is-up' : tick?.direction === 'down' ? 'is-down' : '';
  return <div className={`xt-mrow ${selected ? 'is-selected' : ''}`} data-symbol={item.symbol}>
    {action.kind === 'manage'
      ? <button type="button" className={`xt-mrow-star ${item.isFavorite ? 'is-on' : ''}`} aria-label={`${item.isFavorite ? 'Remove' : 'Add'} ${item.symbol} ${item.isFavorite ? 'from' : 'to'} favourites`} aria-pressed={!!item.isFavorite} title={item.isFavorite ? 'In favourites' : 'Add to favourites'} onClick={action.onFavorite}><Star /></button>
      : <span className="xt-mrow-star" aria-hidden="true" />}
    <button type="button" className="xt-mrow-main" aria-label={`View ${item.symbol}, ${name}`} aria-pressed={selected} title={name} onClick={() => viewInstrument(item.symbol)}>
      <span className="xt-mrow-name"><strong>{item.symbol}</strong><small className={hasChange ? change > 0 ? 'is-up' : change < 0 ? 'is-down' : '' : ''}>{hasChange ? `${change > 0 ? '+' : change < 0 ? '−' : ''}${Math.abs(change).toFixed(2)}%` : name}</small></span>
      <span className={`xt-mrow-price ${dir}`}>{formatPrice(tick?.bid, item.symbol)}</span>
      <span className={`xt-mrow-price ${dir}`}>{formatPrice(tick?.ask, item.symbol)}</span>
      <span className="xt-mrow-spread">{spread === undefined ? '—' : spread}</span>
    </button>
    <span className="xt-mrow-tools">
      {action.kind === 'add' && <button type="button" className="xt-mrow-add" aria-label={`Add ${item.symbol} to your list`} title="Add to your list" disabled={action.busy} onClick={action.onAdd}>{action.busy ? <RefreshCw className="spin" /> : <Plus />}</button>}
      {action.kind === 'added' && <span className="xt-mrow-added" title="In your list"><Check /><span className="sr-only">In your list</span></span>}
      {action.kind === 'manage' && action.onRemove && <button type="button" className="xt-mrow-remove" aria-label={`Remove ${item.symbol} from your list`} title="Remove from your list" disabled={action.busy} onClick={action.onRemove}><Minus /></button>}
    </span>
  </div>;
}

/** Contract terms for the market on the chart, under the market list. Only what the account reports is shown. */
export function MarketDetails() {
  const symbol = useUIStore(s => s.activeSymbol);
  const authenticated = useUIStore(s => s.isAuthenticated);
  const practice = usePracticeStore(s => s.mode === 'practice');
  const [open, setOpen] = useState(true);
  const { instrument, formatPrice } = useMarketDisplay();
  const quote = useExecutableQuote(symbol);
  const stocks = useGetAllStocksQuery(undefined, { skip: practice || !authenticated });
  const item = instrument(symbol);
  const spec = practice ? { ...item, contractSize: PRACTICE_CONTRACTS[symbol] ?? item.contractSize, minLots: PRACTICE_VOLUME.min, maxLots: PRACTICE_VOLUME.max, lotStep: PRACTICE_VOLUME.step } : stocks.currentData?.find(s => s.symbol === symbol) ?? item;
  const closed = !practice && isMarketClosed(quote, serverNow());
  const category = watchlistCategory({ ...item, symbol });
  const unit = category === 'Metals' ? 'oz' : category === 'Forex' || category === 'Crypto' ? symbol.slice(0, 3) : 'units';
  const rows: [string, string][] = [
    ['Contract', spec.contractSize ? `${spec.contractSize.toLocaleString('en-US')} ${unit} per lot` : '—'],
    ['Lot size', spec.minLots !== undefined && spec.maxLots !== undefined ? `${formatLots(spec.minLots)} to ${formatLots(spec.maxLots)}${spec.lotStep ? `, step ${formatLots(spec.lotStep)}` : ''}` : '—'],
    ['Spread now', formatPrice(quoteSpread(quote), symbol)],
    ...(practice ? [['Leverage', '1:100'] as [string, string]] : []),
    ['Price digits', String(spec.digits ?? item.digits ?? '—')],
  ];
  return <section className="xt-details" aria-label={`${symbol} details`}>
    <button type="button" className="xt-details-head" aria-expanded={open} onClick={() => setOpen(!open)}>
      <b>{plainName(symbol, item.name)}</b>
      <span className={`xt-details-state ${closed ? 'is-closed' : 'is-open'}`}>{practice ? 'Practice prices' : closed ? 'Market closed' : 'Market open'}</span>
      <ChevronDown aria-hidden="true" />
    </button>
    {open && <dl className="xt-kv">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
  </section>;
}

type Scope = 'list' | 'favorites' | 'all';

// The markets list: your list, favourites, or every market with an Add button. Typing searches every market.
export function MarketsPanel() {
  const markets = useMarkets();
  const { items, catalogue, saved, connected, practice, query, catalogueQuery } = markets;
  const favorite = useFavorite();
  const list = useListActions(markets);
  const active = useUIStore(s => s.activeSymbol);
  const reveal = useWorkspaceStore(s => s.watchlistReveal);
  const [scope, setScope] = useState<Scope>('list');
  const [search, setSearch] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const preview = practice || PREVIEW_FEED;
  const searching = !!search.trim();
  const browsing = searching || scope === 'all';
  useEffect(() => { if (reveal) { setScope('list'); setSearch(''); } }, [reveal]);
  const source = browsing ? catalogue : scope === 'favorites' ? items.filter(i => i.isFavorite) : items;
  const rows = filterWatchlist(source, 'All', false, search, browsing ? undefined : reveal?.symbol).slice(0, 120);
  const visible = rows.map(r => r.symbol).sort().join(',');
  useEffect(() => {
    if (preview) return;
    const symbols = visible.split(',').filter(Boolean);
    symbols.forEach(subscribeSymbol);
    return () => symbols.forEach(unsubscribeSymbol);
  }, [visible, preview]);
  useEffect(() => {
    if (!reveal) return;
    const frame = requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-symbol="${CSS.escape(reveal.symbol)}"]`)?.scrollIntoView({ block: 'nearest' }));
    return () => cancelAnimationFrame(frame);
  }, [reveal, visible]);
  const activeQuery = browsing ? catalogueQuery : query;
  const loading = connected && activeQuery.isFetching && !source.length;
  const failed = connected && activeQuery.isError && !source.length;
  const isSaved = (item: SymbolItem) => saved.has(connected ? key(item.symbol) : item.symbol);
  const actionFor = (item: SymbolItem): RowAction => browsing
    ? isSaved(item) ? { kind: 'added', busy: false } : { kind: 'add', busy: list.busy === item.symbol, onAdd: () => void list.add(item) }
    : { kind: 'manage', busy: list.busy === item.symbol, onFavorite: () => void favorite(item.symbol), onRemove: !connected || typeof item.id === 'number' ? () => void list.remove(item) : undefined };
  const openCatalogue = () => { setScope('all'); requestAnimationFrame(() => input.current?.focus()); };
  return <div className="xt-markets-panel">
    <div className="xt-panel-head">
      <label className="xt-filter"><Search aria-hidden="true" /><input ref={input} id="market-search" type="search" aria-label="Search markets" placeholder={browsing ? 'Search all markets' : 'Search or add a market'} value={search} onChange={e => setSearch(e.target.value)} />{search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')}><X /></button>}</label>
      <button type="button" className="xt-add-markets" aria-label="Add markets to your list" title="Add markets" onClick={openCatalogue}><Plus /></button>
    </div>
    <div className="xt-scope" role="group" aria-label="Which markets">
      {([['list', 'My list', items.length], ['favorites', 'Favourites', items.filter(i => i.isFavorite).length], ['all', 'All markets', undefined]] as const).map(([k, label, count]) => <button key={k} type="button" aria-pressed={!searching && scope === k} onClick={() => { setScope(k); setSearch(''); }}>{label}{count !== undefined && <em>{count}</em>}</button>)}
    </div>
    <div className="xt-mhead" aria-hidden="true"><span /><span>{searching ? 'All markets' : 'Market'}</span><span>Sell</span><span>Buy</span><span title="Spread in points">Spr</span></div>
    <div className="xt-mlist" ref={box}>
      {loading ? <p className="xt-empty"><RefreshCw className="spin" />Loading markets…</p>
        : failed ? <p className="xt-empty">Markets couldn’t be loaded.<button type="button" className="xt-link" onClick={() => activeQuery.refetch()}>Try again</button></p>
        : rows.length ? rows.map(item => <MarketRow key={item.symbol} item={item} selected={active === item.symbol} preview={preview} action={actionFor(item)} />)
        : <div className="xt-empty">
            <strong>{searching ? 'No markets match' : scope === 'favorites' ? 'No favourites yet' : 'Your list is empty'}</strong>
            <span>{searching ? 'Try a name like gold, euro or oil.' : scope === 'favorites' ? 'Star a market in your list to keep it here.' : 'Add the markets you trade.'}</span>
            {!searching && <button type="button" className="xt-btn" onClick={openCatalogue}><Plus />Add markets</button>}
          </div>}
      {browsing && rows.length > 0 && <p className="xt-mlist-note">Press + to add a market to your list.</p>}
    </div>
  </div>;
}
