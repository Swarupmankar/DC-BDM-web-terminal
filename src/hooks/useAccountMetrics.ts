"use client";
import { useEffect } from "react";
import { useGetAccountDetailsQuery, useGetOpenOrdersQuery } from "@/store/api/tradingApi";
import { usePracticeStore } from "@/store/usePracticeStore";
import { useUIStore } from "@/store/useUIStore";
import { useAccountStore } from "@/store/useAccountStore";
import { practiceMetrics } from "@/lib/practice";
import { ownOrders } from "@/lib/positionPnl";
import { useTradingAccountId } from './useTradingAccountId';
import { subscribeSymbol, unsubscribeSymbol } from "@/services/priceSocket";
import { useLivePositions } from "@/services/mobileSocket";

const value = (v: unknown) =>
  v === undefined || v === null || v === "" ? undefined : Number.isFinite(Number(v)) ? Number(v) : undefined;

export type AccountMetrics = {
  balance?: number;
  equity?: number;
  margin?: number;
  freeMargin?: number;
  marginLevel?: number;
  loading: boolean;
  error: boolean;
  refetch: () => void;
};

// Account figures for the header and footer only, so per-tick practice updates re-render those
// two components instead of the whole terminal. Polling pauses while the tab is hidden.
export function useAccountMetrics({ syncAccount = false } = {}): AccountMetrics {
  const practice = usePracticeStore((s) => s.mode === "practice");
  const paper = usePracticeStore((s) => s.account);
  const quotes = usePracticeStore((s) => s.quotes);
  const authenticated = useUIStore((s) => s.isAuthenticated);
  const activeId = useAccountStore((s) => s.activeId);
  const skip = practice || !authenticated;
  const account = useGetAccountDetailsQuery(undefined, {
    skip,
    pollingInterval: 15000,
    skipPollingIfUnfocused: true,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  // While the live-positions socket pushes, the poll is only a fallback, so an older poll answer
  // cannot keep overwriting newer pushed figures (NB-06).
  const live = useLivePositions((s) => s.live);
  const orders = useGetOpenOrdersQuery(undefined, {
    skip,
    pollingInterval: live ? 30000 : 5000,
    skipPollingIfUnfocused: true,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  const data = account.currentData?.account ?? account.currentData;
  const accountId = useTradingAccountId();
  useEffect(() => {
    if (syncAccount && !practice && data && activeId && authenticated) useAccountStore.getState().update(activeId, data);
  }, [syncAccount, data, practice, activeId, authenticated]);
  // Open and pending symbols stay subscribed so their Current prices and close tickets stay live
  // even when no watchlist row or chart shows them. Owned by the footer instance.
  const list = orders.currentData;
  const feedSymbols = syncAccount && !skip
    ? [...new Set(ownOrders([...(list?.openOrders ?? []), ...(list?.pendingOrders ?? [])], accountId).map((o) => o.symbol))].sort().join(",")
    : "";
  useEffect(() => {
    const symbols = feedSymbols.split(",").filter(Boolean);
    symbols.forEach(subscribeSymbol);
    return () => symbols.forEach(unsubscribeSymbol);
  }, [feedSymbols]);
  if (practice) {
    const m = practiceMetrics(paper, quotes);
    return { ...m, loading: false, error: false, refetch: () => {} };
  }
  // Every figure is the backend's (GET /v1/users/order/live-positions, /ws/live-positions):
  // positions marked to market there, never valued in the browser.
  return {
    balance: value(list?.totalBalance),
    equity: value(list?.equity),
    margin: value(list?.margin),
    freeMargin: value(list?.freeMargin),
    marginLevel: value(list?.marginLevel),
    loading: account.isLoading || orders.isLoading,
    error: account.isError || orders.isError,
    refetch: () => { void account.refetch(); void orders.refetch(); },
  };
}
