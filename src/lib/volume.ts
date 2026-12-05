export type VolumeSpec = { min: number; max: number; step: number };
type LotMeta = { minLots?: number; maxLots?: number; lotStep?: number } | undefined;
export const PRACTICE_VOLUME: VolumeSpec = { min: 0.01, max: 100, step: 0.01 };
// The order proxy accepts at most 100 lots in 0.01 steps (src/lib/server/proxyPolicy.ts), so instrument
// metadata can only narrow these limits, never widen them.
const SERVER_MAX_LOTS = 100, SERVER_MIN_STEP = 0.01;
// Orders at or above this size always open the review dialog, even with one-click on.
export const LARGE_ORDER_LOTS = 10;
const positive = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : undefined);
// Practice uses fixed limits; connected accounts use the instrument's own limits, with safe defaults.
export function volumeSpec(practice: boolean, meta?: LotMeta): VolumeSpec {
    if (practice)
        return PRACTICE_VOLUME;
    const step = Math.max(positive(meta?.lotStep) ?? SERVER_MIN_STEP, SERVER_MIN_STEP);
    const min = Math.max(positive(meta?.minLots) ?? step, step);
    return { min, max: Math.max(min, Math.min(positive(meta?.maxLots) ?? SERVER_MAX_LOTS, SERVER_MAX_LOTS)), step };
}
const decimals = (step: number) => Math.min(8, Math.max(0, Math.ceil(-Math.log10(step) - 1e-9)));
export function validateVolume(lots: number, spec: VolumeSpec): string | null {
    const range = `${spec.min}–${spec.max} lots, in steps of ${spec.step}`;
    if (!Number.isFinite(lots) || lots <= 0)
        return "Enter a volume greater than zero.";
    if (lots < spec.min - 1e-9 || lots > spec.max + 1e-9 || Math.abs(lots / spec.step - Math.round(lots / spec.step)) > 1e-6)
        return `Use ${range}.`;
    return null;
}
// Moves to the next valid volume up or down (an off-grid value goes to its nearest grid neighbour
// in that direction), staying within the limits.
export function stepVolume(lots: number, spec: VolumeSpec, direction: 1 | -1): number {
    const base = Number.isFinite(lots) ? lots : spec.min;
    const units = base / spec.step;
    const snapped = (direction === 1 ? Math.floor(units + 1e-9) + 1 : Math.ceil(units - 1e-9) - 1) * spec.step;
    return Number(Math.min(spec.max, Math.max(spec.min, snapped)).toFixed(decimals(spec.step)));
}
export const needsReview = (lots: number) => lots >= LARGE_ORDER_LOTS;

// Only offer percentages that can actually be closed in 0.01-lot increments.
// In a 0.02-lot position, 25% is impossible; rounding it to 50% is misleading.
export function closeVolumePresets(open: number): { lots: number; label: string }[] {
    if (validateVolume(open, PRACTICE_VOLUME)) return [];
    return [0.25, 0.5, 1].flatMap(fraction => {
        const amount = open * fraction;
        if (validateVolume(amount, { min: 0.01, max: open, step: 0.01 })) return [];
        const lots = Number(amount.toFixed(2));
        return [{ lots, label: `${fraction === 1 ? 'All' : `${fraction * 100}%`} · ${lots.toFixed(2)} lots` }];
    });
}
// Lots go to the engine with at most 2 decimals; typing a third one is ignored, as in the mobile app (WT-11).
export const lotTyping = (value: string) => /^\d*\.?\d{0,2}$/.test(value);
// The backend stores lots with database precision ("1.00000000"); lots move in 0.01 steps, so show two decimals (WT-19).
export const formatLots = (value: unknown) => {
  const n = value === null || value === undefined || value === "" ? NaN : Number(value);
  return Number.isFinite(n) ? n.toFixed(2) : "—";
};
