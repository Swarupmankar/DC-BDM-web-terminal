// Plain-language account health from the backend's figures. Display only; it never blocks or places orders.
export type HealthTone = 'good' | 'watch' | 'risk' | 'unknown';
export type AccountHealth = { tone: HealthTone; label: string; detail: string };

/** marginLevel is equity / used margin in percent; inUse is used margin as a share of equity. */
export function accountHealth(equity?: number, margin?: number, marginLevel?: number): AccountHealth {
  if (equity === undefined || !Number.isFinite(equity)) return { tone: 'unknown', label: 'Checking', detail: 'Loading your figures' };
  if (!margin || margin <= 0) return { tone: 'good', label: 'Healthy', detail: 'No funds in use' };
  const inUse = equity > 0 ? Math.min(100, Math.round((margin / equity) * 100)) : 100;
  const level = marginLevel !== undefined && Number.isFinite(marginLevel) && marginLevel > 0 ? marginLevel : equity > 0 ? (equity / margin) * 100 : 0;
  const detail = `${inUse < 1 ? 'Under 1' : inUse}% of funds in use`;
  if (level < 150) return { tone: 'risk', label: 'At risk', detail };
  if (level < 400) return { tone: 'watch', label: 'Keep an eye', detail };
  return { tone: 'good', label: 'Healthy', detail };
}
