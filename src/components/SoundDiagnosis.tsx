import { useRef, useState } from 'react';

/**
 * Ton-Test zur Fehlersuche: prüft auf dem Gerät Schritt für Schritt, welcher Abspielweg funktioniert.
 * Läuft absichtlich mit eigenem AudioContext und eigenen <audio>-Elementen, unabhängig vom Timer.
 * Jeder Schritt startet per Tipp; der Ton kommt aber verzögert, wie später im Training.
 */

type Answer = 'gehört' | 'nicht gehört' | 'doppelt' | 'nur einer';
interface Step { id: string; title: string; hint: string; answers: Answer[]; run: (note: (m: string) => void) => void }

const BASE = import.meta.env.BASE_URL;
const SILENT = (() => {
  // 0,2 s Stille als WAV
  const sr = 8000, n = 1600;
  const b = new DataView(new ArrayBuffer(44 + n));
  const w = (o: number, t: string) => { for (let i = 0; i < t.length; i++) b.setUint8(o + i, t.charCodeAt(i)); };
  w(0, 'RIFF'); b.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true);
  b.setUint16(22, 1, true); b.setUint32(24, sr, true); b.setUint32(28, sr, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true);
  w(36, 'data'); b.setUint32(40, n, true); for (let i = 0; i < n; i++) b.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
})();

let ctx: AudioContext | null = null;
function ac() {
  if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}
function beep(note: (m: string) => void) {
  const c = ac();
  note(`AudioContext: ${c.state}`);
  const o = c.createOscillator(), g = c.createGain();
  o.frequency.value = 1000; g.gain.value = 0.4;
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + 0.02); o.stop(c.currentTime + 0.4);
}
function speak(text: string) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text); u.lang = 'de-DE';
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}
/** Element im Tipp freischalten (stille Datei hörbar anspielen), dann echte Datei einsetzen */
function unlockedElement(file: string, note: (m: string) => void): HTMLAudioElement {
  const e = new Audio(); e.setAttribute('playsinline', ''); e.preload = 'auto';
  e.src = SILENT;
  const p = e.play();
  const swap = () => { e.pause(); e.src = BASE + 'sounds/' + file; e.load(); };
  if (p) p.then(() => { note('Freischalten ok'); swap(); }, (err) => { note(`Freischalten: ${err?.name}`); swap(); }); else swap();
  return e;
}
function playEl(e: HTMLAudioElement, note: (m: string) => void, label = 'Datei') {
  const t0 = performance.now();
  let n = 0;
  e.onplaying = () => { n++; note(`${label} spielt nach ${Math.round(performance.now() - t0)} ms${n > 1 ? ` (${n}. Start!)` : ''}`); };
  e.currentTime = 0;
  const p = e.play();
  if (p) p.then(() => note(`${label}: play ok`), (err) => note(`${label}: ${err?.name}`));
}

const STEPS: Step[] = [
  { id: 'A', title: 'Piep sofort', hint: 'Erzeugter Ton direkt beim Tippen', answers: ['gehört', 'nicht gehört'],
    run: (note) => beep(note) },
  { id: 'B', title: 'Piep nach 5 Sekunden', hint: 'Erzeugter Ton, ohne Tippen', answers: ['gehört', 'nicht gehört'],
    run: (note) => { ac(); setTimeout(() => beep(note), 5000); } },
  { id: 'C', title: 'Ansage, dann Piep', hint: 'Computerstimme sagt „Test“, 4 Sekunden später ein Piep', answers: ['gehört', 'nicht gehört'],
    run: (note) => { ac(); speak('Test'); setTimeout(() => beep(note), 4000); } },
  { id: 'D', title: 'Aufnahme nach 5 Sekunden', hint: '„Start, los geht’s“ als Datei, ohne Tippen', answers: ['gehört', 'nicht gehört', 'doppelt'],
    run: (note) => { const e = unlockedElement('los.mp3', note); setTimeout(() => playEl(e, note), 5000); } },
  { id: 'E', title: 'Ansage, dann Aufnahme', hint: 'Computerstimme „Test“, 4 Sekunden später „Noch 10 Sekunden“', answers: ['gehört', 'nicht gehört', 'doppelt'],
    run: (note) => { const e = unlockedElement('noch-10.mp3', note); speak('Test'); setTimeout(() => playEl(e, note), 4000); } },
  { id: 'F', title: 'Zwei Aufnahmen gleichzeitig', hint: '„Noch 20“ und eine halbe Sekunde später „Noch 10“, übereinander', answers: ['gehört', 'nur einer', 'nicht gehört'],
    run: (note) => {
      const a = unlockedElement('noch-20.mp3', note), b = unlockedElement('noch-10.mp3', note);
      setTimeout(() => playEl(a, note, '20'), 3000); setTimeout(() => playEl(b, note, '10'), 3500);
    } },
  { id: 'G', title: 'Aufnahme zweimal mit Pause', hint: '„Start, los geht’s“ nach 3 und nach 8 Sekunden. Wie oft hörst du es?', answers: ['gehört', 'nicht gehört', 'doppelt'],
    run: (note) => { const e = unlockedElement('los.mp3', note); setTimeout(() => playEl(e, note, '1.'), 3000); setTimeout(() => playEl(e, note, '2.'), 8000); } },
];

export function SoundDiagnosis({ onClose }: { onClose: () => void }) {
  const [idx, setIdx] = useState(0);
  const [started, setStarted] = useState(false);
  const [results, setResults] = useState<string[]>([]);
  const notes = useRef<string[]>([]);
  const step = STEPS[idx];
  const done = idx >= STEPS.length;

  const start = () => {
    notes.current = [];
    setStarted(true);
    step.run((m) => notes.current.push(m));
  };
  const answer = (a: Answer) => {
    setResults((r) => [...r, `${step.id} ${step.title}: ${a.toUpperCase()}${notes.current.length ? ' · ' + notes.current.join(' · ') : ''}`]);
    setStarted(false);
    setIdx((i) => i + 1);
  };
  const env = [
    navigator.userAgent.match(/OS [\d_]+/)?.[0]?.replace(/_/g, '.') ?? navigator.userAgent.slice(0, 60),
    (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone) ? 'Homescreen-App' : 'Browser',
    `audioSession: ${(navigator as any).audioSession?.type ?? 'fehlt'}`,
  ].join(' · ');

  return (
    <div className="screen sounds">
      <header className="bar">
        <span />
        <h2>Ton-Test</h2>
        <button className="link accent" onClick={onClose}>Fertig</button>
      </header>
      <div className="scroll diag">
        {!done ? (
          <>
            <p className="list-foot">Schritt {idx + 1} von {STEPS.length}. Lautstärke hoch, Stummschalter so wie beim Training.</p>
            <div className="diag-step">
              <h3>{step.id}: {step.title}</h3>
              <p>{step.hint}</p>
              {!started
                ? <button className="diag-btn" onClick={start}>Test starten</button>
                : <div className="diag-answers">{step.answers.map((a) => <button key={a} className="diag-btn" onClick={() => answer(a)}>{a}</button>)}</div>}
            </div>
          </>
        ) : (
          <p className="list-foot">Fertig. Bitte einen Screenshot von dieser Seite schicken.</p>
        )}
        <div className="diag-log">
          <div>{env}</div>
          {results.map((r) => <div key={r}>{r}</div>)}
        </div>
      </div>
    </div>
  );
}
