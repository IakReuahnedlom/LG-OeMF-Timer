import { useState } from 'react';
import { previewScheme, SCHEMES } from '../audio';
import { actions, useStore } from '../store';
import type { SoundScheme } from '../types';

const Note = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />
  </svg>
);

/** Liste aller Signaltöne: Tippen wählt aus und spielt den Ton vor. */
export function SoundSchemeScreen({ onClose }: { onClose: () => void }) {
  const s = useStore((x) => x.settings);
  const [before] = useState(s.soundScheme);
  const pick = (id: SoundScheme) => {
    actions.setSettings({ soundScheme: id });
    previewScheme(id, { ...s, soundScheme: id });
  };
  return (
    <div className="screen sounds">
      <header className="bar">
        <button className="link" onClick={() => { actions.setSettings({ soundScheme: before }); onClose(); }}>Zurück</button>
        <h2>Soundschema</h2>
        <button className="link accent" onClick={onClose}>Fertig</button>
      </header>
      <div className="scroll">
        {(Object.keys(SCHEMES) as SoundScheme[]).map((id) => (
          <button key={id} className={`row sound-row ${s.soundScheme === id ? 'on' : ''}`} onClick={() => pick(id)}>
            <Note />
            <span className="row-label">{SCHEMES[id].label}</span>
          </button>
        ))}
        <p className="list-foot">Tippen zum Anhören. Der Countdown in den letzten 5 Sekunden piept bei jedem Schema gleich.</p>
      </div>
    </div>
  );
}
