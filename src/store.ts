import { MAX_BT_DELAY, SCHEMES } from './audio';
import { useSyncExternalStore } from 'react';
import { idleRun, type Run } from './engine';
import { DEFAULT_SETTINGS, type Mode, type Preset, type Settings, type TimerValues } from './types';

const KEY = 'oemf-timer:v1';

export interface State {
  settings: Settings;
  presets: Preset[];
  draft: Record<Mode, TimerValues>;
  selected: Record<Mode, string | null>;
  runs: Record<Mode, Run>;
  /** Die früher mitgelieferten Beispiel-Trainings wurden einmalig entfernt */
  seedsRemoved?: boolean;
  /** Einmalig auf „Mit Musik mischen“ umgestellt, damit Spotify weiterläuft */
  musicMixSet?: boolean;
}

const v = (p: Partial<TimerValues>): TimerValues => ({
  prepareS: 0, workS: 30, restS: 0, rounds: 1, cycles: 1, cycleRestS: 0, cooldownS: 0, lapS: 10, ...p,
});

const now = () => new Date().toISOString();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));

function defaults(): State {
  return {
    settings: { ...DEFAULT_SETTINGS },
    presets: [],
    seedsRemoved: true,
    musicMixSet: true,
    draft: {
      tabata: v({ prepareS: 15, workS: 40, restS: 20, rounds: 8, cycles: 4, cycleRestS: 135 }),
      rounds: v({ prepareS: 0, workS: 480, restS: 0, rounds: 12 }),
      stopwatch: v({ prepareS: 5, lapS: 10 }),
    },
    selected: { tabata: null, rounds: null, stopwatch: null },
    runs: { tabata: idleRun(), rounds: idleRun(), stopwatch: idleRun() },
  };
}

function migrateSettings(x: Settings): Settings {
  // Version 1.0 kannte 'duck'; das folgte auf dem iPhone dem Stummschalter. Jetzt: immer hörbar.
  if ((x.musicMode as string) !== 'mix' && x.musicMode !== 'solo') x.musicMode = 'mix';
  if (!(x.soundScheme in SCHEMES)) x.soundScheme = 'pfeife';
  // Computerstimme (iPhone-Stimmen) ist vorerst ausgebaut; nur die eigenen Aufnahmen sprechen
  x.voiceEnabled = false;
  if (x.headerTime !== 'remaining') x.headerTime = 'elapsed';
  x.btDelayMs = Math.max(0, Math.min(MAX_BT_DELAY, Math.round(+x.btDelayMs || 0)));
  return x;
}

const OLD_SEEDS = ['Tabata klassisch', 'Spontan', '1 Runde | 5 Inseln | 4 Stationen: 3x 30/15'];

function load(): State {
  const d = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const s = JSON.parse(raw) as Partial<State>;
    let presets = s.presets ?? d.presets;
    let selected = { ...d.selected, ...s.selected };
    if (!s.seedsRemoved) {
      // Beispiel-Trainings aus den ersten Versionen einmalig rausnehmen; eigene bleiben.
      const gone = new Set(presets.filter((p) => OLD_SEEDS.includes(p.name)).map((p) => p.id));
      presets = presets.filter((p) => !gone.has(p.id));
      selected = Object.fromEntries(Object.entries(selected).map(([m, id]) => [m, id && gone.has(id) ? null : id])) as State['selected'];
    }
    const settings = migrateSettings({ ...d.settings, ...s.settings });
    // Früher war „Immer hörbar“ voreingestellt, das hält Spotify an. Einmalig auf Mischen stellen.
    if (!s.musicMixSet) settings.musicMode = 'mix';
    return {
      seedsRemoved: true,
      musicMixSet: true,
      settings,
      presets,
      draft: { ...d.draft, ...s.draft },
      selected,
      runs: { ...d.runs, ...s.runs },
    };
  } catch {
    return d;
  }
}

let state: State = typeof localStorage === 'undefined' ? defaults() : load();
// Bereinigten Stand gleich sichern, damit die alten Beispiele auch gespeichert weg sind
try { if (localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* egal */ }
const listeners = new Set<() => void>();

export function getState() { return state; }

export function setState(fn: (s: State) => State) {
  state = fn(state);
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* voll oder privat */ }
  listeners.forEach((l) => l());
}

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => sel(state),
  );
}

// ---- Aktionen ----

export const actions = {
  setRun(mode: Mode, run: Run) {
    setState((s) => ({ ...s, runs: { ...s.runs, [mode]: run } }));
  },
  applyDraft(mode: Mode, values: TimerValues, selectedId: string | null) {
    setState((s) => ({
      ...s,
      draft: { ...s.draft, [mode]: values },
      selected: { ...s.selected, [mode]: selectedId },
      runs: { ...s.runs, [mode]: idleRun() },
      presets: s.presets.map((p) => (p.id === selectedId ? { ...p, ...values, updatedAt: now() } : p)),
    }));
  },
  addPreset(mode: Mode, name: string, values: TimerValues): Preset {
    const p: Preset = { id: uid(), mode, name: name.trim(), ...values, createdAt: now(), updatedAt: now() };
    setState((s) => ({ ...s, presets: [...s.presets, p] }));
    return p;
  },
  renamePreset(id: string, name: string) {
    setState((s) => ({ ...s, presets: s.presets.map((p) => (p.id === id ? { ...p, name: name.trim(), updatedAt: now() } : p)) }));
  },
  deletePreset(id: string) {
    setState((s) => ({
      ...s,
      presets: s.presets.filter((p) => p.id !== id),
      selected: Object.fromEntries(Object.entries(s.selected).map(([m, sid]) => [m, sid === id ? null : sid])) as State['selected'],
    }));
  },
  setSettings(patch: Partial<Settings>) {
    setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  },
  exportJson(): string {
    const { settings, presets, draft, selected } = state;
    return JSON.stringify({ app: 'lg-oemf-timer', version: 1, settings, presets, draft, selected }, null, 2);
  },
  importJson(text: string) {
    const d = JSON.parse(text);
    if (d.app !== 'lg-oemf-timer') throw new Error('Keine Timer-Sicherung');
    setState((s) => ({
      ...s,
      settings: { ...s.settings, ...d.settings },
      presets: Array.isArray(d.presets) ? d.presets : s.presets,
      draft: { ...s.draft, ...d.draft },
      selected: { ...s.selected, ...d.selected },
    }));
  },
};
