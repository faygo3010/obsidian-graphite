import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildLayout } from './layout.js';
import { vertexShader, fragmentShader } from './shaders.js';
import { paperGrainUrl } from './paper.js';
import { buildChrome, renderArmLabels, statsText } from './ui.js';
import { buildPanel } from './panel.js';
import { DEFAULTS, LAYOUT_KEYS, sanitizeSettings, resolveColors, pixelRatioFor } from './settings.js';

const HOME_DISTANCE = 175;
const BASE_SPIN = 0.025; // radians per second at Spin 1
const PICK_RADIUS = 14; // pixels
const GROW_SECONDS = 7;
const INTRO_SECONDS = 2.5;
const REBUILD_DELAY = 120; // ms, while a shape slider is being dragged
const FPS_INTERVAL = 500; // ms
const NOTICE_MS = 2500;

function pointsGeometry({ positions, sizes, alphas, orders, kinds }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  g.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  g.setAttribute('aOrder', new THREE.BufferAttribute(orders, 1));
  g.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
  return g;
}

function starArrays(stars, sparkles) {
  const n = stars.length;
  const out = {
    positions: new Float32Array(n * 3),
    sizes: new Float32Array(n),
    alphas: new Float32Array(n),
    orders: new Float32Array(n),
    kinds: new Float32Array(n),
  };
  stars.forEach((s, i) => {
    const sparkle = sparkles && s.spike;
    out.positions.set([s.x, s.y, s.z], i * 3);
    out.sizes[i] = sparkle ? Math.max(s.size * 7, 32) : s.size;
    out.alphas[i] = 0.95;
    out.orders[i] = s.order;
    out.kinds[i] = sparkle ? 1 : 0;
  });
  return out;
}

function pointMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uInk: { value: new THREE.Color() },
      uPixelRatio: { value: 1 },
      uReveal: { value: 1 },
      uSizeScale: { value: 1 },
    },
  });
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export class GalaxyRenderer {
  constructor(host, { onOpenNote = () => {}, settings = DEFAULTS, onSettingsChange = () => {} } = {}) {
    this.onOpenNote = onOpenNote;
    this.onSettingsChange = onSettingsChange;
    this.systemReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.settings = sanitizeSettings(settings);
    this.data = null;
    this.layout = null;
    this.hovered = -1;
    this.pointer = null;
    this.reveal = 1;
    this.growth = null;
    this.labelEls = [];
    this.tmp = new THREE.Vector3();
    this.fpsCount = { frames: 0, since: performance.now() };

    this.ui = buildChrome(host, {
      reset: () => this.resetView(),
      replay: () => this.replay(GROW_SECONDS),
      focus: () => this.setFocus(!this.focused),
      customize: () => this.togglePanel(),
    });
    this.ui.root.style.setProperty('--graphite-grain', `url(${paperGrainUrl()})`);
    this.panel = buildPanel(this.ui.root, {
      onChange: (key, value) => this.setSettings({ ...this.settings, [key]: value }),
      onReset: () => this.setSettings(DEFAULTS),
    });

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setClearColor(0x000000, 0);
    this.ui.canvasWrap.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.5, 2000);
    this.tilted = new THREE.Group();
    this.disk = new THREE.Group();
    this.tilted.add(this.disk);
    this.scene.add(this.tilted);

    this.dustMaterial = pointMaterial();
    this.starMaterial = pointMaterial();
    this.threadMaterial = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false });
    this.hoverMaterial = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false });

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.08, minDistance: 25, maxDistance: 420 });

    this.applyLook();
    this.panel.sync(this.settings);
    this.bindPointer();
    this.bindFocusExit();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.ui.root);
    this.resize();
    this.resetView();
    this.lastTime = performance.now();
    this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  // ----- data and settings -----

  setData(data) {
    const first = this.data === null;
    this.data = data;
    this.rebuild();
    if (first) this.replay(INTRO_SECONDS);
  }

  setSettings(raw) {
    const prev = this.settings;
    this.settings = sanitizeSettings(raw);
    this.applyLook();
    if (LAYOUT_KEYS.some((key) => prev[key] !== this.settings[key])) {
      clearTimeout(this.rebuildTimer);
      this.rebuildTimer = setTimeout(() => this.rebuild(), REBUILD_DELAY);
    } else if (prev.sparkles !== this.settings.sparkles) {
      this.rebuild();
    }
    this.panel.sync(this.settings);
    this.onSettingsChange(this.settings);
  }

  motionOn() {
    const { motion } = this.settings;
    return motion === 'on' || (motion === 'auto' && !this.systemReducedMotion);
  }

  applyLook() {
    const s = this.settings;
    const colors = resolveColors(s);
    const ink = new THREE.Color(colors.ink);
    for (const m of [this.dustMaterial, this.starMaterial]) m.uniforms.uInk.value.copy(ink);
    this.threadMaterial.color.copy(ink);
    this.hoverMaterial.color.copy(ink);
    this.threadMaterial.opacity = s.threads;
    this.hoverMaterial.opacity = s.hoverLinks;
    this.starMaterial.uniforms.uSizeScale.value = s.starSize;
    if (this.threads) this.threads.visible = s.threadsOn;
    this.tilted.rotation.set(THREE.MathUtils.degToRad(s.tilt), 0, 0.62, 'ZXY');

    const root = this.ui.root;
    root.style.setProperty('--graphite-bg', colors.bg);
    root.style.setProperty('--graphite-ink', colors.ink);
    root.classList.toggle('graphite-dark', colors.dark);
    root.classList.toggle('graphite-no-grain', !s.grain);
    root.classList.toggle('graphite-no-vignette', !s.vignette);
    root.classList.toggle('graphite-no-labels', !s.folderNames);
    root.classList.toggle('graphite-no-fps', !s.fps);

    const ratio = pixelRatioFor(s.quality, window.devicePixelRatio);
    if (ratio !== this.renderer.getPixelRatio()) {
      this.renderer.setPixelRatio(ratio);
      if (this.width) this.resize();
    }
    for (const m of [this.dustMaterial, this.starMaterial]) m.uniforms.uPixelRatio.value = ratio;
  }

  rebuild() {
    if (!this.data) return;
    const { curl, armWidth, stipple, sparkles } = this.settings;
    this.clearObjects();
    this.layout = buildLayout(this.data, { curl, armWidth, stipple });
    const { dust, stars, links } = this.layout;

    this.dustPoints = new THREE.Points(
      pointsGeometry({ ...dust, kinds: new Float32Array(dust.count) }),
      this.dustMaterial,
    );
    this.starData = starArrays(stars, sparkles);
    this.starPoints = new THREE.Points(pointsGeometry(this.starData), this.starMaterial);
    this.ring = new THREE.Points(
      pointsGeometry({
        positions: new Float32Array(3),
        sizes: new Float32Array([0]),
        alphas: new Float32Array([0.8]),
        orders: new Float32Array([0]),
        kinds: new Float32Array([2]),
      }),
      this.starMaterial,
    );
    this.threads = new THREE.LineSegments(this.linkGeometry(links), this.threadMaterial);
    this.threads.visible = this.settings.threadsOn;
    this.hoverLines = new THREE.LineSegments(new THREE.BufferGeometry(), this.hoverMaterial);
    this.disk.add(this.dustPoints, this.threads, this.hoverLines, this.starPoints, this.ring);

    this.labelEls = renderArmLabels(this.ui.labels, this.layout.arms);
    this.ui.stats.textContent = statsText(this.layout);
    this.hovered = -2; // force the hover state to refresh
    this.setHovered(-1);
  }

  linkGeometry(pairs) {
    const pos = this.starData.positions;
    const arr = new Float32Array(pairs.length * 6);
    pairs.forEach(([a, b], i) => {
      arr.set(pos.subarray(a * 3, a * 3 + 3), i * 6);
      arr.set(pos.subarray(b * 3, b * 3 + 3), i * 6 + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    return g;
  }

  clearObjects() {
    for (const obj of [this.dustPoints, this.starPoints, this.ring, this.threads, this.hoverLines]) {
      if (!obj) continue;
      obj.geometry.dispose();
      this.disk.remove(obj);
    }
  }

  // ----- view actions -----

  togglePanel(open = !this.panelOpen) {
    this.panelOpen = open;
    this.panel.show(open);
    this.ui.buttons.customize.classList.toggle('is-on', open);
  }

  // Focus mode: the view is moved onto <body> as a full-window layer (so no parent layout
  // can clip it) and, where the platform allows, made truly fullscreen. Esc leaves it.
  setFocus(on) {
    if (on === Boolean(this.focused)) return;
    this.focused = on;
    const root = this.ui.root;
    if (on) {
      this.homeSlot = { parent: root.parentNode, next: root.nextSibling };
      document.body.appendChild(root);
      root.requestFullscreen?.().catch(() => {});
      clearTimeout(this.noticeTimer);
      this.ui.notice.classList.add('is-visible');
      this.noticeTimer = setTimeout(() => this.ui.notice.classList.remove('is-visible'), NOTICE_MS);
    } else {
      if (document.fullscreenElement === root) document.exitFullscreen?.().catch(() => {});
      this.homeSlot?.parent?.insertBefore(root, this.homeSlot.next);
      this.ui.notice.classList.remove('is-visible');
    }
    root.classList.toggle('graphite-focus', on);
    this.ui.buttons.focus.textContent = on ? 'Exit focus' : 'Focus';
    this.ui.buttons.focus.classList.toggle('is-on', on);
    requestAnimationFrame(() => {
      if (this.disposed) return;
      this.resize();
      this.resetView();
    });
  }

  bindFocusExit() {
    this.onKeyDown = (e) => {
      if (e.key !== 'Escape' || !this.focused) return;
      e.preventDefault();
      e.stopPropagation();
      this.setFocus(false);
    };
    // The browser swallows the Esc that ends real fullscreen, so listen for that too.
    this.onFullscreenChange = () => {
      if (this.focused && !document.fullscreenElement) this.setFocus(false);
    };
    document.addEventListener('keydown', this.onKeyDown, true);
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
  }

  replay(seconds) {
    if (!this.motionOn()) {
      this.reveal = 1;
      return;
    }
    this.growth = { start: performance.now(), seconds };
    this.reveal = 0;
  }

  resetView() {
    // Narrow (phone) views back the camera off so the whole galaxy fits.
    const fit = Math.max(1, 1.3 / this.camera.aspect);
    this.camera.position.set(0, 0, HOME_DISTANCE * fit);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  // ----- pointer and hover -----

  bindPointer() {
    const canvas = this.renderer.domElement;
    const at = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    canvas.addEventListener('pointermove', (e) => { this.pointer = at(e); });
    canvas.addEventListener('pointerleave', () => { this.pointer = null; this.setHovered(-1); });
    canvas.addEventListener('pointerdown', (e) => {
      this.downAt = at(e);
      if (this.panelOpen) this.togglePanel(false);
    });
    canvas.addEventListener('pointerup', (e) => {
      const up = at(e);
      if (!this.downAt || Math.hypot(up.x - this.downAt.x, up.y - this.downAt.y) > 5) return;
      const index = this.pick(up);
      if (index >= 0) this.onOpenNote(this.layout.stars[index].id, e.ctrlKey || e.metaKey);
    });
  }

  toScreen(x, y, z) {
    const v = this.tmp.set(x, y, z).applyMatrix4(this.disk.matrixWorld).project(this.camera);
    return { x: (v.x + 1) * 0.5 * this.width, y: (1 - v.y) * 0.5 * this.height, behind: v.z > 1 };
  }

  pick(point) {
    if (!this.layout || this.reveal < 1) return -1;
    const pos = this.starData.positions;
    let best = -1;
    let bestDist = PICK_RADIUS;
    for (let i = 0; i < this.layout.stars.length; i += 1) {
      const s = this.toScreen(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      const d = Math.hypot(s.x - point.x, s.y - point.y);
      if (!s.behind && d < bestDist) {
        best = i;
        bestDist = d;
      }
    }
    return best;
  }

  setHovered(index) {
    if (index === this.hovered || !this.layout) return;
    this.hovered = index;
    const sizes = this.ring.geometry.getAttribute('aSize');
    sizes.setX(0, index >= 0 ? 16 + this.layout.stars[index].size * 2 : 0);
    sizes.needsUpdate = true;
    this.renderer.domElement.style.cursor = index >= 0 ? 'pointer' : '';
    this.ui.tooltip.classList.toggle('is-visible', index >= 0);
    this.hoverLines.geometry.dispose();
    if (index < 0) {
      this.hoverLines.geometry = new THREE.BufferGeometry();
      return;
    }
    const star = this.layout.stars[index];
    const ringPos = this.ring.geometry.getAttribute('position');
    ringPos.setXYZ(0, star.x, star.y, star.z);
    ringPos.needsUpdate = true;
    this.ui.tipName.textContent = star.name;
    this.ui.tipFolder.textContent = star.folder || 'vault root';
    this.hoverLines.geometry = this.linkGeometry(this.layout.links.filter(([a, b]) => a === index || b === index));
  }

  // ----- frame loop -----

  resize() {
    const { width, height } = this.ui.root.getBoundingClientRect();
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  updateOverlay() {
    this.layout.arms.forEach((arm, i) => {
      const s = this.toScreen(arm.tip.x, arm.tip.y, arm.tip.z);
      this.labelEls[i].style.transform = `translate(${s.x}px, ${s.y}px)`;
      this.labelEls[i].style.opacity = this.reveal > 0.85 && !s.behind ? '' : '0';
    });
    if (this.hovered >= 0) {
      const star = this.layout.stars[this.hovered];
      const s = this.toScreen(star.x, star.y, star.z);
      this.ui.tooltip.style.transform = `translate(${s.x + 14}px, ${s.y - 10}px)`;
    }
  }

  countFrame(now) {
    const c = this.fpsCount;
    c.frames += 1;
    if (now - c.since < FPS_INTERVAL) return;
    this.ui.fps.textContent = `${Math.round((c.frames * 1000) / (now - c.since))} fps`;
    c.frames = 0;
    c.since = now;
  }

  tick(now) {
    const dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (this.motionOn()) this.disk.rotation.y -= dt * BASE_SPIN * this.settings.spin;
    if (this.growth) {
      const t = Math.min(1, (now - this.growth.start) / 1000 / this.growth.seconds);
      this.reveal = easeInOut(t);
      if (t >= 1) this.growth = null;
    }
    const reveal = this.reveal * 1.04;
    this.dustMaterial.uniforms.uReveal.value = reveal;
    this.starMaterial.uniforms.uReveal.value = reveal;
    this.controls.update();
    this.scene.updateMatrixWorld();
    if (this.layout) {
      if (this.pointer) this.setHovered(this.pick(this.pointer));
      this.updateOverlay();
    }
    this.renderer.render(this.scene, this.camera);
    this.countFrame(now);
    this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  dispose() {
    this.setFocus(false);
    this.disposed = true;
    document.removeEventListener('keydown', this.onKeyDown, true);
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    clearTimeout(this.noticeTimer);
    cancelAnimationFrame(this.frame);
    clearTimeout(this.rebuildTimer);
    this.resizeObserver.disconnect();
    this.clearObjects();
    this.controls.dispose();
    for (const m of [this.dustMaterial, this.starMaterial, this.threadMaterial, this.hoverMaterial]) m.dispose();
    this.renderer.dispose();
    this.ui.root.remove();
  }
}
