import { describe, expect, it } from 'vitest';
import { buildCues, buildPhases, idleRun, snapshot, totalSeconds } from './engine';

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

describe('Signale', () => {
  const v = { ...base, prepareS: 10, workS: 20, restS: 10, rounds: 2, cycles: 1, cycleRestS: 0 };
  const phases = buildPhases('tabata', v);
  const cues = buildCues(phases, v, Infinity, false);
  it('piept in den letzten 5 Sekunden jeder Phase', () => {
    const workEnd = 30_000; // 10 s Vorbereitung + 20 s Aktivität
    const counts = cues.filter((c) => c.kind === 'count' && c.atMs < workEnd && c.atMs >= 25_000).map((c) => c.atMs);
    expect(counts).toEqual([25_000, 26_000, 27_000, 28_000, 29_000]);
  });
  it('pfeift beim Start der Aktivität und am Ende', () => {
    expect(cues.find((c) => c.kind === 'phase' && c.atMs === 10_000)).toBeTruthy();
    expect(cues.at(-1)?.kind).toBe('finish');
    expect(cues.at(-1)?.atMs).toBe(10_000 + 20_000 + 10_000 + 20_000);
  });
  it('pfeift sofort, wenn es keine Vorbereitung gibt', () => {
    const v0 = { ...v, prepareS: 0 };
    const c0 = buildCues(buildPhases('tabata', v0), v0, Infinity, false);
    expect(c0.find((c) => c.kind === 'phase' && c.atMs === 0)?.sound).toBe(true);
  });
  const whistles = (c: ReturnType<typeof buildCues>) => c.filter((x) => (x.kind === 'phase' && x.sound) || x.kind === 'finish').map((x) => x.atMs);
  it('pfeift standardmäßig bei jedem Phasenwechsel, nicht beim Druck auf Start', () => {
    expect(whistles(cues)).toEqual([10_000, 30_000, 40_000, 60_000]);
  });
  it('pfeift auf Wunsch nur zu Trainingsbeginn und -ende', () => {
    expect(whistles(buildCues(phases, v, Infinity, false, { whistleAt: 'workout' }))).toEqual([10_000, 60_000]);
  });
  it('pfeift auf Wunsch schon beim Druck auf Start', () => {
    expect(whistles(buildCues(phases, v, Infinity, false, { whistleOnStart: true }))[0]).toBe(0);
  });
  it('sagt Phasen auch an, wenn nicht gepfiffen wird', () => {
    const c = buildCues(phases, v, Infinity, false, { whistleAt: 'workout' });
    expect(c.filter((x) => x.kind === 'phase').length).toBe(4);
  });
  it('sagt mit Vereins-Ansagen „Los“ und die Restzeit an', () => {
    const vr = { ...v, workS: 40 };
    const c = buildCues(buildPhases('tabata', vr), vr, Infinity, false, { voiceClips: true });
    expect(c.filter((x) => x.kind === 'go').map((x) => x.atMs)).toEqual([10_000]);
    expect(c.filter((x) => x.kind === 'say20').map((x) => x.atMs)).toEqual([30_000, 80_000]);
    expect(c.filter((x) => x.kind === 'say10').map((x) => x.atMs)).toEqual([40_000, 90_000]);
    
  });
  it('ohne Vereins-Ansagen keine Aufnahmen', () => {
    expect(cues.some((x) => x.kind === 'go' || x.kind === 'say20' || x.kind === 'say10')).toBe(false);
  });
  it('sagt die Restzeit nur in Aktivität und Pause ZZ an', () => {
    const vr = { ...v, prepareS: 30, workS: 40, restS: 30, rounds: 2, cycles: 2, cycleRestS: 60, cooldownS: 30 };
    const ph = buildPhases('tabata', vr);
    const c = buildCues(ph, vr, Infinity, false, { voiceClips: true }).filter((x) => x.kind === 'say20' || x.kind === 'say10');
    expect(new Set(c.map((x) => ph[x.phaseIndex].kind))).toEqual(new Set(['work', 'cycleRest']));
    expect(c.length).toBe(2 * (4 + 1));
  });
  it('sagt „Los geht’s“ zu Beginn jedes Zirkels', () => {
    const vr = { ...v, prepareS: 10, workS: 20, restS: 10, rounds: 2, cycles: 3, cycleRestS: 60 };
    const ph = buildPhases('tabata', vr);
    const go = buildCues(ph, vr, Infinity, false, { voiceClips: true }).filter((x) => x.kind === 'go');
    expect(go.map((x) => [ph[x.phaseIndex].kind, ph[x.phaseIndex].cycle, ph[x.phaseIndex].round])).toEqual([['work', 1, 1], ['work', 2, 1], ['work', 3, 1]]);
  });
  it('spielt Pause, Letzte Runde und Geschafft an den richtigen Stellen', () => {
    const vr = { ...v, prepareS: 10, workS: 20, restS: 10, rounds: 3, cycles: 2, cycleRestS: 60 };
    const ph = buildPhases('tabata', vr);
    const c = buildCues(ph, vr, Infinity, false, { voiceClips: true });
    const at = (k: string) => c.filter((x) => x.kind === k).map((x) => [ph[x.phaseIndex]?.kind, ph[x.phaseIndex]?.cycle, ph[x.phaseIndex]?.round]);
    expect(at('pauseZZ')).toEqual([['cycleRest', 1, 3]]);
    expect(at('lastRound')).toEqual([['work', 1, 3], ['work', 2, 3]]);
    expect(c.filter((x) => x.kind === 'done').map((x) => x.atMs)).toEqual([c.find((x) => x.kind === 'finish')!.atMs]);
  });
  it('sagt bei nur einer Runde nicht „Letzte Runde“', () => {
    const vr = { ...v, rounds: 1, cycles: 2, cycleRestS: 30 };
    expect(buildCues(buildPhases('tabata', vr), vr, Infinity, false, { voiceClips: true }).some((x) => x.kind === 'lastRound')).toBe(false);
  });
});
