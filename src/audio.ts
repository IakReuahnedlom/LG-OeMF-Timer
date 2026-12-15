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

/** Rauschen (für Luft in Pfeifen) */
function noise(at: number, dur: number, freq: number, q: number, gain: number, dest: AudioNode) {
  const c = ensure();
  const len = Math.ceil(c.sampleRate * (dur + 0.05));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const n = c.createBufferSource();
  n.buffer = buf;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
  const g = c.createGain(); g.gain.value = gain;
  n.connect(bp).connect(g).connect(dest);
  n.start(at); n.stop(at + dur + 0.05); live.add(n); n.onended = () => live.delete(n);
}

/** Hüllkurve: schneller Anstieg, halten, kurzes Ausklingen (oder langes bei decay) */
function env(at: number, dur: number, gain: number, decay = false, attack = 0.012): GainNode {
  const c = ensure();
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + attack);
  if (decay) g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  else { g.gain.setValueAtTime(gain, at + Math.max(attack + 0.01, dur - 0.06)); g.gain.exponentialRampToValueAtTime(0.0001, at + dur); }
  g.connect(master!);
  return g;
}

function osc(at: number, dur: number, type: OscillatorType, freq: number, dest: AudioNode, gain = 1, vib?: { rate: number; depth: number }) {
  const c = ensure();
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  const g = c.createGain(); g.gain.value = gain;
  o.connect(g).connect(dest);
  const nodes: AudioScheduledSourceNode[] = [o];
  if (vib) {
    const l = c.createOscillator(); const lg = c.createGain();
    l.frequency.value = vib.rate; lg.gain.value = vib.depth;
    l.connect(lg).connect(o.frequency); nodes.push(l);
  }
  for (const n of nodes) { n.start(at); n.stop(at + dur + 0.05); live.add(n); n.onended = () => live.delete(n); }
  return o;
}

/** Gleichmäßiger Pfeifton ohne Triller (Schiedsrichter- oder Sportpfeife) */
function steadyWhistle(at: number, dur: number, freq = 3100) {
  const e = env(at, dur, 0.42);
  osc(at, dur, 'sine', freq, e, 1, { rate: 5.5, depth: freq * 0.006 });
  osc(at, dur, 'sine', freq * 2, e, 0.12);
  noise(at, dur, freq, 4, 0.1, e);
}

/** Gong: tiefer Ton mit unharmonischen Obertönen, langes Ausklingen */
function gong(at: number, dur = 3) {
  const e = env(at, dur, 0.6, true, 0.005);
  [[150, 1], [150 * 2.32, 0.5], [150 * 3.9, 0.32], [150 * 5.4, 0.2], [150 * 7.1, 0.12]].forEach(([f, g]) => {
    const o = osc(at, dur, 'sine', f, e, g, { rate: 3, depth: f * 0.004 });
    o.frequency.exponentialRampToValueAtTime(f * 0.985, at + dur);
  });
}

/** Summer: Rechteck, im Netztakt gepulst; mechanisch = tiefer, rauer, durch Tiefpass */
function buzzer(at: number, dur: number, mech: boolean) {
  const c = ensure();
  const e = env(at, dur, mech ? 0.5 : 0.22);
  const am = c.createGain(); am.gain.value = 0.6; am.connect(e);
  if (mech) {
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800; lp.connect(am);
    osc(at, dur, 'sawtooth', 110, lp, 1);
    osc(at, dur, 'square', 220, lp, 0.5);
  } else {
    osc(at, dur, 'square', 740, am, 1);
  }
  const l = c.createOscillator(); const lg = c.createGain();
  l.type = 'square'; l.frequency.value = mech ? 50 : 16; lg.gain.value = 0.4;
  l.connect(lg).connect(am.gain);
  l.start(at); l.stop(at + dur + 0.05); live.add(l); l.onended = () => live.delete(l);
}

/** Tröte wie in der Eishalle: tiefer, voller Akkord */
function horn(at: number, dur: number) {
  const c = ensure();
  const e = env(at, dur, 0.35, false, 0.06);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.connect(e);
  [233, 294, 349, 466].forEach((f, i) => osc(at, dur, 'sawtooth', f, lp, i === 0 ? 1 : 0.7, { rate: 4, depth: 1.5 }));
}

/** Aufsteigendes Drei-Ton-Signal */
function signal(at: number) {
  [880, 1175, 1760].forEach((f, i) => tone(at + i * 0.16, f, 0.15, { gain: 0.45 }));
}

interface Scheme { label: string; sig: (at: number) => void; len: number; repeatFinish: boolean }

export const SCHEMES: Record<SoundScheme, Scheme> = {
  pfeife: { label: 'Trillerpfeife', sig: (at) => trill(at, 0.9), len: 0.9, repeatFinish: true },
  'schiri-lang': { label: 'Lange Schiedsrichterpfeife', sig: (at) => steadyWhistle(at, 1.3), len: 1.3, repeatFinish: false },
  'schiri-pfiff': { label: 'Schiedsrichterpfiff (2×)', sig: (at) => { trill(at, 0.22); trill(at + 0.32, 0.45); }, len: 0.8, repeatFinish: true },
  sportpfeife: { label: 'Sportpfeife', sig: (at) => steadyWhistle(at, 0.6, 2600), len: 0.6, repeatFinish: true },
  signal: { label: 'Sport-Signal', sig: signal, len: 0.5, repeatFinish: true },
  gong: { label: 'Gong', sig: (at) => gong(at), len: 2.5, repeatFinish: false },
  glocke: { label: 'Glocke', sig: (at) => { tone(at, 523, 1.6, { gain: 0.55, decay: true }); tone(at, 1046, 1.2, { gain: 0.2, decay: true }); }, len: 1.2, repeatFinish: true },
  summer: { label: 'Elektronischer Summer', sig: (at) => buzzer(at, 0.8, false), len: 0.8, repeatFinish: true },
  'summer-mech': { label: 'Elektromechanischer Summer', sig: (at) => buzzer(at, 1.0, true), len: 1.0, repeatFinish: true },
  horn: { label: 'Hallen-Tröte', sig: (at) => horn(at, 1.4), len: 1.4, repeatFinish: false },
  piep: { label: 'Piepton', sig: (at) => tone(at, 1320, 0.6, { type: 'square', gain: 0.18 }), len: 0.6, repeatFinish: true },
  bleep: { label: 'Bleep (1 kHz)', sig: (at) => tone(at, 1000, 0.8, { gain: 0.45 }), len: 0.8, repeatFinish: true },
};

function playScheme(id: SoundScheme, kind: 'phase' | 'lap' | 'finish', at: number) {
  const sc = SCHEMES[id] ?? SCHEMES.pfeife;
  if (kind !== 'finish') return sc.sig(at);
  if (!sc.repeatFinish) return sc.sig(at);
  for (let k = 0; k < 3; k++) sc.sig(at + k * (sc.len + 0.15));
}

/** Vorhören eines Schemas (aus einem Tipp heraus) */
export function previewScheme(id: SoundScheme, s: Settings) {
  unlock(s);
  ensure();
  master!.gain.value = s.volume;
  stopAll();
  playScheme(id, 'phase', audioNow() + 0.05);
}

export function playAt(sound: Sound, at: number, s: Settings, lastCount = false) {
  ensure();
  master!.gain.value = s.volume;
  if (sound === 'tick') return tone(at, 1500, 0.025, { type: 'square', gain: 0.08 });
  if (sound === 'count') return countBeep(at, lastCount);
  playScheme(s.soundScheme, sound, at);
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
