export type Mode = 'tabata' | 'rounds' | 'stopwatch';

/** Werte eines Timers. Zeiten in Sekunden. */
export interface TimerValues {
  prepareS: number;
  workS: number;
  restS: number;
  rounds: number;
  cycles: number;
  cycleRestS: number;
  cooldownS: number;
  lapS: number;
}

export interface Preset extends TimerValues {
  id: string;
  mode: Mode;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export type PhaseKind = 'prepare' | 'work' | 'rest' | 'cycleRest' | 'cooldown' | 'lap';

export interface Phase {
  kind: PhaseKind;
  durationMs: number; // Infinity für die offene Stoppuhr
  round: number;
  cycle: number;
}

/** phases: bei jedem Phasenwechsel · workout: nur wenn das Training losgeht und wenn es endet */
export type WhistleAt = 'phases' | 'workout';

export type SoundScheme =
  | 'pfeife' | 'schiri-lang' | 'schiri-pfiff' | 'sportpfeife' | 'signal'
  | 'gong' | 'glocke' | 'summer' | 'summer-mech' | 'horn' | 'piep' | 'bleep';
export type TimeFormat = 'mm:ss' | 'm:ss';

export interface Settings {
  soundEnabled: boolean;
  /** Jubelnde Menge und "Yeah! Great job!" ganz am Ende */
  cheer: boolean;
  soundScheme: SoundScheme;
  volume: number;
  voiceEnabled: boolean;
  voiceURI: string | null;
  announceNext: boolean;
  musicMode: 'mix' | 'solo';
  ticking: boolean;
  /** Wann die Pfeife (bzw. das gewählte Signal) ertönt */
  whistleAt: WhistleAt;
  /** Auch schon beim Drücken auf Start pfeifen (vor der Vorbereitung) */
  whistleOnStart: boolean;
  /** Aufgenommene Ansagen des Vereins abspielen */
  voiceClips: boolean;
  /** Töne so viel früher abspielen (Bluetooth-Verzögerung ausgleichen) */
  btDelayMs: number;
  vibration: boolean;
  screenFlash: boolean;
  paleColors: boolean;
  timeFormat: TimeFormat;
  /** Oben im Timer: verstrichene oder restliche Gesamtzeit */
  headerTime: 'elapsed' | 'remaining';
}

export const DEFAULT_SETTINGS: Settings = {
  soundEnabled: true,
  cheer: true,
  soundScheme: 'pfeife',
  volume: 0.7,
  voiceEnabled: false,
  voiceURI: null,
  announceNext: true,
  musicMode: 'mix',
  ticking: false,
  whistleAt: 'phases',
  whistleOnStart: false,
  voiceClips: true,
  btDelayMs: 0,
  vibration: false,
  screenFlash: false,
  paleColors: false,
  timeFormat: 'mm:ss',
  headerTime: 'elapsed',
};
