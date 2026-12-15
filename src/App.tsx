import React, { useEffect, useState } from 'react';
import { TimerScreen } from './components/TimerScreen';
import { Editor } from './components/Editor';
import { SettingsScreen } from './components/SettingsScreen';
import { TabRounds, TabStopwatch, TabTabata } from './components/Icons';
import { getState } from './store';
import type { Mode } from './types';

const TABS: { mode: Mode; label: string; Icon: () => React.ReactElement }[] = [
  { mode: 'tabata', label: 'Tabata', Icon: TabTabata },
  { mode: 'rounds', label: 'Runden', Icon: TabRounds },
  { mode: 'stopwatch', label: 'Stoppuhr', Icon: TabStopwatch },
];

const fromHash = (): Mode => {
  const h = location.hash.replace('#/', '');
  return h === 'runden' ? 'rounds' : h === 'stoppuhr' ? 'stopwatch' : 'tabata';
};
const toHash: Record<Mode, string> = { tabata: 'tabata', rounds: 'runden', stopwatch: 'stoppuhr' };

export function App() {
  const [mode, setMode] = useState<Mode>(fromHash);
  const [overlay, setOverlay] = useState<null | 'edit' | 'settings'>(null);

  useEffect(() => { history.replaceState(null, '', `#/${toHash[mode]}`); }, [mode]);
  useEffect(() => { (navigator.storage as any)?.persist?.(); void getState(); }, []);

  return (
    <div className="app">
      <main className="stage">
        {TABS.map((t) => (
          <div key={t.mode} className="tab-page" hidden={t.mode !== mode}>
            <TimerScreen mode={t.mode} active={t.mode === mode}
              onEdit={() => setOverlay('edit')} onSettings={() => setOverlay('settings')} />
          </div>
        ))}
      </main>
      <nav className="tabbar">
        {TABS.map(({ mode: m, label, Icon }) => (
          <button key={m} className={`tab ${m === mode ? 'on' : ''}`} onClick={() => setMode(m)}>
            <Icon /><span>{label}</span>
          </button>
        ))}
      </nav>
      {overlay === 'edit' && <Editor mode={mode} onClose={() => setOverlay(null)} />}
      {overlay === 'settings' && <SettingsScreen onClose={() => setOverlay(null)} />}
    </div>
  );
}
