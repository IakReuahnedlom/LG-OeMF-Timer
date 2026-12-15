import { useState } from 'react';
import { Sheet } from './Sheet';

export interface PickerSpec {
  title: string;
  kind: 'duration' | 'count';
  value: number;
  min: number;
  max: number;
}

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export function Picker({ spec, onDone, onClose }: { spec: PickerSpec; onDone: (v: number) => void; onClose: () => void }) {
  const [val, setVal] = useState(spec.value);
  const clamp = (v: number) => Math.min(spec.max, Math.max(spec.min, v));
  const m = Math.floor(val / 60);
  const s = val % 60;
  const step = spec.kind === 'count' ? 1 : val >= 60 ? 15 : 5;
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-head">
        <button className="link muted" onClick={onClose}>Abbruch</button>
        <h3>{spec.title}</h3>
        <button className="link accent" onClick={() => onDone(clamp(val))}>Fertig</button>
      </div>
      <div className="picker">
        <button className="round-btn" aria-label="weniger" onClick={() => setVal((v) => clamp(v - step))}>−</button>
        {spec.kind === 'count' ? (
          <select className="wheel" value={val} onChange={(e) => setVal(+e.target.value)}>
            {range(spec.min, spec.max).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        ) : (
          <div className="wheel-pair">
            <select className="wheel" aria-label="Minuten" value={m} onChange={(e) => setVal(clamp(+e.target.value * 60 + s))}>
              {range(0, 99).map((n) => <option key={n} value={n}>{String(n).padStart(2, '0')}</option>)}
            </select>
            <span className="colon">:</span>
            <select className="wheel" aria-label="Sekunden" value={s} onChange={(e) => setVal(clamp(m * 60 + +e.target.value))}>
              {range(0, 59).map((n) => <option key={n} value={n}>{String(n).padStart(2, '0')}</option>)}
            </select>
          </div>
        )}
        <button className="round-btn" aria-label="mehr" onClick={() => setVal((v) => clamp(v + step))}>+</button>
      </div>
      <p className="picker-hint">{spec.kind === 'count' ? 'Tippe auf die Zahl für die Auswahl' : 'Minuten : Sekunden. Tippe auf die Zahlen für die Auswahl'}</p>
    </Sheet>
  );
}

export function NameSheet({ title, initial, onDone, onClose }: { title: string; initial: string; onDone: (n: string) => void; onClose: () => void }) {
  const [name, setName] = useState(initial);
  const ok = name.trim().length > 0;
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-head">
        <button className="link muted" onClick={onClose}>Abbruch</button>
        <h3>{title}</h3>
        <button className="link accent" disabled={!ok} onClick={() => ok && onDone(name)}>Fertig</button>
      </div>
      <input className="name-input" autoFocus maxLength={60} placeholder="Name des Trainings" value={name}
        onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok && onDone(name)} />
    </Sheet>
  );
}
