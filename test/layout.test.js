import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLayout, hashString, seededRandom, SHAPE } from '../src/layout.js';

const note = (id, folder, ctime) => ({ id, name: id.split('/').pop(), folder, ctime });

const sample = () => ({
  notes: [
    note('Home.md', '', 1),
    note('Ideas/a.md', 'Ideas', 2),
    note('Ideas/b.md', 'Ideas', 5),
    note('Ideas/c.md', 'Ideas', 9),
    note('Daily/d1.md', 'Daily', 3),
    note('Daily/d2.md', 'Daily', 8),
  ],
  links: [
    ['Home.md', 'Ideas/a.md'],
    ['Home.md', 'Daily/d1.md'],
    ['Ideas/a.md', 'Ideas/b.md'],
    ['Ideas/a.md', 'Ideas/a.md'],
    ['Ideas/a.md', 'Missing.md'],
  ],
});

const radius = (s) => Math.hypot(s.x, s.z);

test('places every note exactly once with finite coordinates', () => {
  const { stars } = buildLayout(sample());
  assert.equal(stars.length, 6);
  assert.equal(new Set(stars.map((s) => s.id)).size, 6);
  for (const s of stars) {
    assert.ok([s.x, s.y, s.z, s.size].every(Number.isFinite), s.id);
  }
});

test('one arm per folder, largest folder first', () => {
  const { arms } = buildLayout(sample());
  assert.deepEqual(arms.map((a) => [a.name, a.count]), [['Ideas', 3], ['Daily', 2]]);
});

test('drops self links and links to missing notes', () => {
  const { links } = buildLayout(sample());
  assert.equal(links.length, 3);
  for (const [a, b] of links) assert.ok(a !== b && a !== undefined && b !== undefined);
});

test('older notes in an arm sit closer to the core', () => {
  const { stars } = buildLayout(sample());
  const byId = new Map(stars.map((s) => [s.id, s]));
  assert.ok(radius(byId.get('Ideas/a.md')) < radius(byId.get('Ideas/c.md')));
});

test('growth order follows creation time from 0 to 1', () => {
  const { stars } = buildLayout(sample());
  const byId = new Map(stars.map((s) => [s.id, s]));
  assert.equal(byId.get('Home.md').order, 0);
  assert.equal(byId.get('Ideas/c.md').order, 1);
});

test('layout is stable between runs', () => {
  assert.deepEqual(buildLayout(sample()).stars, buildLayout(sample()).stars);
});

test('a vault with no folders still forms two arms', () => {
  const notes = Array.from({ length: 10 }, (_, i) => note(`n${i}.md`, '', i));
  const { arms, stars } = buildLayout({ notes, links: [] });
  assert.equal(arms.length, 2);
  assert.equal(stars.length, 10);
});

test('empty vault does not throw and still has dust', () => {
  const layout = buildLayout({ notes: [], links: [] });
  assert.equal(layout.stars.length, 0);
  assert.equal(layout.dust.count, SHAPE.minDust);
});

test('random helpers are deterministic', () => {
  assert.equal(hashString('abc'), hashString('abc'));
  const a = seededRandom(7);
  const b = seededRandom(7);
  assert.equal(a(), b());
});
