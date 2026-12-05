"use client";
import { useEffect } from "react";
import { useAccountStore } from "@/store/useAccountStore";
import { useUIStore } from "@/store/useUIStore";
import { clearTradingWorkspace } from "@/lib/accountSwitching";
import { usePracticeStore } from "@/store/usePracticeStore";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { signalSessions } from "@/lib/webSessionEnd";

export const INACTIVITY_LOCK_MS = 15 * 60 * 1000;
const ACTIVITY = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

// Ends real-money sessions after 15 minutes without input, also while practice is on screen (WT-04). Balances and positions disappear
// with the session, one-click consent is revoked, and continuing needs the client portal. A client on Practice stays on Practice.
export function useInactivityLock() {
  const activeId = useAccountStore((s) => s.activeId);
  const guarded = useAccountStore((s) => s.accounts.some((a) => a.kind !== "demo" && !a.expired));
  useEffect(() => {
    if (!guarded) return;
    let last = Date.now();
    const touch = () => { last = Date.now(); };
    const check = () => {
      if (Date.now() - last < INACTIVITY_LOCK_MS) return;
      const accounts = useAccountStore.getState();
      if (!accounts.accounts.some((a) => a.kind !== "demo" && !a.expired)) return;
      const onPractice = usePracticeStore.getState().mode === "practice";
      // On Practice the connected sockets are already off; clearing the workspace would only reset the practice ticket.
      if (!onPractice) clearTradingWorkspace();
      // Every real account locks, so none can be resumed from the session-ended screen.
      const locked = accounts.accounts.filter((a) => a.kind !== "demo" && !a.expired).map((a) => a.id);
      // Their tokens stop working on the backend too, not only in this tab.
      signalSessions("logout", locked);
      locked.forEach((id) => accounts.expire(id));
      if (accounts.activeId) accounts.expire(accounts.activeId);
      useUIStore.setState({ isAuthenticated: false, tradingAccountNo: "", oneClickTrading: false, oneClickClose: false });
      const message = "Locked after 15 minutes of inactivity. Open your account again from the client portal to continue.";
      // The lock protects real money only: a client on Practice stays there (NB-04).
      if (onPractice) useWorkspaceStore.getState().notify(`Your Real account was locked after 15 minutes of inactivity. You are still on Practice. Open the Real account again from the client portal to trade it.`, "info", { sticky: true });
      else useUIStore.getState().endSession(message);
    };
    ACTIVITY.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = setInterval(check, 15000);
    // Timers are throttled in background tabs, so also check the moment the tab comes back.
    document.addEventListener("visibilitychange", check);
    return () => {
      ACTIVITY.forEach((e) => window.removeEventListener(e, touch));
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [guarded, activeId]);
}
