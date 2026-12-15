"use client";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/terminal/Dialog";
import { usePracticeStore } from "@/store/usePracticeStore";
import { useUIStore } from "@/store/useUIStore";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { useAccountStore } from '@/store/useAccountStore';

// Practice one-click is a saved preference. Connected one-click needs an explicit
// acknowledgement and is cleared on every account switch (see resetOrderDraft).
// 'orders': chart Buy/Sell. 'close': Close/Cancel on a trade. 'both': the chart's One-click switch, which turns
// both on or off together behind a single acknowledgement.
type Kind = 'orders' | 'close' | 'both';
const COPY: Record<Kind, { title: string; body: string; enable: string }> = {
  orders: { title: 'Enable one-tap trading', body: 'The chart’s Buy and Sell buttons will immediately send a market order at the displayed lot size, without SL/TP. Use the ticket for protected or pending orders. Large volumes still open the ticket for review.', enable: 'Enable one-tap trading' },
  close: { title: 'Enable one-tap close', body: 'Close and Cancel will immediately send a full-position close or pending-order cancellation. Use Reduce for a partial close. Bulk actions still ask for confirmation.', enable: 'Enable one-tap close' },
  both: { title: 'Turn on one-click trading', body: 'Buy and Sell on the chart send a market order straight away at the lots shown, without stop loss or take profit. Close and Cancel on a trade act straight away, without the confirm step. Large sizes still open the order form, and closing several trades at once still asks first.', enable: 'Turn on one-click trading' },
};
export function useOneClick(kind: Kind = 'orders') {
  const practice = usePracticeStore((s) => s.mode === "practice");
  const practiceOn = useWorkspaceStore((s) => kind === 'close' ? s.oneClickClosePractice : s.oneClickPractice);
  const connectedOn = useUIStore((s) => kind === 'close' ? s.oneClickClose : s.oneClickTrading);
  const generation = useAccountStore(s => s.generation);
  const [asking, setAsking] = useState(false);
  useEffect(() => setAsking(false), [generation, practice]);
  const on = practice ? practiceOn : connectedOn;
  const orders = kind !== 'close', close = kind !== 'orders';
  function apply(next: boolean) {
    if (practice) {
      const w = useWorkspaceStore.getState();
      if (orders) w.setOneClickPractice(next);
      if (close) w.setOneClickClosePractice(next);
    } else {
      const u = useUIStore.getState();
      if (orders) u.setOneClickTrading(next);
      if (close) u.setOneClickClose(next);
    }
  }
  function set(next: boolean) {
    if (practice || !next) apply(next);
    else setAsking(true);
  }
  const copy = COPY[kind];
  const dialog = asking ? (
    <Dialog title={copy.title} onClose={() => setAsking(false)}>
      <p className="muted">{copy.body}</p>
      <p className="notice-note">Applies to this account. Turns off when you switch or reconnect an account.</p>
      <button className="button button-primary full-width" onClick={() => { if (generation === useAccountStore.getState().generation) apply(true); setAsking(false); }}>{copy.enable}</button>
      <button className="text-button full-width" onClick={() => setAsking(false)}>Keep confirmation</button>
    </Dialog>
  ) : null;
  return { on, set, dialog, practice };
}
