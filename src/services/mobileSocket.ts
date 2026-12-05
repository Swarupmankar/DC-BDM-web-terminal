import { eventNotification } from '@/lib/tradeNotifications';
import { eventSound } from '@/lib/executionSounds';
import { playTradeSoundOnce } from '@/lib/tradeSound';
import { useTradeManagement } from '@/store/useTradeManagement';
// Trading-engine notifications: wss://<engine>/ws/mobile?token=<trading token>
// (MOBILE-TRADING-INTEGRATION.md §8). Under A-book this is the only place an order's fill or the
// venue's rejection is reported. Nothing is replayed, so every (re)connect re-fetches orders.
import { useSessionServices } from "@/store/useSessionServices";
import { store } from "@/store";
import { refreshTradingState, tradingApi } from "@/store/api/tradingApi";
import { normalizeOrderlist } from "@/lib/contracts";
import { tradingToken } from "@/store/useAccountStore";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { useOrderFlow } from '@/store/useOrderFlow';
import { create } from "zustand";
import { liveSocketBase } from "@/lib/liveSocketBase";

export type MobileNotificationEvent =
  | 'ORDER_FILLED'
  | 'ORDER_REJECTED'
  | 'ORDER_CANCELLED'
  | 'STOP_LOSS_HIT'
  | 'TAKE_PROFIT_HIT'
  | 'MARGIN_CALL'
  | 'POSITION_LIQUIDATED'
  | 'STOP_OUT';

export interface MobileNotificationPayload {
  type: 'notification';
  tradingAccountId: number;
  event: MobileNotificationEvent;
  severity: 'INFORMATIONAL' | 'ACTION_REQUIRED' | 'CRITICAL';
  title: string;
  description: string;
  data: Record<string, any>;
  ts: string;
}



const refetchAccount = () => {
  store.dispatch(refreshTradingState());
  store.dispatch(tradingApi.util.invalidateTags(["OrderHistory"]));
};

function show(p: MobileNotificationPayload) {
  const notice=eventNotification(p);
  useWorkspaceStore.getState().notify(notice.text,notice.kind,notice.options);
  if(useWorkspaceStore.getState().tradeSounds){
    const cue=eventSound(p,useTradeManagement.getState().results[String(p.data?.orderId)]);
    if(cue)void playTradeSoundOnce(cue.key,cue.kind);
  }
}

class MobileSocketService {
  constructor(private url: () => string | undefined, private onPayload: (payload: any) => void, private onDown?: () => void) {}
  private ws: WebSocket | null = null;
  private token = "";
  private attempt = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private authRejected = false;

  /** Connects for the active account's token. Call again after an account switch. */
  public start() {
    this.stop();
    this.token = tradingToken() ?? "";
    this.authRejected = false;
    this.open();
  }

  public stop() {
    this.onDown?.();
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.token = "";
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onclose = ws.onmessage = ws.onerror = null;
      ws.close(1000);
    }
  }

  /** Before placing an order: a fill raised while disconnected is lost, so reconnect now. */
  public ensureConnected() {
    if (!this.token || this.authRejected) return;
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) return;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.open();
  }

  private open() {
    const url = this.url();
    if (!this.token || !url || typeof WebSocket === "undefined") return;
    const ws = new WebSocket(`${url}?token=${encodeURIComponent(this.token)}`);
    this.ws = ws;
    ws.onmessage = (event) => {
      if (this.ws !== ws) return;
      let payload: any;
      try {
        payload = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (payload?.type === "connected") this.attempt = 0;
      // The token was refused; the server closes next. Retrying the same token cannot help.
      if (payload?.type === "auth_error") this.authRejected = true;
      else this.onPayload(payload);
    };
    ws.onclose = (event) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.onDown?.();
      if (this.authRejected || !this.token) return;
      // 1001 is a deliberate server shutdown (a deploy): a short, quiet backoff.
      const delay = event.code === 1001 ? 1500 : Math.min(1000 * 2 ** this.attempt++, 15000) * (0.5 + Math.random() / 2);
      this.retry = setTimeout(() => {
        this.retry = null;
        this.open();
      }, delay);
    };
  }
}

const wsUrl = (base: string | undefined, path: string) => (base ? `${base.replace(/^http/i, "ws")}${path}` : undefined);

// Trading-engine notifications: fills, rejections, stops.
export const mobileSocketService = new MobileSocketService(
  () => wsUrl(useSessionServices.getState().binding?.engineBase, "/ws/mobile"),
  (payload) => {
    if (payload?.type === "connected") refetchAccount();
    else if (payload?.type === "notification") {
      if(payload.data && typeof payload.data==='object' && Number.isFinite(payload.tradingAccountId)) useOrderFlow.getState().receive(payload);
      show(payload as MobileNotificationPayload);
      refetchAccount();
    }
  },
);

const BACKEND_URL = liveSocketBase(process.env.NEXT_PUBLIC_BACKEND_URL);

// True while the live-positions socket is delivering pushes; the HTTP poll then slows to a fallback (NB-06).
// shortcut: a socket that stays open but stops pushing keeps this true; the 30 s poll still refreshes.
export const useLivePositions = create<{ live: boolean }>(() => ({ live: false }));

// Live P&L, equity and margin: the backend pushes GET /v1/users/order/live-positions, marked to
// market, straight into the cache every panel already reads. An entry exists only while subscribed.
export const livePositionsSocketService = new MobileSocketService(
  () => wsUrl(BACKEND_URL, "/ws/live-positions"),
  (payload) => {
    if (payload?.type !== "live_positions" || !payload.data) return;
    store.dispatch(tradingApi.util.updateQueryData("getOpenOrders", undefined, () => normalizeOrderlist(payload.data)));
    if (!useLivePositions.getState().live) useLivePositions.setState({ live: true });
  },
  () => { if (useLivePositions.getState().live) useLivePositions.setState({ live: false }); },
);
