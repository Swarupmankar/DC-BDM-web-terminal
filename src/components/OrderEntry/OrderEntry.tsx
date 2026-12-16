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
import { useAccountMetrics } from "@/hooks/useAccountMetrics";
import { useOrderFlow } from '@/store/useOrderFlow';
import { receiptCopy } from '@/lib/orderReceipt';
import { plainName } from '@/lib/watchlistView';
import { watchlistCategory } from '@/lib/watchlistView';
import { formatLots } from '@/lib/volume';
const usd = (n: number | undefined, signed = false) =>
  n === undefined ? "—" : `${signed ? (n > 0 ? "+" : n < 0 ? "−" : "") : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// Hints under stop loss / take profit: big amounts (often half-typed prices) shorten to 26.7K so they fit their column.
const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const hintUsd = (n: number | undefined) => n !== undefined && Math.abs(n) >= 10000 ? `${n > 0 ? "+" : "−"}$${COMPACT.format(Math.abs(n))}` : usd(n, true);
const tone = (n: number | undefined) => n === undefined ? "" : n < 0 ? "negative" : n > 0 ? "positive" : "";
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
    [riskOpen, setRiskOpen] = useState(false),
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
  const protectedLoss = u.enableTPSL && Number(u.stopLoss) > 0 && risk.atStop !== undefined ? Math.abs(risk.atStop) : undefined;
  const protectedGain = u.enableTPSL && Number(u.takeProfit) > 0 && risk.atTarget !== undefined ? Math.abs(risk.atTarget) : undefined;
  const pendingIssue = u.orderMode==='PENDING' && entry ? check(draft) : null;
  const sideIssues = {BUY:check(ticketRequest(u,'BUY')),SELL:check(ticketRequest(u,'SELL'))};
  const confirmed = !!receipt && receipt.request.symbol === symbol && (receipt.status === 'open' || receipt.status === 'pending');
  const resultVisible = showResult && !!receipt && ['rejected','unconfirmed'].includes(receipt.status);
  const receiptUncertain = receipt?.status === 'rejected' || receipt?.status === 'unconfirmed';
  const blockedReason = verifying || !canExecute ? null
    : !policy.canPlaceSymbol(symbol) ? `Trading in ${symbol} is paused.`
    : !quoteReady ? "Waiting for a fresh quote…" : null;
  const equity = useAccountMetrics().equity;
  const pctOf = (value?: number) => value !== undefined && equity ? `${(Math.abs(value) / equity * 100).toFixed(1)}%` : '';
  // Only a real stop (a loss) and a real target (a gain) make a ratio; a level on the wrong side shows none.
  const ratio = protectedLoss && protectedGain && (risk.atStop ?? 0) < 0 && (risk.atTarget ?? 0) > 0 ? protectedGain / protectedLoss : undefined;
  const setLevel = (level: 'sl' | 'tp', value: string) => {
    if (level === 'sl') u.setStopLoss(value); else u.setTakeProfit(value);
    const other = level === 'sl' ? u.takeProfit : u.stopLoss;
    u.setEnableTPSL(!!value.trim() || !!other.trim());
  };
  const LOT_CHIPS = [0.01, 0.1, 0.5, 1];
  const placeLabel = u.orderMode === 'MARKET'
    ? `${side === 'BUY' ? 'Buy' : 'Sell'} ${formatLots(lots)} ${symbol} at market`
    : `${side === 'BUY' ? 'Buy' : 'Sell'} ${pendingType.toLowerCase()} ${formatLots(lots)} ${symbol} at ${entryPrice > 0 ? formatPrice(entryPrice, symbol) : 'your price'}`;
  return (
    <aside className="xt-ticket">
      <div className="xt-ticket-head">
        <h2>{resultVisible ? "Order status" : review ? "Review large order" : "New order"}</h2>
        <span className="xt-ticket-sub" title={`${name}${practice ? ' · practice' : activeAccount ? ` · ${accountKindLabel(activeAccount.kind)} ${activeAccount.username}` : ''}`}>{symbol}</span>
        {!docked && <button className="icon-button" aria-label="Close order ticket" disabled={submitting || inFlight} onClick={()=>{setReview(null);w.closeOrderTicket();u.setPickingEntry(false);}}><X/></button>}
      </div>
      {resultVisible ? <OrderResult onBack={()=>{setShowResult(false);setError('');}}/> : !review && <>
      <fieldset className="xt-ticket-body" disabled={locked}>
        <div className="xt-seg xt-seg-fill" role="group" aria-label="Order type">
          {(['MARKET', 'LIMIT', 'STOP'] as const).map(k => <button key={k} type="button" aria-pressed={kind === k} title={k === 'MARKET' ? 'Trade now at the current price' : k === 'LIMIT' ? 'Wait for a better price: buy lower or sell higher' : 'Wait for a breakout: buy higher or sell lower'} onClick={() => chooseKind(k)}>{k === 'MARKET' ? 'Market' : k === 'LIMIT' ? 'Limit' : 'Stop'}</button>)}
        </div>
        {receipt && receipt.request.symbol === symbol && !resultVisible && <div className={`ticket-confirmed-inline ${confirmed?'':receiptUncertain?'is-uncertain':'is-working'}`} role="status"><strong>{confirmed?<CheckCircle2/>:receiptUncertain?<CircleAlert/>:<RefreshCw className="spin"/>}{receiptCopy(receipt).title}{receipt.id?` · #${receipt.id}`:''}</strong><span>{receipt.request.orderType} {receipt.request.lotSize} {receipt.request.symbol}{receipt.fillPrice!=null?` · ${formatPrice(receipt.fillPrice,receipt.request.symbol)}`:''}</span>{!confirmed&&<small>{receiptCopy(receipt).message}</small>}</div>}
        {error && <p ref={errorRef} tabIndex={-1} className="form-error ticket-error" role="alert">{error}</p>}
        <section className="xt-field" aria-labelledby="step-way">
          <h3 id="step-way" className="sr-only">Buy or sell</h3>
          <div className="xt-sides" role="group" aria-label="Side">
            {(['SELL', 'BUY'] as const).map(s => <button key={s} type="button" className={`ticket-side ${s.toLowerCase()}`} aria-pressed={side === s} aria-label={`${s === 'BUY' ? 'Buy' : 'Sell'} at ${formatPrice(s === 'BUY' ? quote?.ask : quote?.bid, symbol)}`} onClick={() => chooseSide(s)}>
              <span>{s === 'BUY' ? 'Buy' : 'Sell'}</span><strong>{formatPrice(s === 'BUY' ? quote?.ask : quote?.bid, symbol)}</strong>
            </button>)}
            {spread !== undefined && <span className="xt-spread-chip" title="Spread in points: the gap between the sell and buy price">{spread}</span>}
          </div>
        </section>
        {u.orderMode === "PENDING" && (
          <section className="xt-field xt-pending" aria-labelledby="step-price">
            <h3 id="step-price" className="xt-label"><label htmlFor="pending-entry">{side === 'BUY' ? 'Buy' : 'Sell'} {pendingType.toLowerCase()} at</label><button type="button" className="xt-link" onClick={()=>{u.setPickingEntry(true);w.setFocus(false);}}><Crosshair/>Pick on chart</button></h3>
            <span className="xt-input-action">
              <input
                id="pending-entry"
                type="number"
                inputMode="decimal"
                step="any"
                value={entry}
                aria-invalid={!!pendingIssue}
                aria-describedby="pending-entry-rule"
                onChange={(e) => choosePrice(e.target.value)}
                placeholder="Price"
              />
              <button type="button" title="Suggest a price just beyond the current one" aria-label="Suggest valid pending entry" disabled={!reference} onClick={() => {const price=pendingPriceSuggestion(side,pendingType,quote,instrument(symbol).digits??5);if(price!=null)setEntry(String(price));}}><RefreshCw /></button>
            </span>
            <p className="xt-hint" id="pending-entry-rule">
              {entryPrice > 0 ? `Opens if the price ${triggerWord} to ${formatPrice(entryPrice, symbol)}. ` : ''}<span className="muted">{entryRule.sideName} {pendingType.toLowerCase()}: the price must be {entryRule.direction} the {entryRule.quoteName.toLowerCase()} ({formatPrice(reference,symbol)}).</span>
            </p>
            {pendingIssue && <p className="form-error" role="status">{pendingIssue}</p>}
          </section>
        )}
        <section className="xt-field" aria-labelledby="step-size">
          <h3 id="step-size" className="xt-label"><label htmlFor="lot-volume">Lots</label><small>{units ? `${units.toLocaleString('en-US', { maximumFractionDigits: 4 })} ${unitLabel}` : ''}{risk.margin !== undefined ? `${units ? ', ' : ''}margin ${usd(risk.margin)}` : ''}</small></h3>
          <div className="xt-stepper">
            <button type="button" aria-label="Decrease volume" onClick={() => setVolume(String(stepVolume(Number(volume), limits, -1)))}><Minus /></button>
            <span className="xt-stepper-value">
              <input id="lot-volume" type="number" inputMode="decimal" min={min} step={step} max={limits.max} value={volume} aria-describedby="volume-help" onChange={(e) => lotTyping(e.target.value) && setVolume(e.target.value)} />
            </span>
            <button type="button" aria-label="Increase volume" onClick={() => setVolume(String(stepVolume(Number(volume), limits, 1)))}><Plus /></button>
          </div>
          <div className="xt-chips" role="group" aria-label="Quick lot sizes">
            {LOT_CHIPS.filter(v => v >= limits.min && v <= limits.max).map(v => <button key={v} type="button" aria-pressed={Math.abs(Number(volume) - v) < 1e-9} onClick={() => setVolume(String(v))}>{formatLots(v)}</button>)}
            <button type="button" aria-pressed={riskOpen} aria-controls="risk-size" title="Work out lots from the amount you would risk" onClick={() => setRiskOpen(!riskOpen)}>Risk</button>
          </div>
          {riskOpen && <div className="risk-size" id="risk-size">
            <label htmlFor="risk-amount">Risk</label>
            <span className="input-with-prefix"><span>$</span><input id="risk-amount" type="number" inputMode="decimal" min="0" step="any" placeholder="Amount" value={riskAmount} onChange={(e) => setRiskAmount(e.target.value)} /></span>
            <button type="button" className="xt-btn" disabled={!riskAmount} onClick={sizeByRisk}>Set lots</button>
          </div>}
          <p className="sr-only" id="volume-help">{formatLots(limits.min)} to {formatLots(limits.max)} lots</p>
        </section>
        <section className="xt-field xt-protect" aria-labelledby="step-protect">
          <h3 id="step-protect" className="sr-only">Stop loss and take profit</h3>
          <div className="xt-protect-grid">
            <label className="xt-protect-field">
              <span>Stop loss</span>
              <span className="xt-price-input"><input type="number" inputMode="decimal" step="any" value={u.stopLoss} onChange={(e) => setLevel('sl', e.target.value)} placeholder="Not set" aria-label="Stop loss" /><small>price</small></span>
              <small className={`risk-hint ${u.stopLoss ? tone(risk.atStop) : ""}`}>{u.stopLoss ? <><span>{hintUsd(risk.atStop)}</span> <em>{pctOf(risk.atStop)}</em></> : "Optional"}</small>
            </label>
            <label className="xt-protect-field">
              <span>Take profit</span>
              <span className="xt-price-input"><input type="number" inputMode="decimal" step="any" value={u.takeProfit} onChange={(e) => setLevel('tp', e.target.value)} placeholder="Not set" aria-label="Take profit" /><small>price</small></span>
              <small className={`risk-hint ${u.takeProfit ? tone(risk.atTarget) : ""}`}>{u.takeProfit ? <><span>{hintUsd(risk.atTarget)}</span> <em>{pctOf(risk.atTarget)}</em></> : "Optional"}</small>
            </label>
          </div>
          {ratio !== undefined && Number.isFinite(ratio) && <div className="xt-rr" aria-label={`Risk to reward 1 to ${ratio.toFixed(1)}`}>
            <span className="xt-rr-bar" aria-hidden="true"><i className="is-loss" style={{ flexGrow: 1 }} /><i className="is-gain" style={{ flexGrow: ratio }} /></span>
            <span className="xt-rr-text"><span>Risk to reward <b>1 : {ratio.toFixed(1)}</b></span><span>Shown on chart</span></span>
          </div>}
        </section>
      </fieldset>
      <div className="xt-ticket-foot">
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
        <button className={`xt-place ${side.toLowerCase()}`} onClick={()=>act(side)} disabled={locked || !executable || !specReady || (u.orderMode==='MARKET' ? !!sideIssues[side] : !!check(draft))} aria-label={`${needsReview(Number(volume))?'Review ':''}${placeLabel}`} aria-describedby="ticket-side-hint">
          {needsReview(Number(volume))?'Review: ':''}{placeLabel}
        </button>
        <div className="xt-foot-status">
        <small id="ticket-side-hint" className="ticket-side-hint">{!(quoteReady && specReady) ? 'Waiting for live prices' : u.orderMode==='MARKET' ? sideIssues[side] ?? '' : ''}</small>
        <p className="xt-submit-hint" aria-live="polite">{needsReview(Number(volume)) ? 'Large order: you will review it before it is sent.' : u.orderMode==='MARKET' ? (entryAt !== undefined && lots > 0 ? `${sideWord === 'buy' ? 'Buys' : 'Sells'} at about ${formatPrice(entryAt, symbol)}` : 'Fills at the next price') : entryPrice > 0 ? `Opens if the price ${triggerWord} to ${formatPrice(entryPrice, symbol)}` : 'Waits for your price'}</p>
        {blockedReason && canExecute && <p className="helper ticket-blocked" role="status">{blockedReason}</p>}
        </div>
        {!practice && !u.isAuthenticated && (
          <a className="text-button connect-inline" href={PORTAL_SIGN_IN}>
            Open an account from your client portal
            <ArrowRight />
          </a>
        )}
        {practice && <p className="xt-submit-note">Practice account. Simulated prices, no real money.</p>}
      </div>
      </>}
      {!resultVisible && review && <OrderReview inline request={review} reference={review.orderType==='BUY'?quote?.ask:quote?.bid} contract={contract} practice={practice} account={u.tradingAccountNo || 'Not connected'} busy={locked} available={executable} error={error} notice={policy.reason || (!fresh ? 'Waiting for a fresh market quote.' : undefined)} onConfirm={()=>void place(review)} onClose={()=>{setReview(null);setError('');requestAnimationFrame(()=>document.getElementById('lot-volume')?.focus());}} />}

    </aside>
  );
}
