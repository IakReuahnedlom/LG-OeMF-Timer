import { useEffect, useRef, useState, type ReactNode } from 'react';
import { audioLog, audioSessionSupported, germanVoiceOptions, germanVoices, previewScheme, MAX_BT_DELAY, SCHEMES, say, scheduleCue, testSound, unlock } from '../audio';
import { SoundSchemeScreen } from './SoundSchemeScreen';
import { SoundDiagnosis } from './SoundDiagnosis';
import { actions, getState, useStore } from '../store';
import type { Settings } from '../types';

function Toggle({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`row setting ${disabled ? 'disabled' : ''}`}>
      <span className="row-text"><span className="row-label">{label}</span>{hint && <span className="row-hint">{hint}</span>}</span>
      <input type="checkbox" className="switch" checked={value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function Choice({ label, hint, value, options, onChange, disabled }: { label: string; hint?: string; value: string; options: [string, string][]; onChange: (v: string) => void; disabled?: boolean }) {
  const shown = options.find(([v]) => v === value)?.[1] ?? options[0]?.[1] ?? '';
  return (
    <label className={`row setting ${disabled ? 'disabled' : ''}`}>
      <span className="row-text"><span className="row-label">{label}</span>{hint && <span className="row-hint">{hint}</span>}</span>
      <span className="choice-value">{shown} ›</span>
      <select className="overlay-select" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

/** Bluetooth-Ausgleich: Regler plus Test mit Blinkpunkt und Piep im Sekundentakt */
function BtDelay({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  const [on, setOn] = useState(false);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timers: number[] = [];
    // Jede Sekunde einen Piep für in AHEAD Sekunden einplanen und genau dann den Punkt aufleuchten lassen
    const AHEAD = MAX_BT_DELAY / 1000 + 0.6;
    const tick = () => {
      scheduleCue('count', AHEAD, getState().settings);
      timers.push(window.setTimeout(() => { setFlash(true); timers.push(window.setTimeout(() => setFlash(false), 150)); }, AHEAD * 1000));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => { clearInterval(id); timers.forEach(clearTimeout); setFlash(false); };
  }, [on]);
  return (
    <>
      <div className="row setting bt-delay">
        <span className="row-text">
          <span className="row-label">Bluetooth-Ausgleich</span>
          <span className="row-hint">{s.btDelayMs === 0 ? 'Aus (Lautsprecher im iPhone)' : `Töne ${(s.btDelayMs / 1000).toLocaleString('de-DE', { minimumFractionDigits: 2 })} s früher`}</span>
        </span>
        <input type="range" min={0} max={MAX_BT_DELAY} step={20} value={s.btDelayMs}
          onChange={(e) => set({ btDelayMs: +e.target.value })} aria-label="Bluetooth-Ausgleich in Millisekunden" />
      </div>
      <button className={`row setting ${!s.soundEnabled ? 'disabled' : ''}`} disabled={!s.soundEnabled}
        onClick={() => { if (!on) unlock(getState().settings); setOn(!on); }}>
        <span className="row-text">
          <span className="row-label">{on ? 'Abgleich beenden' : 'Abgleich testen'}</span>
          <span className="row-hint">{on ? 'Regler verschieben, bis Piep und Punkt gleichzeitig kommen' : 'Piep und Blinkpunkt im Sekundentakt (startet nach ca. 3 s)'}</span>
        </span>
        {on && <span className={`bt-dot ${flash ? 'lit' : ''}`} />}
      </button>
    </>
  );
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (<><div className="section-head">{title}</div>{children}</>);

export function SettingsScreen({ onClose }: { onClose: () => void }) {
  const s = useStore((x) => x.settings);
  const set = (p: Partial<Settings>) => actions.setSettings(p);
  const [voices, setVoices] = useState(germanVoices());
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const upd = () => setVoices(germanVoices());
    speechSynthesis.addEventListener?.('voiceschanged', upd);
    upd();
    return () => speechSynthesis.removeEventListener?.('voiceschanged', upd);
  }, []);

  const [sounds, setSounds] = useState(false);
  const [diag, setDiag] = useState(false);

  const exportData = async () => {
    const blob = new Blob([actions.exportJson()], { type: 'application/json' });
    const file = new File([blob], 'oemf-timer-sicherung.json', { type: 'application/json' });
    if ((navigator as any).canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'OeMF Timer Sicherung' }); return; } catch { /* abgebrochen */ }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
  };

  return (
    <div className="screen settings">
      {sounds && <SoundSchemeScreen onClose={() => setSounds(false)} />}
      {diag && <SoundDiagnosis onClose={() => setDiag(false)} />}
      <header className="bar">
        <span />
        <h2>Einstellungen</h2>
        <button className="link accent" onClick={onClose}>Fertig</button>
      </header>
      <div className="scroll">
        <Group title="Ton">
          <Toggle label="Soundeffekt" value={s.soundEnabled} onChange={(v) => set({ soundEnabled: v })} />
          <button className={`row setting ${!s.soundEnabled ? 'disabled' : ''}`} disabled={!s.soundEnabled} onClick={() => setSounds(true)}>
            <span className="row-text"><span className="row-label">Soundschema</span></span>
            <span className="choice-value">{SCHEMES[s.soundScheme]?.label ?? ''} ›</span>
          </button>
          <div className="row setting volume">
            <span className="vol-icon">🔈</span>
            <input type="range" min={0} max={1} step={0.05} value={s.volume}
              onChange={(e) => set({ volume: +e.target.value })}
              onPointerUp={() => previewScheme(s.soundScheme, s)} aria-label="Lautstärke" />
            <span className="vol-icon">🔊</span>
          </div>
          <BtDelay s={s} set={set} />
          <Choice label="Pfeife ertönt" disabled={!s.soundEnabled} value={s.whistleAt}
            hint={s.whistleAt === 'phases' ? 'Bei jedem Wechsel: Aktivität, Pause und am Schluss' : 'Nur wenn es losgeht und am Schluss'}
            options={[['phases', 'Jede Phase'], ['workout', 'Nur Anfang & Ende']]}
            onChange={(v) => set({ whistleAt: v as Settings['whistleAt'] })} />
          <Toggle label="Pfiff beim Drücken auf Start" hint="Schon vor der Vorbereitung pfeifen" value={s.whistleOnStart} disabled={!s.soundEnabled}
            onChange={(v) => set({ whistleOnStart: v })} />
          <Toggle label="Tickender Ton" hint="Leises Ticken jede Sekunde" value={s.ticking} onChange={(v) => set({ ticking: v })} />
          <Choice label="Musik nebenbei" hint={audioSessionSupported()
              ? s.musicMode === 'solo' ? 'Töne auch bei Stummschalter, hält aber Spotify & Co. an.' : 'Spotify & Co. laufen weiter. Stummschalter macht den Timer stumm!'
              : 'Töne auch bei Stummschalter'}
            value={s.musicMode} disabled={!audioSessionSupported()}
            options={[['mix', 'Mit Musik mischen'], ['solo', 'Immer hörbar']]}
            onChange={(v) => set({ musicMode: v as Settings['musicMode'] })} />
          <button className="row setting" onClick={() => setDiag(true)}>
            <span className="row-text"><span className="row-label">Ton-Test</span><span className="row-hint">Zur Fehlersuche: 7 kurze Tests, dann Screenshot schicken</span></span>
          </button>
          <button className="row setting" onClick={() => alert(audioLog.length ? audioLog.join('\n') : 'Noch keine Einträge. Erst ein Training laufen lassen.')}>
            <span className="row-text"><span className="row-label">Ton-Protokoll</span><span className="row-hint">Zur Fehlersuche: zeigt, welche Töne blockiert wurden</span></span>
          </button>
          <button className="row setting" onClick={() => testSound(s)}>
            <span className="row-text"><span className="row-label">Ton testen</span><span className="row-hint">Countdown-Piepen und Signal abspielen</span></span>
          </button>
        </Group>

        <Group title="Ansagen">
          <Toggle label="Vereins-Ansagen" hint="Eure Aufnahmen: Los, Noch 20/10 Sekunden, Pause, Letzte Runde, Geschafft" value={s.voiceClips} disabled={!s.soundEnabled}
            onChange={(v) => set({ voiceClips: v })} />
        </Group>

        <Group title="Anzeige">
          <Toggle label="Bildschirmblinken" hint="Blitzt beim Phasenwechsel kurz auf" value={s.screenFlash} onChange={(v) => set({ screenFlash: v })} />
          {'vibrate' in navigator && <Toggle label="Vibration" value={s.vibration} onChange={(v) => set({ vibration: v })} />}
          <Toggle label="Blasse Farben" hint="Gedämpfte Phasenfarben, z. B. abends" value={s.paleColors} onChange={(v) => set({ paleColors: v })} />
          <Choice label="Timer-Format" value={s.timeFormat} options={[['mm:ss', '00:00'], ['m:ss', '0:00']]} onChange={(v) => set({ timeFormat: v as Settings['timeFormat'] })} />
        </Group>

        <Group title="Daten">
          <button className="row setting" onClick={exportData}><span className="row-text"><span className="row-label">Trainings sichern</span><span className="row-hint">Als Datei exportieren oder teilen</span></span></button>
          <button className="row setting" onClick={() => fileRef.current?.click()}><span className="row-text"><span className="row-label">Sicherung laden</span><span className="row-hint">Trainings aus einer Datei wiederherstellen</span></span></button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try { actions.importJson(await f.text()); alert('Sicherung geladen.'); } catch (err) { alert('Datei konnte nicht gelesen werden.'); }
            e.target.value = '';
          }} />
        </Group>

        <div className="club"><img src="./logo.png" alt="Logo LG Oerather Mühlenfeld e.V." /></div>
        <p className="footer">LG Oerather Mühlenfeld e.V. · Timer 1.0</p>
      </div>
    </div>
  );
}
