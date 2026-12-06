// Every customisable option, its limits, and how it is shown in the Customize panel.
// sanitizeSettings() is the single gate for anything loaded from disk or typed by the user.

export const PAPERS = Object.freeze({
  paper: { label: 'Paper', bg: '#f1eee7', dark: false },
  cream: { label: 'Cream', bg: '#f2e6cc', dark: false },
  grey: { label: 'Grey', bg: '#d9d8d4', dark: false },
  slate: { label: 'Slate', bg: '#1a1b1e', dark: true },
  night: { label: 'Night', bg: '#0b0c10', dark: true },
});

export const INKS = Object.freeze({
  graphite: { label: 'Graphite', color: '#222224' },
  sepia: { label: 'Sepia', color: '#5b3f2c' },
  blue: { label: 'Blue biro', color: '#1f3d7a' },
  red: { label: 'Red pencil', color: '#922c2c' },
  green: { label: 'Green', color: '#2f5a3a' },
});

export const DEFAULTS = Object.freeze({
  paper: 'paper',
  ink: 'graphite',
  starSize: 1,
  stipple: 1,
  sparkles: true,
  grain: true,
  vignette: true,
  curl: 2.3,
  armWidth: 1,
  tilt: 22,
  hoverLinks: 0.5,
  threadsOn: false,
  threads: 0.07,
  folderNames: true,
  spin: 1,
  motion: 'auto',
  quality: 'high',
  fps: true,
});

// Changing these moves notes, so the layout is rebuilt.
export const LAYOUT_KEYS = Object.freeze(['curl', 'armWidth', 'stipple']);

const slider = (key, label, min, max, step, digits = 2) => ({ type: 'slider', key, label, min, max, step, digits });
const toggle = (key, label) => ({ type: 'toggle', key, label });
const choice = (key, label, options) => ({ type: 'choice', key, label, options });
const swatch = (key, label, options) => ({ type: 'swatch', key, label, options });

export const SECTIONS = Object.freeze([
  {
    title: 'Look',
    controls: [
      swatch('paper', 'Paper', PAPERS),
      swatch('ink', 'Ink', INKS),
      slider('starSize', 'Star size', 0.4, 2.5, 0.05),
      slider('stipple', 'Stipple', 0, 2, 0.05),
      toggle('sparkles', 'Sparkles'),
      toggle('grain', 'Paper grain'),
      toggle('vignette', 'Vignette'),
    ],
  },
  {
    title: 'Shape',
    controls: [
      slider('curl', 'Arm curl', 0.8, 4, 0.05),
      slider('armWidth', 'Arm width', 0.4, 2.5, 0.05),
      slider('tilt', 'Tilt', 0, 85, 1, 0),
    ],
  },
  {
    title: 'Links',
    controls: [
      slider('hoverLinks', 'Hover links', 0, 1, 0.05),
      toggle('threadsOn', 'Threads'),
      slider('threads', 'Thread strength', 0.01, 0.3, 0.01),
    ],
  },
  {
    title: 'Display',
    controls: [
      toggle('folderNames', 'Folder names'),
      toggle('fps', 'FPS counter'),
      slider('spin', 'Spin', 0, 5, 0.05),
      choice('motion', 'Motion', { auto: 'Auto', on: 'On', off: 'Off' }),
      choice('quality', 'Quality', { fast: 'Fast', high: 'High', max: 'Max' }),
    ],
  },
]);

const CONTROL_BY_KEY = new Map(SECTIONS.flatMap((s) => s.controls).map((c) => [c.key, c]));

function cleanValue(control, value, fallback) {
  if (control.type === 'toggle') return typeof value === 'boolean' ? value : fallback;
  if (control.type === 'slider') {
    const n = typeof value === 'number' ? value : Number.NaN;
    return Number.isFinite(n) ? Math.min(control.max, Math.max(control.min, n)) : fallback;
  }
  return typeof value === 'string' && Object.hasOwn(control.options, value) ? value : fallback;
}

export function sanitizeSettings(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  // Version 0.1.x stored only { theme: 'paper' | 'slate' }.
  const migrated = input.theme === 'slate' && input.paper === undefined ? { ...input, paper: 'slate' } : input;
  return Object.fromEntries(
    Object.entries(DEFAULTS).map(([key, fallback]) => [key, cleanValue(CONTROL_BY_KEY.get(key), migrated[key], fallback)]),
  );
}

function mix(hexA, hexB, amount) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const channel = (shift) => {
    const ca = (a >> shift) & 255;
    const cb = (b >> shift) & 255;
    return Math.round(ca + (cb - ca) * amount);
  };
  return `#${[16, 8, 0].map((s) => channel(s).toString(16).padStart(2, '0')).join('')}`;
}

// On dark paper the ink becomes a tinted chalk so it stays readable.
export function resolveColors(settings) {
  const paper = PAPERS[settings.paper];
  const ink = INKS[settings.ink].color;
  return { bg: paper.bg, ink: paper.dark ? mix(ink, '#f4f2ec', 0.82) : ink, dark: paper.dark };
}

export function pixelRatioFor(quality, deviceRatio) {
  const dpr = deviceRatio || 1;
  if (quality === 'fast') return 1;
  if (quality === 'max') return Math.min(dpr, 3);
  return Math.min(dpr, 2);
}
