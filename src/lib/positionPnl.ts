import type { Order, PriceTick, SymbolItem } from "@/types/trading";

// Live P&L of open positions is the backend's (GET /v1/users/order/live-positions). runningPnl is
// only for what-if figures the backend cannot know: P&L at a stop-loss / take-profit level being
// dragged or typed, converted from the quote currency to USD (EURJPY: yen → USD).

type Prices = Record<string, Pick<PriceTick, "bid" | "ask"> | undefined>;

const num = (v: unknown) => (v === undefined || v === null || v === "" ? NaN : Number(v));
const mid = (t: Prices[string]) => (t && t.bid > 0 && t.ask > 0 ? (t.bid + t.ask) / 2 : NaN);

export function ownOrders<T extends { tradingAccountId?: number; accountId?: number }>(orders: T[], accountId?: number): T[] {
  return orders.filter(o => {
    const owner = o.tradingAccountId ?? o.accountId;
    return owner == null || accountId == null || Number(owner) === accountId;
  });
}
export function withInstrument(order: Order, metadata?: SymbolItem): Order {
  return { ...order, currencyBase: metadata?.baseCurrency ?? order.currencyBase ?? order.currency_base,
    currencyQuote: metadata?.quoteCurrency ?? order.currencyQuote ?? order.currency_quote };
}

/** Base and quote currency: the order's own fields, else the 6-letter convention (EURJPY, XAUUSD). */
export function pairOf(o: Order) {
  const s = String(o.symbol ?? "").toUpperCase();
  const base = String(o.currencyBase ?? o.currency_base ?? "").toUpperCase() || (s.length === 6 ? s.slice(0, 3) : s.endsWith("USD") ? s.slice(0, -3) : "");
  const quote = String(o.currencyQuote ?? o.currency_quote ?? "").toUpperCase() || (s.length === 6 ? s.slice(3) : s.endsWith("USD") ? "USD" : "");
  return { base, quote };
}

/** Feed symbols needed to convert these positions to USD. Both directions: the feed lists only one. */
export function conversionSymbols(orders: Order[] = []) {
  const out = new Set<string>();
  for (const o of orders) {
    const { base, quote } = pairOf(o);
    if (quote && quote !== "USD" && base !== "USD") out.add(`${quote}USD`).add(`USD${quote}`);
  }
  return [...out].sort();
}

/** What-if USD P&L of one position at these prices; NaN while its price or USD rate is unknown. */
export function runningPnl(o: Order, prices: Prices) {
  const buy = String(o.orderType).toUpperCase().includes("BUY");
  const units = num(o.contractSize) * num(o.lotSize);
  const entry = num(o.orderDetails?.entryPrice ?? o.entryPrice ?? o.openPrice ?? o.orderDetails?.price);
  // A position closes at the opposite side: a buy at the bid, a sell at the ask.
  const price = buy ? prices[o.symbol]?.bid : prices[o.symbol]?.ask;
  if (!(units > 0) || !(entry > 0) || !price || !(price > 0)) return NaN;
  const { base, quote } = pairOf(o);
  if (!quote) return NaN;
  const direct = mid(prices[`${quote}USD`]);
  const rate = quote === "USD" ? 1 : base === "USD" ? 1 / price : direct > 0 ? direct : 1 / mid(prices[`USD${quote}`]);
  return (buy ? price - entry : entry - price) * units * rate;
}

