import { describe, expect, it } from 'vitest';
import { buildPhases, idleRun, snapshot, totalSeconds } from './engine';

const base = { prepareS: 15, workS: 40, restS: 20, rounds: 8, cycles: 4, cycleRestS: 135, cooldownS: 0, lapS: 10 };

describe('Gesamtdauer', () => {
  it('Tabata-Beispiel aus dem Original: 37:40', () => {
    expect(totalSeconds('tabata', base)).toBe(37 * 60 + 40);
  });
  it('Runden: 12 x 8:00 = 96:00', () => {
    expect(totalSeconds('rounds', { ...base, prepareS: 0, workS: 480, restS: 0, rounds: 12, cooldownS: 0 })).toBe(96 * 60);
  });
  it('Stoppuhr hat keine Gesamtdauer', () => {
    expect(totalSeconds('stopwatch', base)).toBeNull();
  });
});

describe('Phasen', () => {
  it('keine Pause nach der letzten Runde, keine Zirkelpause nach dem letzten Zirkel', () => {
    const p = buildPhases('tabata', { ...base, rounds: 2, cycles: 2, prepareS: 0 });
    expect(p.map((x) => x.kind)).toEqual(['work', 'rest', 'work', 'cycleRest', 'work', 'rest', 'work']);
  });
  it('Snapshot: Pause zählt nicht als Trainingszeit', () => {
    const phases = buildPhases('tabata', base);
    const run = { startedAt: 0, pausedAt: 10_000, pausedTotal: 0 };
    const s = snapshot('tabata', base, phases, run, 99_000);
    expect(s.status).toBe('paused');
    expect(s.phase?.kind).toBe('prepare');
    expect(s.phaseRemainingMs).toBe(5000);
  });
  it('Snapshot: fertig nach Ablauf', () => {
    const phases = buildPhases('tabata', base);
    const s = snapshot('tabata', base, phases, { ...idleRun(), startedAt: 0 }, 3_000_000);
    expect(s.status).toBe('finished');
  });
});
