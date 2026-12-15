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
// Top bar: brand, market search, the account and funding. Help, settings and theme live in the side menu.
export function Header(props: AccountSummary) {
  const u = useUIStore(useShallow(s => ({ isAuthenticated: s.isAuthenticated, setDepositModalOpen: s.setDepositModalOpen })));
  const practice = usePracticeStore(s => s.mode === 'practice');
  return <header className="xt-top">
    <a className="xt-brand" href={CLIENT_PORTAL} aria-label="Dream Capital client portal"><Brand /></a>
    <button type="button" aria-label="Search markets" className="xt-search" onClick={() => useWorkspaceStore.getState().setInstrumentPickerOpen(true)} title="Search markets (/)"><Search aria-hidden="true" /><span>Search markets</span><kbd>/</kbd></button>
    <div className="xt-top-end">
      <AccountSwitcher {...props}/>
      {!practice && u.isAuthenticated && <button type="button" className="xt-btn xt-btn-primary" onClick={() => u.setDepositModalOpen(true)}><Plus aria-hidden="true" />Deposit</button>}
      <NotificationButton />
    </div>
  </header>;
}
