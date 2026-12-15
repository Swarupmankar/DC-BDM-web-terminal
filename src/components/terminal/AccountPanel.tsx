"use client";
import { create } from 'zustand';
import { ArrowUpRight, Plus } from 'lucide-react';
import { Dialog } from './Dialog';
import { AccountHealthChip } from './AccountHealthChip';
import { useAccountMetrics } from '@/hooks/useAccountMetrics';
import { useAccountStore } from '@/store/useAccountStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { useUIStore } from '@/store/useUIStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { CLIENT_PORTAL } from '@/lib/market';
import { accountKindLabel } from '@/lib/accountSessions';

export const useAccountPanel = create<{ open: boolean; setOpen: (open: boolean) => void }>(set => ({ open: false, setOpen: open => set({ open }) }));

const money = (n?: number) => n === undefined || !Number.isFinite(n) ? '—' : `${n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Everything about the account in one place: figures in plain words, funding through the client portal.
export function AccountPanel() {
  const open = useAccountPanel(s => s.open);
  const m = useAccountMetrics();
  const practice = usePracticeStore(s => s.mode === 'practice');
  const account = useAccountStore(s => s.accounts.find(a => a.id === s.activeId));
  const authenticated = useUIStore(s => s.isAuthenticated);
  if (!open) return null;
  const close = () => useAccountPanel.getState().setOpen(false);
  const pnl = m.equity !== undefined && m.balance !== undefined ? m.equity - m.balance : undefined;
  const rows: [string, string, string][] = [
    ['Balance', 'Without open trades', money(m.balance)],
    ['Worth now', 'Balance plus open trades (equity)', money(m.equity)],
    ['Open trades', 'Profit or loss right now', pnl === undefined ? '—' : `${pnl > 0 ? '+' : ''}${money(pnl)}`],
    ['In use', 'Set aside for open trades (margin)', money(m.margin)],
    ['Free to trade', 'Available for new trades (free margin)', money(m.freeMargin)],
    ['Margin level', 'Worth now divided by in use', m.margin && m.marginLevel !== undefined && Number.isFinite(m.marginLevel) ? `${Math.round(m.marginLevel).toLocaleString('en-US')}%` : '—'],
  ];
  return <Dialog title="Account" onClose={close} className="account-panel-dialog">
    <div className="account-panel-head">
      <span><strong>{practice ? 'Practice account' : account ? `${accountKindLabel(account.kind)} · ${account.username}` : 'No account connected'}</strong><small>{practice ? 'Virtual funds · simulated prices' : account?.currency ?? ''}</small></span>
      <AccountHealthChip detail />
    </div>
    <dl className="account-panel-figures">{rows.map(([label, hint, value]) => <div key={label}><dt>{label}<small>{hint}</small></dt><dd>{value}</dd></div>)}</dl>
    {!practice && authenticated && <div className="account-panel-actions">
      <button className="button button-primary" onClick={() => { close(); useUIStore.getState().setDepositModalOpen(true); }}><Plus />Add funds</button>
      <a className="button button-outline" href={`${CLIENT_PORTAL}/withdraw`} target="_blank" rel="noreferrer">Withdraw<ArrowUpRight /></a>
    </div>}
    <div className="account-panel-links">
      <a className="text-button" href={CLIENT_PORTAL} target="_blank" rel="noreferrer">Open the client portal<ArrowUpRight /></a>
      <span>
        <button className="text-button" onClick={() => { close(); useWorkspaceStore.getState().setSettingsOpen(true); }}>Settings</button>
        <button className="text-button" onClick={() => { close(); useWorkspaceStore.getState().setHelpOpen(true); }}>Help</button>
      </span>
    </div>
  </Dialog>;
}
