"use client";
import { useShallow } from 'zustand/react/shallow';
import { Search, Plus } from 'lucide-react';
import { usePracticeStore } from '@/store/usePracticeStore';
import { useUIStore } from '@/store/useUIStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { Brand } from '@/components/terminal/Brand';
import { AccountSwitcher, type AccountSummary } from '@/components/terminal/AccountSwitcher';
import { CLIENT_PORTAL } from '@/lib/market';
import { NotificationButton } from '@/components/terminal/ToastStack';
// Calm header: find a market, see the account, add funds. Help, settings and theme live in the side menu.
export function Header(props: AccountSummary) {
  const u = useUIStore(useShallow(s => ({ isAuthenticated: s.isAuthenticated, setDepositModalOpen: s.setDepositModalOpen })));
  const practice = usePracticeStore(s => s.mode === 'practice');
  return <header className="terminal-header">
    <a className="brand-link" href={CLIENT_PORTAL} aria-label="Dream Capital client portal"><Brand /></a>
    <button aria-label="Search markets" className="terminal-search guided-search" onClick={() => {
      useWorkspaceStore.getState().setInstrumentPickerOpen(true);
    }} title="Search markets (/)"><Search /><span>Search markets: gold, euro, bitcoin</span><kbd>/</kbd></button>
    <div className="header-actions">
      <AccountSwitcher {...props}/>
      {!practice && u.isAuthenticated && <button className="button button-primary header-deposit" onClick={() => u.setDepositModalOpen(true)}><Plus />Add funds</button>}
      <div className="header-icons">
        <NotificationButton />
      </div>
    </div>
  </header>;
}
