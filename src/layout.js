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
export function armPoint(arm, armCount, t, rand, looseness = 1, winding = SHAPE.winding) {
  const radius = SHAPE.coreRadius + Math.pow(t, 0.9) * (SHAPE.maxRadius - SHAPE.coreRadius);
  const theta = (TAU * arm) / armCount + winding * Math.log(radius / SHAPE.coreRadius);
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

const MAX_ARMS = 8;
const DOMINANT_SHARE = 0.8;

function segmentsOf(folder) {
  return folder ? folder.split('/').filter(Boolean) : [];
}

// The deepest folder that holds most of the vault. A vault kept inside one big
// folder would otherwise collapse into a single arm, so we look inside it instead.
export function dominantPrefix(notes) {
  const paths = notes.map((n) => segmentsOf(n.folder));
  let prefix = [];
  for (;;) {
    const counts = new Map();
    for (const segs of paths) {
      const inside = prefix.every((p, i) => segs[i] === p);
      if (inside && segs.length > prefix.length) {
        const next = segs[prefix.length];
        counts.set(next, (counts.get(next) ?? 0) + 1);
      }
    }
    const [best, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
    if (!best || count < notes.length * DOMINANT_SHARE) return prefix;
    prefix = [...prefix, best];
  }
}

// Which arm a note belongs to: the first folder below the dominant prefix
// ('' means it sits directly in the prefix folder, or the vault root).
export function armKeyOf(folder, prefix) {
  const segs = segmentsOf(folder);
  const inside = prefix.every((p, i) => segs[i] === p);
  if (inside) return segs[prefix.length] ?? '';
  return segs[0] ?? '';
}

function splitByAge(notes, count) {
  const sorted = [...notes].sort(byAge);
  return Array.from({ length: count }, (_, k) => ({
    name: '',
    notes: sorted.filter((_, i) => i % count === k),
  })).filter((arm) => arm.notes.length > 0);
}

// Folders become arms (largest first, at most MAX_ARMS; the rest share an "Other" arm).
// Loose notes sit in the core, unless there are so many that they deserve an arm.
// With fewer than two folders the notes are split across two arms so it stays a spiral.
function groupIntoArms(notes) {
  const prefix = dominantPrefix(notes);
  const byKey = new Map();
  for (const note of notes) {
    const key = armKeyOf(note.folder, prefix);
    byKey.set(key, [...(byKey.get(key) ?? []), note]);
  }
  let loose = byKey.get('') ?? [];
  let folders = [...byKey.entries()]
    .filter(([name]) => name !== '')
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([name, list]) => ({ name, notes: list }));

  if (loose.length > 20 && loose.length > notes.length * 0.15) {
    folders = [...folders, { name: prefix[prefix.length - 1] ?? 'Root', notes: loose }]
      .sort((a, b) => b.notes.length - a.notes.length);
    loose = [];
  }
  if (folders.length > MAX_ARMS) {
    const kept = folders.slice(0, MAX_ARMS - 1);
    const rest = folders.slice(MAX_ARMS - 1).flatMap((f) => f.notes);
    folders = [...kept, { name: 'Other', notes: rest }];
  }
  if (folders.length < 2) {
    return { arms: splitByAge([...loose, ...folders.flatMap((f) => f.notes)], 2), core: [] };
  }
  return { arms: folders, core: loose };
}

function byAge(a, b) {
  return a.ctime - b.ctime || a.id.localeCompare(b.id);
}

// Star size comes from where a note ranks among its vault, not its raw link count,
// so link-heavy vaults still show a few clear hubs instead of a field of blobs.
function sizing(notes, degree) {
  const ranked = [...notes].sort((a, b) => degree.get(a.id) - degree.get(b.id));
  const percentile = new Map(ranked.map((n, i) => [n.id, ranked.length > 1 ? i / (ranked.length - 1) : 0]));
  const spikeCount = Math.max(1, Math.min(12, Math.round(notes.length * 0.008)));
  const spikes = new Set(
    ranked.slice(-spikeCount).filter((n) => degree.get(n.id) >= 3).map((n) => n.id),
  );
  const scale = Math.min(1, Math.max(0.6, Math.sqrt(500 / Math.max(notes.length, 1))));
  return { percentile, spikes, scale };
}

function placeStars(arms, core, degree, orderOf, shape) {
  const armCount = Math.max(arms.length, 1);
  const { percentile, spikes, scale } = sizing([...core, ...arms.flatMap((a) => a.notes)], degree);

  const star = (note, pos) => ({
    id: note.id,
    name: note.name,
    folder: note.folder,
    ...pos,
    size: (1.8 + 5.5 * Math.pow(percentile.get(note.id), 4)) * scale,
    spike: spikes.has(note.id),
    order: orderOf.get(note.id),
  });

  const armStars = arms.flatMap((arm, armIndex) => {
    const sorted = [...arm.notes].sort(byAge);
    const looseness = (0.55 + Math.min(0.9, sorted.length / 400)) * shape.armWidth;
    return sorted.map((note, rank) => {
      const rand = seededRandom(hashString(note.id));
      const t = (rank + 0.5) / sorted.length;
      return star(note, armPoint(armIndex, armCount, 0.08 + t * 0.92, rand, looseness, shape.curl));
    });
  });
  const coreStars = core.map((note) => star(note, bulgePoint(seededRandom(hashString(note.id)), 0.8)));
  return [...coreStars, ...armStars];
}

function makeDust(armCount, noteCount, seed, shape) {
  const base = Math.min(SHAPE.maxDust, SHAPE.minDust + noteCount * SHAPE.dustPerNote);
  const count = Math.round(base * shape.stipple);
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
      p = armPoint(Math.floor(rand() * armCount), armCount, t, rand, looseness * shape.armWidth, shape.curl);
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

function armTip(armIndex, armCount, winding) {
  const radius = SHAPE.maxRadius * 1.04;
  const theta = (TAU * armIndex) / armCount + winding * Math.log(radius / SHAPE.coreRadius);
  return { x: Math.cos(theta) * radius, y: 0, z: Math.sin(theta) * radius };
}

// Options come from the Customize panel: curl (arm winding), armWidth and stipple (dust amount).
export function buildLayout({ notes, links }, options = {}) {
  const shape = { curl: SHAPE.winding, armWidth: 1, stipple: 1, ...options };
  const ids = new Set(notes.map((n) => n.id));
  const cleanLinks = links.filter(([a, b]) => a !== b && ids.has(a) && ids.has(b));
  const degree = degreesOf(notes, cleanLinks);
  const byTime = [...notes].sort(byAge);
  const orderOf = new Map(byTime.map((n, i) => [n.id, notes.length > 1 ? i / (notes.length - 1) : 0]));

  const { arms, core } = groupIntoArms(notes);
  const stars = placeStars(arms, core, degree, orderOf, shape);
  const indexOf = new Map(stars.map((s, i) => [s.id, i]));
  const armCount = Math.max(arms.length, 1);

  return {
    stars,
    links: cleanLinks.map(([a, b]) => [indexOf.get(a), indexOf.get(b)]),
    arms: arms.map((arm, i) => ({ name: arm.name, count: arm.notes.length, tip: armTip(i, armCount, shape.curl) })),
    dust: makeDust(armCount, notes.length, 1337 + armCount, shape),
  };
}
