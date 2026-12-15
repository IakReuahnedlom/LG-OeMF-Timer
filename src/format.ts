import type { TimeFormat } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

/** Anzeige im Timer: 00:15, 08:00, 1:05:00 */
export function clock(ms: number, fmt: TimeFormat = 'mm:ss', roundUp = true): string {
  const total = Math.max(0, roundUp ? Math.ceil(ms / 1000 - 1e-6) : Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return fmt === 'm:ss' ? `${m}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** Anzeige im Editor wie im Original: ":15" unter einer Minute, sonst "02:15" */
export function short(sec: number): string {
  if (sec < 60) return `:${pad(sec)}`;
  return clock(sec * 1000);
}
