import type { Settings, SoundScheme } from './types';

type Sound = 'count' | 'phase' | 'finish' | 'tick' | 'lap' | VoiceKey;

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
  if (c.state !== 'running') c.resume().catch(() => {});
  primeClips();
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

// ---- Jubel am Ende ----

/** Länge des Phasen-Signals in Sekunden (damit eine Ansage erst danach kommt) */
export function signalLength(id: SoundScheme): number { return (SCHEMES[id] ?? SCHEMES.pfeife).len; }

/** Länge des Schluss-Signals in Sekunden, damit der Jubel danach einsetzt */
export function finishLength(id: SoundScheme): number {
  const sc = SCHEMES[id] ?? SCHEMES.pfeife;
  return sc.repeatFinish ? 3 * sc.len + 2 * 0.15 : sc.len;
}

const CHEER_S = 5;

/** Applaus: viele kurze Klatscher, direkt in einen Puffer gerechnet */
function applause(at: number, dur: number, dest: AudioNode) {
  const c = ensure();
  const sr = c.sampleRate;
  const len = Math.ceil(sr * dur);
  const buf = c.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    const claps = Math.floor(dur * 45);
    for (let k = 0; k < claps; k++) {
      const start = Math.floor(Math.random() * (len - sr * 0.03));
      const n = Math.floor(sr * (0.008 + Math.random() * 0.014));
      const amp = 0.25 + Math.random() * 0.5;
      for (let i = 0; i < n; i++) d[start + i] += (Math.random() * 2 - 1) * amp * Math.exp(-i / (n / 4));
    }
  }
  const src = c.createBufferSource(); src.buffer = buf;
  const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
  src.connect(hp).connect(dest);
  src.start(at); live.add(src); src.onended = () => live.delete(src);
}

/** Ein einzelner Rufer: "Wooo!"/"Yeeah!" aus Sägezahn und zwei Formantfiltern */
function shouter(at: number, dest: AudioNode) {
  const c = ensure();
  const f0 = 170 + Math.random() * 260;
  const dur = 0.7 + Math.random() * 1.6;
  const o = c.createOscillator(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0 * 0.8, at);
  o.frequency.exponentialRampToValueAtTime(f0 * (1.15 + Math.random() * 0.3), at + 0.18);
  o.frequency.exponentialRampToValueAtTime(f0 * 0.7, at + dur);
  const vib = c.createOscillator(); const vg = c.createGain();
  vib.frequency.value = 5 + Math.random() * 3; vg.gain.value = f0 * 0.03;
  vib.connect(vg).connect(o.frequency);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(0.05 + Math.random() * 0.05, at + 0.08);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  const pan = c.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - 0.8;
  const vowel = Math.random() < 0.5 ? [450, 850] : [650, 1700];
  for (const [i, f] of vowel.entries()) {
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * (0.9 + Math.random() * 0.2); bp.Q.value = 5;
    const fg = c.createGain(); fg.gain.value = i === 0 ? 1 : 0.6;
    o.connect(bp).connect(fg).connect(g);
  }
  g.connect(pan).connect(dest);
  for (const n of [o, vib]) { n.start(at); n.stop(at + dur + 0.05); live.add(n); n.onended = () => live.delete(n); }
}

/** Jubelnde Menge: Grölen, Rufe und Applaus, schwillt an und klingt aus */
export function cheerAt(at: number, dur = CHEER_S) {
  const c = ensure();
  const bus = c.createGain();
  bus.gain.setValueAtTime(0.0001, at);
  bus.gain.exponentialRampToValueAtTime(1, at + 0.35);
  bus.gain.setValueAtTime(1, at + dur * 0.45);
  bus.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  bus.connect(master!);
  // Grundrauschen der Menge, langsam wogend
  const roar = c.createGain(); roar.gain.value = 0.35; roar.connect(bus);
  noise(at, dur, 700, 0.8, 1, roar);
  noise(at, dur, 1900, 1.2, 0.45, roar);
  const lfo = c.createOscillator(); const lg = c.createGain();
  lfo.frequency.value = 0.9; lg.gain.value = 0.12;
  lfo.connect(lg).connect(roar.gain);
  lfo.start(at); lfo.stop(at + dur); live.add(lfo); lfo.onended = () => live.delete(lfo);
  for (let k = 0; k < 26; k++) shouter(at + Math.random() * dur * 0.55, bus);
  const clap = c.createGain(); clap.gain.value = 0.55; clap.connect(bus);
  applause(at + 0.2, dur - 0.2, clap);
}

let shoutTimer: number | undefined;

function englishVoice(): SpeechSynthesisVoice | undefined {
  const v = speechSynthesis.getVoices().filter((x) => x.lang.toLowerCase().startsWith('en'));
  return v.find((x) => x.lang === 'en-US') ?? v[0];
}

/** "Yeah! Great job!" nach delayMs rufen (unabhängig von der Sprachansage) */
export function shoutAfter(delayMs: number, s: Settings) {
  if (!('speechSynthesis' in window)) return;
  clearTimeout(shoutTimer);
  shoutTimer = window.setTimeout(() => {
    const u = new SpeechSynthesisUtterance('Yeah! Great job!');
    u.lang = 'en-US';
    const v = englishVoice();
    if (v) u.voice = v;
    u.volume = 1; u.rate = 1.05; u.pitch = 1.3;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }, delayMs);
}

/** Jubel zum Anhören in den Einstellungen */
export function testCheer(s: Settings) {
  unlock(s);
  ensure();
  master!.gain.value = s.volume;
  stopAll();
  cheerAt(audioNow() + 0.05);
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
  if (sound !== 'phase' && sound !== 'lap' && sound !== 'finish') return; // Aufnahmen laufen nur über <audio>
  playScheme(s.soundScheme, sound, at);
  if (sound === 'finish' && synthCheer(s)) cheerAt(at + finishLength(s.soundScheme) + 0.1);
}

/** Probeton für die Einstellungen: kurzer Countdown, dann Signal. */
export function testSound(s: Settings) {
  unlock(s);
  const t = audioNow() + 0.1;
  [0, 1, 2].forEach((k) => playAt('count', t + k * 0.5, s, k === 2));
  playAt('phase', t + 1.5, s);
}

export function stopAll() {
  clearTimeout(shoutTimer);
  cueTimers.forEach((t) => clearTimeout(t));
  cueTimers.clear();
  Object.values(clips).forEach((els) => els?.forEach((e) => { try { e.pause(); } catch { /* egal */ } }));
  live.forEach((n) => { try { n.stop(); } catch { /* schon beendet */ } });
  live.clear();
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

// ---- Sprache ----

export function germanVoices(): SpeechSynthesisVoice[] {
  if (!('speechSynthesis' in window)) return [];
  return speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('de'));
}

function voiceQuality(v: SpeechSynthesisVoice): string {
  const u = v.voiceURI.toLowerCase();
  if (u.includes('premium')) return 'Premium';
  if (u.includes('enhanced')) return 'Erweitert';
  if (u.includes('siri')) return 'Siri';
  return '';
}

/** Deutsche Stimmen für die Auswahl: gleiche Namen bekommen Qualität/Land dazu, echte Doppelte fliegen raus. */
export function germanVoiceOptions(): [string, string][] {
  const vs = germanVoices();
  const count = new Map<string, number>();
  vs.forEach((v) => count.set(v.name, (count.get(v.name) ?? 0) + 1));
  const seen = new Set<string>();
  const out: [string, string][] = [];
  for (const v of vs) {
    let label = v.name;
    if ((count.get(v.name) ?? 0) > 1) {
      const q = voiceQuality(v);
      const region = v.lang.replace('_', '-').split('-')[1]?.toUpperCase();
      const extra = [q, region && region !== 'DE' ? region : ''].filter(Boolean).join(', ');
      label = extra ? `${v.name} (${extra})` : `${v.name} (Standard)`;
    }
    if (seen.has(label)) continue;
    seen.add(label);
    out.push([v.voiceURI, label]);
  }
  return out.sort((a, b) => a[1].localeCompare(b[1], 'de'));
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

// ---- Timer-Töne über <audio>-Elemente ----
// Auf dem iPhone legt die Sprachausgabe Web Audio still, sobald eine Ansage läuft. Deshalb werden die Signale
// vorab in kleine WAV-Dateien gerechnet und im Timer über <audio>-Elemente abgespielt; die vertragen sich
// mit der Sprachausgabe. Web Audio bleibt nur als Rückfall, falls etwas davon nicht klappt.

type ClipKey = 'count' | 'countLast' | 'phase' | 'lap' | 'finish' | 'tick' | VoiceKey;
type VoiceKey = 'say20' | 'say10' | 'go' | 'pauseZZ' | 'lastRound' | 'done';
const CLIP_KEYS: Exclude<ClipKey, VoiceKey>[] = ['count', 'countLast', 'phase', 'lap', 'finish', 'tick'];
/** Aufgenommene Ansagen (public/sounds), ebenfalls mit LEAD Sekunden Stille vorn */
const VOICE_FILES: Record<VoiceKey, string> = {
  say20: 'noch-20.mp3', say10: 'noch-10.mp3', go: 'los.mp3',
  pauseZZ: 'pause-zz.mp3', lastRound: 'letzte-runde.mp3', done: 'geschafft.mp3',
};
/** Erzeugter Jubel nur, wenn nicht eure Aufnahme mit Jubel kommt */
export const synthCheer = (s: Settings) => s.cheer && !s.voiceClips;
const VOICE_KEYS = Object.keys(VOICE_FILES) as VoiceKey[];
const isVoice = (k: ClipKey): k is VoiceKey => k in VOICE_FILES;
/** Stille am Anfang jeder Datei: Puffer fürs Freischalten per Tipp; beim echten Abspielen wird sie übersprungen */
const LEAD = 0.3;
const clips: Partial<Record<ClipKey, HTMLAudioElement[]>> = {};
const rr: Partial<Record<ClipKey, number>> = {};
const cueTimers = new Set<number>();
let wantedSig = '';
let readySig = '';
let renderJob = 0;

function elements(k: ClipKey): HTMLAudioElement[] {
  if (!clips[k]) {
    // Aufnahmen überschneiden sich nie: ein Element reicht, dann kann auch nichts doppelt laufen
    clips[k] = (isVoice(k) ? [0] : [0, 1]).map(() => {
      const e = new Audio();
      e.preload = 'auto';
      e.setAttribute('playsinline', '');
      e.addEventListener('playing', () => {
        const since = pendingAt.get(e);
        if (since != null) { pendingAt.delete(e); const ms = Math.round(performance.now() - since); if (ms > 150) log(`${k}: spielt erst nach ${ms} ms`); }
      });
      if (isVoice(k)) setSrc(e, voiceBlobs[k] ?? `${import.meta.env.BASE_URL}sounds/${VOICE_FILES[k]}`);
      return e;
    });
  }
  return clips[k]!;
}

function toWav(b: AudioBuffer): Blob {
  const ch = b.numberOfChannels, n = b.length, sr = b.sampleRate;
  const data = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) data.setUint8(o + i, t.charCodeAt(i)); };
  str(0, 'RIFF'); data.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, ch, true);
  data.setUint32(24, sr, true); data.setUint32(28, sr * ch * 2, true); data.setUint16(32, ch * 2, true); data.setUint16(34, 16, true);
  str(36, 'data'); data.setUint32(40, n * ch * 2, true);
  const chans = Array.from({ length: ch }, (_, i) => b.getChannelData(i));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    const v = Math.max(-1, Math.min(1, chans[c][i]));
    data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2;
  }
  return new Blob([data], { type: 'audio/wav' });
}

/** Rechnet einen Klang mit denselben Bausteinen wie live, nur in einen OfflineAudioContext. */
async function renderClip(fn: (at: number) => void, dur: number, vol: number): Promise<string> {
  const sr = 44100;
  const off = new OfflineAudioContext(2, Math.ceil(sr * (LEAD + dur)), sr);
  const keepC = ctx, keepM = master;
  ctx = off as unknown as AudioContext;
  master = off.createGain();
  master.gain.value = vol;
  master.connect(off.destination);
  try { fn(LEAD); } finally { ctx = keepC; master = keepM; }
  return URL.createObjectURL(toWav(await off.startRendering()));
}

function clipSig(s: Settings) { return `${s.soundScheme}|${synthCheer(s) ? 1 : 0}|${s.volume.toFixed(2)}`; }

/** Klänge für die aktuellen Einstellungen vorbereiten (ohne Tipp möglich). */
/**
 * Aufnahmen einmal komplett laden und als blob:-Adresse abspielen. Direkt aus dem App-Speicher
 * (Service Worker) spielt Safari Audio oft nicht ab, weil es Teilstücke anfordert, die der Speicher
 * nicht liefert. blob:-Adressen gehen nicht über den Service Worker; so laufen schon die erzeugten Töne.
 */
const voiceBlobs: Partial<Record<VoiceKey, string>> = {};
let voicesLoading: Promise<void> | null = null;
function loadVoices() {
  if (voicesLoading) return voicesLoading;
  voicesLoading = Promise.all(VOICE_KEYS.map(async (k) => {
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}sounds/${VOICE_FILES[k]}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const url = URL.createObjectURL(await r.blob());
      voiceBlobs[k] = url;
      if (clips[k]) for (const e of clips[k]!) setSrc(e, url);
    } catch (err) {
      log(`${k}: Laden fehlgeschlagen (${(err as Error)?.message ?? err})`);
    }
  })).then(() => { log(`Aufnahmen geladen: ${Object.keys(voiceBlobs).length} von ${VOICE_KEYS.length}`); });
  return voicesLoading;
}

export async function prepareClips(s: Settings) {
  loadVoices();
  const sig = clipSig(s);
  if (sig === wantedSig || typeof OfflineAudioContext === 'undefined') return;
  wantedSig = sig;
  const job = ++renderJob;
  const sc = SCHEMES[s.soundScheme] ?? SCHEMES.pfeife;
  const fin = finishLength(s.soundScheme);
  const defs: Record<Exclude<ClipKey, VoiceKey>, [(at: number) => void, number]> = {
    count: [(at) => countBeep(at, false), 0.25],
    countLast: [(at) => countBeep(at, true), 0.25],
    phase: [(at) => playScheme(s.soundScheme, 'phase', at), sc.len + 1.2],
    lap: [(at) => playScheme(s.soundScheme, 'lap', at), sc.len + 1.2],
    finish: [(at) => { playScheme(s.soundScheme, 'finish', at); if (synthCheer(s)) cheerAt(at + fin + 0.1); }, fin + 1.2 + (synthCheer(s) ? CHEER_S + 0.2 : 0)],
    tick: [(at) => tone(at, 1500, 0.025, { type: 'square', gain: 0.08 }), 0.1],
  };
  try {
    const urls = {} as Record<Exclude<ClipKey, VoiceKey>, string>;
    for (const k of CLIP_KEYS) {
      urls[k] = await renderClip(defs[k][0], defs[k][1], s.volume);
      if (job !== renderJob) { Object.values(urls).forEach((u) => URL.revokeObjectURL(u)); return; }
    }
    for (const k of CLIP_KEYS) for (const e of elements(k)) {
      const old = realSrc.get(e) ?? '';
      setSrc(e, urls[k]);
      if (old.startsWith('blob:') && !Object.values(urls).includes(old)) setTimeout(() => URL.revokeObjectURL(old), 2000);
    }
    readySig = sig;
  } catch {
    wantedSig = '';
  }
}

/** Im Tipp aufrufen: jedes Element einmal kurz anspielen, danach darf es ohne Tipp spielen (iOS). */
const primed = new WeakSet<HTMLAudioElement>();
/** Wann play() aufgerufen wurde, solange der Ton noch nicht wirklich läuft */
const pendingAt = new WeakMap<HTMLAudioElement, number>();
/** Die eigentliche Datei je Element; während des Freischaltens steckt kurz Stille drin */
const realSrc = new WeakMap<HTMLAudioElement, string>();
const priming = new WeakSet<HTMLAudioElement>();

function setSrc(e: HTMLAudioElement, url: string) {
  realSrc.set(e, url);
  if (!priming.has(e)) { e.src = url; e.load(); }
}

let silentUrl = '';
function silence(): string {
  if (!silentUrl) {
    const c = ensure();
    silentUrl = URL.createObjectURL(toWav(c.createBuffer(1, Math.ceil(c.sampleRate * 0.2), c.sampleRate)));
  }
  return silentUrl;
}

export const audioLog: string[] = [];
function log(msg: string) {
  const t = new Date().toLocaleTimeString('de-DE');
  audioLog.push(`${t} ${msg}`);
  if (audioLog.length > 80) audioLog.shift();
}

/** Datei stumm einmal anlaufen lassen, damit iOS sie lädt und der erste echte Einsatz nicht hängt */
function warm(e: HTMLAudioElement) {
  try {
    e.muted = true;
    const p = e.play();
    const done = () => { if (!pendingAt.has(e)) { e.pause(); e.currentTime = 0; } e.muted = false; };
    if (p) p.then(done, () => { e.muted = false; }); else done();
  } catch { e.muted = false; }
}

/**
 * Im Tipp aufrufen. iOS lässt ein <audio> erst ohne Tipp spielen, wenn es einmal per Tipp gespielt hat
 * (hörbar, stumm zählt nicht). Damit dabei nichts zu hören ist, bekommt jedes Element kurz eine stille
 * Datei, wird angespielt und danach wieder auf seinen eigentlichen Ton gesetzt. Die Freigabe bleibt.
 */
function primeClips() {
  const quiet = silence();
  let ok = 0, bad = 0;
  const all = [...CLIP_KEYS, ...VOICE_KEYS].flatMap((k) => elements(k));
  for (const e of all) {
    if (primed.has(e)) continue;
    primed.add(e);
    priming.add(e);
    const restore = () => {
      priming.delete(e);
      try { e.pause(); } catch { /* egal */ }
      const url = realSrc.get(e);
      if (url) { e.src = url; e.load(); warm(e); } else e.removeAttribute('src');
    };
    try {
      e.muted = false;
      e.src = quiet;
      const p = e.play();
      if (p) p.then(() => { ok++; restore(); }, (err) => { bad++; primed.delete(e); restore(); log(`Freischalten fehlgeschlagen: ${err?.name ?? err}`); });
      else restore();
    } catch (err) { primed.delete(e); restore(); log(`Freischalten Fehler: ${(err as Error)?.name}`); }
  }
  setTimeout(() => { if (ok || bad) log(`Freigeschaltet: ${ok}, blockiert: ${bad}`); }, 1500);
}

/** Timer-Signal in delayS Sekunden abspielen. */
export function scheduleCue(sound: Sound, delayS: number, s: Settings, lastCount = false) {
  const key: ClipKey = sound === 'count' ? (lastCount ? 'countLast' : 'count') : sound;
  const voice = isVoice(key);
  const els = voice ? elements(key) : clips[key];
  // Web Audio nur als Rückfall und nur, wenn es gerade wirklich läuft. Ein angehaltener Kontext würde die
  // Töne sonst sammeln und später auf einmal nachholen (doppelte Töne zur falschen Zeit).
  const webAudioOk = () => !voice && ctx != null && ctx.state === 'running';
  const fallback = (err?: unknown) => {
    if ((err as DOMException | undefined)?.name === 'NotAllowedError' && webAudioOk()) playAt(sound, audioNow() + 0.02, s, lastCount);
  };
  if (!voice && (readySig !== clipSig(s) || !els || !(realSrc.get(els[0]) ?? '').startsWith('blob:'))) {
    log(`${key}: Klänge noch nicht fertig`);
    if (webAudioOk()) playAt(sound, audioNow() + Math.max(0, delayS), s, lastCount);
    return;
  }
  const fire = () => {
    cueTimers.delete(t);
    const i = (rr[key] = ((rr[key] ?? 0) + 1) % els!.length);
    const e = els![i];
    if (priming.has(e)) { log(`${key}: noch beim Freischalten`); return; }
    // Hängt noch ein früherer Einsatz desselben Tons, abbrechen, statt ihn verspätet doppelt zu hören
    for (const o of els!) if (pendingAt.has(o)) { pendingAt.delete(o); try { o.pause(); } catch { /* egal */ } log(`${key}: hing noch, abgebrochen`); }
    try {
      e.muted = false;
      // Aufnahmen: von vorn, dafür früher gestartet (siehe unten); erzeugte Klänge: Stille überspringen
      e.currentTime = voice ? 0 : LEAD - 0.01;
      pendingAt.set(e, performance.now());
      if (voice) log(`${key} ▶`);
      const p = e.play();
      if (p) p.catch((err) => { pendingAt.delete(e); log(`${key}: ${err?.name ?? err}`); fallback(err); });
    } catch { /* dann eben nicht */ }
  };
  const t = window.setTimeout(fire, Math.max(0, delayS * 1000 - 15 - (voice ? LEAD * 1000 : 0)));
  cueTimers.add(t);
}
