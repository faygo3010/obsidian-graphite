import { ItemView, Plugin, TFile, debounce } from 'obsidian';
import { GalaxyRenderer } from './galaxy.js';
import { readVault } from './vault-data.js';
import { sanitizeSettings } from './settings.js';

const VIEW_TYPE = 'graphite-galaxy';
const ICON = 'sparkles';
const SAVE_DELAY = 400; // ms; sliders fire many changes while dragging

class GalaxyView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.galaxy = null;
  }

  getViewType() {
    return VIEW_TYPE;
  }

  getDisplayText() {
    return 'Graphite';
  }

  getIcon() {
    return ICON;
  }

  async onOpen() {
    this.contentEl.empty();
    this.contentEl.addClass('graphite-view');
    try {
      this.galaxy = new GalaxyRenderer(this.contentEl, {
        settings: this.plugin.settings,
        onOpenNote: (path, split) => this.openNote(path, split),
        onSettingsChange: (settings) => this.plugin.updateSettings(settings),
      });
    } catch (error) {
      this.contentEl.createDiv({
        cls: 'graphite-error',
        text: 'Graphite could not start. It needs WebGL: turn on Settings → Appearance → Hardware acceleration and restart Obsidian.',
      });
      return;
    }
    this.refresh();
    const refresh = debounce(() => this.refresh(), 800, true);
    this.registerEvent(this.app.metadataCache.on('resolved', refresh));
    this.registerEvent(this.app.vault.on('create', refresh));
    this.registerEvent(this.app.vault.on('delete', refresh));
    this.registerEvent(this.app.vault.on('rename', refresh));
  }

  refresh() {
    this.galaxy?.setData(readVault(this.app));
  }

  openNote(path, split) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (file instanceof TFile) this.app.workspace.getLeaf(split ? 'split' : 'tab').openFile(file);
  }

  async onClose() {
    this.galaxy?.dispose();
    this.galaxy = null;
  }
}

export default class GraphitePlugin extends Plugin {
  async onload() {
    this.settings = sanitizeSettings(await this.loadData());
    this.saveSoon = debounce(() => this.saveData(this.settings), SAVE_DELAY, true);
    this.registerView(VIEW_TYPE, (leaf) => new GalaxyView(leaf, this));
    this.addRibbonIcon(ICON, 'Open Graphite galaxy', () => this.activateView());
    this.addCommand({ id: 'open', name: 'Open galaxy', callback: () => this.activateView() });
    this.addCommand({
      id: 'toggle-focus',
      name: 'Toggle focus mode',
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(GalaxyView);
        if (!view?.galaxy) return false;
        if (!checking) view.galaxy.setFocus(!view.galaxy.focused);
        return true;
      },
    });
  }

  onunload() {
    this.saveSoon?.run();
  }

  updateSettings(settings) {
    this.settings = sanitizeSettings(settings);
    this.saveSoon();
  }

  async activateView() {
    const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (existing) {
      this.app.workspace.revealLeaf(existing);
      return;
    }
    const leaf = this.app.workspace.getLeaf('tab');
    await leaf.setViewState({ type: VIEW_TYPE, active: true });
    this.app.workspace.revealLeaf(leaf);
  }
}
