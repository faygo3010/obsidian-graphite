// Browser demo with a made-up vault, so the look can be checked outside Obsidian.
import { GalaxyRenderer } from '../src/galaxy.js';
import { seededRandom } from '../src/layout.js';

function sampleVault() {
  const rand = seededRandom(42);
  const folders = [['Ideas', 120], ['Daily', 160], ['Projects', 70], ['Reading', 50]];
  const notes = [
    ...Array.from({ length: 12 }, (_, i) => ({ id: `Home ${i}.md`, name: i ? `Index ${i}` : 'Home', folder: '', ctime: i })),
    ...folders.flatMap(([folder, n]) =>
      Array.from({ length: n }, (_, i) => ({
        id: `${folder}/${folder} note ${i + 1}.md`,
        name: `${folder} note ${i + 1}`,
        folder,
        ctime: Math.floor(rand() * 1000) + 10,
      })),
    ),
  ];
  const hubs = notes.filter((_, i) => i % 23 === 0);
  const links = notes.flatMap((note) => {
    const count = Math.floor(rand() * 3);
    return Array.from({ length: count }, () => {
      const target = rand() < 0.5 ? hubs[Math.floor(rand() * hubs.length)] : notes[Math.floor(rand() * notes.length)];
      return [note.id, target.id];
    });
  });
  return { notes, links };
}

const host = document.getElementById('app');
const galaxy = new GalaxyRenderer(host, {
  onOpenNote: (id) => {
    const toast = document.getElementById('toast');
    toast.textContent = `In Obsidian this opens “${id}”`;
    toast.classList.add('is-visible');
    setTimeout(() => toast.classList.remove('is-visible'), 2200);
  },
});
galaxy.setData(sampleVault());
window.__galaxy = galaxy;
