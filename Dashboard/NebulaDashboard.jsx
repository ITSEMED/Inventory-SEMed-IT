'use client';

import { useEffect, useState } from 'react';
import './nebula-dashboard.css';

/* Parse a CSS text string ("a:b;c-d:e") into a React style object. */
function cssToObj(css) {
  const o = {};
  if (!css) return o;
  css.split(';').forEach((decl) => {
    const i = decl.indexOf(':');
    if (i < 0) return;
    let k = decl.slice(0, i).trim();
    const v = decl.slice(i + 1).trim();
    if (!k) return;
    if (!k.startsWith('--')) k = k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    o[k] = v;
  });
  return o;
}

/* Inline SVG helper — keeps raw SVG markup (dynamic values allowed). */
function Svg({ html, style, className }) {
  return <span className={className} style={style} dangerouslySetInnerHTML={{ __html: html }} />;
}

const PALETTES = {
  'Blue / Orange': { blue: '60,120,255', warm: '255,120,45' },
  'Violet / Cyan': { blue: '124,58,237', warm: '34,211,238' },
  'Emerald / Gold': { blue: '16,150,110', warm: '250,190,60' },
  'Rose / Indigo': { blue: '99,90,240', warm: '244,63,94' },
};

const ICONS = {
  home: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none"><path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1v-8Z" fill="currentColor" opacity="0.15"/><path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1v-8Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  grid: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none"><rect x="4" y="4" width="7" height="7" rx="2" stroke="currentColor" stroke-width="1.7"/><rect x="13" y="4" width="7" height="7" rx="2" stroke="currentColor" stroke-width="1.7"/><rect x="4" y="13" width="7" height="7" rx="2" stroke="currentColor" stroke-width="1.7"/><rect x="13" y="13" width="7" height="7" rx="2" stroke="currentColor" stroke-width="1.7"/></svg>',
  chart: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none"><path d="M4 15l4-5 4 3 6-7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M18 6h2v2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none"><rect x="4" y="5" width="16" height="16" rx="2.5" stroke="currentColor" stroke-width="1.7"/><path d="M4 9h16M8 3v4M16 3v4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  folder: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none"><path d="M4 7a2 2 0 0 1 2-2h3l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  gear: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none"><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.7"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
};

const CHEVRON_DOWN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CHEVRON_RIGHT = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="m9 6 6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const PLUS = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const PLAY = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
const CHECK = '<svg width="12" height="12" viewBox="0 0 14 14" fill="none"><path d="M2 7.5 5.5 11 12 3" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const WEATHER = '<svg width="66" height="66" viewBox="0 0 64 64" fill="none"><circle cx="42" cy="22" r="9" fill="#fbbf24" style="filter:drop-shadow(0 0 8px rgba(251,191,36,0.8))"/><path d="M18 46a10 10 0 0 1 1.1-19.9 13.5 13.5 0 0 1 25.8 3.9A9.2 9.2 0 0 1 44 48H19Z" fill="#9fb6da"/></svg>';

const SHORTCUTS = [
  ['Notes', '<svg viewBox="0 0 24 24" width="24" height="24" fill="none"><path d="M15.5 5.5c-3 0-4.5 2-4.5 4.5 0 3 2 4 2 6.5 0 1.5-1 2.5-2.5 2M12 8c1.5 0 3 1 3 3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>'],
  ['Files', '<svg viewBox="0 0 24 24" width="24" height="24" fill="none"><path d="M4 7a2 2 0 0 1 2-2h3l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>'],
  ['Music', '<svg viewBox="0 0 24 24" width="24" height="24" fill="none"><path d="M9 18V6l10-2v12" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="6" cy="18" r="3" stroke="currentColor" stroke-width="1.7"/><circle cx="16" cy="16" r="3" stroke="currentColor" stroke-width="1.7"/></svg>'],
  ['Calendar', '<svg viewBox="0 0 24 24" width="24" height="24" fill="none"><rect x="4" y="5" width="16" height="16" rx="2.5" stroke="currentColor" stroke-width="1.7"/><path d="M4 9h16M8 3v4M16 3v4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>'],
  ['Camera', '<svg viewBox="0 0 24 24" width="24" height="24" fill="none"><rect x="3" y="7" width="18" height="13" rx="2.5" stroke="currentColor" stroke-width="1.7"/><path d="M8 7l1.5-2.5h5L16 7" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="12" cy="13.5" r="3.3" stroke="currentColor" stroke-width="1.7"/></svg>'],
  ['Slack', '<svg viewBox="0 0 24 24" width="24" height="24" fill="none"><path d="M9 3v9M15 12v9M3 15h9M12 9h9M6.5 6.5 9 9M15 15l2.5 2.5M17.5 6.5 15 9M9 15l-2.5 2.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>'],
];

const WEEK = [['Mon', 46], ['Tue', 38], ['Wed', 52], ['Thu', 66], ['Fri', 74], ['Sat', 100], ['Sun', 44]];
const EVENTS = [
  ['25', 'Project Meeting', '10:00 AM - 11:00 AM', '#5b9dff'],
  ['26', 'Design Review', '02:00 AM - 03:00 PM', '#fb923c'],
  ['28', 'Client Call', '11:00 AM - 12:00 PM', '#34d399'],
];
const SYSTEM = [['Storage', '78%'], ['Battery', '82%'], ['Network', '94%']];
const NAV = [
  ['home', 'Home'], ['grid', 'Apps'], ['chart', 'Analytics'],
  ['calendar', 'Calendar'], ['folder', 'Files'], ['gear', 'Settings'],
];

const fmt = (sec) => {
  const m = Math.floor(sec / 60), s = sec % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
};

export default function NebulaDashboard({
  userName = 'Aaru',
  ambientTheme = 'Blue / Orange',
  glassOpacity = 0.03,
}) {
  const [light, setLight] = useState(false);
  const [active, setActive] = useState('home');
  const [running, setRunning] = useState(false);
  const [remaining, setRemaining] = useState(25 * 60);
  const [tasks, setTasks] = useState([
    { id: 1, title: 'UI/UX Research', status: 'Completed', done: true },
    { id: 2, title: 'Design Dashboard', status: 'Completed', done: true },
    { id: 3, title: 'Prototype App', status: 'In Progress', done: false },
    { id: 4, title: 'User Testing', status: 'Pending', done: false },
  ]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setRemaining((r) => (r > 0 ? r - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [running]);

  const pal = PALETTES[ambientTheme] ?? PALETTES['Blue / Orange'];
  const g = glassOpacity;

  const themeVars = light
    ? {
        '--t-text': '#0f1830', '--t-sub': 'rgba(20,30,60,0.68)', '--t-faint': 'rgba(20,30,60,0.45)',
        '--t-card': 'linear-gradient(160deg,rgba(255,255,255,0.82),rgba(255,255,255,0.55))',
        '--t-border': 'rgba(80,120,220,0.18)', '--t-chip': 'rgba(30,60,130,0.05)',
        '--t-shadow': 'inset 0 1px 0 rgba(255,255,255,0.9),0 14px 34px rgba(60,90,160,0.14)',
      }
    : {
        '--t-text': '#f2f5ff', '--t-sub': 'rgba(220,230,255,0.6)', '--t-faint': 'rgba(220,230,255,0.4)',
        '--t-card': 'linear-gradient(150deg,rgba(90,90,220,' + (g + 0.06).toFixed(3) + ') 0%,rgba(120,70,200,' + (g + 0.03).toFixed(3) + ') 34%,rgba(45,35,80,' + (g + 0.015).toFixed(3) + ') 66%,rgba(14,14,26,' + (g + 0.02).toFixed(3) + ') 100%)',
        '--t-border': 'rgba(100,150,255,' + (0.14 + g).toFixed(3) + ')', '--t-chip': 'rgba(110,150,255,' + (g + 0.03).toFixed(3) + ')',
        '--t-shadow': 'inset 0 1px 0 rgba(255,255,255,0.05),0 18px 46px rgba(0,0,0,0.5)',
      };

  const pageBg = light
    ? 'radial-gradient(900px 640px at 100% -4%, rgba(' + pal.blue + ',0.2), transparent 56%),radial-gradient(760px 900px at 108% 60%, rgba(' + pal.warm + ',0.14), transparent 52%),#e9eefa'
    : 'radial-gradient(1000px 720px at 102% -6%, rgba(' + pal.blue + ',0.30), transparent 54%),radial-gradient(720px 1000px at 112% 58%, rgba(' + pal.warm + ',0.24), transparent 50%),#05070d';

  const rootStyle = { ...themeVars, background: pageBg };

  const nebulaDark = 'linear-gradient(150deg,rgba(70,120,255,0.16) 0%,rgba(110,80,225,0.10) 40%,rgba(34,40,80,0.06) 72%,rgba(12,14,26,0.05) 100%)';
  const cardInline = {
    background: light ? 'var(--t-card)' : nebulaDark,
    backgroundRepeat: 'no-repeat',
    boxShadow: 'var(--t-shadow),inset 0 1px 0 rgba(150,180,255,0.16)',
    color: 'var(--t-text,#f2f5ff)',
  };
  const card = (layout) => ({ ...cardInline, ...cssToObj(layout) });

  // ambient layers
  const orbA = { position: 'absolute', top: '-220px', right: '-160px', width: '620px', height: '620px', borderRadius: '50%', background: 'radial-gradient(circle,rgba(' + pal.blue + ',0.5),transparent 66%)', filter: 'blur(50px)', pointerEvents: 'none', animation: 'neb-pulseGlow 11s ease-in-out infinite, neb-floatA 46s ease-in-out infinite' };
  const orbB = { position: 'absolute', top: '40%', right: '-140px', width: '520px', height: '620px', borderRadius: '50%', background: 'radial-gradient(circle,rgba(' + pal.warm + ',0.42),transparent 62%)', filter: 'blur(70px)', pointerEvents: 'none', animation: 'neb-pulseGlow 14s ease-in-out infinite, neb-floatB 58s ease-in-out infinite' };
  const orbC = { position: 'absolute', bottom: '-200px', right: '8%', width: '460px', height: '460px', borderRadius: '50%', background: 'radial-gradient(circle,rgba(' + pal.warm + ',0.2),transparent 68%)', filter: 'blur(80px)', pointerEvents: 'none', animation: 'neb-pulseGlow 16s ease-in-out infinite, neb-floatC 64s ease-in-out infinite' };
  const orbD = light ? { display: 'none' } : { position: 'absolute', bottom: '-160px', left: '-140px', width: '560px', height: '560px', borderRadius: '50%', background: 'radial-gradient(circle,rgba(120,80,220,0.24),rgba(70,90,210,0.10) 45%,transparent 70%)', filter: 'blur(70px)', pointerEvents: 'none', animation: 'neb-pulseGlow 18s ease-in-out infinite, neb-floatA 72s ease-in-out infinite' };
  const orbE = light ? { display: 'none' } : { position: 'absolute', top: '48%', left: '26%', width: '620px', height: '520px', borderRadius: '50%', background: 'radial-gradient(circle,rgba(200,70,190,0.20),rgba(150,60,200,0.08) 45%,transparent 70%)', filter: 'blur(90px)', pointerEvents: 'none', animation: 'neb-pulseGlow 20s ease-in-out infinite, neb-floatB 80s ease-in-out infinite' };
  const orbF = light ? { display: 'none' } : { position: 'absolute', top: '8%', left: '40%', width: '540px', height: '460px', borderRadius: '50%', background: 'radial-gradient(circle,rgba(60,200,220,0.14),transparent 66%)', filter: 'blur(90px)', pointerEvents: 'none', animation: 'neb-pulseGlow 17s ease-in-out infinite, neb-floatC 68s ease-in-out infinite' };
  const band = light ? { display: 'none' } : { position: 'absolute', top: '-10%', left: '-10%', width: '120%', height: '120%', pointerEvents: 'none', transform: 'rotate(-24deg)', transformOrigin: 'center', background: 'linear-gradient(90deg,transparent 30%,rgba(150,140,255,0.10) 47%,rgba(120,180,255,0.13) 53%,transparent 70%)', filter: 'blur(30px)' };
  const pageStars = light ? { display: 'none' } : {
    position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.6, animation: 'neb-twinkle 3.6s ease-in-out infinite, neb-starScroll1 90s linear infinite',
    backgroundImage: 'radial-gradient(1px 1px at 12% 18%,rgba(255,255,255,0.85),transparent 60%),radial-gradient(1.4px 1.4px at 78% 12%,rgba(255,255,255,0.8),transparent 60%),radial-gradient(1px 1px at 28% 82%,rgba(255,255,255,0.7),transparent 60%),radial-gradient(1.2px 1.2px at 92% 58%,rgba(200,220,255,0.75),transparent 60%),radial-gradient(0.8px 0.8px at 84% 40%,rgba(220,230,255,0.6),transparent 60%),radial-gradient(1px 1px at 40% 8%,rgba(255,255,255,0.7),transparent 60%),radial-gradient(1px 1px at 60% 46%,rgba(210,225,255,0.68),transparent 60%),radial-gradient(0.9px 0.9px at 16% 66%,rgba(255,245,240,0.6),transparent 60%),radial-gradient(1.1px 1.1px at 70% 90%,rgba(255,255,255,0.65),transparent 60%),radial-gradient(0.8px 0.8px at 4% 34%,rgba(220,230,255,0.6),transparent 60%)',
    backgroundSize: '230px 205px', backgroundRepeat: 'repeat',
  };
  const pageStars2 = light ? { display: 'none' } : {
    position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.6, animation: 'neb-twinkle 5s ease-in-out infinite -2.6s, neb-starScroll1 118s linear infinite reverse',
    backgroundImage: 'radial-gradient(1px 1px at 48% 34%,rgba(190,215,255,0.75),transparent 60%),radial-gradient(1px 1px at 66% 72%,rgba(200,220,255,0.75),transparent 60%),radial-gradient(1px 1px at 5% 55%,rgba(255,255,255,0.65),transparent 60%),radial-gradient(0.8px 0.8px at 35% 55%,rgba(255,230,220,0.6),transparent 60%),radial-gradient(1px 1px at 20% 6%,rgba(220,230,255,0.6),transparent 60%),radial-gradient(1px 1px at 88% 24%,rgba(255,255,255,0.68),transparent 60%),radial-gradient(0.9px 0.9px at 54% 88%,rgba(210,225,255,0.62),transparent 60%),radial-gradient(1.1px 1.1px at 30% 40%,rgba(255,255,255,0.6),transparent 60%),radial-gradient(0.8px 0.8px at 74% 52%,rgba(255,245,240,0.58),transparent 60%),radial-gradient(1px 1px at 10% 88%,rgba(220,230,255,0.6),transparent 60%)',
    backgroundSize: '270px 250px', backgroundRepeat: 'repeat',
  };
  const pageStarsBright = light ? { display: 'none' } : {
    position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.9, animation: 'neb-twinkleFast 2.6s ease-in-out infinite, neb-starScroll2 130s linear infinite',
    backgroundImage: 'radial-gradient(2px 2px at 22% 28%,rgba(255,255,255,1),rgba(180,210,255,0.5) 40%,transparent 70%),radial-gradient(2.4px 2.4px at 70% 66%,rgba(255,245,235,1),rgba(255,200,180,0.4) 40%,transparent 70%),radial-gradient(2px 2px at 88% 20%,rgba(210,230,255,1),rgba(150,190,255,0.5) 40%,transparent 70%),radial-gradient(2px 2px at 44% 84%,rgba(255,255,255,1),rgba(200,180,255,0.45) 40%,transparent 70%)',
    backgroundSize: '620px 560px', backgroundRepeat: 'repeat',
  };
  const vignette = light ? { display: 'none' } : { position: 'absolute', inset: 0, pointerEvents: 'none', background: 'radial-gradient(120% 100% at 50% 42%, transparent 52%, rgba(3,5,12,0.55) 100%)' };

  const navBtnStyle = (id) => ({
    width: '48px', height: '48px', borderRadius: '15px', cursor: 'pointer', display: 'grid', placeItems: 'center', transition: '.2s', border: 'none',
    background: active === id ? 'linear-gradient(150deg,#3f6bff,#5b9dff)' : 'transparent',
    color: active === id ? '#fff' : 'var(--t-faint,rgba(220,230,255,0.45))',
    boxShadow: active === id ? '0 8px 20px rgba(60,110,255,0.5)' : 'none',
  });

  const themeIcon = light
    ? '<svg viewBox="0 0 24 24" width="22" height="22" fill="none"><path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.6 6.6 0 0 0 9.8 9.8Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>'
    : '<svg viewBox="0 0 24 24" width="22" height="22" fill="none"><circle cx="12" cy="12" r="4.2" stroke="currentColor" stroke-width="1.7"/><path d="M12 2.5v2.6M12 18.9v2.6M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2.5 12h2.6M18.9 12h2.6M4.2 19.8 6 18M18 6l1.8-1.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';

  const statusColor = { Completed: 'var(--t-faint,rgba(220,230,255,0.4))', 'In Progress': '#fb923c', Pending: 'var(--t-faint,rgba(220,230,255,0.4))' };

  const tileStyle = 'display:flex;flex-direction:column;align-items:center;gap:9px;padding:16px 6px;border-radius:16px;cursor:pointer;border:1px solid rgba(100,150,255,' + (0.14 + g).toFixed(3) + ');background:linear-gradient(150deg,rgba(80,130,255,' + (g + 0.07).toFixed(3) + ') 0%,rgba(70,90,210,' + (g + 0.03).toFixed(3) + ') 45%,rgba(24,30,60,' + (g + 0.02).toFixed(3) + ') 100%);box-shadow:inset 0 1px 0 rgba(150,180,255,0.14)';

  const timerOffset = (477.5 * (1 - remaining / (25 * 60))).toFixed(1);

  const greetSvg = `<svg viewBox="0 0 640 260" preserveAspectRatio="none" width="100%" height="100%" style="display:block;position:absolute;inset:0;overflow:visible"><defs><linearGradient id="gStroke" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2f6bff"/><stop offset="1" stop-color="#6fa8ff"/></linearGradient><linearGradient id="gFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(60,120,255,0.30)"/><stop offset="1" stop-color="rgba(60,120,255,0)"/></linearGradient><filter id="glowG" x="-40%" y="-150%" width="180%" height="420%"><feGaussianBlur in="SourceGraphic" stdDeviation="9" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><path d="M0,208 C80,196 130,224 210,200 C290,176 320,120 400,140 C480,160 520,150 600,96 C660,58 620,68 640,52 L640,260 L0,260 Z" fill="url(#gFill)"/><path d="M0,208 C80,196 130,224 210,200 C290,176 320,120 400,140 C480,160 520,150 600,96 C660,58 620,68 640,52" fill="none" stroke="url(#gStroke)" stroke-width="2.8" stroke-linecap="round" filter="url(#glowG)"/><circle cx="210" cy="200" r="4" fill="#bcd6ff" filter="url(#glowG)"/><circle cx="400" cy="140" r="4" fill="#bcd6ff" filter="url(#glowG)"/><circle cx="600" cy="96" r="4" fill="#bcd6ff" filter="url(#glowG)"/></svg>`;
  const prodSvg = `<svg width="164" height="164" viewBox="0 0 164 164" style="flex:none;overflow:visible"><defs><linearGradient id="gProd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f8bff"/><stop offset="1" stop-color="#a06bff"/></linearGradient><filter id="glowP" x="-80%" y="-80%" width="260%" height="260%"><feDropShadow dx="0" dy="0" stdDeviation="9" flood-color="#7a86ff" flood-opacity="0.7"/></filter></defs><circle cx="82" cy="82" r="66" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="13"/><circle cx="82" cy="82" r="66" fill="none" stroke="url(#gProd)" stroke-width="13" stroke-linecap="round" stroke-dasharray="414.7" stroke-dashoffset="91.2" transform="rotate(-90 82 82)" filter="url(#glowP)" style="overflow:visible"/></svg>`;
  const focusSvg = `<svg width="180" height="180" viewBox="0 0 180 180" style="overflow:visible"><defs><linearGradient id="gFire" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fb923c"/><stop offset="1" stop-color="#fbd38d"/></linearGradient><filter id="glowF" x="-90%" y="-90%" width="280%" height="280%"><feDropShadow dx="0" dy="0" stdDeviation="11" flood-color="#fb923c" flood-opacity="0.8"/></filter></defs><circle cx="90" cy="90" r="76" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="12"/><circle cx="90" cy="90" r="76" fill="none" stroke="url(#gFire)" stroke-width="12" stroke-linecap="round" stroke-dasharray="477.5" stroke-dashoffset="${timerOffset}" transform="rotate(-90 90 90)" filter="url(#glowF)" style="transition:stroke-dashoffset .5s linear"/></svg>`;
  const moodSvg = `<svg viewBox="0 0 320 70" preserveAspectRatio="none" width="100%" height="64" style="margin:8px 0;overflow:visible"><defs><filter id="glowM" x="-30%" y="-300%" width="160%" height="700%"><feGaussianBlur in="SourceGraphic" stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><path d="M0,42 C40,42 55,20 95,22 C140,24 150,48 195,44 C245,40 260,26 320,30" fill="none" stroke="#5b9dff" stroke-width="2.8" stroke-linecap="round" filter="url(#glowM)"/></svg>`;
  const sysSvg = `<svg width="150" height="150" viewBox="0 0 150 150" style="overflow:visible"><defs><linearGradient id="gSys" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f8bff"/><stop offset="1" stop-color="#7fd4ff"/></linearGradient><filter id="glowS" x="-80%" y="-80%" width="260%" height="260%"><feDropShadow dx="0" dy="0" stdDeviation="9" flood-color="#5b9dff" flood-opacity="0.7"/></filter></defs><circle cx="75" cy="75" r="62" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="11"/><circle cx="75" cy="75" r="62" fill="none" stroke="url(#gSys)" stroke-width="11" stroke-linecap="round" stroke-dasharray="389.6" stroke-dashoffset="31.2" transform="rotate(-90 75 75)" filter="url(#glowS)" style="overflow:visible"/></svg>`;

  const sub = { color: 'var(--t-sub,rgba(220,230,255,0.6))' };
  const text = { color: 'var(--t-text,#f2f5ff)' };
  const faint = { color: 'var(--t-faint,rgba(220,230,255,0.4))' };

  return (
    <div className={'neb-root' + (light ? ' neb-root--light' : '')} style={rootStyle}>
      <div style={orbA} /><div style={orbB} /><div style={orbC} />
      <div style={orbD} /><div style={orbE} /><div style={orbF} />
      <div style={band} /><div style={pageStars} /><div style={pageStars2} />
      <div style={pageStarsBright} /><div style={vignette} />

      <div style={{ position: 'relative', display: 'flex', minHeight: '100vh', zIndex: 1 }}>
        {/* SIDEBAR */}
        <aside style={{ width: '92px', flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '30px 0', gap: '10px' }}>
          {NAV.map(([id, label]) => (
            <button key={id} onClick={() => setActive(id)} title={label} style={navBtnStyle(id)}>
              <Svg html={ICONS[id]} style={{ width: '22px', height: '22px', display: 'block' }} />
            </button>
          ))}
          <div style={{ flex: 1 }} />
          <button onClick={() => setLight((v) => !v)} title="Toggle theme" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--t-sub,rgba(220,230,255,0.6))', marginBottom: '22px' }}>
            <Svg html={themeIcon} style={{ width: '22px', height: '22px', display: 'block' }} />
            <span style={{ font: "600 11px 'Plus Jakarta Sans'" }}>{light ? 'Dark' : 'Light'}</span>
          </button>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '7px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'radial-gradient(circle at 35% 30%,#3a4a72,#1a2138)', boxShadow: 'inset 0 0 0 1px rgba(150,180,255,0.25)' }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: '3px', font: "600 12px 'Plus Jakarta Sans'", ...sub }}>
              {userName}<Svg html={CHEVRON_RIGHT} style={{ display: 'inline-flex' }} />
            </div>
          </div>
        </aside>

        {/* MAIN */}
        <main style={{ flex: 1, minWidth: 0, padding: '34px 40px 44px 8px' }}>
          <div className="neb-grid" style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: '22px', gridTemplateAreas: "'greet weather' 'prod focus' 'tasks mood' 'activity shortcuts' 'events status'", maxWidth: '1180px', margin: '0 auto' }}>

            {/* GREETING */}
            <section className="neb-card" style={card('grid-area:greet;padding:28px 30px;min-height:230px')}>
              <div style={{ position: 'absolute', inset: 0, overflow: 'visible' }} dangerouslySetInnerHTML={{ __html: greetSvg }} />
              <div style={{ position: 'relative', zIndex: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ font: "500 16px 'Plus Jakarta Sans'", ...sub }}>Good Evening,</div>
                  <h1 style={{ margin: '2px 0 0', font: "700 40px 'Plus Jakarta Sans'", letterSpacing: '-.02em', ...text }}>{userName}</h1>
                </div>
                <div style={{ font: "600 15px 'Plus Jakarta Sans'", ...text, padding: '8px 16px', borderRadius: '12px', background: 'var(--t-chip,rgba(255,255,255,0.04))', border: '1px solid var(--t-border,rgba(140,170,255,0.1))' }}>07:45 PM</div>
              </div>
              <div style={{ position: 'absolute', left: '30px', bottom: '34px', zIndex: 1, font: "500 14px 'Plus Jakarta Sans'", color: 'var(--t-sub,rgba(220,230,255,0.55))', maxWidth: '180px', lineHeight: 1.4 }}>Stay focused and make it happen.</div>
              <div style={{ position: 'absolute', right: '30px', bottom: '66px', zIndex: 1, font: "600 13px 'Plus Jakarta Sans'", color: 'var(--t-sub,rgba(220,230,255,0.7))', padding: '7px 14px', borderRadius: '11px', background: 'var(--t-chip,rgba(255,255,255,0.05))', border: '1px solid var(--t-border,rgba(140,170,255,0.12))' }}>H: 31°&nbsp;&nbsp;L: 21°</div>
            </section>

            {/* WEATHER */}
            <section className="neb-card" style={card('grid-area:weather;padding:26px 28px;display:flex;flex-direction:column;justify-content:space-between')}>
              <div>
                <div style={{ font: "600 20px 'Plus Jakarta Sans'", ...text }}>May 24, 2025</div>
                <div style={{ font: "500 15px 'Plus Jakarta Sans'", color: 'var(--t-sub,rgba(220,230,255,0.55))', marginTop: '2px' }}>Saturday</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', margin: '14px 0' }}>
                <Svg html={WEATHER} style={{ display: 'block' }} />
                <div>
                  <div style={{ font: "700 54px 'Plus Jakarta Sans'", lineHeight: 0.9, letterSpacing: '-.03em', ...text }}>27°</div>
                  <div style={{ font: "500 16px 'Plus Jakarta Sans'", color: 'var(--t-sub,rgba(220,230,255,0.55))', marginTop: '6px' }}>Cloudy</div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: '26px', font: "500 15px 'Plus Jakarta Sans'", color: 'var(--t-sub,rgba(220,230,255,0.55))' }}><span>H: 31°</span><span>L: 21°</span></div>
            </section>

            {/* PRODUCTIVITY */}
            <section className="neb-card" style={card('grid-area:prod;padding:26px 30px')}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <div style={{ font: "600 17px 'Plus Jakarta Sans'", ...text }}>Productivity</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px', font: "500 14px 'Plus Jakarta Sans'", color: 'var(--t-sub,rgba(220,230,255,0.55))' }}>Today<Svg html={CHEVRON_DOWN} style={{ display: 'inline-flex' }} /></div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ font: "700 56px 'Plus Jakarta Sans'", lineHeight: 1, letterSpacing: '-.03em', ...text }}>78<span style={{ fontSize: '24px', color: 'var(--t-sub,rgba(220,230,255,0.55))' }}>%</span></div>
                  <div style={{ font: "500 15px 'Plus Jakarta Sans'", color: 'var(--t-sub,rgba(220,230,255,0.55))', marginTop: '6px' }}>Great Progress!</div>
                  <div style={{ display: 'flex', gap: '40px', marginTop: '26px' }}>
                    <div><div style={{ font: "500 13px 'Plus Jakarta Sans'", ...faint }}>Tasks Completed</div><div style={{ font: "700 26px 'Plus Jakarta Sans'", ...text, marginTop: '3px' }}>14</div></div>
                    <div><div style={{ font: "500 13px 'Plus Jakarta Sans'", ...faint }}>Total Tasks</div><div style={{ font: "700 26px 'Plus Jakarta Sans'", ...text, marginTop: '3px' }}>18</div></div>
                  </div>
                </div>
                <Svg html={prodSvg} style={{ display: 'block', flex: 'none' }} />
              </div>
            </section>

            {/* FOCUS TIMER */}
            <section className="neb-card" style={card('grid-area:focus;padding:26px 28px;display:flex;flex-direction:column;align-items:center')}>
              <div style={{ alignSelf: 'flex-start', font: "600 17px 'Plus Jakarta Sans'", ...text, marginBottom: '14px' }}>Focus Timer</div>
              <div style={{ position: 'relative', width: '180px', height: '180px' }}>
                <Svg html={focusSvg} style={{ display: 'block' }} />
                <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                  <div style={{ font: "700 42px 'Plus Jakarta Sans'", letterSpacing: '-.01em', ...text }}>{fmt(remaining)}</div>
                  <div style={{ font: "500 15px 'Plus Jakarta Sans'", color: 'var(--t-sub,rgba(220,230,255,0.55))', marginTop: '2px' }}>Deep Work</div>
                </div>
              </div>
              <button onClick={() => setRunning((v) => !v)} style={{ marginTop: '18px', display: 'flex', alignItems: 'center', gap: '9px', padding: '12px 40px', border: '1px solid var(--t-border,rgba(140,170,255,0.14))', borderRadius: '14px', cursor: 'pointer', font: "600 15px 'Plus Jakarta Sans'", ...text, background: 'linear-gradient(120deg,rgba(90,120,220,0.25),rgba(160,110,255,0.2))' }}>
                <Svg html={PLAY} style={{ display: 'inline-flex' }} />{running ? 'Pause' : 'Start'}
              </button>
            </section>

            {/* TASKS */}
            <section className="neb-card" style={card('grid-area:tasks;padding:26px 30px;display:flex;flex-direction:column')}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <div style={{ font: "600 17px 'Plus Jakarta Sans'", ...text }}>Tasks</div>
                <Svg html={PLUS} style={{ color: 'var(--t-sub,rgba(220,230,255,0.55))', cursor: 'pointer', display: 'inline-flex' }} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'center' }}>
                {tasks.map((t) => (
                  <button key={t.id} onClick={() => setTasks((list) => list.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))} style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '12px 2px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', width: '100%' }}>
                    <span style={{ flex: 'none', width: '24px', height: '24px', borderRadius: '50%', display: 'grid', placeItems: 'center', border: '2px solid ' + (t.done ? '#4f8bff' : 'var(--t-border,rgba(140,170,255,0.3))'), background: t.done ? '#4f8bff' : 'transparent', boxShadow: t.done ? '0 0 12px rgba(79,139,255,0.6)' : 'none' }}>
                      <Svg html={CHECK} style={{ display: 'inline-flex', opacity: t.done ? 1 : 0 }} />
                    </span>
                    <span style={{ flex: 1, font: "600 15px 'Plus Jakarta Sans'", ...text, opacity: t.done ? 0.75 : 1 }}>{t.title}</span>
                    <span style={{ flex: 'none', font: "600 13px 'Plus Jakarta Sans'", color: statusColor[t.status] }}>{t.status}</span>
                  </button>
                ))}
              </div>
            </section>

            {/* CURRENT MOOD */}
            <section className="neb-card" style={card('grid-area:mood;padding:26px 28px;display:flex;flex-direction:column;justify-content:space-between')}>
              <div>
                <div style={{ font: "600 17px 'Plus Jakarta Sans'", ...text }}>Current Mood</div>
                <div style={{ font: "600 16px 'Plus Jakarta Sans'", color: '#5b9dff', marginTop: '4px' }}>Focused</div>
              </div>
              <Svg html={moodSvg} style={{ display: 'block' }} />
              <div><div style={{ font: "500 14px 'Plus Jakarta Sans'", color: 'var(--t-sub,rgba(220,230,255,0.55))' }}>Distractions</div><div style={{ font: "600 16px 'Plus Jakarta Sans'", color: '#34d399', marginTop: '2px' }}>Low</div></div>
            </section>

            {/* WEEKLY ACTIVITY */}
            <section className="neb-card" style={card('grid-area:activity;padding:26px 30px')}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '22px' }}>
                <div style={{ font: "600 17px 'Plus Jakarta Sans'", ...text }}>Weekly Activity</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px', font: "500 14px 'Plus Jakarta Sans'", color: 'var(--t-sub,rgba(220,230,255,0.55))' }}>This Week<Svg html={CHEVRON_DOWN} style={{ display: 'inline-flex' }} /></div>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '10px', height: '150px' }}>
                {WEEK.map(([d, v]) => {
                  const hi = d === 'Sat';
                  return (
                    <div key={d} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', height: '100%', justifyContent: 'flex-end' }}>
                      <div style={{ position: 'relative', height: '100%', display: 'flex', alignItems: 'flex-end' }}>
                        {hi && <div style={{ position: 'absolute', top: '-30px', left: '50%', transform: 'translateX(-50%)', whiteSpace: 'nowrap', font: "600 12px 'Plus Jakarta Sans'", ...text, padding: '4px 9px', borderRadius: '8px', background: 'var(--t-chip,rgba(255,255,255,0.08))', border: '1px solid var(--t-border,rgba(140,170,255,0.15))' }}>7.8h</div>}
                        <div style={{ width: '11px', borderRadius: '999px', height: v + '%', background: 'linear-gradient(180deg,#7fb0ff,#3f6bff)', boxShadow: hi ? '0 0 14px rgba(90,150,255,0.8)' : '0 0 8px rgba(90,150,255,0.35)' }} />
                      </div>
                      <span style={{ font: "600 12px 'Plus Jakarta Sans'", color: hi ? 'var(--t-text,#f2f5ff)' : 'var(--t-faint,rgba(220,230,255,0.45))' }}>{d}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* SHORTCUTS */}
            <section className="neb-card" style={card('grid-area:shortcuts;padding:26px 28px')}>
              <div style={{ font: "600 17px 'Plus Jakarta Sans'", ...text, marginBottom: '18px' }}>Shortcuts</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '14px' }}>
                {SHORTCUTS.map(([name, icon]) => (
                  <div key={name} style={cssToObj(tileStyle)}>
                    <Svg html={icon} style={{ width: '24px', height: '24px', display: 'block', color: 'var(--t-sub,rgba(200,215,255,0.7))' }} />
                    <span style={{ font: "600 12px 'Plus Jakarta Sans'", color: 'var(--t-sub,rgba(220,230,255,0.6))' }}>{name}</span>
                  </div>
                ))}
              </div>
            </section>

            {/* UPCOMING EVENTS */}
            <section className="neb-card" style={card('grid-area:events;padding:26px 30px')}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                <div style={{ font: "600 17px 'Plus Jakarta Sans'", ...text }}>Upcoming Events</div>
                <a href="#" style={{ font: "600 14px 'Plus Jakarta Sans'", color: '#5b9dff' }}>View All</a>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {EVENTS.map(([day, title, time, dot]) => (
                  <div key={day} style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '13px 0', borderBottom: '1px solid var(--t-border,rgba(140,170,255,0.08))' }}>
                    <div style={{ width: '44px', flex: 'none', textAlign: 'center' }}>
                      <div style={{ font: "700 20px 'Plus Jakarta Sans'", ...text }}>{day}</div>
                      <div style={{ font: "600 10px 'Plus Jakarta Sans'", letterSpacing: '.12em', ...faint }}>MAY</div>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ font: "600 15px 'Plus Jakarta Sans'", ...text }}>{title}</div>
                      <div style={{ font: "500 13px 'Plus Jakarta Sans'", color: 'var(--t-faint,rgba(220,230,255,0.45))', marginTop: '2px' }}>{time}</div>
                    </div>
                    <span style={{ width: '9px', height: '9px', borderRadius: '50%', flex: 'none', background: dot, boxShadow: '0 0 8px ' + dot }} />
                  </div>
                ))}
              </div>
            </section>

            {/* SYSTEM STATUS */}
            <section className="neb-card" style={card('grid-area:status;padding:26px 28px;display:flex;flex-direction:column;align-items:center')}>
              <div style={{ alignSelf: 'flex-start', font: "600 17px 'Plus Jakarta Sans'", ...text, marginBottom: '14px' }}>System Status</div>
              <div style={{ position: 'relative', width: '150px', height: '150px' }}>
                <Svg html={sysSvg} style={{ display: 'block' }} />
                <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                  <div style={{ font: "700 34px 'Plus Jakarta Sans'", ...text }}>92%</div>
                  <div style={{ font: "500 13px 'Plus Jakarta Sans'", color: 'var(--t-sub,rgba(220,230,255,0.55))' }}>Optimal</div>
                </div>
              </div>
              <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '20px' }}>
                {SYSTEM.map(([label, val]) => (
                  <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    <span style={{ width: '60px', flex: 'none', font: "500 13px 'Plus Jakarta Sans'", color: 'var(--t-sub,rgba(220,230,255,0.55))' }}>{label}</span>
                    <div style={{ flex: 1, height: '5px', borderRadius: '999px', background: 'rgba(255,255,255,0.07)', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: val, borderRadius: '999px', background: 'linear-gradient(90deg,#4f8bff,#7fd4ff)', boxShadow: '0 0 8px rgba(90,150,255,0.5)' }} />
                    </div>
                    <span style={{ width: '38px', flex: 'none', textAlign: 'right', font: "600 13px 'Plus Jakarta Sans'", ...text }}>{val}</span>
                  </div>
                ))}
              </div>
            </section>

          </div>
        </main>
      </div>
    </div>
  );
}
