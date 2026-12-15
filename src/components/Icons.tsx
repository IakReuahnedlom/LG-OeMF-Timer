const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export const Gear = () => (
  <svg viewBox="0 0 24 24" width="30" height="30" {...P}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </svg>
);

export const Sliders = () => (
  <svg viewBox="0 0 24 24" width="30" height="30" {...P}>
    <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
    <circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" />
  </svg>
);

export const Reset = () => (
  <svg viewBox="0 0 24 24" width="28" height="28" {...P} strokeWidth={2.4}>
    <path d="M20 12a8 8 0 1 1-2.3-5.7" /><path d="M20 4v5h-5" />
  </svg>
);

export const Play = () => (
  <svg viewBox="0 0 24 24" width="44" height="44"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" /></svg>
);

export const Stop = () => (
  <svg viewBox="0 0 24 24" width="38" height="38"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /></svg>
);

export const Chevron = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" {...P}><path d="M9 6l6 6-6 6" /></svg>
);

export const Check = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" {...P} strokeWidth={3}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);

export const Edit = () => (
  <svg viewBox="0 0 24 24" width="26" height="26" {...P}><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></svg>
);

export const Plus = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" {...P} strokeWidth={2.6}><path d="M12 5v14M5 12h14" /></svg>
);

export const TabTabata = () => (
  <svg viewBox="0 0 24 24" width="28" height="28" {...P}><circle cx="12" cy="13.5" r="7.5" /><path d="M12 13.5V9.5M10 2.5h4M18.5 6l1.5-1.5" /></svg>
);
export const TabRounds = () => (
  <svg viewBox="0 0 24 24" width="28" height="28" {...P}><path d="M20 12a8 8 0 1 1-8-8" /><path d="M12 12L8 8" /><path d="M16 4.5l2-1" /></svg>
);
export const TabStopwatch = () => (
  <svg viewBox="0 0 24 24" width="28" height="28" {...P}><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="1" fill="currentColor" /></svg>
);
