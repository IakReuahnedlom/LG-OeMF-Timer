import type { Mode, Phase, PhaseKind, TimerValues, WhistleAt } from './types';

export const PHASE_LABEL: Record<PhaseKind, string> = {
  prepare: 'Vorbereitung',
  work: 'Aktivität',
  rest: 'Pause',
  cycleRest: 'Pause ZZ',
  cooldown: 'Abklingzeit',
  lap: 'Zeit',
};

/** Flache Phasenliste. Phasen mit Dauer 0 fallen weg. */
export function buildPhases(mode: Mode, v: TimerValues): Phase[] {
  const out: Phase[] = [];
  const push = (kind: PhaseKind, s: number, round = 0, cycle = 0) => {
    if (s > 0) out.push({ kind, durationMs: s * 1000, round, cycle });
  };
  push('prepare', v.prepareS);
  if (mode === 'stopwatch') {
    out.push({ kind: 'lap', durationMs: Infinity, round: 1, cycle: 0 });
    return out;
  }
  const cycles = mode === 'rounds' ? 1 : Math.max(1, v.cycles);
  const rounds = Math.max(1, v.rounds);
  for (let c = 1; c <= cycles; c++) {
    for (let r = 1; r <= rounds; r++) {
      push('work', v.workS, r, c);
      if (r < rounds) push('rest', v.restS, r, c);
    }
    if (c < cycles && mode === 'tabata') push('cycleRest', v.cycleRestS, rounds, c);
  }
  push('cooldown', v.cooldownS);
  return out;
}

/** Gesamtdauer in Sekunden (Stoppuhr: null, läuft offen). */
export function totalSeconds(mode: Mode, v: TimerValues): number | null {
  if (mode === 'stopwatch') return null;
  return buildPhases(mode, v).reduce((s, p) => s + p.durationMs, 0) / 1000;
}

export interface Snapshot {
  status: 'ready' | 'running' | 'paused' | 'finished';
  index: number; // aktuelle Phase, -1 bei fertig
  phase: Phase | null;
  next: Phase | null;
  phaseElapsedMs: number;
  phaseRemainingMs: number;
  progress: number; // 0..1 in der Phase
  totalElapsedMs: number;
  roundsLeft: number;
  cyclesLeft: number;
  lapNumber: number; // Stoppuhr
  lapRemainingMs: number; // Stoppuhr: bis zum nächsten Signal
}

export interface Run {
  startedAt: number | null; // performance-unabhängig: Date.now()
  pausedAt: number | null;
  pausedTotal: number;
}

export const idleRun = (): Run => ({ startedAt: null, pausedAt: null, pausedTotal: 0 });

export function elapsedMs(run: Run, now: number): number {
  if (run.startedAt == null) return 0;
  const end = run.pausedAt ?? now;
  return Math.max(0, end - run.startedAt - run.pausedTotal);
}

export function snapshot(mode: Mode, v: TimerValues, phases: Phase[], run: Run, now: number): Snapshot {
  const t = elapsedMs(run, now);
  const rounds = Math.max(1, v.rounds);
  const cycles = mode === 'rounds' ? 1 : Math.max(1, v.cycles);
  let acc = 0;
  for (let i = 0; i < phases.length; i++) {
    const p = phases[i];
    if (t < acc + p.durationMs) {
      const pe = t - acc;
      let roundsLeft = rounds;
      let cyclesLeft = cycles;
      if (p.kind === 'work') {
        roundsLeft = rounds - p.round + 1;
        cyclesLeft = cycles - p.cycle + 1;
      } else if (p.kind === 'rest') {
        roundsLeft = rounds - p.round;
        cyclesLeft = cycles - p.cycle + 1;
      } else if (p.kind === 'cycleRest') {
        roundsLeft = rounds;
        cyclesLeft = cycles - p.cycle;
      } else if (p.kind === 'cooldown') {
        roundsLeft = 0;
        cyclesLeft = 0;
      }
      const lapMs = Math.max(1, v.lapS) * 1000;
      return {
        status: run.startedAt == null ? 'ready' : run.pausedAt != null ? 'paused' : 'running',
        index: i,
        phase: p,
        next: phases[i + 1] ?? null,
        phaseElapsedMs: pe,
        phaseRemainingMs: p.durationMs - pe,
        progress: p.durationMs === Infinity ? (pe % lapMs) / lapMs : pe / p.durationMs,
        totalElapsedMs: t,
        roundsLeft,
        cyclesLeft,
        lapNumber: p.kind === 'lap' ? Math.floor(pe / lapMs) + 1 : 0,
        lapRemainingMs: p.kind === 'lap' ? lapMs - (pe % lapMs) : 0,
      };
    }
    acc += p.durationMs;
  }
  return {
    status: 'finished', index: -1, phase: null, next: null, phaseElapsedMs: 0, phaseRemainingMs: 0,
    progress: 1, totalElapsedMs: acc, roundsLeft: 0, cyclesLeft: 0, lapNumber: 0, lapRemainingMs: 0,
  };
}

/** Zeitpunkte (ms seit Start, ohne Pausen) aller Ereignisse, für Töne und Ansagen. */
export type CueKind = 'count' | 'phase' | 'tick' | 'lap' | 'finish' | 'say20' | 'say10' | 'go' | 'pauseZZ' | 'lastRound' | 'done';
/** Cues, die eine Vereins-Aufnahme abspielen */
export const VOICE_CUES: CueKind[] = ['say20', 'say10', 'go', 'pauseZZ', 'lastRound', 'done'];

/** Piepender Countdown in den letzten Sekunden jeder Phase. */
export const COUNTDOWN_S = 5;
/** sound: false = nur Ansage/Vibration, kein Signalton */
export interface Cue { id: string; atMs: number; kind: CueKind; phaseIndex: number; sound?: boolean }

/** voiceClips: aufgenommene Ansagen („Los“-Ansage zu Beginn, „Noch 20/10 Sekunden“) */
export interface CueOptions { whistleAt?: WhistleAt; whistleOnStart?: boolean; voiceClips?: boolean }

/** Restzeit-Ansagen nur, wenn die Phase deutlich länger ist, sonst kämen sie gleich am Anfang */
export const REMAINING_MARKS: [number, 'say20' | 'say10'][] = [[20, 'say20'], [10, 'say10']];
const REMAINING_MIN_EXTRA_S = 3;

export function buildCues(phases: Phase[], v: TimerValues, untilMs: number, ticking: boolean, o: CueOptions = {}): Cue[] {
  const whistleAt = o.whistleAt ?? 'phases';
  const firstActive = phases.findIndex((p) => p.kind !== 'prepare');
  const cues: Cue[] = [];
  let acc = 0;
  phases.forEach((p, i) => {
    const start = acc;
    // Signal, wenn es losgeht (erste Phase nach der Vorbereitung), und je nach Einstellung bei jedem weiteren Wechsel.
    // Beim Drücken auf Start (Beginn der Vorbereitung) nur, wenn gewünscht. Das Ende kommt als 'fin'.
    const isPrepStart = i === 0 && p.kind === 'prepare';
    const sound = isPrepStart ? !!o.whistleOnStart : whistleAt === 'phases' || i === firstActive;
    cues.push({ id: `p${i}`, atMs: start, kind: 'phase', phaseIndex: i, sound });
    // „Start, los geht's!“ zur ersten Aktivität jedes Zirkels (also auch nach jeder Pause ZZ)
    const cycleStart = p.kind === 'work' ? p.round === 1 : i === firstActive;
    if (o.voiceClips && cycleStart) cues.push({ id: `go${i}`, atMs: start, kind: 'go', phaseIndex: i });
    // „Und ab geht's in die Pause!“ zu Beginn jeder langen Pause zwischen den Zirkeln
    if (o.voiceClips && p.kind === 'cycleRest') cues.push({ id: `pz${i}`, atMs: start, kind: 'pauseZZ', phaseIndex: i });
    // „Letzte Runde!“ zu Beginn der letzten Aktivität eines Zirkels (nicht, wenn sie zugleich die erste ist)
    if (o.voiceClips && p.kind === 'work' && !cycleStart && p.round === v.rounds) cues.push({ id: `lr${i}`, atMs: start, kind: 'lastRound', phaseIndex: i });
    if (p.durationMs === Infinity) {
      const lap = Math.max(1, v.lapS) * 1000;
      for (let t = start + lap, n = 1; t <= untilMs; t += lap, n++) cues.push({ id: `l${n}`, atMs: t, kind: 'lap', phaseIndex: i });
      if (ticking) for (let t = start + 1000; t <= untilMs; t += 1000) cues.push({ id: `t${t}`, atMs: t, kind: 'tick', phaseIndex: i });
      return;
    }
    const end = start + p.durationMs;
    const secs = p.durationMs / 1000;
    // Restzeit nur in der Aktivität (auch Runden-/Stoppuhr-Zeit) und in der Pause zwischen den Zirkeln
    if (o.voiceClips && (p.kind === 'work' || p.kind === 'cycleRest')) for (const [m, kind] of REMAINING_MARKS) if (secs >= m + REMAINING_MIN_EXTRA_S) cues.push({ id: `${kind}-${i}`, atMs: end - m * 1000, kind, phaseIndex: i });
    for (let k = COUNTDOWN_S; k >= 1; k--) if (secs > k) cues.push({ id: `c${i}-${k}`, atMs: end - k * 1000, kind: 'count', phaseIndex: i });
    if (ticking) for (let t = start + 1000; t < end - COUNTDOWN_S * 1000; t += 1000) cues.push({ id: `t${t}`, atMs: t, kind: 'tick', phaseIndex: i });
    acc = end;
  });
  if (phases.length && phases[phases.length - 1].durationMs !== Infinity) {
    cues.push({ id: 'fin', atMs: acc, kind: 'finish', phaseIndex: -1 });
    // „Geschafft!“ mit Jubel (eure Aufnahme) nach dem Schlusspfiff
    if (o.voiceClips) cues.push({ id: 'done', atMs: acc, kind: 'done', phaseIndex: -1 });
  }
  return cues.sort((a, b) => a.atMs - b.atMs);
}
