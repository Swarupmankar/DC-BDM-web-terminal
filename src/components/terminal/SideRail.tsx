"use client";
import { ChartCandlestick, ListChecks, History, Bell, Wallet, CircleHelp, Settings } from 'lucide-react';
import { useUIStore } from '@/store/useUIStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { openActivityView } from '@/lib/tradingWorkflow';
import { useAccountPanel } from './AccountPanel';
import { useOpenTradeCount } from '@/hooks/useOpenTradeCount';

// One labelled place for each thing: trading, your trades, history, alerts and the account.
export function SideRail() {
  const maximized = useWorkspaceStore(s => s.activityMaximized);
  const tab = useUIStore(s => s.bottomTab);
  const count = useOpenTradeCount();
  const current = !maximized ? 'trade' : tab === 'history' ? 'history' : tab === 'alerts' ? 'alerts' : 'trades';
  const go = (key: 'trade' | 'trades' | 'history' | 'alerts') => {
    const w = useWorkspaceStore.getState();
    if (key === 'trade') { w.setActivityMaximized(false); w.setPanel('chart'); return; }
    openActivityView(key === 'history' ? 'history' : key === 'alerts' ? 'alerts' : 'positions');
  };
  const items = [
    ['trade', 'Trade', ChartCandlestick], ['trades', 'Trades', ListChecks], ['history', 'History', History], ['alerts', 'Alerts', Bell],
  ] as const;
  return <nav className="side-rail" aria-label="Terminal">
    {items.map(([key, label, Icon]) => <button key={key} type="button" aria-current={current === key ? 'page' : undefined} onClick={() => go(key)}>
      <Icon aria-hidden="true" /><span>{label}</span>{key === 'trades' && count > 0 && <b className="side-rail-count" aria-label={`${count} open`}>{count}</b>}
    </button>)}
    <button type="button" onClick={() => useAccountPanel.getState().setOpen(true)}><Wallet aria-hidden="true" /><span>Account</span></button>
    <span className="side-rail-gap" />
    <button type="button" className="is-quiet" onClick={() => useWorkspaceStore.getState().setHelpOpen(true)}><CircleHelp aria-hidden="true" /><span>Help</span></button>
    <button type="button" className="is-quiet" onClick={() => useWorkspaceStore.getState().setSettingsOpen(true)}><Settings aria-hidden="true" /><span>Settings</span></button>
  </nav>;
}
