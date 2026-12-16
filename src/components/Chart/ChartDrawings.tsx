'use client';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Crosshair, TrendingUp, MoveUpRight, SeparatorHorizontal, Ruler, Magnet, Eye, EyeOff, Trash2, X } from 'lucide-react';
import { useDrawings, type Drawing, type DrawingPoint, type DrawingTool } from '@/store/useDrawings';
import type { ChartEngine } from './useChartEngine';
import { useInterfaceScale } from '@/hooks/useInterfaceScale';

const TOOLS: [DrawingTool, string, typeof Crosshair][] = [
  ['cursor', 'Crosshair', Crosshair],
  ['trend', 'Trend line', TrendingUp],
  ['ray', 'Ray', MoveUpRight],
  ['hline', 'Horizontal line', SeparatorHorizontal],
  ['measure', 'Measure a move', Ruler],
];

// The strip of drawing tools on the left of the chart.
export function ChartDrawTools({ symbol }: { symbol: string }) {
  const d = useDrawings();
  const count = d.bySymbol[symbol]?.length ?? 0;
  return <div className="xt-draw" role="toolbar" aria-label="Drawing tools" aria-orientation="vertical">
    {TOOLS.map(([tool, label, Icon]) => <button key={tool} type="button" className="xt-icon" aria-label={label} title={label} aria-pressed={d.tool === tool} onClick={() => d.setTool(d.tool === tool && tool !== 'cursor' ? 'cursor' : tool)}><Icon /></button>)}
    <span className="xt-draw-gap" />
    <button type="button" className="xt-icon" aria-label="Snap to candle prices" title="Snap to open, high, low and close" aria-pressed={d.magnet} onClick={() => d.setMagnet(!d.magnet)}><Magnet /></button>
    <button type="button" className="xt-icon" aria-label={d.hidden ? 'Show drawings' : 'Hide drawings'} title={d.hidden ? 'Show drawings' : 'Hide drawings'} aria-pressed={d.hidden} disabled={!count} onClick={() => d.setHidden(!d.hidden)}>{d.hidden ? <EyeOff /> : <Eye />}</button>
    <button type="button" className="xt-icon" aria-label={`Remove ${count} drawing${count === 1 ? '' : 's'} on ${symbol}`} title="Remove drawings on this market" disabled={!count} onClick={() => d.clear(symbol)}><Trash2 /></button>
  </div>;
}

type Draft = { kind: 'trend' | 'ray' | 'measure'; a: DrawingPoint; b: DrawingPoint; down: boolean };
type Drag = { id: string; part: 'a' | 'b' | 'both'; start: { x: number; y: number }; a: DrawingPoint; b: DrawingPoint; pointer: number };

/** Drawings on the price chart, kept per market. Points are bar time and price, so they stay put when the chart scrolls or zooms. */
export function ChartDrawings({ engine, symbol, digits }: { engine: ChartEngine | null; symbol: string; digits: number }) {
  const d = useDrawings();
  const k = useInterfaceScale();
  const items = d.bySymbol[symbol] ?? [];
  const [, redraw] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [measure, setMeasure] = useState<Draft | null>(null);
  const drag = useRef<Drag | null>(null);
  const layer = useRef<HTMLDivElement>(null);
  const active = d.tool !== 'cursor';
  const watching = active || !!measure || (!d.hidden && items.length > 0);
  useEffect(() => { if (!engine || !watching) return; return engine.subscribe(() => redraw(n => n + 1)); }, [engine, watching]);
  useEffect(() => { setDraft(null); setMeasure(null); }, [symbol, d.tool]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable="true"]')) return;
      if (e.key === 'Escape') { setDraft(null); setMeasure(null); if (d.tool !== 'cursor') d.setTool('cursor'); else d.select(''); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && d.selected) { e.preventDefault(); d.remove(symbol, d.selected); }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [d, symbol]);
  // A click elsewhere on the chart puts the measurement away.
  useEffect(() => {
    if (!measure || measure.down) return;
    const off = () => setMeasure(null);
    const timer = window.setTimeout(() => document.addEventListener('pointerdown', off, { once: true }), 0);
    return () => { window.clearTimeout(timer); document.removeEventListener('pointerdown', off); };
  }, [measure]);
  if (!engine?.alive()) return null;
  const pane = engine.chart.paneSize();
  const width = pane.width, height = pane.height;
  const xy = (p: DrawingPoint) => {
    const x = engine.xForTime(p.t), y = engine.series.priceToCoordinate(p.p);
    return x === null || y === null ? null : { x, y: Number(y) };
  };
  const at = (e: { clientX: number; clientY: number }): DrawingPoint | null => {
    const box = layer.current?.getBoundingClientRect();
    if (!box) return null;
    const x = e.clientX - box.left, y = e.clientY - box.top;
    const t = engine.timeForX(x), raw = engine.series.coordinateToPrice(y);
    if (t === null || raw === null) return null;
    let p = Number(raw);
    if (d.magnet) {
      const bars = engine.bars();
      const bar = bars.reduce<typeof bars[number] | undefined>((best, c) => !best || Math.abs(c.time - t) < Math.abs(best.time - t) ? c : best, undefined);
      if (bar) p = [bar.open, bar.high, bar.low, bar.close].reduce((best, v) => Math.abs(v - p) < Math.abs(best - p) ? v : best, bar.close);
    }
    return { t, p: Number(p.toFixed(digits)) };
  };
  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    const point = at(e);
    if (!point) return;
    e.preventDefault();
    if (d.tool === 'hline') { d.add(symbol, { id: crypto.randomUUID(), kind: 'hline', a: point, b: point }); d.setTool('cursor'); return; }
    if (d.tool === 'cursor') return;
    if (draft && !draft.down) { finish({ ...draft, b: point }); return; }
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraft({ kind: d.tool, a: point, b: point, down: true });
  }
  function move(e: ReactPointerEvent<HTMLDivElement>) {
    if (!draft) return;
    const point = at(e);
    if (point) setDraft({ ...draft, b: point });
  }
  function up(e: ReactPointerEvent<HTMLDivElement>) {
    if (!draft?.down) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const a = xy(draft.a), b = xy(draft.b);
    // A click starts the line and a second click ends it; a drag draws it in one go.
    if (a && b && Math.hypot(b.x - a.x, b.y - a.y) > 6) finish(draft);
    else setDraft({ ...draft, down: false });
  }
  function finish(next: Draft) {
    setDraft(null);
    if (next.kind === 'measure') setMeasure({ ...next, down: false });
    else d.add(symbol, { id: crypto.randomUUID(), kind: next.kind, a: next.a, b: next.b });
    d.setTool('cursor');
  }
  function grab(e: ReactPointerEvent<SVGElement>, item: Drawing, part: Drag['part']) {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    d.select(item.id);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { id: item.id, part, start: { x: e.clientX, y: e.clientY }, a: item.a, b: item.b, pointer: e.pointerId };
    engine?.freeze(true);
  }
  function dragMove(e: ReactPointerEvent<SVGElement>) {
    const g = drag.current;
    if (!g || g.pointer !== e.pointerId) return;
    const shift = (p: DrawingPoint) => {
      const at0 = xy(p);
      if (!at0) return p;
      const box = layer.current!.getBoundingClientRect();
      const moved = at({ clientX: box.left + at0.x + e.clientX - g.start.x, clientY: box.top + at0.y + e.clientY - g.start.y });
      return moved ?? p;
    };
    const item = items.find(i => i.id === g.id);
    if (!item) return;
    if (g.part === 'both' || item.kind === 'hline') d.update(symbol, g.id, { a: shift(g.a), b: shift(g.b) });
    else d.update(symbol, g.id, { [g.part]: shift(g[g.part]) });
  }
  function dragEnd(e: ReactPointerEvent<SVGElement>) {
    if (!drag.current) return;
    drag.current = null;
    if ((e.currentTarget as Element).hasPointerCapture(e.pointerId)) (e.currentTarget as Element).releasePointerCapture(e.pointerId);
    engine?.freeze(false);
  }
  const line = (item: { kind: string; a: DrawingPoint; b: DrawingPoint }) => {
    const a = xy(item.a), b = xy(item.b);
    if (!a || !b) return null;
    if (item.kind === 'hline') return { x1: 0, y1: a.y, x2: width, y2: a.y, a, b };
    if (item.kind === 'ray' && Math.abs(b.x - a.x) > .5) {
      const edge = b.x >= a.x ? width : 0, slope = (b.y - a.y) / (b.x - a.x);
      return { x1: a.x, y1: a.y, x2: edge, y2: a.y + slope * (edge - a.x), a, b };
    }
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, a, b };
  };
  const shown = d.hidden ? [] : items;
  const selected = shown.find(i => i.id === d.selected);
  const selectedLine = selected ? line(selected) : null;
  const ruler = measure ?? (draft?.kind === 'measure' ? draft : null);
  const rulerBox = ruler ? [xy(ruler.a), xy(ruler.b)] : null;
  const price = (p: number) => p.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return <>
    <svg className="xt-drawings" width={width} height={height} style={{ width, height }} aria-hidden="true">
      {shown.map(item => {
        const g = line(item);
        if (!g) return null;
        const on = item.id === d.selected;
        return <g key={item.id} className={`xt-drawing is-${item.kind} ${on ? 'is-selected' : ''}`}>
          <line x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} className="xt-drawing-line" />
          <line x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} className="xt-drawing-hit" onPointerDown={e => grab(e, item, 'both')} onPointerMove={dragMove} onPointerUp={dragEnd} onPointerCancel={dragEnd} />
          {item.kind === 'hline' && <g className="xt-drawing-price" transform={`translate(${width - 6} ${g.y1}) scale(${k})`}><rect x={-62} y={-9} width={62} height={18} rx={3} /><text x={-31} y={4} textAnchor="middle">{price(item.a.p)}</text></g>}
          {on && item.kind !== 'hline' && (['a', 'b'] as const).map(part => <circle key={part} cx={g[part].x} cy={g[part].y} r={5} className="xt-drawing-handle" onPointerDown={e => grab(e, item, part)} onPointerMove={dragMove} onPointerUp={dragEnd} onPointerCancel={dragEnd} />)}
        </g>;
      })}
      {draft && draft.kind !== 'measure' && (() => { const g = line(draft); return g ? <line x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} className="xt-drawing-line is-draft" /> : null; })()}
      {ruler && rulerBox?.[0] && rulerBox[1] && (() => {
        const [a, b] = rulerBox as [{ x: number; y: number }, { x: number; y: number }];
        const change = ruler.b.p - ruler.a.p, pct = ruler.a.p ? change / ruler.a.p * 100 : 0;
        const la = engine.chart.timeScale().coordinateToLogical(a.x), lb = engine.chart.timeScale().coordinateToLogical(b.x);
        const bars = la === null || lb === null ? 0 : Math.round(Number(lb) - Number(la));
        const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
        const labelY = Math.min(height - 14 * k, Math.max(14 * k, change >= 0 ? y - 14 * k : y + h + 14 * k));
        return <g className={`xt-measure ${change >= 0 ? 'is-up' : 'is-down'}`}>
          <rect x={x} y={y} width={w} height={h} />
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
          <g transform={`translate(${Math.min(width - 90 * k, Math.max(90 * k, x + w / 2))} ${labelY}) scale(${k})`}><rect x={-88} y={-10} width={176} height={20} rx={3} /><text textAnchor="middle" y={4}>{change >= 0 ? '+' : '−'}{price(Math.abs(change))} ({change >= 0 ? '+' : '−'}{Math.abs(pct).toFixed(2)}%) · {Math.abs(bars)} bars</text></g>
        </g>;
      })()}
    </svg>
    {selected && selectedLine && <button type="button" className="xt-drawing-remove" style={{ left: Math.min(width - 24, Math.max(4, (selectedLine.a.x + (selected.kind === 'hline' ? width - 140 : selectedLine.b.x)) / 2)), top: Math.max(4, (selectedLine.a.y + selectedLine.b.y) / 2 - 30) }} aria-label="Remove this drawing" title="Remove drawing (Delete)" onClick={() => d.remove(symbol, selected.id)}><X /></button>}
    {active && <div ref={layer} className={`xt-draw-layer is-${d.tool}`} style={{ width, height }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDraft(null)} role="presentation" />}
    {!active && <div ref={layer} className="xt-draw-measure-ref" style={{ width, height }} aria-hidden="true" />}
    {active && <div className="xt-draw-hint" role="status">{d.tool === 'hline' ? 'Click a price to draw a line' : d.tool === 'measure' ? 'Drag across the move to measure it' : 'Click two points, or drag, to draw'} · Esc to cancel</div>}
  </>;
}
