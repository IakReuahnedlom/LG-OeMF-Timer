import { useState } from 'react';
import { PHASE_LABEL, totalSeconds } from '../engine';
import { clock } from '../format';
import { PHASE_COLOR, pale } from '../theme';
import { actions, useStore } from '../store';
import { useTimer } from '../useTimer';
import type { Mode } from '../types';
import { Gear, Play, Reset, Sliders, Stop } from './Icons';

const TITLE: Record<Mode, string> = { tabata: 'Tabata', rounds: 'Runden', stopwatch: 'Stoppuhr' };

export function TimerScreen({ mode, active, onEdit, onSettings }: { mode: Mode; active: boolean; onEdit: () => void; onSettings: () => void }) {
  const { values, snap, settings, start, pause, reset, flashKey } = useTimer(mode, active);
  const selectedName = useStore((s) => s.presets.find((p) => p.id === s.selected[mode])?.name);
  const fmt = settings.timeFormat;
  const isDone = snap.status === 'finished';
  const kind = isDone ? 'done' : snap.phase?.kind ?? 'work';
  const c = PHASE_COLOR[kind];
  const bg = pale(c.bg, settings.paleColors);
  const nextColor = snap.next ? PHASE_COLOR[snap.next.kind] : PHASE_COLOR.done;
  const total = totalSeconds(mode, values);
  const [confirmReset, setConfirmReset] = useState(false);

  let bigLabel = isDone ? 'Fertig' : snap.phase ? PHASE_LABEL[snap.phase.kind] : '';
  let bigTime = isDone ? clock(snap.totalElapsedMs, fmt, false) : clock(snap.phaseRemainingMs, fmt);
  if (snap.phase?.kind === 'lap') {
    bigLabel = `Runde ${snap.lapNumber}`;
    bigTime = clock(snap.phaseElapsedMs, fmt, false);
  }

  let nextLabel = '';
  let nextTime = '';
  let nextBg = pale(nextColor.bg, settings.paleColors);
  let nextFg = nextColor.fg;
  if (isDone) {
    nextLabel = 'Gut gemacht!';
    nextTime = '';
    nextBg = '#1e1e1e'; nextFg = '#FF8F36';
  } else if (snap.phase?.kind === 'lap') {
    nextLabel = 'Nächstes Signal';
    nextTime = clock(snap.lapRemainingMs, fmt);
  } else if (snap.next?.kind === 'lap') {
    nextLabel = 'Zeit Runde';
    nextTime = clock(values.lapS * 1000, fmt);
  } else if (snap.next) {
    nextLabel = `Danach: ${PHASE_LABEL[snap.next.kind]}`;
    nextTime = clock(snap.next.durationMs, fmt);
  } else {
    nextLabel = 'Danach: Ende';
    nextTime = '';
    nextBg = '#1e1e1e'; nextFg = '#9AA1AA';
  }

  // Oben antippen: zwischen verstrichener und restlicher Zeit wechseln (Stoppuhr hat kein Ende)
  const canToggle = total != null;
  const showRemaining = canToggle && settings.headerTime === 'remaining';
  const headerValue = snap.status === 'ready'
    ? total != null ? clock(total * 1000, fmt) : ''
    : showRemaining ? clock(Math.max(0, total! * 1000 - snap.totalElapsedMs), fmt)
    : clock(snap.totalElapsedMs, fmt, false);
  const headerHint = snap.status === 'ready' ? (total != null ? 'Gesamt' : '') : showRemaining ? 'Restzeit' : 'Verstrichen';
  const toggleHeader = () => actions.setSettings({ headerTime: settings.headerTime === 'remaining' ? 'elapsed' : 'remaining' });

  const running = snap.status === 'running';
  const R = 58;
  const C = 2 * Math.PI * R;

  return (
    <section className="timer" style={{ ['--phase' as any]: c.bg }}>
      <header className="timer-head">
        <button className="icon-btn phase-tint" aria-label="Einstellungen" onClick={onSettings}><Gear /></button>
        <div className="timer-title phase-tint">
          <div className="t-name">{selectedName ?? TITLE[mode]}</div>
          {canToggle ? (
            <button className="t-total t-toggle" onClick={toggleHeader}
              aria-label={showRemaining ? 'Restzeit, antippen für verstrichene Zeit' : 'Verstrichene Zeit, antippen für Restzeit'}>
              {headerValue}{headerHint && <span className="t-hint"> {headerHint} ⇄</span>}
            </button>
          ) : (
            <div className="t-total">{headerValue}{headerHint && <span className="t-hint"> {headerHint}</span>}</div>
          )}
        </div>
        <button className="icon-btn phase-tint" aria-label="Timer einstellen" onClick={onEdit} disabled={running}><Sliders /></button>
      </header>

      <div className="panel big" style={{ background: bg, color: c.fg }}>
        <div className="big-label">{bigLabel}</div>
        <div className="big-time" style={{ fontSize: bigTime.length > 5 ? 'min(22vw, 17vh)' : undefined }}>{bigTime}</div>
        {flashKey > 0 && <div key={flashKey} className="flash" />}
      </div>

      <div className="panel next" style={{ background: nextBg, color: nextFg }}>
        <button className="reset-btn" aria-label="Zurücksetzen" onClick={() => (snap.status === 'running' ? setConfirmReset(true) : reset())}>
          <Reset />
        </button>
        <div className="next-label">{nextLabel}</div>
        {nextTime && <div className="next-time">{nextTime}</div>}
      </div>

      <div className="controls">
        <div className="counter">
          {mode !== 'stopwatch' && (<><div className="count orange">{snap.roundsLeft}</div><div className="count-label">Runden übrig</div></>)}
        </div>
        <div className="start-wrap">
          <button className={`start ${running ? 'is-running' : ''}`} onClick={running ? pause : start} aria-label={running ? 'Stopp' : 'Start'}>
            <svg className="ring" viewBox="0 0 132 132">
              <circle cx="66" cy="66" r={R} className="ring-bg" />
              {running && <circle cx="66" cy="66" r={R} className="ring-fg" strokeDasharray={C} strokeDashoffset={C * (1 - snap.progress)} />}
            </svg>
            <span className="start-icon">{running ? <Stop /> : <Play />}</span>
          </button>
          <div className="start-label phase-tint">{running ? 'Stopp' : snap.status === 'paused' ? 'Weiter' : isDone ? 'Nochmal' : 'Start'}</div>
        </div>
        <div className="counter">
          {mode === 'tabata' && (<><div className="count white">{snap.cyclesLeft}</div><div className="count-label">Zirkel übrig</div></>)}
        </div>
      </div>

      {confirmReset && (
        <div className="sheet-backdrop" onClick={() => setConfirmReset(false)}>
          <div className="confirm" onClick={(e) => e.stopPropagation()}>
            <p>Training abbrechen und auf Anfang setzen?</p>
            <div className="confirm-row">
              <button className="btn" onClick={() => setConfirmReset(false)}>Weiter trainieren</button>
              <button className="btn danger" onClick={() => { setConfirmReset(false); reset(); }}>Zurücksetzen</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
