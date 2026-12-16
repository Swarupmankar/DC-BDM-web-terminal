'use client';
import {useMarketDisplay} from '@/hooks/useMarketDisplay';
import {ScanLine,X,Pencil,LoaderCircle,Clock3} from 'lucide-react';
import {practicePnl,type PracticeOrder,type PracticeLevel} from '@/lib/practice';
import {usePracticeStore} from '@/store/usePracticeStore';
import {formatLots} from '@/lib/volume';

const PARTS = [0.25, 0.5, 0.75];
const time = (iso?: string) => { const t = iso ? new Date(iso) : null; return t && !Number.isNaN(t.getTime()) ? t.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : ''; };

/** The trade selected on the chart, in one line under it: what it is, its profit, and what you can do with it. */
export function ChartPositionDock({order,orders,onSelect,onEdit,onFit,onClose,onReduce,connected,busy=false,quickClose=false,progress='',step=0.01,min=0.01}:{
  order:PracticeOrder;orders:PracticeOrder[];onSelect:(id:string)=>void;onEdit:(level?:PracticeLevel)=>void;
  onFit:()=>void;onClose:()=>void;onReduce:(lots:number)=>void;connected?:{pnl:number;canManage:boolean;closeBlocked?:string};busy?:boolean;quickClose?:boolean;progress?:string;step?:number;min?:number;
}) {
  const {formatPrice}=useMarketDisplay(),quote=usePracticeStore(s=>s.quotes[order.symbol]);
  const pnl=connected?connected.pnl:practicePnl(order,quote),disabled=busy||(connected&&!connected.canManage);
  const pending=order.status==='PENDING';
  // A position cannot be closed while its market is closed or it has no live price; a pending order can still be cancelled.
  const shut=!pending?connected?.closeBlocked:undefined,closeDisabled=disabled||!!shut;
  const part=(f:number)=>{const lots=Math.floor(order.lotSize*f/step+1e-9)*step;return Number(lots.toFixed(6));};
  return <div className="xt-dock" role="region" aria-label="Selected trade">
    <span className={`xt-side-tag ${order.orderType==='BUY'?'is-buy':'is-sell'}`}>{order.orderType==='BUY'?'Buy':'Sell'}{pending?` ${order.executionType.toLowerCase()}`:''}</span>
    {orders.length>1
      ? <select className="xt-dock-pick" aria-label="Trade selected on the chart" value={order.id} onChange={e=>onSelect(e.target.value)}>{orders.map(o=><option key={o.id} value={o.id}>{o.orderType==='BUY'?'Buy':'Sell'} {formatLots(o.lotSize)} {o.symbol}{o.status==='PENDING'?` · ${o.executionType.toLowerCase()}`:''} · #{o.id}</option>)}</select>
      : <b className="xt-dock-what">{formatLots(order.lotSize)} {order.symbol}</b>}
    <span className="xt-dock-cell"><small>{pending?'Waiting at':'Opened'}</small>{!pending&&time(order.filledAt||order.createdAt)?`${time(order.filledAt||order.createdAt)} at `:''}{formatPrice(order.openPrice,order.symbol)}</span>
    {!pending&&<span className="xt-dock-cell"><small>Profit</small><strong className={pnl>=0?'positive':'negative'}>{!Number.isFinite(pnl)?'—':`${pnl>=0?'+':'−'}$${Math.abs(pnl).toFixed(2)}`}</strong></span>}
    {!pending&&<span className="xt-dock-cell xt-dock-parts" title={shut??(quickClose?'Closes that part at once (one-click close is on)':'Opens the close form with that part filled in')}><small>Close part</small>
      {PARTS.map(f=>{const lots=part(f);return <button key={f} type="button" disabled={closeDisabled||lots<min||lots>=order.lotSize} aria-label={`Close ${f*100}% (${formatLots(lots)} lots) of trade ${order.id}`} onClick={()=>onReduce(lots)}>{f*100}%</button>;})}
    </span>}
    <span className="xt-dock-end">
      <button type="button" className="xt-btn" onClick={onFit} title="Fit the trade and its levels on the chart"><ScanLine/>Fit</button>
      <button type="button" className="xt-btn" disabled={disabled} onClick={()=>onEdit()} title={pending?'Change the price, stop loss or take profit':'Change stop loss and take profit'}><Pencil/>Edit</button>
      <button type="button" className={`xt-btn xt-btn-sell ${quickClose?'is-instant':''}`} disabled={closeDisabled} onClick={onClose} title={shut?shut:quickClose?pending?'Cancels at once (one-click close is on)':'Closes at market at once (one-click close is on)':pending?'Cancel this order':'Close this trade'} aria-label={`${pending?'Cancel':'Close'} trade ${order.id}`}>{progress?(progress==='Status unconfirmed'?<Clock3/>:<LoaderCircle className="spin"/>):<X/>}{progress||(pending?'Cancel':'Close')}</button>
    </span>
  </div>;
}
