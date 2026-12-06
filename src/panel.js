// The Customize panel, built from the SECTIONS schema in settings.js.

import { SECTIONS } from './settings.js';

function el(tag, cls, parent, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  if (parent) parent.appendChild(node);
  return node;
}

function sliderRow(row, control, onChange) {
  const input = el('input', 'graphite-slider', row);
  Object.assign(input, { type: 'range', min: control.min, max: control.max, step: control.step });
  input.setAttribute('aria-label', control.label);
  const value = el('span', 'graphite-value', row);
  input.addEventListener('input', () => onChange(control.key, Number(input.value)));
  return (v) => {
    input.value = String(v);
    value.textContent = v.toFixed(control.digits);
  };
}

function pillsRow(row, control, onChange) {
  const pills = Object.entries(control.options).map(([value, label]) => {
    const b = el('button', 'graphite-pill', row, label);
    b.type = 'button';
    b.addEventListener('click', () => onChange(control.key, value));
    return [value, b];
  });
  return (v) => pills.forEach(([value, b]) => b.classList.toggle('is-on', value === v));
}

function toggleRow(row, control, onChange) {
  const b = el('button', 'graphite-pill', row);
  b.type = 'button';
  let current = false;
  b.addEventListener('click', () => onChange(control.key, !current));
  return (v) => {
    current = v;
    b.textContent = v ? 'On' : 'Off';
    b.classList.toggle('is-on', v);
  };
}

function swatchRow(row, control, onChange) {
  const wrap = el('div', 'graphite-swatches', row);
  const dots = Object.entries(control.options).map(([value, option]) => {
    const b = el('button', 'graphite-swatch', wrap);
    b.type = 'button';
    b.title = option.label;
    b.setAttribute('aria-label', option.label);
    b.style.background = option.bg ?? option.color;
    b.addEventListener('click', () => onChange(control.key, value));
    return [value, b];
  });
  return (v) => dots.forEach(([value, b]) => b.classList.toggle('is-on', value === v));
}

const ROW_BUILDERS = { slider: sliderRow, choice: pillsRow, toggle: toggleRow, swatch: swatchRow };

export function buildPanel(parent, { onChange, onReset }) {
  const panel = el('div', 'graphite-panel', parent);
  el('div', 'graphite-panel-title', panel, 'Customize');
  const setters = new Map();

  for (const section of SECTIONS) {
    el('div', 'graphite-section', panel, section.title);
    for (const control of section.controls) {
      const row = el('div', 'graphite-row', panel);
      el('label', 'graphite-label', row, control.label);
      setters.set(control.key, ROW_BUILDERS[control.type](row, control, onChange));
    }
  }

  const reset = el('button', 'graphite-pill graphite-reset', panel, 'Reset to defaults');
  reset.type = 'button';
  reset.addEventListener('click', onReset);

  return {
    element: panel,
    show(visible) {
      panel.classList.toggle('is-open', visible);
    },
    sync(settings) {
      setters.forEach((set, key) => set(settings[key]));
    },
  };
}
