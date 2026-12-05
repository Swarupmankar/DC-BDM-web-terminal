import type { PriceTick } from "../types/trading";
// A quote older than this cannot be traded on; the ticket and chart wait for a fresh one.
export const QUOTE_EXECUTABLE_MS = 5000;
// A quote older than this is shown as stale everywhere it is displayed.
export const QUOTE_STALE_MS = 15000;
// Orders are blocked while the feed itself delivers prices this late.
export const MAX_FEED_LAG_MS = 2000;
export function quoteAge(tick: PriceTick | undefined, now = Date.now()) {
    const at = Number(tick?.timestamp);
    return tick && Number.isFinite(at) ? Math.max(0, now - at) : Infinity;
}
export const isQuoteStale = (tick: PriceTick | undefined, now = Date.now()) => quoteAge(tick, now) > QUOTE_STALE_MS;
// The feed re-sends a symbol's last book with the time the gateway received it. When that time is
// this old the venue has stopped quoting it (weekend, holiday, session break), and a close sent now
// would only wait at the engine as a pending request, so closing is not offered.
// shortcut: inferred from the feed's own clock, not a trading calendar; use the venue's session
// times instead once the backend or the feed publishes them.
export const MARKET_CLOSED_AFTER_MS = 3 * 60_000;
export function isMarketClosed(tick: PriceTick | undefined, now: number) {
    const at = tick?.sourceTs;
    return at !== undefined && Number.isFinite(at) && now - at > MARKET_CLOSED_AFTER_MS;
}
export const marketClosedMessage = (symbol: string) => `The ${symbol} market is closed. You can close this position when it reopens.`;
/**
 * Why a connected position cannot be closed now, or undefined when it can. Covers both ways the feed
 * may report a closed market: the last book with its old time, or no price at all (NO_PRICE) while
 * the feed itself is connected. A feed outage (not connected) does not block: the engine may still close.
 */
export function closeBlockedReason(symbol: string, tick: PriceTick | undefined, feedConnected: boolean, now: number): string | undefined {
    if (isMarketClosed(tick, now)) return marketClosedMessage(symbol);
    if (!tick && feedConnected) return `No live price for ${symbol}. You can close this position when prices return.`;
    return undefined;
}
export function isQuoteExecutable(tick: PriceTick | undefined, now = Date.now()) {
    return !!tick && quoteAge(tick, now) <= QUOTE_EXECUTABLE_MS && !((tick.lagMs ?? 0) > MAX_FEED_LAG_MS);
}
