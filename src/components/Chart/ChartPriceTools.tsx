'use client';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Bell, Plus, X } from 'lucide-react';
import type { ChartEngine } from './useChartEngine';
import type { PriceTick } from '@/types/trading';
import type { PriceAlert } from '@/store/useWorkspaceStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useInterfaceScale } from '@/hooks/useInterfaceScale';
import { useUIStore } from '@/store/useUIStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { composePendingOrder } from '@/lib/tradingWorkflow';
import { formatLots } from '@/lib/volume';

export const ALERT_COLOR = '#8693A5';

/**
 * Price tools drawn over the chart: the band between the sell and buy price, price alerts as lines
 * you can drag or remove, and a + beside the price scale that places an order or an alert at the
 * price under the pointer.
 */
export function ChartPriceTools({ engine, symbol, quote, digits, alerts, showSpread, canPlace, disabled, formatPrice }: {
  engine: ChartEngine | null;
  symbol: string;
  quote?: PriceTick;
  digits: number;
  alerts: PriceAlert[];
  showSpread: boolean;
  canPlace: boolean;
  // While a drawing tool or a drag is active the + stays away.
  disabled: boolean;
  formatPrice: (value: number | undefined, symbol: string) => string;
}) {
  const [, redraw] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const hideTimer = useRef(0);
  const layer = useRef<SVGSVGElement>(null);
  const k = useInterfaceScale();
  const over = useRef(false);
  const dragging = useRef<{ id: string; startY: number; startPrice: number; pointer: number } | null>(null);
  const lots = useUIStore(s => s.volumeInput);
  const addAlert = useWorkspaceStore(s => s.addAlert), removeAlert = useWorkspaceStore(s => s.removeAlert), moveAlert = useWorkspaceStore(s => s.moveAlert), notify = useWorkspaceStore(s => s.notify);
  useEffect(() => { if (!engine) return; return engine.subscribe(() => redraw(n => n + 1)); }, [engine]);
  useEffect(() => {
    if (!engine?.alive()) return;
    const move = (param: { point?: { x: number; y: number } }) => {
      window.clearTimeout(hideTimer.current);
      if (param.point && param.point.y >= 0) setHover(param.point.y);
      else hideTimer.current = window.setTimeout(() => { if (!over.current) setHover(null); }, 220);
    };
    engine.chart.subscribeCrosshairMove(move);
    return () => { window.clearTimeout(hideTimer.current); if (engine.alive()) engine.chart.unsubscribeCrosshairMove(move); };
  }, [engine]);
  useEffect(() => { setMenu(null); setHover(null); }, [symbol]);
  useEffect(() => {
    if (menu === null) return;
    const close = (e: MouseEvent) => { if (!(e.target as HTMLElement)?.closest('.xt-price-menu, .xt-price-plus')) setMenu(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', key); };
  }, [menu]);
  if (!engine?.alive()) return null;
  const pane = engine.chart.paneSize();
  const width = pane.width, height = pane.height;
  const y = (p?: number) => { if (p === undefined) return null; const v = engine.series.priceToCoordinate(p); return v === null ? null : Number(v); };
  const bidY = y(quote?.bid), askY = y(quote?.ask);
  const priceAt = (py: number) => { const raw = engine.series.coordinateToPrice(py); return raw === null ? null : Number(Number(raw).toFixed(digits)); };
  const plusY = menu ?? hover;
  const plusPrice = plusY === null ? null : priceAt(plusY);
  // The + sits against the price scale, or just left of a trade tag on the same row so it never covers that tag's ×.
  const plusX = (() => {
    const plot = layer.current?.parentElement;
    let x = width - 12;
    if (!plot || plusY === null) return x;
    const box = plot.getBoundingClientRect();
    plot.querySelectorAll<HTMLElement>('.trade-tag, .xt-drawing-remove').forEach(el => {
      const r = el.getBoundingClientRect();
      if (Math.abs(r.top - box.top + r.height / 2 - plusY) < r.height / 2 + 10) x = Math.min(x, r.left - box.left - 6);
    });
    return Math.max(24, x);
  })();
  const bid = quote?.bid, ask = quote?.ask;
  function startAlertDrag(e: ReactPointerEvent<HTMLElement>, alert: PriceAlert) {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.xt-alert-x')) return;
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragging.current = { id: alert.id, startY: e.clientY, startPrice: alert.target, pointer: e.pointerId };
    engine?.freeze(true);
  }
  function alertDrag(e: ReactPointerEvent<HTMLElement>) {
    const d = dragging.current;
    if (!d || d.pointer !== e.pointerId) return;
    const from = y(d.startPrice);
    if (from === null) return;
    const next = priceAt(Math.max(0, Math.min(height, from + e.clientY - d.startY)));
    if (next === null || next <= 0) return;
    moveAlert(d.id, next, bid !== undefined && next < bid ? 'below' : 'above');
    d.startPrice = next; d.startY = e.clientY;
  }
  function alertDrop(e: ReactPointerEvent<HTMLElement>) {
    const d = dragging.current;
    if (!d) return;
    dragging.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    engine?.freeze(false);
  }
  function setAlert(p: number) {
    const direction = bid !== undefined && p < bid ? 'below' : 'above';
    addAlert({ symbol, target: p, direction, mode: usePracticeStore.getState().mode === 'practice' ? 'practice' : 'connected' });
    notify(`Alert set: ${symbol} sell price ${direction === 'above' ? 'rises' : 'falls'} to ${formatPrice(p, symbol)}.`);
    setMenu(null);
  }
  const options = plusPrice === null || bid === undefined || ask === undefined ? [] : plusPrice < bid
    ? [['BUY', 'LIMIT'], ['SELL', 'STOP']] as const
    : plusPrice > ask ? [['SELL', 'LIMIT'], ['BUY', 'STOP']] as const : [] as const;
  return <>
    <svg ref={layer} className="xt-price-tools" width={width} height={height} style={{ width, height }} aria-hidden="true">
      {showSpread && bidY !== null && askY !== null && Math.abs(bidY - askY) >= 1 && <rect className="xt-spread-band" x={0} y={Math.min(bidY, askY)} width={width} height={Math.abs(bidY - askY)} />}
    </svg>
    {alerts.map(a => {
      const ay = y(a.target);
      if (ay === null || ay < 4 || ay > height - 4) return null;
      return <div key={a.id} className="xt-alert-tag" style={{ top: Math.round(ay) }} title="Drag to move this alert" onPointerDown={e => startAlertDrag(e, a)} onPointerMove={alertDrag} onPointerUp={alertDrop} onPointerCancel={alertDrop}>
        <Bell aria-hidden="true" /><span>Alert when sell price {a.direction === 'above' ? 'rises' : 'falls'} to <b>{formatPrice(a.target, symbol)}</b></span>
        <button type="button" className="xt-alert-x" aria-label={`Remove alert at ${formatPrice(a.target, symbol)}`} title="Remove alert" onClick={() => removeAlert(a.id)}><X /></button>
      </div>;
    })}
    {!disabled && plusY !== null && plusPrice !== null && plusY > 6 && plusY < height - 6 && <button type="button" className={`xt-price-plus ${menu !== null ? 'is-open' : ''}`} style={{ top: Math.round(plusY), left: Math.round(plusX) }}
      aria-label={`Order or alert at ${formatPrice(plusPrice, symbol)}`} aria-haspopup="menu" aria-expanded={menu !== null} title={`Order or alert at ${formatPrice(plusPrice, symbol)}`}
      onPointerEnter={() => { over.current = true; window.clearTimeout(hideTimer.current); }} onPointerLeave={() => { over.current = false; }}
      onClick={() => setMenu(menu === null ? plusY : null)}><Plus /></button>}
    {menu !== null && plusPrice !== null && <div className="xt-price-menu" role="menu" style={{ top: Math.round(Math.min(height - 120 * k, Math.max(4, menu + 14 * k))), left: Math.max(8, width - 300 * k) }}
      onPointerEnter={() => { over.current = true; }} onPointerLeave={() => { over.current = false; }}>
      {canPlace && options.map(([side, type]) => <button key={`${side}${type}`} type="button" role="menuitem" onClick={() => { composePendingOrder(symbol, side, type, plusPrice); setMenu(null); }}>
        <b className={side === 'BUY' ? 'is-up' : 'is-down'}>{side === 'BUY' ? 'Buy' : 'Sell'} {type.toLowerCase()}</b><span>{formatLots(Number(lots) || 0)} at {formatPrice(plusPrice, symbol)}</span>
      </button>)}
      {canPlace && !options.length && <p className="xt-price-menu-note">Orders need a price above the buy price or below the sell price.</p>}
      <button type="button" role="menuitem" onClick={() => setAlert(plusPrice)}><Bell aria-hidden="true" /><span>Alert at {formatPrice(plusPrice, symbol)}</span></button>
    </div>}
  </>;
}

