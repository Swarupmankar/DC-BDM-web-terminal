"use client";
import { useSessionServices } from "@/store/useSessionServices";
import { OrderReceiptTracker } from "@/components/terminal/OrderReceipt";
import { InstrumentPicker } from "@/components/terminal/InstrumentPicker";
import { useEffect } from "react";
import { Header } from "@/components/Header/Header";
import { MarketsPanel, MarketDetails } from "@/components/xt/MarketsPanel";
import { AccountCard, StatusBar, TradesSummary } from "@/components/xt/AccountCard";
import { ActivityDivider } from "@/components/terminal/ActivityDivider";
import { TradingChart } from "@/components/Chart/TradingChart";
import { PositionsTable } from "@/components/PositionsTable/PositionsTable";
import { TradingTicket } from "@/components/terminal/TradeManagementTicket";
import { DepositModal } from "@/components/DepositModal/DepositModal";
import { WorkspaceTools } from "@/components/terminal/WorkspaceTools";
import { PanelBoundary } from "@/components/terminal/PanelBoundary";
import { TradingStatusBanner } from "@/components/terminal/TradingStatusBanner";
import {
  initPriceSocket,
  stopPriceSocket,
  subscribeSymbol,
  unsubscribeSymbol,
} from "@/services/priceSocket";
import { livePositionsSocketService, mobileSocketService } from "@/services/mobileSocket";
import { useUIStore } from "@/store/useUIStore";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { usePracticeStore } from "@/store/usePracticeStore";
import { PracticeSession } from "@/components/terminal/PracticeSession";
import { useAccountStore } from '@/store/useAccountStore';
import { useAccountMetrics } from "@/hooks/useAccountMetrics";
import { useTradingStatusPolling } from "@/hooks/useExecutionPolicy";
import { useInactivityLock } from "@/hooks/useInactivityLock";
import { startTerminalSession } from "@/lib/portalHandoff";
import { SessionGate } from "@/components/terminal/SessionGate";
import { PhoneNav, PhoneTradeBar } from "@/components/terminal/PhoneNav";
import { AccountPanel } from "@/components/terminal/AccountPanel";

function AccountHeader() {
  const m = useAccountMetrics();
  return <Header balance={m.balance} equity={m.equity} freeMargin={m.freeMargin} loading={m.loading} error={m.error} onRefresh={m.refetch} />;
}
// The page subscribes only to layout state; ticks and account figures re-render the components that show them.
export default function TerminalPage() {
  const generation = useAccountStore(s => s.generation);
  const practice = usePracticeStore(s => s.mode === "practice");
  const access = useUIStore(s => s.access);
  const symbol = useUIStore(s => s.activeSymbol);
  const panel = useWorkspaceStore(s => s.panel);
  const activityExpanded = useWorkspaceStore(s => s.activityExpanded);
  const activityOnly = useWorkspaceStore(s => s.activityMaximized);
  const density = useWorkspaceStore(s => s.density);
  // The size factor is read from <html>, so dialogs opened outside the page root match it.
  useEffect(() => { document.documentElement.dataset.density = density; }, [density]);
  const focus = useWorkspaceStore(s => s.focusChart);
  const alerts = useWorkspaceStore(s => s.alerts);
  const tradesHeight = useWorkspaceStore(s => s.activityHeight);
  useEffect(() => {
    // A portal Trade link or saved session; otherwise show the account-entry screen.
    void startTerminalSession();
  }, []);
  useEffect(() => {
    if (practice || access !== "granted") return;
    // Order fills and venue rejections arrive here; it is opened before any order can be placed.
    let cancelled = false;
    const connect = async () => {
      if (await useSessionServices.getState().load() && !cancelled) {
        mobileSocketService.start();
        livePositionsSocketService.start();
        initPriceSocket();
      }
    };
    void connect();
    const retry = window.setInterval(() => {
      const service = useSessionServices.getState();
      if (!service.binding && !service.loading) void connect();
    }, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(retry);
      useSessionServices.getState().clear();
      mobileSocketService.stop();
      livePositionsSocketService.stop();
      stopPriceSocket();
    };
  }, [practice, generation, access]);
  useTradingStatusPolling(true);
  useInactivityLock();
  const alertSymbols = Array.from(
    new Set(alerts.filter((a) => !practice && !a.triggeredAt && a.mode !== "practice").map((a) => a.symbol)),
  )
    .sort()
    .join(",");
  useEffect(() => {
    const symbols = alertSymbols.split(",").filter(Boolean);
    symbols.forEach(subscribeSymbol);
    return () => symbols.forEach(unsubscribeSymbol);
  }, [alertSymbols]);
  const resetKey = `${practice}:${generation}:${symbol}`;
  if (access !== "granted") return <SessionGate />;
  return (
    <div data-density={density} className={`xt ${focus ? 'is-focus' : ''}`} data-view={activityOnly ? 'activity' : 'trade'} data-panel={panel} data-trades={activityExpanded ? 'open' : 'closed'} style={{ ['--trades-h' as string]: `${tradesHeight}px` }}>
      <AccountHeader />
      <div className="xt-banner"><TradingStatusBanner /></div>
      <OrderReceiptTracker/>
      <main key={`${practice}:${generation}`} className="xt-main" aria-label="Trading workspace">
        <section id="workspace-watchlist" className="xt-panel xt-markets" aria-label="Markets">
          <PanelBoundary name="markets" className="xt-fill" resetKey={resetKey}><MarketsPanel /></PanelBoundary>
          <MarketDetails />
        </section>
        <section id="workspace-chart" className="xt-panel xt-chart" aria-label="Price chart">
          <PanelBoundary name="chart" className="xt-fill" resetKey={resetKey}><TradingChart /></PanelBoundary>
          <PhoneTradeBar />
        </section>
        <ActivityDivider />
        {/* Keep the ticket mounted: drafts, confirmations and reconciliation stay alive. */}
        <section id="workspace-ticket" className="xt-side" aria-label="Order ticket">
          <div className="xt-panel xt-order"><PanelBoundary name="order ticket" className="xt-fill" resetKey={resetKey}><TradingTicket /></PanelBoundary></div>
          <div className="xt-panel xt-account-panel"><AccountCard /></div>
        </section>
        <section id="workspace-activity" className="xt-panel xt-trades" aria-label="Positions and history">
          <PanelBoundary name="activity panel" className="xt-fill" resetKey={resetKey}><PositionsTable docked /></PanelBoundary>
          <TradesSummary />
        </section>
      </main>
      <StatusBar />
      <PhoneNav />
      <PracticeSession />
      <WorkspaceTools />
      <InstrumentPicker />
      <DepositModal />
      <AccountPanel />
    </div>
  );
}
