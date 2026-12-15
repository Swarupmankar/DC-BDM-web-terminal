"use client";
import { useGetOpenOrdersQuery } from "@/store/api/tradingApi";
import { usePracticeStore } from "@/store/usePracticeStore";
import { useUIStore } from "@/store/useUIStore";
import { ownOrders } from "@/lib/positionPnl";
import { activityBuckets } from "@/lib/tradeExperience";
import { useTradingAccountId } from "./useTradingAccountId";

// Open trades for the side menu badge. Reads the shared order cache; polling is owned elsewhere.
export function useOpenTradeCount(): number {
  const practice = usePracticeStore((s) => s.mode === "practice");
  const paper = usePracticeStore((s) => s.account.orders.filter((o) => o.status === "OPEN").length);
  const authenticated = useUIStore((s) => s.isAuthenticated);
  const accountId = useTradingAccountId();
  const orders = useGetOpenOrdersQuery(undefined, { skip: practice || !authenticated });
  if (practice) return paper;
  const list = orders.currentData;
  return activityBuckets(ownOrders(list?.openOrders ?? [], accountId), ownOrders(list?.pendingOrders ?? [], accountId)).positions.length;
}
