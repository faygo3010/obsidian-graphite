import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, SECTIONS, sanitizeSettings, resolveColors, pixelRatioFor } from '../src/settings.js';
import { buildLayout } from '../src/layout.js';

test('missing or broken saved data falls back to defaults', () => {
  assert.deepEqual(sanitizeSettings(undefined), DEFAULTS);
  assert.deepEqual(sanitizeSettings('nonsense'), DEFAULTS);
  assert.deepEqual(sanitizeSettings({ starSize: 'big', ink: 'purple', fps: 'yes' }), DEFAULTS);
});

test('sliders are clamped to their limits', () => {
  const s = sanitizeSettings({ starSize: 99, tilt: -10, spin: Number.NaN });
  assert.equal(s.starSize, 2.5);
  assert.equal(s.tilt, 0);
  assert.equal(s.spin, DEFAULTS.spin);
});

test('valid choices are kept and unknown keys dropped', () => {
  const s = sanitizeSettings({ paper: 'night', ink: 'sepia', quality: 'max', hack: '<script>' });
  assert.equal(s.paper, 'night');
  assert.equal(s.ink, 'sepia');
  assert.equal(s.quality, 'max');
  assert.equal('hack' in s, false);
});

test('old slate theme setting carries over', () => {
  assert.equal(sanitizeSettings({ theme: 'slate' }).paper, 'slate');
});

test('every default has a control and every control a default', () => {
  const keys = SECTIONS.flatMap((s) => s.controls.map((c) => c.key)).sort();
  assert.deepEqual(keys, Object.keys(DEFAULTS).sort());
});

test('ink turns to light chalk on dark paper', () => {
  const light = resolveColors({ ...DEFAULTS, paper: 'paper' });
  const dark = resolveColors({ ...DEFAULTS, paper: 'night' });
  assert.equal(light.ink, '#222224');
  assert.equal(dark.dark, true);
  assert.ok(parseInt(dark.ink.slice(1, 3), 16) > 180, dark.ink);
});

test('quality sets the pixel ratio', () => {
  assert.equal(pixelRatioFor('fast', 3), 1);
  assert.equal(pixelRatioFor('high', 3), 2);
  assert.equal(pixelRatioFor('max', 3), 3);
  assert.equal(pixelRatioFor('high', undefined), 1);
});

const vault = {
  notes: Array.from({ length: 40 }, (_, i) => ({ id: `${i % 2 ? 'A' : 'B'}/n${i}.md`, name: `n${i}`, folder: i % 2 ? 'A' : 'B', ctime: i })),
  links: [],
};

test('stipple 0 removes the dust and 2 doubles it', () => {
  const base = buildLayout(vault).dust.count;
  assert.equal(buildLayout(vault, { stipple: 0 }).dust.count, 0);
  assert.equal(buildLayout(vault, { stipple: 2 }).dust.count, base * 2);
});

test('arm curl moves the stars', () => {
  const a = buildLayout(vault, { curl: 1 }).stars[5];
  const b = buildLayout(vault, { curl: 3.5 }).stars[5];
  assert.notDeepEqual([a.x, a.z], [b.x, b.z]);
});
