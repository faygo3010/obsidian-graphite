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

import { dominantPrefix, armKeyOf } from '../src/layout.js';

const many = (folder, n, start = 0) =>
  Array.from({ length: n }, (_, i) => note(`${folder}/n${start + i}.md`, folder, start + i));

test('a vault kept inside one big folder uses its subfolders as arms', () => {
  const notes = [
    ...many('Vault/People', 40),
    ...many('Vault/Places', 30, 100),
    ...many('Vault/Ideas', 20, 200),
    note('README.md', '', 999),
  ];
  assert.deepEqual(dominantPrefix(notes), ['Vault']);
  const { arms } = buildLayout({ notes, links: [] });
  assert.deepEqual(arms.map((a) => a.name), ['People', 'Places', 'Ideas']);
});

test('a flat vault inside one folder still becomes a two-arm spiral', () => {
  const notes = many('Vault', 300);
  const { arms, stars } = buildLayout({ notes, links: [] });
  assert.equal(arms.length, 2);
  assert.equal(stars.length, 300);
});

test('many loose notes get their own arm instead of a crowded core', () => {
  const notes = [...many('Vault', 200), ...many('Vault/Sub', 100, 500)];
  const { arms } = buildLayout({ notes, links: [] });
  assert.deepEqual(arms.map((a) => a.name).sort(), ['Sub', 'Vault']);
});

test('more than eight folders share an Other arm', () => {
  const notes = Array.from({ length: 12 }, (_, f) => many(`F${f}`, 12 - f, f * 100)).flat();
  const { arms, stars } = buildLayout({ notes, links: [] });
  assert.equal(arms.length, 8);
  assert.equal(arms.at(-1).name, 'Other');
  assert.equal(stars.length, notes.length);
});

test('a link-heavy vault keeps most stars small and only a few sparkles', () => {
  const notes = many('Vault/A', 500).concat(many('Vault/B', 500, 1000));
  const links = notes.flatMap((n, i) => Array.from({ length: 20 }, (_, k) => [n.id, notes[(i * 7 + k * 13) % notes.length].id]));
  const { stars } = buildLayout({ notes, links });
  const sorted = stars.map((s) => s.size).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  assert.ok(median < 2.5, `median size ${median}`);
  assert.ok(stars.filter((s) => s.spike).length <= 12);
});

test('armKeyOf picks the folder just below the prefix', () => {
  assert.equal(armKeyOf('Vault/People/Family', ['Vault']), 'People');
  assert.equal(armKeyOf('Vault', ['Vault']), '');
  assert.equal(armKeyOf('Other/Thing', ['Vault']), 'Other');
  assert.equal(armKeyOf('', []), '');
});
