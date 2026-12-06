// Plain-DOM chrome around the canvas: toolbar, FPS counter, tooltip, arm labels, stats line.

function el(tag, cls, parent, text) {
  const node = document.createElement(tag);
  node.className = cls;
  if (text) node.textContent = text;
  if (parent) parent.appendChild(node);
  return node;
}

export function buildChrome(host, actions) {
  const root = el('div', 'graphite-root', host);
  const canvasWrap = el('div', 'graphite-canvas', root);
  const labels = el('div', 'graphite-labels', root);
  const tooltip = el('div', 'graphite-tooltip', root);
  const tipName = el('div', 'graphite-tooltip-name', tooltip);
  const tipFolder = el('div', 'graphite-tooltip-folder', tooltip);
  const fps = el('div', 'graphite-fps', root, '– fps');
  const toolbar = el('div', 'graphite-toolbar', root);
  const stats = el('div', 'graphite-stats', root);
  const notice = el('div', 'graphite-notice', root, 'Press Esc to leave focus');
  el('div', 'graphite-hint', root, 'drag to turn · scroll to zoom · click a star to open it');

  const button = (label, title, onClick) => {
    const b = el('button', 'graphite-button', toolbar, label);
    b.type = 'button';
    b.title = title;
    b.addEventListener('click', onClick);
    return b;
  };

  const buttons = {
    reset: button('Reset view', 'Back to the starting view', actions.reset),
    replay: button('Replay growth', 'Watch the vault grow from your first note', actions.replay),
    focus: button('Focus', 'Fill the screen (Esc to leave)', actions.focus),
    customize: button('Customize', 'Colours, shape, links and display', actions.customize),
  };

  return { root, canvasWrap, labels, tooltip, tipName, tipFolder, fps, stats, notice, buttons };
}

export function renderArmLabels(container, arms) {
  container.replaceChildren();
  return arms.map((arm) => {
    const label = document.createElement('div');
    label.className = 'graphite-arm-label';
    label.textContent = arm.name;
    const count = document.createElement('span');
    count.textContent = `${arm.count} notes`;
    label.appendChild(count);
    if (!arm.name) label.style.display = 'none';
    container.appendChild(label);
    return label;
  });
}

export function statsText(layout) {
  const notes = layout.stars.length;
  const arms = layout.arms.filter((a) => a.name).length;
  const parts = [`${notes} ${notes === 1 ? 'note' : 'notes'}`];
  if (arms) parts.push(`${arms} ${arms === 1 ? 'arm' : 'arms'}`);
  parts.push(`${layout.links.length} links`);
  return parts.join(' · ');
}
