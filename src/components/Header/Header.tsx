"use client";
import { Search, Settings } from 'lucide-react';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { Brand } from '@/components/terminal/Brand';
import { AccountSwitcher, type AccountSummary } from '@/components/terminal/AccountSwitcher';
import { InstrumentTabs } from '@/components/terminal/InstrumentTabs';
import { CLIENT_PORTAL } from '@/lib/market';
import { NotificationButton } from '@/components/terminal/ToastStack';

// Top bar: brand, the markets open as tabs, search, the account, funding (in the client portal), alerts and settings.
export function Header(props: AccountSummary) {
  return <header className="xt-top">
    <a className="xt-brand" href={CLIENT_PORTAL} aria-label="Dream Capital client portal"><Brand /></a>
    <InstrumentTabs />
    <div className="xt-top-end">
      <button type="button" aria-label="Search markets" className="xt-search" onClick={() => useWorkspaceStore.getState().setInstrumentPickerOpen(true)} title="Search markets (/)"><Search aria-hidden="true" /><span>Search markets</span><kbd>/</kbd></button>
      <AccountSwitcher {...props}/>
      <a className="xt-btn xt-btn-primary" href={`${CLIENT_PORTAL.replace(/\/+$/, '')}/deposit`} target="_blank" rel="noopener" title="Add funds in your client portal">Deposit</a>
      <NotificationButton />
      <button type="button" className="xt-icon" aria-label="Settings" title="Settings" onClick={() => useWorkspaceStore.getState().setSettingsOpen(true)}><Settings /></button>
    </div>
  </header>;
}
