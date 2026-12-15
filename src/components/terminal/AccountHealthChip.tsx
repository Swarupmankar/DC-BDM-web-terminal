"use client";
import { ShieldCheck, ShieldAlert } from 'lucide-react';
import { useAccountMetrics } from '@/hooks/useAccountMetrics';
import { accountHealth } from '@/lib/accountHealth';

// "Healthy · 1% of funds in use": how close the account is to trouble, without margin jargon.
export function AccountHealthChip({ detail = false }: { detail?: boolean }) {
  const m = useAccountMetrics();
  const h = accountHealth(m.equity, m.margin, m.marginLevel);
  return <span className={`health-chip is-${h.tone}`} role="status" title={`Account health: ${h.label}. ${h.detail}.`}>
    {h.tone === 'risk' || h.tone === 'watch' ? <ShieldAlert aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}
    <span>{h.label}</span>{detail && <small>· {h.detail}</small>}
  </span>;
}
