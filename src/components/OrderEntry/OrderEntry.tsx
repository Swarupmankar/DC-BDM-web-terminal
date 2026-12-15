"use client";
import { useMarketDisplay } from '@/hooks/useMarketDisplay';
import { useEffect, useRef, useState } from "react";
import { PORTAL_SIGN_IN } from "@/lib/portalHandoff";
import {
  ArrowRight,
  X,
  ShieldCheck,
  Plus,
  Minus,
  LockKeyhole,
  Crosshair,
  RefreshCw,
  CircleAlert,
  CheckCircle2,
} from "lucide-react";
import { useUIStore } from "@/store/useUIStore";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { usePriceStore } from "@/store/usePriceStore";
import { useGetAllStocksQuery } from "@/store/api/tradingApi";

import { validateTrade, TradeRequest } from "@/lib/contracts";
import { isQuoteExecutable } from "@/lib/freshness";
import { validateVolume, stepVolume, needsReview, lotTyping } from "@/lib/volume";
import { useExecutableQuote } from "@/hooks/useExecutableQuote";
import { orderRisk, lotsForRisk } from "@/lib/risk";
import { OrderReview } from "@/components/terminal/OrderReview";
import { OrderResult } from "@/components/terminal/OrderResult";
import { ticketRequest, pendingEntryRule, pendingPriceSuggestion } from '@/lib/orderTicket';
import { PRACTICE_CONTRACTS } from '@/lib/practice';
import { useAccountStore } from '@/store/useAccountStore';
import { accountKindLabel } from '@/lib/accountSessions';
import { useOrderSubmit } from "./useOrderSubmit";
import { useOrderFlow } from '@/store/useOrderFlow';
import { receiptCopy } from '@/lib/orderReceipt';
import { plainName } from '@/lib/watchlistView';
import { watchlistCategory } from '@/lib/watchlistView';
import { formatLots } from '@/lib/volume';
const usd = (n: number | undefined, signed = false) =>
  n === undefined ? "—" : `${signed ? (n > 0 ? "+" : n < 0 ? "−" : "") : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export function OrderEntry({ docked = false }: { docked?: boolean }) {
  const { formatPrice, instrument } = useMarketDisplay();
  const activeAccount = useAccountStore(s => s.accounts.find(a => a.id === s.activeId));
  const u = useUIStore(),
    w = useWorkspaceStore();
  const symbol = u.activeSymbol;
  const connection = usePriceStore((s) => s.connection);
  const volume=u.volumeInput,setVolume=u.setVolumeInput;
  const entry=u.pendingEntry, setEntry=u.setPendingEntry;
  const [error, setError] = useState(""),
    [review, setReview] = useState<TradeRequest | null>(null),
    [showResult, setShowResult] = useState(false),
    [riskAmount, setRiskAmount] = useState(""),
    [now, setNow] = useState(0);
  const { submit, check: checkSubmit, submitting, canExecute, practice, policy, verifying, spec, specReady } = useOrderSubmit();
  const errorRef = useRef<HTMLParagraphElement>(null);
  const generation = useAccountStore(s=>s.generation);
  const receipt = useOrderFlow(s=>s.receipt);
  const inFlight=useOrderFlow(s=>s.inFlight);
  const ticketOpen=useWorkspaceStore(s=>s.ticketOpen);
  useEffect(()=>{
    if(!ticketOpen)return;
    const frame=requestAnimationFrame(()=>{
      const input=document.getElementById('lot-volume');
      if(input?.getClientRects().length)input.focus();
    });
    return ()=>cancelAnimationFrame(frame);
  },[ticketOpen,u.orderDraftVersion]);
  const stocks = useGetAllStocksQuery(undefined, { skip: practice || !u.isAuthenticated });
  const metadata = practice ? undefined : stocks.data?.find((i) => i.symbol === symbol);
  // The same quote the submit path validates against: the live bid and ask.
  const quote = useExecutableQuote(symbol);
  const limits = spec(symbol);
  const min = limits.min, step = limits.step;
  const contract = practice ? PRACTICE_CONTRACTS[symbol] : metadata?.contractSize ?? instrument(symbol).contractSize;
  const quoteReady = isQuoteExecutable(quote, now) && (practice || connection === "connected");
  const fresh = quoteReady;
  const executable = policy.canPlaceSymbol(symbol) && quoteReady;
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    setNow(Date.now());
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    setError("");
    setReview(null);
  }, [symbol, practice, ticketOpen, u.selectedOrderSide, u.orderDraftVersion, u.pendingEntry, u.orderMode, u.pendingOrderType, u.stopLoss, u.takeProfit, u.enableTPSL]);
  useEffect(()=>{setShowResult(false);setReview(null);setError('');},[symbol,practice,generation,u.orderDraftVersion]);
  useEffect(()=>{if(error)errorRef.current?.focus();},[error]);
  const side = u.selectedOrderSide;
  const reference = side === "BUY" ? quote?.ask : quote?.bid;
  const entryPrice = Number(entry);
  const pendingType = u.pendingOrderType;
  const entryRule = pendingEntryRule(side,pendingType);
  const draft = ticketRequest(u,side);
  const risk = orderRisk(draft, reference, contract, practice ? 100 : undefined);
  function check(payload: TradeRequest) {
    if (canExecute && !specReady) return "Loading instrument details…";
    if (u.orderMode === "PENDING" && !(entryPrice > 0)) return "Set an entry price for the pending order.";
    return validateVolume(payload.lotSize, limits) ?? validateTrade(payload, quote);
  }
  async function place(payload: TradeRequest) {
    const submittedGeneration = useAccountStore.getState().generation;
    const issue = checkSubmit(payload);
    if(issue){setError(issue);return;}
    setReview(null);
    setShowResult(true);
    const result = await submit(payload);
    if(submittedGeneration !== useAccountStore.getState().generation)return;
    if (result.ok) {
      setError("");
      if (result.id) w.selectTrade(result.id);
      w.setActivityExpanded(true);
      u.setPickingEntry(false);
    } else if (result.unknown) {
      setError("");
    } else if (result.error) {
      setError(result.error);
      if(!useOrderFlow.getState().receipt)setShowResult(false);
    }
  }
  function act(orderSide: 'BUY'|'SELL') {
    setError("");
    const payload = ticketRequest(u,orderSide), issue = check(payload) ?? checkSubmit(payload);
    if (issue) {
      setError(issue);
      return;
    }
    u.setVolumeLots(payload.lotSize);
    // The configured ticket is the final action, as in the app. Retain the large-volume guard.
    if(needsReview(payload.lotSize))setReview(payload);
    else void place(payload);
  }
  function sizeByRisk() {
    const stop = Number(u.stopLoss), amount = Number(riskAmount);
    const at = u.orderMode === "PENDING" ? entryPrice : reference;
    const lots = contract && at && stop ? lotsForRisk(symbol, side, amount, contract, at, stop, step) : undefined;
    if (!lots) {
      setError(!(stop > 0) ? "Set a stop loss first, then size by risk." : "That risk is too small for the minimum volume at this stop.");
      return;
    }
    setError("");
    setVolume(String(Math.min(lots, limits.max)));
  }
  const kind: 'MARKET'|'LIMIT'|'STOP' = u.orderMode === 'MARKET' ? 'MARKET' : pendingType;
  const digits = instrument(symbol).digits ?? 5;
  const spread = quote?.ask != null && quote?.bid != null && quote.ask >= quote.bid ? Math.round((quote.ask - quote.bid) * 10 ** digits) : undefined;
  function chooseSide(next: 'BUY'|'SELL') {
    setError('');
    u.setSelectedOrderSide(next);
    // Keep "at a price" meaning the same price: a buy below the market is a limit, above it a stop (and the reverse to sell).
    const price = Number(entry);
    if (u.orderMode === 'PENDING' && price > 0 && quote?.ask != null && quote?.bid != null) {
      const type = next === 'BUY' ? (price < quote.ask ? 'LIMIT' : 'STOP') : (price > quote.bid ? 'LIMIT' : 'STOP');
      if (type !== pendingType) u.setExecutionType(type);
    }
  }
  function chooseKind(next: 'MARKET'|'LIMIT'|'STOP') {
    setError('');
    if (next === 'MARKET') { u.setExecutionType('MARKET'); return; }
    u.setExecutionType(next);
    if (!entry) { const suggested = pendingPriceSuggestion(side, next, quote, digits); if (suggested != null) setEntry(String(suggested)); }
  }
  // "At a price": the trader types the price; whether that is a limit or a stop follows from where it sits.
  function choosePrice(value: string) {
    setEntry(value);
    const price = Number(value);
    if (!(price > 0) || quote?.ask == null || quote?.bid == null) return;
    const next = side === 'BUY' ? (price < quote.ask ? 'LIMIT' : 'STOP') : (price > quote.bid ? 'LIMIT' : 'STOP');
    if (next !== pendingType) u.setExecutionType(next);
  }
  const name = plainName(symbol, instrument(symbol).name);
  const lots = Number(volume) || 0;
  const category = watchlistCategory({ ...instrument(symbol), symbol });
  const base = symbol.replace(/[^A-Z]/gi, '').slice(0, 3).toUpperCase();
  const unitLabel = category === 'Metals' ? 'oz' : category === 'Crypto' || category === 'Forex' ? base : 'units';
  const units = contract && lots ? contract * lots : undefined;
  const sideWord = side === 'BUY' ? 'buy' : 'sell';
  const entryAt = u.orderMode === 'PENDING' ? (entryPrice > 0 ? entryPrice : undefined) : reference;
  const triggerWord = (side === 'BUY') === (pendingType === 'LIMIT') ? 'drops' : 'rises';
  const locked = submitting || inFlight || !!verifying;
  const pendingIssue = u.orderMode==='PENDING' && entry ? check(draft) : null;
  const sideIssues = {BUY:check(ticketRequest(u,'BUY')),SELL:check(ticketRequest(u,'SELL'))};
  const confirmed = !!receipt && receipt.request.symbol === symbol && (receipt.status === 'open' || receipt.status === 'pending');
  const resultVisible = showResult && !!receipt && ['rejected','unconfirmed'].includes(receipt.status);
  const receiptUncertain = receipt?.status === 'rejected' || receipt?.status === 'unconfirmed';
  const blockedReason = verifying || !canExecute ? null
    : !policy.canPlaceSymbol(symbol) ? `Trading in ${symbol} is paused.`
    : !quoteReady ? "Waiting for a fresh quote…" : null;
  return (
    <aside className="order-panel panel">
      <div className="panel-heading guided-ticket-heading">
        <div>
          <h2>{resultVisible ? "Order status" : review ? "Review large order" : <>Trade {name}<span className="ticket-heading-symbol">{symbol}</span></>}</h2>
          <span className="ticket-mode">{practice ? "Practice · virtual funds" : activeAccount ? `${accountKindLabel(activeAccount.kind)} · ${activeAccount.username}` : "No account connected"}</span>
        </div>
        {!resultVisible && !review && <div className="segmented ticket-kind" role="group" aria-label="Order type">
          <button type="button" aria-pressed={kind === 'MARKET'} onClick={() => chooseKind('MARKET')}>Now</button>
          <button type="button" aria-pressed={kind !== 'MARKET'} title="Wait until the price reaches a level you choose" onClick={() => { if (kind === 'MARKET') chooseKind('LIMIT'); }}>At a price</button>
        </div>}
        {!docked && <button className="icon-button" aria-label="Close order ticket" disabled={submitting || inFlight} onClick={()=>{setReview(null);w.closeOrderTicket();u.setPickingEntry(false);}}><X/></button>}
      </div>
      {resultVisible ? <OrderResult onBack={()=>{setShowResult(false);setError('');}}/> : !review && <>
      <fieldset className="order-scroll ticket-fields guided-steps" disabled={locked}>
        {receipt && receipt.request.symbol === symbol && !resultVisible && <div className={`ticket-confirmed-inline ${confirmed?'':receiptUncertain?'is-uncertain':'is-working'}`} role="status"><strong>{confirmed?<CheckCircle2/>:receiptUncertain?<CircleAlert/>:<RefreshCw className="spin"/>}{receiptCopy(receipt).title}{receipt.id?` · #${receipt.id}`:''}</strong><span>{receipt.request.orderType} {receipt.request.lotSize} {receipt.request.symbol}{receipt.fillPrice!=null?` · ${formatPrice(receipt.fillPrice,receipt.request.symbol)}`:''}</span>{!confirmed&&<small>{receiptCopy(receipt).message}</small>}</div>}
        {error && <p ref={errorRef} tabIndex={-1} className="form-error ticket-error" role="alert">{error}</p>}
        <section className="guided-step" aria-labelledby="step-way">
          <h3 id="step-way"><span className="step-number">1</span>Which way?</h3>
          <div className="ticket-sides" role="group" aria-label="Side">
            {(['SELL', 'BUY'] as const).map(s => <button key={s} type="button" className={`ticket-side ${s.toLowerCase()}`} aria-pressed={side === s} aria-label={`${s === 'BUY' ? 'Buy' : 'Sell'} at ${formatPrice(s === 'BUY' ? quote?.ask : quote?.bid, symbol)}`} onClick={() => chooseSide(s)}>
              <span>{s === 'BUY' ? 'Buy' : 'Sell'}</span><strong>{formatPrice(s === 'BUY' ? quote?.ask : quote?.bid, symbol)}</strong><small>{s === 'BUY' ? 'If you think it rises' : 'If you think it falls'}</small>
            </button>)}
          </div>
          {!!spread && <p className="ticket-spread-note" title="The difference between the buy and sell price, in points">Difference between prices: {spread} points</p>}
        </section>
        {u.orderMode === "PENDING" && (
          <section className="guided-step pending-fields" aria-labelledby="step-price">
            <h3 id="step-price"><span className="step-number">·</span>At what price?</h3>
            <label className="sr-only" htmlFor="pending-entry">{side === 'BUY' ? 'Buy' : 'Sell'} when the price reaches</label>
            <span className="input-with-action">
              <input
                id="pending-entry"
                type="number"
                inputMode="decimal"
                step="any"
                value={entry}
                aria-invalid={!!pendingIssue}
                aria-describedby="pending-entry-rule"
                onChange={(e) => choosePrice(e.target.value)}
                placeholder={`${side === 'BUY' ? 'Buy' : 'Sell'} when the price reaches…`}
              />
              <button type="button" title="Suggest a price just beyond the current one" aria-label="Suggest valid pending entry" disabled={!reference} onClick={() => {const price=pendingPriceSuggestion(side,pendingType,quote,instrument(symbol).digits??5);if(price!=null)setEntry(String(price));}}><Crosshair /></button>
            </span>
            <button className="text-button ticket-chart-pick" onClick={()=>{u.setPickingEntry(true);w.setFocus(false);}}><Crosshair/>Pick the price on the chart</button>
            <p className="pending-type" id="pending-entry-rule">
              {entryPrice > 0 ? `Opens if the price ${triggerWord} to ${formatPrice(entryPrice, symbol)}. ` : ''}<span className="muted">{entryRule.sideName} {pendingType.toLowerCase()}: the price must be {entryRule.direction} the {entryRule.quoteName.toLowerCase()} ({formatPrice(reference,symbol)}).</span>
            </p>
            {pendingIssue && <p className="form-error" role="status">{pendingIssue}</p>}
          </section>
        )}
        <section className="guided-step" aria-labelledby="step-size">
          <h3 id="step-size"><span className="step-number">2</span><label htmlFor="lot-volume">How much?</label><small>{units ? `≈ ${units.toLocaleString('en-US', { maximumFractionDigits: 4 })} ${unitLabel}` : ''}</small></h3>
          <div className="volume-control">
            <button type="button" aria-label="Decrease volume" onClick={() => setVolume(String(stepVolume(Number(volume), limits, -1)))}><Minus /></button>
            <span className="volume-value">
              <input id="lot-volume" type="number" inputMode="decimal" min={min} step={step} max={limits.max} value={volume} aria-describedby="volume-help" onChange={(e) => lotTyping(e.target.value) && setVolume(e.target.value)} />
              <span aria-hidden="true">lots</span>
            </span>
            <button type="button" aria-label="Increase volume" onClick={() => setVolume(String(stepVolume(Number(volume), limits, 1)))}><Plus /></button>
          </div>
          <p className="volume-limits" id="volume-help">{risk.margin !== undefined ? `About ${usd(risk.margin)} set aside · ` : ''}{formatLots(limits.min)} to {formatLots(limits.max)} lots</p>
        </section>
        <section className="guided-step ticket-risk" aria-labelledby="step-protect">
          <h3 id="step-protect"><span className="step-number">3</span>Protect it<small>optional</small>
            <label className="switch">
              <input aria-label="Enable stop loss and take profit" type="checkbox" checked={u.enableTPSL} onChange={(e) => u.setEnableTPSL(e.target.checked)} />
              <span />
            </label>
          </h3>
          {u.enableTPSL ? (
            <div className="protect-rows">
              <label className="protect-row">
                <span className="protect-icon"><ShieldCheck /></span>
                <span className="protect-text"><strong>Limit my loss</strong><small>Stop loss</small></span>
                <span className="protect-input">
                  <input type="number" inputMode="decimal" step="any" value={u.stopLoss} onChange={(e) => u.setStopLoss(e.target.value)} placeholder="Price" aria-label="Stop loss" />
                  <small className={`risk-hint ${risk.atStop !== undefined ? "negative" : ""}`}>{u.stopLoss ? usd(risk.atStop, true) : "Not set"}</small>
                </span>
              </label>
              <label className="protect-row">
                <span className="protect-icon"><Crosshair /></span>
                <span className="protect-text"><strong>Take my profit</strong><small>Take profit</small></span>
                <span className="protect-input">
                  <input type="number" inputMode="decimal" step="any" value={u.takeProfit} onChange={(e) => u.setTakeProfit(e.target.value)} placeholder="Price" aria-label="Take profit" />
                  <small className={`risk-hint ${risk.atTarget !== undefined ? "positive" : ""}`}>{u.takeProfit ? usd(risk.atTarget, true) : "Not set"}</small>
                </span>
              </label>
              <details className="ticket-extra"><summary>Size it from what you'd risk</summary><div className="risk-size">
                <label htmlFor="risk-amount">I'd risk</label>
                <span className="input-with-prefix"><span>$</span><input id="risk-amount" type="number" inputMode="decimal" min="0" step="any" placeholder="Amount" value={riskAmount} onChange={(e) => setRiskAmount(e.target.value)} /></span>
                <button type="button" className="button button-outline" disabled={!riskAmount} onClick={sizeByRisk}>Set size</button>
              </div></details>
            </div>
          ) : (
            <p className="helper risk-helper">Turn on to close the trade for you at a loss limit or a profit target.</p>
          )}
        </section>
        {lots > 0 && entryAt !== undefined && <p className="guided-summary-text" aria-live="polite">
          You <strong>{sideWord} {formatLots(lots)} lots of {name}</strong> {u.orderMode === 'PENDING' ? <>when the price reaches <strong>{formatPrice(entryAt, symbol)}</strong></> : <>at about <strong>{formatPrice(entryAt, symbol)}</strong></>}.
          {u.enableTPSL && Number(u.stopLoss) > 0 && risk.atStop !== undefined && <> If it reaches {formatPrice(Number(u.stopLoss), symbol)} you lose about <strong className="negative">{usd(Math.abs(risk.atStop))}</strong>.</>}
          {u.enableTPSL && Number(u.takeProfit) > 0 && risk.atTarget !== undefined && <> At {formatPrice(Number(u.takeProfit), symbol)} you gain about <strong className="positive">{usd(Math.abs(risk.atTarget))}</strong>.</>}
          {!(u.enableTPSL && (Number(u.stopLoss) > 0 || Number(u.takeProfit) > 0)) && <span className="muted"> There's no loss limit, so you decide when to close it.</span>}
        </p>}
      </fieldset>
      <div className="order-bottom">
        {!practice && u.isAuthenticated && policy.reason && (
          <div className="execution-notice">
            <LockKeyhole />
            <span>
              <strong>{policy.mode === "close-only" ? "Close-only mode" : "New orders unavailable"}</strong>
              <small>{policy.mode === "close-only" ? "You can close or reduce positions. New orders are paused." : policy.reason}</small>
            </span>
          </div>
        )}
        {verifying && (
          <div className="execution-notice is-verifying" role="status">
            <RefreshCw className="spin" />
            <span>
              <strong>Confirming {verifying.request.orderType.toLowerCase()} {verifying.request.lotSize} {verifying.request.symbol}</strong>
              <small>The response was lost. We're checking your account — don't place it again.</small>
            </span>
          </div>
        )}
        {u.orderMode==='MARKET' ? <div className="ticket-market-actions">
          <button className={`button place-order ${side.toLowerCase()}`} onClick={()=>act(side)} disabled={locked || !executable || !specReady || !!sideIssues[side]} aria-label={`${needsReview(Number(volume))?'Review ':''}${side==='BUY'?'Buy':'Sell'} ${Number(volume)||0} lots ${symbol}`} aria-describedby="ticket-side-hint">
            {needsReview(Number(volume))?'Review: ':''}{side==='BUY'?'Buy':'Sell'} {name} now
          </button>
          <small id="ticket-side-hint" className="ticket-side-hint">{quoteReady && specReady ? sideIssues[side] ?? '' : 'Waiting for live prices'}</small>
        </div> : <button className={`button full-width place-order ${side.toLowerCase()}`} onClick={()=>act(side)} disabled={locked || !executable || !specReady || !!check(draft)} aria-label={`${needsReview(Number(volume))?'Review':'Place'} ${side.toLowerCase()} ${pendingType.toLowerCase()} ${Number(volume)||0} lots ${symbol}`}>
          {needsReview(Number(volume))?'Review: ':''}{side==='BUY'?'Buy':'Sell'} {name} at {entryPrice > 0 ? formatPrice(entryPrice, symbol) : 'your price'}<ArrowRight/>
        </button>}
        <p className="ticket-submit-hint">{needsReview(Number(volume))?'Large size: you will check the details before it is sent.':u.orderMode==='MARKET'?'Fills at the next price. You can close it any time.':'Waits for your price. You can cancel it any time.'}</p>
        {blockedReason && canExecute && <p className="helper ticket-blocked" role="status">{blockedReason}</p>}
        {!practice && !u.isAuthenticated && (
          <a className="text-button connect-inline" href={PORTAL_SIGN_IN}>
            Open an account from your client portal
            <ArrowRight />
          </a>
        )}
        {practice && <p className="ticket-disclaimer">Simulated prices · no real money or market execution</p>}
      </div>
      </>}
      {!resultVisible && review && <OrderReview inline request={review} reference={review.orderType==='BUY'?quote?.ask:quote?.bid} contract={contract} practice={practice} account={u.tradingAccountNo || 'Not connected'} busy={locked} available={executable} error={error} notice={policy.reason || (!fresh ? 'Waiting for a fresh market quote.' : undefined)} onConfirm={()=>void place(review)} onClose={()=>{setReview(null);setError('');requestAnimationFrame(()=>document.getElementById('lot-volume')?.focus());}} />}

    </aside>
  );
}
