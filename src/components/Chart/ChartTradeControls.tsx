"use client";
import {Crosshair, X, ShieldCheck, Zap, LoaderCircle, ChevronDown} from 'lucide-react';
import {useMarketDisplay} from '@/hooks/useMarketDisplay';
import {useExecutableQuote} from '@/hooks/useExecutableQuote';
import {useExecutionPolicy} from '@/hooks/useExecutionPolicy';
import {useUIStore} from '@/store/useUIStore';
import {composeOrder,composePendingOrder} from '@/lib/tradingWorkflow';
import {pendingPriceSuggestion} from '@/lib/orderTicket';
import {ToolbarMenu} from '@/components/terminal/ToolbarMenu';
import {useOneClick} from '@/components/OrderEntry/useOneClick';
import {useOrderSubmit} from '@/components/OrderEntry/useOrderSubmit';
import {useOrderFlow} from '@/store/useOrderFlow';
import {useWorkspaceStore} from '@/store/useWorkspaceStore';
import {quickMarketRequest} from '@/lib/tradeExperience';
import {needsReview,lotTyping} from '@/lib/volume';

// Quick market orders share the ticket's validated submission path.
export function ChartTradeControls({symbol,picking,onPickToggle,onClearPick}: {
  symbol:string;picking:boolean;onPickToggle:()=>void;
  onClearPick:()=>void;
}) {
  const {formatPrice,instrument}=useMarketDisplay();
  const quote=useExecutableQuote(symbol);
  const policy=useExecutionPolicy();
  const oneTap=useOneClick('both'),oneTapClose=useOneClick('close');
  const {submit,check,spec,specReady}=useOrderSubmit();
  const volume=useUIStore(s=>s.volumeInput);
  const inFlight=useOrderFlow(s=>s.inFlight),verifying=useOrderFlow(s=>s.verifying);
  const receipt=useOrderFlow(s=>s.receipt);
  const limits=spec(symbol);
  const locked=inFlight||!!verifying;
  const quickIssue=oneTap.on?check(quickMarketRequest(symbol,'BUY',volume)):null;
  const pending=useUIStore(s=>s.orderMode==='PENDING');
  function market() {useUIStore.getState().setOrderMode('MARKET');onClearPick();}
  async function deal(side:'BUY'|'SELL') {
    if(!oneTap.on){composeOrder(symbol,side);return;}
    const request=quickMarketRequest(symbol,side,useUIStore.getState().volumeInput);
    if(needsReview(request.lotSize)){composeOrder(symbol,side);useWorkspaceStore.getState().notify('Large volume: review the order in the ticket.','info');return;}
    const result=await submit(request);
    if(!result.ok&&result.error)useWorkspaceStore.getState().notify(result.error,result.unknown?'warning':'error');
    if(result.ok&&result.id)useWorkspaceStore.getState().selectTrade(result.id);
  }
  const spread=quote&&Number.isFinite(quote.ask-quote.bid)?quote.ask-quote.bid:undefined;
  // One-click panel on the chart: Sell | lots | Buy. Off: the buttons open the order form. On: they send a market order at once.
  return <>
    <div className="xt-oneclick" data-one-tap={oneTap.on} role="group" aria-label="Order controls">
      <div className="xt-oc-deal">
        {(['SELL','BUY'] as const).map(side=>{
          const issue=oneTap.on?check(quickMarketRequest(symbol,side,volume)):null;
          const sending=inFlight&&receipt?.status==='sending'&&receipt.request.orderType===side&&receipt.request.symbol===symbol;
          const button=<button type="button" className={`xt-oc-side ${side.toLowerCase()}`} key={side} disabled={!policy.canPlace||locked||(oneTap.on&&(!specReady||!!issue))} title={issue??(oneTap.on?`${side==='BUY'?'Buy':'Sell'} now at market, no stop loss or take profit`:`Open the order form to ${side==='BUY'?'buy':'sell'}`)} onClick={()=>void deal(side)} aria-label={`${oneTap.on?'Place':'Create'} ${symbol} ${side.toLowerCase()}${oneTap.on?` market ${volume} lots`:''} order`}>
            <span>{sending?<><LoaderCircle className="spin"/>Sending</>:side==='BUY'?'Buy':'Sell'}</span><strong>{formatPrice(side==='BUY'?quote?.ask:quote?.bid,symbol)}</strong>
          </button>;
          return side==='SELL'?[button,<label key="lots" className="xt-oc-lots" title="Lots for one-click orders (also used by the order form)"><input aria-label={oneTap.on?'One-tap lot size':'Chart lot size'} type="number" inputMode="decimal" min={limits.min} max={limits.max} step={limits.step} value={volume} disabled={locked} onChange={e=>lotTyping(e.target.value)&&useUIStore.getState().setVolumeInput(e.target.value)}/><small title={spread!==undefined?`Spread ${formatPrice(spread,symbol)}`:undefined}>lots</small></label>]:button;
        })}
      </div>
      <div className="xt-oc-bar">
        <button type="button" className="xt-oc-toggle" aria-pressed={oneTap.on} onClick={()=>oneTap.set(!oneTap.on)} title={oneTap.on?'Turn off one-click trading (buy, sell and close)':'Buy, sell and close in one click, without the confirm step'}><Zap/><span>One-click</span><b>{oneTap.on?'On':'Off'}</b></button>
        <ToolbarMenu label="More order types" icon={<ChevronDown />} className="xt-oc-menu">
          <button aria-pressed={oneTapClose.on} onClick={()=>oneTapClose.set(!oneTapClose.on)}><Zap/>One-click close {oneTapClose.on?'On':'Off'}</button>
          <button aria-pressed={!pending} onClick={()=>{market();composeOrder(symbol,useUIStore.getState().selectedOrderSide);}}>Market order</button>
          {(['LIMIT','STOP'] as const).flatMap(type=>(['BUY','SELL'] as const).map(side=><button key={`${side}-${type}`} onClick={()=>composePendingOrder(symbol,side,type,pendingPriceSuggestion(side,type,quote,instrument(symbol).digits??5))} disabled={!policy.canPlace}>{side==='BUY'?'Buy':'Sell'} {type.toLowerCase()}</button>))}
          <button disabled={!policy.canPlace} onClick={()=>{const draft=useUIStore.getState();draft.prepareOrder(symbol,draft.selectedOrderSide);draft.setExecutionType(draft.pendingOrderType);onPickToggle();}}><Crosshair />Pick entry on chart</button>
        </ToolbarMenu>
      </div>
      {oneTap.on&&quickIssue&&<p className="xt-oc-issue" role="status">{quickIssue}</p>}
      {!policy.canPlace && <p className="xt-oc-issue"><ShieldCheck/>{policy.mode==='close-only'?'Close-only account':'View-only account'}</p>}
    </div>
    {oneTap.dialog}{oneTapClose.dialog}
  </>;
}
