import { useMemo, useState } from 'react';
import { totalSeconds } from '../engine';
import { clock, short } from '../format';
import { actions, useStore } from '../store';
import { PHASE_COLOR } from '../theme';
import type { Mode, Preset, TimerValues } from '../types';
import { Check, Chevron, Edit, Plus } from './Icons';
import { NameSheet, Picker, type PickerSpec } from './Picker';

type Field = keyof TimerValues;
interface Row { field: Field; label: string; hint: (v: TimerValues) => string; color: string; kind: 'duration' | 'count'; min: number; max: number }

const ROWS: Record<Field, Row> = {
  prepareS: { field: 'prepareS', label: 'Vorbereitung', hint: () => 'Countdown vor dem Start', color: PHASE_COLOR.prepare.bg, kind: 'duration', min: 0, max: 3599 },
  workS: { field: 'workS', label: 'Aktivität', hint: () => 'Übungen so lange ausführen', color: PHASE_COLOR.work.bg, kind: 'duration', min: 1, max: 5999 },
  restS: { field: 'restS', label: 'Pause', hint: () => 'Pause zwischen den Runden', color: PHASE_COLOR.rest.bg, kind: 'duration', min: 0, max: 5999 },
  rounds: { field: 'rounds', label: 'Runden', hint: () => 'Eine Runde ist Übung + Pause', color: '#FF8F36', kind: 'count', min: 1, max: 99 },
  cycles: { field: 'cycles', label: 'Zirkel', hint: (v) => `Ein Zirkel ist ${v.rounds} ${v.rounds === 1 ? 'Runde' : 'Runden'}`, color: '#FFFFFF', kind: 'count', min: 1, max: 99 },
  cycleRestS: { field: 'cycleRestS', label: 'Pause zwischen Zirkeln', hint: () => 'Erholungsintervall', color: PHASE_COLOR.cycleRest.bg, kind: 'duration', min: 0, max: 5999 },
  cooldownS: { field: 'cooldownS', label: 'Abklingzeit', hint: () => 'Abklingzeit nach dem Training', color: PHASE_COLOR.cooldown.bg, kind: 'duration', min: 0, max: 5999 },
  lapS: { field: 'lapS', label: 'Zeit Runde', hint: () => 'Signal nach jeder Runde', color: PHASE_COLOR.work.bg, kind: 'duration', min: 1, max: 3599 },
};

const FIELDS: Record<Mode, Field[]> = {
  tabata: ['prepareS', 'workS', 'restS', 'rounds', 'cycles', 'cycleRestS', 'cooldownS'],
  rounds: ['prepareS', 'workS', 'restS', 'rounds', 'cooldownS'],
  stopwatch: ['prepareS', 'lapS'],
};
const TITLE: Record<Mode, string> = { tabata: 'Tabata', rounds: 'Runden', stopwatch: 'Stoppuhr' };

const pick = (p: Preset): TimerValues => ({
  prepareS: p.prepareS, workS: p.workS, restS: p.restS, rounds: p.rounds, cycles: p.cycles,
  cycleRestS: p.cycleRestS, cooldownS: p.cooldownS, lapS: p.lapS,
});

export function Editor({ mode, onClose }: { mode: Mode; onClose: () => void }) {
  const stored = useStore((s) => s.draft[mode]);
  const storedSel = useStore((s) => s.selected[mode]);
  const allPresets = useStore((s) => s.presets);
  const presets = useMemo(() => allPresets.filter((p) => p.mode === mode), [allPresets, mode]);
  const [vals, setVals] = useState<TimerValues>(stored);
  const [sel, setSel] = useState<string | null>(storedSel);
  const [picker, setPicker] = useState<Row | null>(null);
  const [naming, setNaming] = useState<null | { id: string | null; initial: string }>(null);
  const [editing, setEditing] = useState(false);
  const total = totalSeconds(mode, vals);

  const save = () => { actions.applyDraft(mode, vals, sel); onClose(); };

  return (
    <div className="screen editor">
      <header className="bar">
        <button className="link muted" onClick={onClose}>Abbruch</button>
        <h2>{TITLE[mode]}</h2>
        <button className="link accent" onClick={save}>Speichern</button>
      </header>
      <div className="scroll">
        <div className="section-head">Intervalle{total != null && <span className="section-sub"> · gesamt {clock(total * 1000)}</span>}</div>
        {FIELDS[mode].map((f) => {
          const r = ROWS[f];
          return (
            <button key={f} className="row" onClick={() => setPicker(r)}>
              <span className="dot" style={{ background: r.color }} />
              <span className="row-text"><span className="row-label">{r.label}</span><span className="row-hint">{r.hint(vals)}</span></span>
              <span className="row-value">{r.kind === 'count' ? vals[f] : short(vals[f])}</span>
              <Chevron />
            </button>
          );
        })}

        <button className="wide-btn" onClick={() => setNaming({ id: null, initial: '' })}><Plus /> Als neues Training speichern</button>

        <div className="section-head with-icon">
          Meine Trainings
          {presets.length > 0 && <button className={`icon-btn small ${editing ? 'accent' : ''}`} aria-label="Trainings bearbeiten" onClick={() => setEditing((e) => !e)}><Edit /></button>}
        </div>
        {presets.length === 0 && <p className="empty">Noch keine Trainings gespeichert. Stell oben die Zeiten ein und tippe auf „Als neues Training speichern“.</p>}
        {presets.map((p) => {
          const active = p.id === sel;
          return (
            <div key={p.id} className={`card ${active ? 'active' : ''}`} onClick={() => { if (!editing) { setSel(p.id); setVals(pick(p)); } }}>
              <div className="card-name">{p.name}</div>
              <div className="card-grid">
                {FIELDS[mode].map((f) => (
                  <div key={f} className="card-cell"><span>{ROWS[f].label === 'Pause zwischen Zirkeln' ? 'Pause ZZ' : ROWS[f].label}</span><b>{ROWS[f].kind === 'count' ? p[f] : short(p[f])}</b></div>
                ))}
              </div>
              {editing ? (
                <div className="card-actions">
                  <button className="btn" onClick={(e) => { e.stopPropagation(); setNaming({ id: p.id, initial: p.name }); }}>Umbenennen</button>
                  <button className="btn danger" onClick={(e) => { e.stopPropagation(); if (confirm(`„${p.name}“ löschen?`)) { actions.deletePreset(p.id); if (sel === p.id) setSel(null); } }}>Löschen</button>
                </div>
              ) : (
                <span className={`check ${active ? 'on' : ''}`}>{active && <Check />}</span>
              )}
            </div>
          );
        })}
        {sel && <p className="note">Änderungen an den Intervallen werden beim Speichern auch im gewählten Training übernommen.</p>}
      </div>

      {picker && (
        <Picker
          spec={{ title: picker.label, kind: picker.kind, value: vals[picker.field], min: picker.min, max: picker.max } as PickerSpec}
          onClose={() => setPicker(null)}
          onDone={(v) => { setVals((x) => ({ ...x, [picker.field]: v })); setPicker(null); }}
        />
      )}
      {naming && (
        <NameSheet
          title={naming.id ? 'Umbenennen' : 'Neues Training'}
          initial={naming.initial}
          onClose={() => setNaming(null)}
          onDone={(name) => {
            if (naming.id) actions.renamePreset(naming.id, name);
            else { const p = actions.addPreset(mode, name, vals); setSel(p.id); }
            setNaming(null);
          }}
        />
      )}
    </div>
  );
}
