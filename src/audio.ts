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

export type MusicMode = 'mix' | 'solo';
export const audioSessionSupported = () => typeof navigator !== 'undefined' && 'audioSession' in navigator;

export function applyAudioSession(mode: MusicMode) {
  const as = (navigator as any).audioSession;
  if (!as) return;
  // 'playback' spielt auch bei eingeschaltetem Stummschalter, 'ambient' mischt sich mit Musik, folgt aber dem Stummschalter.
  try { as.type = mode === 'mix' ? 'ambient' : 'playback'; } catch { /* ignorieren */ }
}

/** Muss aus einem Tipp heraus aufgerufen werden (iOS). */
let keepAlive: HTMLAudioElement | null = null;
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

export function unlock(settings: Settings) {
  const c = ensure();
  applyAudioSession(settings.musicMode);
  // Ohne audioSession-API (ältere iOS-Versionen) schaltet der Stummschalter Web Audio stumm.
  // Ein stilles HTML-Audio im Loop hebt das auf.
  if (!audioSessionSupported() && !keepAlive) {
    keepAlive = new Audio(SILENT_WAV);
    keepAlive.loop = true;
    keepAlive.setAttribute('playsinline', '');
    keepAlive.play().catch(() => { keepAlive = null; });
  }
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

/** Trillerpfeife: hoher Pfeifton, durch die Kugel in der Pfeife schnell "gerollt" (Amplituden- und Tonhöhen-Triller) plus etwas Luftrauschen. */
function trill(at: number, dur: number, gain = 0.45) {
  const c = ensure();
  const out = c.createGain();
  out.gain.setValueAtTime(0.0001, at);
  out.gain.exponentialRampToValueAtTime(gain, at + 0.015);
  out.gain.setValueAtTime(gain, at + Math.max(0.03, dur - 0.05));
  out.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  out.connect(master!);

  // Pfeifton (Grundton + leiser Oberton)
  const am = c.createGain();
  am.gain.value = 0.55;
  am.connect(out);
  const tones: [number, number][] = [[2750, 1], [5500, 0.18]];
  for (const [f, g] of tones) {
    const o = c.createOscillator();
    const og = c.createGain();
    og.gain.value = g;
    o.frequency.setValueAtTime(f, at);
    // Tonhöhen-Triller
    const fl = c.createOscillator();
    const fg = c.createGain();
    fl.frequency.value = 27;
    fg.gain.value = f * 0.07;
    fl.connect(fg).connect(o.frequency);
    o.connect(og).connect(am);
    for (const n of [o, fl]) { n.start(at); n.stop(at + dur + 0.05); live.add(n); n.onended = () => live.delete(n); }
  }
  // Lautstärke-Triller (die rollende Kugel)
  const al = c.createOscillator();
  const ag = c.createGain();
  al.type = 'square';
  al.frequency.value = 27;
  ag.gain.value = 0.42;
  al.connect(ag).connect(am.gain);
  al.start(at); al.stop(at + dur + 0.05); live.add(al); al.onended = () => live.delete(al);

  // Luftrauschen
  const len = Math.ceil(c.sampleRate * (dur + 0.05));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const n = c.createBufferSource();
  n.buffer = buf;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 2900;
  bp.Q.value = 3;
  const ng = c.createGain();
  ng.gain.value = 0.12;
  n.connect(bp).connect(ng).connect(am);
  n.start(at); n.stop(at + dur + 0.05); live.add(n); n.onended = () => live.delete(n);
}

/** Countdown-Piep, für alle Soundschemata gleich: klar und kurz. Die letzte Sekunde etwas höher. */
function countBeep(at: number, last: boolean) {
  tone(at, last ? 1320 : 1000, 0.14, { gain: 0.5 });
}

const SCHEMES: Record<SoundScheme, Record<'phase' | 'lap' | 'finish', (at: number) => void>> = {
  pfeife: {
    phase: (at) => trill(at, 0.9),
    lap: (at) => trill(at, 0.5),
    finish: (at) => { trill(at, 0.35); trill(at + 0.5, 0.35); trill(at + 1.0, 1.3); },
  },
  piep: {
    phase: (at) => tone(at, 1320, 0.6, { type: 'square', gain: 0.18 }),
    lap: (at) => tone(at, 1320, 0.3, { type: 'square', gain: 0.18 }),
    finish: (at) => { [0, 0.3, 0.6].forEach((d) => tone(at + d, 1320, 0.22, { type: 'square', gain: 0.18 })); },
  },
  glocke: {
    phase: (at) => { tone(at, 523, 1.6, { gain: 0.55, decay: true }); tone(at, 1046, 1.2, { gain: 0.2, decay: true }); },
    lap: (at) => tone(at, 784, 1.0, { gain: 0.5, decay: true }),
    finish: (at) => { [0, 0.4, 0.8].forEach((d, i) => tone(at + d, [523, 659, 784][i], 1.4, { gain: 0.5, decay: true })); },
  },
};

export function playAt(sound: Sound, at: number, s: Settings, lastCount = false) {
  ensure();
  master!.gain.value = s.volume;
  if (sound === 'tick') return tone(at, 1500, 0.025, { type: 'square', gain: 0.08 });
  if (sound === 'count') return countBeep(at, lastCount);
  SCHEMES[s.soundScheme][sound](at);
}

/** Probeton für die Einstellungen: kurzer Countdown, dann Signal. */
export function testSound(s: Settings) {
  unlock(s);
  const t = audioNow() + 0.1;
  [0, 1, 2].forEach((k) => playAt('count', t + k * 0.5, s, k === 2));
  playAt('phase', t + 1.5, s);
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
