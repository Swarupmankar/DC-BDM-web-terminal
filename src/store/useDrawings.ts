'use client';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** A point on the chart: bar time in seconds and a price. */
export type DrawingPoint = { t: number; p: number };
export type DrawingKind = 'trend' | 'ray' | 'hline';
export type Drawing = { id: string; kind: DrawingKind; a: DrawingPoint; b: DrawingPoint };
export type DrawingTool = 'cursor' | DrawingKind | 'measure';

type State = {
  // Drawings per market, kept in this browser.
  bySymbol: Record<string, Drawing[]>;
  hidden: boolean;
  magnet: boolean;
  tool: DrawingTool;
  selected: string;
  setTool: (tool: DrawingTool) => void;
  select: (id: string) => void;
  add: (symbol: string, drawing: Drawing) => void;
  update: (symbol: string, id: string, changes: Partial<Pick<Drawing, 'a' | 'b'>>) => void;
  remove: (symbol: string, id: string) => void;
  clear: (symbol: string) => void;
  setHidden: (hidden: boolean) => void;
  setMagnet: (magnet: boolean) => void;
};

export const useDrawings = create<State>()(persist((set) => ({
  bySymbol: {},
  hidden: false,
  magnet: false,
  tool: 'cursor',
  selected: '',
  setTool: tool => set({ tool, selected: '' }),
  select: selected => set({ selected }),
  add: (symbol, drawing) => set(s => ({ bySymbol: { ...s.bySymbol, [symbol]: [...(s.bySymbol[symbol] ?? []), drawing].slice(-60) }, hidden: false })),
  update: (symbol, id, changes) => set(s => ({ bySymbol: { ...s.bySymbol, [symbol]: (s.bySymbol[symbol] ?? []).map(d => d.id === id ? { ...d, ...changes } : d) } })),
  remove: (symbol, id) => set(s => ({ bySymbol: { ...s.bySymbol, [symbol]: (s.bySymbol[symbol] ?? []).filter(d => d.id !== id) }, selected: s.selected === id ? '' : s.selected })),
  clear: symbol => set(s => ({ bySymbol: { ...s.bySymbol, [symbol]: [] }, selected: '' })),
  setHidden: hidden => set({ hidden, selected: '' }),
  setMagnet: magnet => set({ magnet }),
}), {
  name: 'dc-terminal-drawings-v1',
  storage: createJSONStorage(() => localStorage),
  partialize: s => ({ bySymbol: s.bySymbol, hidden: s.hidden, magnet: s.magnet }),
}));
