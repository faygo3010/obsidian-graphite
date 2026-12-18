# Graphite

Your Obsidian vault, drawn in pencil as a stippled spiral galaxy.

![Graphite](assets/graphite.png)

Every note is a graphite dot. Each top-level folder becomes one arm of the spiral. Notes are placed by age: your oldest notes sit near the dense core and your newest ones out at the tips of the arms, so the galaxy grows outward as you write. Your most-linked notes are drawn as four-point sparkle stars.

## Features

- **Pencil-on-paper look** with real paper grain.
- **Replay growth:** watch your vault build itself, note by note, in the order you wrote it.
- **Hover** a star to see its name, folder and links drawn in pencil.
- **Click** a star to open the note in a new tab. Ctrl/Cmd-click opens it in a split.
- Drag to turn, right-drag to move, scroll or pinch to zoom.
- **FPS counter** in the top-left corner.
- **Focus mode:** the Focus button (or the command **Graphite: Toggle focus mode**) fills the whole screen. Press **Esc** to go back.
- Updates itself when notes or links change.

### Customize panel

Everything is saved between sessions, and **Reset to defaults** puts it all back.

| Section | Controls |
|---------|----------|
| Look | Paper (paper, cream, grey, slate, night), ink (graphite, sepia, blue biro, red pencil, green), star size, stipple density, sparkles, paper grain, vignette |
| Shape | Arm curl, arm width, tilt |
| Links | Hover link strength, threads (every link as a faint line), thread strength |
| Display | Folder names, FPS counter, spin speed, motion (auto follows your system's reduced-motion setting), quality (fast, high, max) |

![Slate](assets/graphite-slate.png)

## Install with BRAT (beta)

[BRAT](https://github.com/TfTHacker/obsidian42-brat) installs plugins straight from GitHub and keeps them updated.

1. In Obsidian, go to Settings → Community plugins, turn them on, click **Browse**, then install and enable **Obsidian42 - BRAT**.
2. Open the command palette (`Ctrl/Cmd+P`) and run **BRAT: Add a beta plugin for testing**.
3. Paste `faygo3010/obsidian-graphite` (or `https://github.com/faygo3010/obsidian-graphite`) and click **Add Plugin**.
4. Go to Settings → Community plugins and enable **Graphite**.
5. Click the sparkles icon in the left ribbon, or run **Graphite: Open galaxy**.

To update later, run **BRAT: Check for updates to all beta plugins and themes**.

BRAT installs from the latest GitHub release, which needs `main.js`, `manifest.json` and `styles.css` attached. The Release workflow in this repo does that.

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
