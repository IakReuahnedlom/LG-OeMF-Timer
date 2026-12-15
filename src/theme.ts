import type { PhaseKind } from './types';

/** Phasenfarben in den Vereinsfarben der LG OeMF (Orange aus der Website, Gelb/Rot aus dem Logo-Schwung, Grau als Zweitfarbe). */
export const PHASE_COLOR: Record<PhaseKind | 'done', { bg: string; fg: string }> = {
  prepare: { bg: '#FFC93C', fg: '#111111' },
  work: { bg: '#FF8F36', fg: '#111111' },
  rest: { bg: '#E2231A', fg: '#FFFFFF' },
  cycleRest: { bg: '#69727D', fg: '#FFFFFF' },
  cooldown: { bg: '#E9EAEC', fg: '#111111' },
  lap: { bg: '#FF8F36', fg: '#111111' },
  done: { bg: '#FF8F36', fg: '#111111' },
};

export const pale = (hex: string, on: boolean) => (on ? `color-mix(in srgb, ${hex} 62%, #1e1e1e)` : hex);
