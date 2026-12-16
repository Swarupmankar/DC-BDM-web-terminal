'use client';
import { useMarketDisplay } from '@/hooks/useMarketDisplay';
import { shiftPendingEntry } from '@/lib/contracts';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useTheme } from '@/theme/theme';
import { readChartPalette } from '@/lib/chartPalette';
import { ArrowDown, ArrowUp, GripVertical, X } from 'lucide-react';
import type { ChartEngine, ChartLevel } from './useChartEngine';
import { usePracticeStore } from '@/store/usePracticeStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useInterfaceScale } from '@/hooks/useInterfaceScale';
import { projectedPracticePnl, practicePnl, movePracticeLevel, type PracticeOrder, type PracticeLevel } from '@/lib/practice';
import { chartDragCoordinate } from '@/lib/chartInteraction';
import { layoutChartOverlays } from '@/lib/chartOverlayLayout';
import { errorMessage } from '@/lib/market';
import { Dialog } from '@/components/terminal/Dialog';
import { formatLots } from '@/lib/volume';

const names: Record<PracticeLevel, string> = { sl: 'Stop loss', tp: 'Take profit', entry: 'Pending entry' };
const PENDING_COLOR = '#E8A33D';
export const BREAK_EVEN_COLOR = '#A897FF';
const money = (value: number) => !Number.isFinite(value) ? "—" : `${value >= 0 ? '+' : '−'}$${Math.abs(value).toFixed(2)}`;

/** Volume-weighted price at which open positions in one market net to zero, and the net lots. */
export function breakEven(orders: PracticeOrder[]) {
  const open = orders.filter(o => o.status === 'OPEN');
  if (open.length < 2) return null;
  const net = open.reduce((n, o) => n + (o.orderType === 'BUY' ? 1 : -1) * o.lotSize, 0);
  if (Math.abs(net) < 1e-9) return null;
  const price = open.reduce((n, o) => n + (o.orderType === 'BUY' ? 1 : -1) * o.lotSize * o.openPrice, 0) / net;
  return Number.isFinite(price) && price > 0 ? { price, net } : null;
}

type Draft = { level: PracticeLevel; price: number; error: string };
type DragState = { level: PracticeLevel; start: number; anchor: number; price: number; moved: boolean; renderedHeight: number };
export function ChartPositionOverlay({ engine, order, orders, onSelect, onEdit, onReview, onExit, visible, extraLines = [], connected }: {
    engine: ChartEngine | null;
    order?: PracticeOrder;
    orders: PracticeOrder[];
    onSelect: (id: string) => void;
    onEdit: (level?: PracticeLevel) => void;
    onReview?: (order:PracticeOrder,level:PracticeLevel,price:number)=>void;
    // Close a position or cancel a pending order from its tag (one-click close sends it at once).
    onExit?: (order: PracticeOrder) => void;
    visible: boolean;
    extraLines?: ChartLevel[];
    connected?: {
        canManage: boolean;
        pnl: (order: PracticeOrder, price?: number) => number;
        validate: (order: PracticeOrder, level: PracticeLevel, price: number) => string | null;
        review: (order: PracticeOrder, level: PracticeLevel, price: number) => void;
    };
}) {
    const [theme] = useTheme();
    // Trade lines use the chart's own up/down colours: buy and take profit green, sell and stop loss red, pending amber.
    const palette = useMemo(() => readChartPalette(theme), [theme]);
    const colors = { entry: palette.up, sl: palette.down, tp: palette.up };
    const sideColor = (o: { orderType: string; status: string }) => o.status === 'PENDING' ? PENDING_COLOR : o.orderType === 'BUY' ? palette.up : palette.down;
  const { formatPrice, instrument } = useMarketDisplay();
    const [geometry, setGeometry] = useState({ coordinates: {} as Record<string, number>, width: 0, height: 0, zoneX: NaN });
    const [draft, setDraft] = useState<Draft | null>(null);
    const [groupOpen, setGroupOpen] = useState<PracticeOrder[] | null>(null);
    const drag = useRef<DragState | null>(null);
    const suppressClick = useRef(false);
    const practiceQuote = usePracticeStore(s => order ? s.quotes[order.symbol] : undefined);
    const displayOrder = order && draft ? {
        ...order,
        ...(draft.level === 'entry' ? { ...shiftPendingEntry(order.openPrice, draft.price, order, instrument(order.symbol).digits), openPrice: draft.price } : { [draft.level]: draft.price }),
    } : order;
    const even = useMemo(() => breakEven(orders), [orders]);
    const latest = useRef({ order, orders, draft, visible, displayOrder, even });
    latest.current = { order, orders, draft, visible, displayOrder, even };
    const notify = useWorkspaceStore(s => s.notify);
    const k = useInterfaceScale();
    // Where the one-click buy/sell panel sits over the plot, so zone labels can keep clear of it.
    const root = useRef<HTMLDivElement>(null);
    const [panelBox, setPanelBox] = useState<{ right: number; bottom: number } | null>(null);
    useLayoutEffect(() => {
        const host = root.current, panel = host?.closest('.xt-chart-panel')?.querySelector('.xt-oneclick');
        let next: { right: number; bottom: number } | null = null;
        if (host && panel) {
            const a = host.getBoundingClientRect(), b = panel.getBoundingClientRect();
            if (b.width) next = { right: Math.round(b.right - a.left), bottom: Math.round(b.bottom - a.top) };
        }
        setPanelBox(prev => prev?.right === next?.right && prev?.bottom === next?.bottom ? prev : next);
    });
    const price = (level: PracticeLevel) => level === 'entry' ? displayOrder?.openPrice : displayOrder?.[level];
    const levelsKey = orders.map(o => `${o.id}:${o.status}:${o.openPrice}:${o.sl}:${o.tp}:${o.lotSize}`).join('|');

    function cancel() { drag.current = null; setDraft(null); engine?.freeze(false); }
    useEffect(() => { cancel(); setGroupOpen(null); }, [order?.id,order?.status,order?.lotSize,order?.sl,order?.tp,order?.openPrice,visible,engine]);
    useEffect(() => {
        if (!engine?.alive()) return;
        const update = () => {
            const { order, orders, displayOrder, even } = latest.current;
            const coordinates: Record<string, number> = {};
            orders.forEach(o => {
                const y = engine.series.priceToCoordinate(order?.id === o.id ? displayOrder!.openPrice : o.openPrice);
                if (y !== null) coordinates[o.id] = Number(y);
            });
            for (const level of ['sl', 'tp'] as const) {
                const p = displayOrder?.[level];
                if (p !== undefined) {
                    const y = engine.series.priceToCoordinate(p);
                    if (y !== null) coordinates[level] = Number(y);
                }
            }
            if (even) { const y = engine.series.priceToCoordinate(even.price); if (y !== null) coordinates['break-even'] = Number(y); }
            // The shaded profit and loss zones start at the candle the trade opened on.
            const opened = displayOrder ? Date.parse(displayOrder.filledAt || displayOrder.createdAt) / 1000 : NaN;
            const zoneX = Number.isFinite(opened) ? engine.xForTime(opened) ?? NaN : NaN;
            const next = { coordinates, width: engine.chart.timeScale().width(), height: engine.chart.paneSize().height, zoneX: Number.isFinite(zoneX) ? Math.round(zoneX) : NaN };
            setGeometry(old => JSON.stringify(old) === JSON.stringify(next) ? old : next);
        };
        const off = engine.subscribe(update);
        update();
        return () => { off(); engine.freeze(false); };
    }, [engine]);
    useEffect(() => { engine?.changed(); }, [engine, even?.price, draft?.price, order?.id]);
    useEffect(() => {
        if (!engine?.alive()) return;
        const levels: ChartLevel[] = [...extraLines, ...(visible ? orders.map(o => ({
            id: o.id, price: o.id === order?.id ? price('entry')! : o.openPrice,
            title: '', color: sideColor(o), selected: o.id === order?.id, kind: 'entry' as const, pending: o.status === 'PENDING'
        })) : [])];
        if (visible && even) levels.push({ id: 'break-even', price: even.price, title: '', color: BREAK_EVEN_COLOR, axisLabel: true, style: 1 });
        if (order && visible) {
            for (const level of ['sl', 'tp'] as const) {
                const p = price(level);
                if (p !== undefined) levels.push({ id: level, price: p, title: '', color: colors[level], kind: level, selected: true });
            }
            if (draft) {
                const original = draft.level === 'entry' ? order.openPrice : order[draft.level];
                if (original !== undefined) levels.push({ id: 'original-level', price: original, title: '', color: '#87939f66' });
            }
        }
        engine.setLevels(levels);
    }, [engine, levelsKey, order?.id, draft, visible, extraLines, instrument, even?.price]);
    useEffect(() => {
        const esc = (e: KeyboardEvent) => { if (e.key === 'Escape'&&!e.defaultPrevented&&!(e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable="true"],[role=dialog]')) cancel(); };
        const blur = () => cancel();
        document.addEventListener('keydown', esc);
        window.addEventListener('blur', blur);
        return () => { document.removeEventListener('keydown', esc); window.removeEventListener('blur', blur); };
    }, [engine]);

    function preview(level: PracticeLevel, p: number) {
        if (!order) return;
        let error = '';
        try {
            if (connected) { setDraft({ level, price: p, error: connected.validate(order, level, p) || '' }); return; }
            const state = usePracticeStore.getState();
            movePracticeLevel(state.account, order.id, level, p, state.quotes);
        } catch (e) { error = errorMessage(e, 'Invalid price'); }
        setDraft({ level, price: p, error });
    }
    function commit(level: PracticeLevel, p: number) {
        if (!order) return;
        try {
            if (connected) {
                const issue = connected.validate(order, level, p);
                if (issue) throw new Error(issue);
                connected.review(order, level, p); return;
            }
            if(onReview){onReview(order,level,p);return;}
            usePracticeStore.getState().moveLevel(order.id, level, p);
            notify(`${names[level]} updated to ${formatPrice(p, order.symbol)}.`);
        } catch (e) { notify(errorMessage(e, 'This price could not be saved.'), 'error'); }
        finally { cancel(); }
    }
    function removeLevel(level: 'sl' | 'tp') {
        if (!order || connected) return;
        try { usePracticeStore.getState().moveLevel(order.id, level, undefined); notify(`${names[level]} removed.`); }
        catch (e) { notify(errorMessage(e, 'This level could not be removed.'), 'error'); }
    }
    // Dragging a tag (or a + SL / + TP chip) previews the new price; letting go keeps the preview until Apply.
    // Moves are followed on the window: redrawing the tags can move them in the page, which drops pointer capture.
    const stopListening = useRef<(() => void) | null>(null);
    useEffect(() => () => stopListening.current?.(), []);
    function startDrag(e: ReactPointerEvent<HTMLElement>, level: PracticeLevel, anchor: number, from: number, onTap?: () => void) {
        suppressClick.current = false;
        if (e.button !== 0) return;
        e.preventDefault(); e.stopPropagation(); e.currentTarget.focus();
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the window listeners below carry the drag */ }
        const plot = e.currentTarget.closest('.interactive-chart-plot')!;
        drag.current = { level, start: e.clientY, anchor, price: from, moved: false, renderedHeight: plot.getBoundingClientRect().height * geometry.height / plot.clientHeight };
        engine?.freeze(true);
        stopListening.current?.();
        const pointer = e.pointerId;
        const move = (ev: PointerEvent) => { if (ev.pointerId === pointer) moveDrag(ev.clientY); };
        const up = (ev: PointerEvent) => { if (ev.pointerId !== pointer) return; stop(); if (!endDrag()) onTap?.(); };
        const abort = (ev: PointerEvent) => { if (ev.pointerId !== pointer) return; stop(); if (drag.current) { drag.current = null; cancel(); } };
        const stop = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', abort); stopListening.current = null; };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', abort);
        stopListening.current = stop;
    }
    function moveDrag(clientY: number) {
        const d = drag.current;
        if (!d || !engine || !order) return;
        const y = chartDragCoordinate(d.anchor, clientY - d.start, geometry.height, d.renderedHeight);
        if (y === null) return;
        const raw = engine.series.coordinateToPrice(y);
        if (raw === null || raw <= 0) return;
        d.moved ||= Math.abs(clientY - d.start) > 3;
        d.price = Number(Number(raw).toFixed(instrument(order.symbol).digits ?? 5));
        if (d.moved) preview(d.level, d.price);
    }
    function endDrag() {
        const d = drag.current;
        if (!d) return false;
        drag.current = null;
        suppressClick.current = d.moved;
        if (d.moved) { engine?.freeze(false); setDraft(current => current ? {...current} : null); } else cancel();
        return d.moved;
    }
    if (!order || !visible) return null;
    const rows = [
        ...orders.map(o => ({ id: o.id, group:`${o.status}:${o.orderType}:${o.executionType}`, kind: 'entry' as PracticeLevel, order: o, selected: o.id === order.id, y: geometry.coordinates[o.id], price: o.id === order.id ? price('entry')! : o.openPrice })),
        ...(['sl', 'tp'] as const).flatMap(level => price(level) === undefined ? [] : [{ id: level, kind: level, order, selected: true, y: geometry.coordinates[level], price: price(level)! }]),
        ...(even ? [{ id: 'break-even', group: 'break-even', kind: 'entry' as PracticeLevel, order, selected: true, y: geometry.coordinates['break-even'], price: even.price }] : []),
    ];
    const layout = layoutChartOverlays(rows, geometry.height, { top: Math.round(32 * k), bottom: Math.round(18 * k), gap: Math.round(30 * k) });
    const labels = layout.labels;
    const labelRight = Math.max(0, Math.round(geometry.width - 12));
    const currentOrders = (list: PracticeOrder[]) => list.flatMap(o => { const current = orders.find(active => active.id === o.id); return current ? [current] : []; });
    const canManage = !connected || connected.canManage;
    const pnlAt = (o: PracticeOrder, at?: number) => connected ? connected.pnl(o, at) : at === undefined ? practicePnl(o, practiceQuote) : projectedPracticePnl(o, at);
    // Profit and loss zones for the selected trade, from its entry candle to the right edge.
    const zone = (() => {
        const o = displayOrder!;
        const entryY = geometry.coordinates[o.id];
        if (!Number.isFinite(entryY) || (o.sl === undefined && o.tp === undefined)) return null;
        const x0 = Math.max(0, Math.min(geometry.width - 120, Number.isFinite(geometry.zoneX) ? geometry.zoneX : geometry.width - 160));
        const loss = o.sl !== undefined ? pnlAt(o, o.sl) : NaN, gain = o.tp !== undefined ? pnlAt(o, o.tp) : NaN;
        const ratio = Number.isFinite(loss) && Number.isFinite(gain) && loss < 0 && gain > 0 ? gain / Math.abs(loss) : NaN;
        return { x0, entryY, slY: geometry.coordinates.sl, tpY: geometry.coordinates.tp, loss, gain, ratio, o };
    })();
    const clampY = (y: number) => Math.max(0, Math.min(geometry.height, y));
    // A fresh trade's zone is a narrow strip under the tags: its labels then sit just left of it.
    const zoneLabelX = zone && geometry.width - zone.x0 < 380 * k ? { left: zone.x0 - 8, transform: 'translate(-100%, -50%)' } : { left: (zone?.x0 ?? 0) + 8 };
    // Zone labels sit just inside their line; one that would land under the one-click panel moves below it.
    const LABEL_WIDTH = 240 * k; // generous: "Target 2,683.00 +$88.49 1.4 : 1"
    const zoneLabelTop = (lineY: number, entryY: number) => {
        const top = lineY + (lineY < entryY ? 16 * k : -16 * k);
        const left = zoneLabelX.transform ? Number(zoneLabelX.left) - LABEL_WIDTH : Number(zoneLabelX.left);
        return Math.round(panelBox && left < panelBox.right && top - 12 * k < panelBox.bottom ? panelBox.bottom + 14 * k : top);
    };
    return <div className="chart-position-overlay" ref={root}>
        <svg className="trade-label-leaders" width="100%" height="100%" aria-hidden="true">
            {zone && <g className="trade-zones">
                {Number.isFinite(zone.tpY) && <rect className="trade-zone is-gain" x={zone.x0} y={clampY(Math.min(zone.entryY, zone.tpY))} width={Math.max(0, geometry.width - zone.x0)} height={Math.abs(clampY(zone.tpY) - clampY(zone.entryY))} />}
                {Number.isFinite(zone.slY) && <rect className="trade-zone is-loss" x={zone.x0} y={clampY(Math.min(zone.entryY, zone.slY))} width={Math.max(0, geometry.width - zone.x0)} height={Math.abs(clampY(zone.slY) - clampY(zone.entryY))} />}
            </g>}
            {labels.filter(l => l.anchorY >= 0 && l.anchorY <= geometry.height).map(l => <path key={l.id} d={`M ${labelRight} ${Math.round(l.labelY)} L ${Math.round(geometry.width - 3)} ${Math.round(l.anchorY)} L ${Math.round(geometry.width)} ${Math.round(l.anchorY)}`} fill="none" stroke={l.id === 'break-even' ? BREAK_EVEN_COLOR : l.selected ? l.kind === 'entry' ? sideColor(l.members[0].order) : colors[l.kind] : '#87939f66'} strokeWidth="1"/>)}
        </svg>
        {zone && Number.isFinite(zone.tpY) && zone.tpY > 8 && zone.tpY < geometry.height - 8 && <div className="trade-zone-label is-gain" style={{ ...zoneLabelX, top: zoneLabelTop(zone.tpY, zone.entryY) }}>
            <span>Target <b>{formatPrice(zone.o.tp, zone.o.symbol)}</b></span><strong>{money(zone.gain)}</strong>{Number.isFinite(zone.ratio) && <em title="Reward divided by risk">{zone.ratio.toFixed(1)} : 1</em>}
        </div>}
        {zone && Number.isFinite(zone.slY) && zone.slY > 8 && zone.slY < geometry.height - 8 && <div className="trade-zone-label is-loss" style={{ ...zoneLabelX, top: zoneLabelTop(zone.slY, zone.entryY) }}>
            <span>Stop <b>{formatPrice(zone.o.sl, zone.o.symbol)}</b></span><strong>{money(zone.loss)}</strong>
        </div>}
        {labels.map(label => {
            const row = label.members[0], level = row.kind, active = label.selected, grouped = label.members.length > 1;
            const offscreen = label.offscreen;
            if (row.id === 'break-even' && even) {
                const open = orders.filter(o => o.status === 'OPEN');
                const total = open.reduce((n, o) => n + pnlAt(o), 0);
                return <div key={label.id} className={`trade-tag is-break-even ${offscreen ? 'is-offscreen' : ''}`} style={{ top: Math.round(label.labelY), left: labelRight }} title={`Where your ${open.length} open trades in this market add up to zero, before costs`}>
                    <span className="trade-marker break-even"><span className="trade-marker-kind">{offscreen ? offscreen === 'above' ? <ArrowUp /> : <ArrowDown /> : null}Break-even</span><span className="marker-volume">{formatLots(Math.abs(even.net))} lots</span><span className={`marker-pnl ${total >= 0 ? 'positive' : 'negative'}`}>{money(total)}</span></span>
                </div>;
            }
            const movable = active && canManage && (level !== 'entry' || row.order.status === 'PENDING');
            const dragging = draft?.level === level && active;
            const projectionOrder = active ? displayOrder! : row.order;
            const pnl = level === 'entry' ? pnlAt(row.order) : pnlAt(projectionOrder, row.price);
            const description = `${level === 'entry' ? `${row.order.orderType} ${row.order.lotSize} lots` : names[level]} at ${formatPrice(row.price, row.order.symbol)}, ${money(pnl)}`;
            const pending = row.order.status === 'PENDING';
            // × on a tag: close the trade or cancel the order; on SL / TP, take that level off (practice; the live server only moves them).
            const exitable = !grouped && level === 'entry' && canManage && !!onExit;
            const removable = !grouped && level !== 'entry' && active && !connected && draft?.level !== level;
            const chips = !grouped && active && level === 'entry' && canManage && !offscreen ? (['sl', 'tp'] as const).filter(l => row.order[l] === undefined) : [];
            return <div key={label.id} className={`trade-tag ${level} is-${row.order.orderType.toLowerCase()} ${pending ? 'is-pending' : 'is-position'} ${active ? 'is-selected' : 'is-secondary'} ${dragging ? 'is-dragging' : ''} ${dragging && draft.error ? 'is-invalid' : ''} ${offscreen ? 'is-offscreen' : ''}`} style={{ top: Math.round(label.labelY), left: labelRight, maxWidth: Math.max(0, geometry.width - 24) }}>
              {/* A chip stays mounted while its new level is previewed, so the drag keeps its pointer. */}
              {chips.map(l => <button key={l} type="button" className={`trade-chip is-${l} ${price(l) !== undefined ? 'is-drafted' : ''}`} aria-label={`Add ${names[l].toLowerCase()} to trade ${row.order.id}: drag to a price or click to type one`} title={`Drag up or down to set a ${names[l].toLowerCase()}. Click to type a price.`}
                onPointerDown={e => startDrag(e, l, row.y, row.price, () => onEdit(l))}>+ {l.toUpperCase()}</button>)}
              <button type="button" data-price-coordinate={row.y} className={`trade-marker ${level} is-${row.order.orderType.toLowerCase()} ${pending ? 'is-pending' : 'is-position'} ${active ? 'is-selected' : 'is-secondary'}`} aria-pressed={active} aria-label={grouped ? `View ${label.members.length} ${pending ? 'pending orders' : 'positions'} near this price` : `${movable ? 'Move' : 'Select'} ${level === 'entry' ? 'trade' : names[level].toLowerCase()} ${row.order.id}`} aria-description={description} title={grouped ? `${label.members.length} ${pending ? 'pending orders' : 'positions'} near this price` : `${description}. ${offscreen ? 'Outside visible range. Click to fit this price.' : movable ? 'Drag to move it. Click to type an exact price.' : 'Select this trade.'}`}
                onPointerDown={e => { if (movable && !offscreen) startDrag(e, level, row.y, row.price); else suppressClick.current = false; }}
                onClick={() => {
                    if (suppressClick.current) { suppressClick.current = false; return; }
                    if (grouped) setGroupOpen(label.members.map(member => member.order));
                    else if (offscreen) { onSelect(row.order.id); engine?.fitLevels([row.price]); }
                    else if (movable) onEdit(level);
                    else onSelect(row.order.id);
                }}
                onKeyDown={e => {
                    if (!movable) return;
                    if (e.key === 'Escape') { e.preventDefault();e.stopPropagation(); cancel(); }
                    else if (e.key === 'Enter' && draft?.level === level) { e.preventDefault(); commit(level, draft.price); }
                    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                        e.preventDefault(); engine?.freeze(true);
                        const digits = instrument(order.symbol).digits ?? 5;
                        const step = 10 ** -digits * (e.shiftKey ? 10 : 1);
                        preview(level, Number((row.price + (e.key === 'ArrowUp' ? step : -step)).toFixed(digits)));
                    }
                }}>
                <span className="trade-marker-kind">{offscreen ? offscreen === 'above' ? <ArrowUp /> : <ArrowDown /> : movable ? <GripVertical /> : null}{level === 'entry' ? pending ? `${row.order.orderType === 'BUY' ? 'Buy' : 'Sell'} ${row.order.executionType.toLowerCase()}` : row.order.orderType === 'BUY' ? 'Buy' : 'Sell' : level.toUpperCase()}</span>
                {grouped ? <span>{label.members.length} {pending ? 'pending' : 'positions'}</span> : <>{level === 'entry' && <span className="marker-volume">{formatLots(row.order.lotSize)}</span>}{(level !== 'entry' || pending || offscreen) && <b className="marker-price">{formatPrice(row.price, order.symbol)}</b>}{level === 'entry' ? !pending && <span className={`marker-pnl ${pnl >= 0 ? 'positive' : 'negative'}`}>{money(pnl)}</span> : <span className={`marker-projection ${pnl >= 0 ? 'positive' : 'negative'}`}>{money(pnl)}</span>}</>}
              </button>
              {(exitable || removable) && <button type="button" className="trade-tag-x" aria-label={exitable ? `${pending ? 'Cancel order' : 'Close trade'} ${row.order.id}` : `Remove ${names[level].toLowerCase()}`} title={exitable ? pending ? 'Cancel this order' : 'Close this trade' : `Remove ${names[level].toLowerCase()}`} onClick={() => exitable ? onExit!(row.order) : removeLevel(level as 'sl' | 'tp')}><X /></button>}
            </div>;
        })}
        {layout.overflowCount > 0 && <button className="chart-overlay-overflow" onClick={()=>setGroupOpen(orders)}>+{layout.overflowCount} hidden levels · View trades</button>}
        {draft && <div className={`chart-drag-feedback ${draft.error ? 'is-invalid' : ''}`}><span role="status">{draft.error || `${names[draft.level]} → ${formatPrice(draft.price, order.symbol)}`}</span>{!drag.current && <><button className="apply-level" disabled={!!draft.error} onClick={()=>commit(draft.level,draft.price)}>{connected || onReview ? 'Review' : 'Apply'}</button><button onClick={cancel}>Cancel</button></>}</div>}
        {groupOpen && <Dialog title="Trades on this chart" onClose={() => setGroupOpen(null)}><div className="chart-trade-list">{currentOrders([...new Map(groupOpen.map(o => [o.id, o])).values()]).map(o => <button key={o.id} onClick={() => { onSelect(o.id); setGroupOpen(null); }}><span className="trade-list-copy"><b>{o.orderType} {o.lotSize} lots · {o.symbol}</b><small>#{o.id} · {o.status === 'PENDING' ? `Pending ${o.executionType.toLowerCase()}` : 'Open position'}</small></span><span className="trade-list-value">{formatPrice(o.openPrice, o.symbol)}</span></button>)}</div></Dialog>}
    </div>;
}
