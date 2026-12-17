import { useEffect, useMemo, useRef, useState } from 'react';
import { VOICE_CUES, buildCues, buildPhases, elapsedMs, idleRun, PHASE_LABEL, snapshot, type Cue } from './engine';
import { applyAudioSession, setPlayersInUse, finishLength, signalLength, prepareClips, say, scheduleCue, stopAll, unlock } from './audio';
import { actions, getState, useStore } from './store';
import type { Mode } from './types';

// Weit genug voraus, damit auch ein großer Bluetooth-Ausgleich passt
const LOOKAHEAD = 3500;

export function useTimer(mode: Mode, active: boolean) {
  const values = useStore((s) => s.draft[mode]);
  const run = useStore((s) => s.runs[mode]);
  const settings = useStore((s) => s.settings);
  const phases = useMemo(() => buildPhases(mode, values), [mode, values]);
  const [now, setNow] = useState(() => Date.now());
  const scheduled = useRef(new Set<string>());
  const spoken = useRef(new Set<string>());
  const wake = useRef<any>(null);
  const [flashKey, setFlashKey] = useState(0);
  const lastIndex = useRef(-2);

  const snap = snapshot(mode, values, phases, run, now);
  const running = snap.status === 'running';

  // Anzeige-Takt
  useEffect(() => {
    if (!running || !active) return;
    let raf = 0;
    const loop = () => { setNow(Date.now()); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    const iv = setInterval(() => setNow(Date.now()), 250); // läuft weiter, wenn rAF im Hintergrund ruht
    return () => { cancelAnimationFrame(raf); clearInterval(iv); };
  }, [running, active]);

  // Signale als kleine Audiodateien vorbereiten (kurz verzögert, damit der Lautstärkeregler nicht bei jedem Schritt rechnet)
  // Läuft der Timer nicht mehr, die Player freigeben (sonst bleibt „LG OeMF Timer“ in der Mediensteuerung)
  useEffect(() => { setPlayersInUse(running && active); }, [running, active]);

  // Audio-Sitzung gleich beim Öffnen festlegen: im Mischen-Modus stört die App laufende Musik nie
  useEffect(() => { if (settings.musicMode === 'mix') applyAudioSession('mix'); }, [settings.musicMode]);

  useEffect(() => {
    const id = setTimeout(() => prepareClips(settings), 400);
    return () => clearTimeout(id);
  }, [settings.soundScheme, settings.cheer, settings.volume]);

  // Töne vorausplanen, Ansagen auslösen
  const finished = snap.status === 'finished';
  useEffect(() => {
    if (!(running || (finished && run.startedAt != null)) || !active) return;
    const s = getState().settings;
    const t = elapsedMs(run, now);
    const cues: Cue[] = buildCues(phases, values, t + LOOKAHEAD, s.ticking, { whistleAt: s.whistleAt, whistleOnStart: s.whistleOnStart, voiceClips: s.voiceClips });
    for (const c of cues) {
      if (c.atMs < t - 250 || c.atMs > t + LOOKAHEAD) continue;
      if (s.soundEnabled && c.sound !== false && !scheduled.current.has(c.id)) {
        scheduled.current.add(c.id);
        // Die Start-Ansage kommt nach dem Pfiff, nicht gleichzeitig
        // Aufnahmen zu Phasenbeginn erst nach dem Pfiff, „Geschafft“ nach dem Schlusspfiff
        const voice = VOICE_CUES.includes(c.kind);
        const whistled = voice && c.kind !== 'done' && cues.some((x) => x.kind === 'phase' && x.phaseIndex === c.phaseIndex && x.sound);
        const after = c.kind === 'done' ? finishLength(s.soundScheme) + 0.15 : whistled ? signalLength(s.soundScheme) + 0.15 : 0;
        const delay = (c.atMs - t) / 1000 + after;
        scheduleCue(c.kind, delay, s, c.kind === 'count' && c.id.endsWith('-1'));
      }
    }
    for (const c of cues) {
      if (c.atMs > t || c.atMs < t - 1000 || spoken.current.has(c.id)) continue;
      spoken.current.add(c.id);
      if (c.kind === 'phase') {
        const p = phases[c.phaseIndex];
        let text = PHASE_LABEL[p.kind];
        if (p.kind === 'cycleRest') text = 'Pause zwischen den Zirkeln';
        if (p.kind === 'work' && s.announceNext && mode !== 'stopwatch') {
          text = `Runde ${p.round} von ${Math.max(1, values.rounds)}`;
          if (mode === 'tabata' && values.cycles > 1 && p.round === 1) text = `Zirkel ${p.cycle}. ` + text;
        }
        if (p.kind === 'lap') text = 'Los';
        // Zu Beginn spielt die aufgenommene Ansage statt der Computerstimme
        const goClip = s.voiceClips && s.soundEnabled && cues.some((x) => x.kind === 'go' && x.phaseIndex === c.phaseIndex);
        if (!goClip) say(text, s);
        if (s.vibration && 'vibrate' in navigator) navigator.vibrate(400);
      } else if (c.kind === 'finish') {
        if (!(s.soundEnabled && s.cheer)) say('Geschafft. Gut gemacht!', s);
        if (s.vibration && 'vibrate' in navigator) navigator.vibrate([300, 150, 300, 150, 300]);
      } else if (c.kind === 'lap') {
        if (s.vibration && 'vibrate' in navigator) navigator.vibrate(200);
      }
    }
  }, [now, running, finished, active, run, phases, values, mode]);

  // Bildschirmblinken bei Phasenwechsel
  useEffect(() => {
    if (snap.index !== lastIndex.current) {
      if (running && lastIndex.current !== -2 && settings.screenFlash) setFlashKey((k) => k + 1);
      lastIndex.current = snap.index;
    }
  }, [snap.index, running, settings.screenFlash]);

  // Bildschirm anlassen
  useEffect(() => {
    const want = running && active;
    const acquire = async () => {
      try { if (want && 'wakeLock' in navigator && !wake.current) wake.current = await (navigator as any).wakeLock.request('screen'); } catch { /* nicht erlaubt */ }
    };
    const release = () => { wake.current?.release?.(); wake.current = null; };
    if (want) acquire(); else release();
    const onVis = () => { if (document.visibilityState === 'visible') { wake.current = null; if (want) acquire(); setNow(Date.now()); } };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [running, active]);

  // Tab verlassen: pausieren
  useEffect(() => {
    if (!active && getState().runs[mode].startedAt != null && getState().runs[mode].pausedAt == null) {
      actions.setRun(mode, { ...getState().runs[mode], pausedAt: Date.now() });
      stopAll();
      scheduled.current.clear();
    }
  }, [active, mode]);

  // Fertig: geplante Töne sind durch, Wake Lock wird oben freigegeben
  const resetMarks = () => { scheduled.current.clear(); spoken.current.clear(); };

  const start = () => {
    stopAll(); // nichts aus Vorschau oder letztem Lauf nachklingen lassen
    unlock(getState().settings);
    const t = Date.now();
    if (snap.status === 'ready') {
      resetMarks();
      spoken.current.add('p0');
      actions.setRun(mode, { startedAt: t, pausedAt: null, pausedTotal: 0 });
      const first = phases[0];
      const st = getState().settings;
      // Beim Drücken auf Start keine Ansage, solange erst die Vorbereitung läuft. Geht es direkt los,
      // spielt die eigene „Los geht's“-Aufnahme (über die Cues); nur ohne sie sagt die Computerstimme etwas.
      if (first && first.kind !== 'prepare' && !(st.voiceClips && st.soundEnabled)) say(first.kind === 'work' && settings.announceNext ? `Runde 1 von ${values.rounds}` : PHASE_LABEL[first.kind] === 'Zeit' ? 'Los' : PHASE_LABEL[first.kind], getState().settings);
    } else if (snap.status === 'paused') {
      scheduled.current.clear();
      actions.setRun(mode, { ...run, pausedAt: null, pausedTotal: run.pausedTotal + (t - (run.pausedAt ?? t)) });
    } else if (snap.status === 'finished') {
      resetMarks();
      actions.setRun(mode, { startedAt: t, pausedAt: null, pausedTotal: 0 });
    }
    setNow(t);
  };
  const pause = () => {
    stopAll();
    scheduled.current.clear();
    actions.setRun(mode, { ...run, pausedAt: Date.now() });
  };
  const reset = () => {
    stopAll();
    resetMarks();
    actions.setRun(mode, idleRun());
    setNow(Date.now());
  };

  return { values, phases, snap, settings, start, pause, reset, flashKey };
}
