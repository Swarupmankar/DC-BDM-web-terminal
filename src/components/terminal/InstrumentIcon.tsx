"use client";
import { useMarketDisplay } from '@/hooks/useMarketDisplay';
import { artworkLegs } from '@/lib/instrumentArtwork';
import { watchlistCategory } from '@/lib/watchlistView';

// A Dream Capital letter badge: the base asset's code, tinted by market type (no flags or coin art).
export function InstrumentIcon({ symbol, size }: { symbol: string; size?: 'sm' | 'md' | 'lg' }) {
  const { instrument } = useMarketDisplay();
  const meta = instrument(symbol);
  const { base } = artworkLegs(symbol, { base: meta.baseCurrency, quote: meta.quoteCurrency });
  const kind = watchlistCategory({ ...meta, symbol }).toLowerCase();
  return <span aria-hidden="true" className={`instrument-icon dc-badge dc-badge-${kind}${size ? ` dc-badge-${size}` : ''}`}>{base.slice(0, 3)}</span>;
}
