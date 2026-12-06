// Reads only the file list and resolved links. Never writes to the vault.

export function folderOf(path) {
  const slash = path.lastIndexOf('/');
  return slash === -1 ? '' : path.slice(0, slash);
}

export function readVault(app) {
  const files = app.vault.getMarkdownFiles();
  const notes = files.map((file) => ({
    id: file.path,
    name: file.basename,
    folder: folderOf(file.path),
    ctime: file.stat?.ctime ?? 0,
  }));
  const ids = new Set(notes.map((n) => n.id));
  const resolved = app.metadataCache.resolvedLinks ?? {};
  const links = Object.entries(resolved).flatMap(([source, targets]) =>
    Object.keys(targets)
      .filter((target) => target !== source && ids.has(source) && ids.has(target))
      .map((target) => [source, target]),
  );
  return { notes, links };
}
