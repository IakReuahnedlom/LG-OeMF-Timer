import type { Settings, SoundScheme } from './types';

type Sound = 'count' | 'phase' | 'finish' | 'tick' | 'lap';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const live = new Set<AudioScheduledSourceNode>();

function ensure(): AudioContext {
  if (!ctx) {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    ctx = new AC();
    master = ctx.createGain();
    master.connect(ctx.destination);
  }
  return ctx;
}

export type MusicMode = 'mix' | 'duck' | 'solo';
export const audioSessionSupported = () => typeof navigator !== 'undefined' && 'audioSession' in navigator;

export function applyAudioSession(mode: MusicMode) {
  const as = (navigator as any).audioSession;
  if (!as) return;
  try { as.type = mode === 'mix' ? 'ambient' : mode === 'duck' ? 'transient' : 'playback'; } catch { /* ignorieren */ }
}

/** Muss aus einem Tipp heraus aufgerufen werden (iOS). */
export function unlock(settings: Settings) {
  const c = ensure();
  applyAudioSession(settings.musicMode);
  if (c.state !== 'running') c.resume();
  const o = c.createOscillator();
  const g = c.createGain();
  g.gain.value = 0.0001;
  o.connect(g).connect(c.destination);
  o.start();
  o.stop(c.currentTime + 0.01);
  if ('speechSynthesis' in window && settings.voiceEnabled) {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  }
}

export function audioNow(): number { return ensure().currentTime; }

function tone(at: number, freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; vibrato?: number; decay?: boolean } = {}) {
  const c = ensure();
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? 'sine';
  o.frequency.setValueAtTime(freq, at);
  if (opts.vibrato) {
    const lfo = c.createOscillator();
    const lg = c.createGain();
    lfo.frequency.value = 28;
    lg.gain.value = opts.vibrato;
    lfo.connect(lg).connect(o.frequency);
    lfo.start(at);
    lfo.stop(at + dur + 0.05);
    live.add(lfo);
    lfo.onended = () => live.delete(lfo);
  }
  const peak = opts.gain ?? 0.5;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.01);
  if (opts.decay) g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  else {
    g.gain.setValueAtTime(peak, at + Math.max(0.02, dur - 0.03));
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  }
  o.connect(g).connect(master!);
  o.start(at);
  o.stop(at + dur + 0.02);
  live.add(o);
  o.onended = () => live.delete(o);
}

const SCHEMES: Record<SoundScheme, Record<Exclude<Sound, 'tick'>, (at: number) => void>> = {
  pfeife: {
    count: (at) => tone(at, 2900, 0.14, { vibrato: 120, gain: 0.35 }),
    phase: (at) => tone(at, 2900, 0.75, { vibrato: 160, gain: 0.4 }),
    lap: (at) => tone(at, 2900, 0.4, { vibrato: 160, gain: 0.4 }),
    finish: (at) => { [0, 0.45, 0.9].forEach((d) => tone(at + d, 2900, 0.35, { vibrato: 160, gain: 0.4 })); },
  },
  piep: {
    count: (at) => tone(at, 880, 0.12, { type: 'square', gain: 0.18 }),
    phase: (at) => tone(at, 1320, 0.6, { type: 'square', gain: 0.18 }),
    lap: (at) => tone(at, 1320, 0.3, { type: 'square', gain: 0.18 }),
    finish: (at) => { [0, 0.3, 0.6].forEach((d) => tone(at + d, 1320, 0.22, { type: 'square', gain: 0.18 })); },
  },
  glocke: {
    count: (at) => tone(at, 660, 0.35, { gain: 0.5, decay: true }),
    phase: (at) => { tone(at, 523, 1.6, { gain: 0.55, decay: true }); tone(at, 1046, 1.2, { gain: 0.2, decay: true }); },
    lap: (at) => tone(at, 784, 1.0, { gain: 0.5, decay: true }),
    finish: (at) => { [0, 0.4, 0.8].forEach((d, i) => tone(at + d, [523, 659, 784][i], 1.4, { gain: 0.5, decay: true })); },
  },
};

export function playAt(sound: Sound, at: number, s: Settings) {
  ensure();
  master!.gain.value = s.volume;
  if (sound === 'tick') return tone(at, 1500, 0.025, { type: 'square', gain: 0.08 });
  SCHEMES[s.soundScheme][sound](at);
}

export function stopAll() {
  live.forEach((n) => { try { n.stop(); } catch { /* schon beendet */ } });
  live.clear();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

// ---- Sprache ----

export function germanVoices(): SpeechSynthesisVoice[] {
  if (!('speechSynthesis' in window)) return [];
  return speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('de'));
}

export function say(text: string, s: Settings) {
  if (!s.voiceEnabled || !('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'de-DE';
  const v = germanVoices().find((x) => x.voiceURI === s.voiceURI);
  if (v) u.voice = v;
  u.volume = Math.min(1, s.volume + 0.2);
  u.rate = 1.05;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}
