// Pure layout: turns notes and links into galaxy positions. No three.js, no Obsidian,
// so it can be unit tested in Node.

const TAU = Math.PI * 2;

export const SHAPE = Object.freeze({
  coreRadius: 7,
  maxRadius: 62,
  winding: 2.3, // how tightly the arms curl (higher = more turns)
  diskThickness: 1.4,
  minDust: 32000,
  maxDust: 70000,
  dustPerNote: 10,
});

export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand) {
  const u = Math.max(rand(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * rand());
}

// A point on arm `arm` of `armCount`, `t` in [0,1] from core to tip.
export function armPoint(arm, armCount, t, rand, looseness = 1) {
  const radius = SHAPE.coreRadius + Math.pow(t, 0.9) * (SHAPE.maxRadius - SHAPE.coreRadius);
  const theta = (TAU * arm) / armCount + SHAPE.winding * Math.log(radius / SHAPE.coreRadius);
  const spread = (1.1 + 0.07 * radius) * looseness;
  return {
    x: Math.cos(theta) * radius + gaussian(rand) * spread,
    y: gaussian(rand) * SHAPE.diskThickness * (1.2 - 0.6 * t) * looseness,
    z: Math.sin(theta) * radius + gaussian(rand) * spread,
  };
}

function bulgePoint(rand, scale = 1) {
  const r = Math.abs(gaussian(rand)) * SHAPE.coreRadius * 0.9 * scale;
  const theta = rand() * TAU;
  return {
    x: Math.cos(theta) * r,
    y: gaussian(rand) * SHAPE.coreRadius * 0.28 * scale,
    z: Math.sin(theta) * r,
  };
}

function degreesOf(notes, links) {
  const degree = new Map(notes.map((n) => [n.id, 0]));
  for (const [a, b] of links) {
    if (degree.has(a)) degree.set(a, degree.get(a) + 1);
    if (degree.has(b)) degree.set(b, degree.get(b) + 1);
  }
  return degree;
}

// Folders become arms (largest first). Root notes sit in the core when folders exist,
// otherwise they are split across two arms so the galaxy still has a shape.
function groupIntoArms(notes) {
  const byFolder = new Map();
  for (const note of notes) {
    const list = byFolder.get(note.folder) ?? [];
    byFolder.set(note.folder, [...list, note]);
  }
  const rootNotes = byFolder.get('') ?? [];
  const folders = [...byFolder.entries()]
    .filter(([name]) => name !== '')
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));

  if (folders.length > 0) {
    return { arms: folders.map(([name, list]) => ({ name, notes: list })), core: rootNotes };
  }
  const sorted = [...rootNotes].sort(byAge);
  return {
    arms: [
      { name: '', notes: sorted.filter((_, i) => i % 2 === 0) },
      { name: '', notes: sorted.filter((_, i) => i % 2 === 1) },
    ].filter((arm) => arm.notes.length > 0),
    core: [],
  };
}

function byAge(a, b) {
  return a.ctime - b.ctime || a.id.localeCompare(b.id);
}

function placeStars(arms, core, degree, orderOf) {
  const armCount = Math.max(arms.length, 1);
  const maxDegree = Math.max(1, ...degree.values());
  const spikeCut = Math.max(4, maxDegree * 0.6);

  const star = (note, pos) => {
    const d = degree.get(note.id) ?? 0;
    return {
      id: note.id,
      name: note.name,
      folder: note.folder,
      ...pos,
      size: 2.6 + Math.sqrt(d) * 1.1,
      spike: d >= spikeCut,
      order: orderOf.get(note.id),
    };
  };

  const armStars = arms.flatMap((arm, armIndex) => {
    const sorted = [...arm.notes].sort(byAge);
    return sorted.map((note, rank) => {
      const rand = seededRandom(hashString(note.id));
      const t = (rank + 0.5) / sorted.length;
      return star(note, armPoint(armIndex, armCount, 0.08 + t * 0.92, rand, 0.55));
    });
  });
  const coreStars = core.map((note) => star(note, bulgePoint(seededRandom(hashString(note.id)), 0.8)));
  return [...coreStars, ...armStars];
}

function makeDust(armCount, noteCount, seed) {
  const count = Math.min(SHAPE.maxDust, SHAPE.minDust + noteCount * SHAPE.dustPerNote);
  const rand = seededRandom(seed);
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const alphas = new Float32Array(count);
  const orders = new Float32Array(count);

  for (let i = 0; i < count; i += 1) {
    const roll = rand();
    let p;
    let order;
    if (roll < 0.32) {
      p = bulgePoint(rand, 0.35 + 0.65 * rand());
      order = 0;
    } else if (roll < 0.975) {
      const t = Math.pow(rand(), 1.15);
      const looseness = rand() < 0.6 ? 0.55 : 1.5;
      p = armPoint(Math.floor(rand() * armCount), armCount, t, rand, looseness);
      order = t;
    } else {
      const r = SHAPE.maxRadius * (0.3 + rand() * 0.9);
      const theta = rand() * TAU;
      p = { x: Math.cos(theta) * r, y: gaussian(rand) * 6, z: Math.sin(theta) * r };
      order = 0.5;
    }
    positions.set([p.x, p.y, p.z], i * 3);
    sizes[i] = 1.0 + rand() * rand() * 1.8;
    alphas[i] = 0.45 + rand() * 0.5;
    orders[i] = order;
  }
  return { count, positions, sizes, alphas, orders };
}

function armTip(armIndex, armCount) {
  const radius = SHAPE.maxRadius * 1.04;
  const theta = (TAU * armIndex) / armCount + SHAPE.winding * Math.log(radius / SHAPE.coreRadius);
  return { x: Math.cos(theta) * radius, y: 0, z: Math.sin(theta) * radius };
}

export function buildLayout({ notes, links }) {
  const ids = new Set(notes.map((n) => n.id));
  const cleanLinks = links.filter(([a, b]) => a !== b && ids.has(a) && ids.has(b));
  const degree = degreesOf(notes, cleanLinks);
  const byTime = [...notes].sort(byAge);
  const orderOf = new Map(byTime.map((n, i) => [n.id, notes.length > 1 ? i / (notes.length - 1) : 0]));

  const { arms, core } = groupIntoArms(notes);
  const stars = placeStars(arms, core, degree, orderOf);
  const indexOf = new Map(stars.map((s, i) => [s.id, i]));
  const armCount = Math.max(arms.length, 1);

  return {
    stars,
    links: cleanLinks.map(([a, b]) => [indexOf.get(a), indexOf.get(b)]),
    arms: arms.map((arm, i) => ({ name: arm.name, count: arm.notes.length, tip: armTip(i, armCount) })),
    dust: makeDust(armCount, notes.length, 1337 + armCount),
  };
}
