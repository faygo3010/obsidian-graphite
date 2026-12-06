# Graphite

Your Obsidian vault, drawn in pencil as a stippled spiral galaxy.

![Graphite](assets/graphite.png)

Every note is a graphite dot. Each top-level folder becomes one arm of the spiral. Notes are placed by age: your oldest notes sit near the dense core and your newest ones out at the tips of the arms, so the galaxy grows outward as you write. Your most-linked notes are drawn as four-point sparkle stars.

## Features

- **Pencil-on-paper look** with real paper grain, or switch to **Slate** (chalk on dark).
- **Replay growth:** watch your vault build itself, note by note, in the order you wrote it.
- **Hover** a star to see its name, folder and links drawn in pencil.
- **Click** a star to open the note in a new tab. Ctrl/Cmd-click opens it in a split.
- **Threads:** show every link in the vault as a faint pencil line.
- Drag to turn, right-drag to move, scroll or pinch to zoom.
- Updates itself when notes or links change.
- Follows your system's reduced-motion setting.

![Slate](assets/graphite-slate.png)

## Install (by hand)

1. Run `npm install` and `npm run build`.
2. Copy `main.js`, `manifest.json` and `styles.css` into `<your vault>/.obsidian/plugins/graphite/`.
3. Reload Obsidian and enable **Graphite** in Settings → Community plugins.
4. Click the sparkles icon in the left ribbon, or run **Graphite: Open galaxy**.

## Develop

```bash
npm install
npm test          # layout unit tests
npm run build     # plugin bundle (main.js)
npm run demo      # browser demo with a sample vault: open demo/index.html
```

## Privacy

Graphite only reads your file list and links. It never changes your notes and makes no network requests.

## License

[MIT](LICENSE). Built with [three.js](https://threejs.org) (MIT).
