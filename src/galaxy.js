import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildLayout } from './layout.js';
import { vertexShader, fragmentShader } from './shaders.js';
import { paperGrainUrl, THEMES } from './paper.js';
import { buildChrome, renderArmLabels, statsText } from './ui.js';

const HOME_DISTANCE = 175;
const TILT = new THREE.Euler(0.38, 0, 0.62, 'ZXY');
const SPIN_SPEED = 0.025; // radians per second
const PICK_RADIUS = 14; // pixels
const GROW_SECONDS = 7;
const INTRO_SECONDS = 2.5;

function pointsGeometry({ positions, sizes, alphas, orders, kinds }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  g.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  g.setAttribute('aOrder', new THREE.BufferAttribute(orders, 1));
  g.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
  return g;
}

function starArrays(stars) {
  const n = stars.length;
  const out = {
    positions: new Float32Array(n * 3),
    sizes: new Float32Array(n),
    alphas: new Float32Array(n),
    orders: new Float32Array(n),
    kinds: new Float32Array(n),
  };
  stars.forEach((s, i) => {
    out.positions.set([s.x, s.y, s.z], i * 3);
    out.sizes[i] = s.spike ? Math.max(s.size * 7, 32) : s.size;
    out.alphas[i] = 0.95;
    out.orders[i] = s.order;
    out.kinds[i] = s.spike ? 1 : 0;
  });
  return out;
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export class GalaxyRenderer {
  constructor(host, { onOpenNote = () => {}, theme = 'paper', onThemeChange = () => {} } = {}) {
    this.onOpenNote = onOpenNote;
    this.onThemeChange = onThemeChange;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.layout = null;
    this.hovered = -1;
    this.pointer = null;
    this.reveal = 1;
    this.growth = null;
    this.threadsOn = false;
    this.labelEls = [];
    this.tmp = new THREE.Vector3();

    this.ui = buildChrome(host, {
      reset: () => this.resetView(),
      replay: () => this.replay(GROW_SECONDS),
      toggleThreads: () => this.setThreads(!this.threadsOn),
      toggleTheme: () => this.setTheme(this.theme === 'paper' ? 'slate' : 'paper', true),
    });
    this.ui.root.style.setProperty('--graphite-grain', `url(${paperGrainUrl()})`);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.ui.canvasWrap.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.5, 2000);
    this.tilted = new THREE.Group();
    this.tilted.rotation.copy(TILT);
    this.disk = new THREE.Group();
    this.tilted.add(this.disk);
    this.scene.add(this.tilted);

    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uInk: { value: new THREE.Color() },
        uPixelRatio: { value: this.renderer.getPixelRatio() },
        uReveal: { value: 1 },
      },
    });
    this.threadMaterial = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.07, depthWrite: false });
    this.hoverMaterial = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false });

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.08, minDistance: 25, maxDistance: 420 });

    this.setTheme(theme, false);
    this.bindPointer();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.ui.root);
    this.resize();
    this.resetView();
    this.lastTime = performance.now();
    this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  setData(data) {
    const first = this.layout === null;
    this.clearObjects();
    this.layout = buildLayout(data);
    const { dust, stars, links } = this.layout;

    this.dustPoints = new THREE.Points(
      pointsGeometry({ ...dust, kinds: new Float32Array(dust.count) }),
      this.material,
    );
    this.starData = starArrays(stars);
    this.starPoints = new THREE.Points(pointsGeometry(this.starData), this.material);
    this.ring = new THREE.Points(
      pointsGeometry({
        positions: new Float32Array(3),
        sizes: new Float32Array([0]),
        alphas: new Float32Array([0.8]),
        orders: new Float32Array([0]),
        kinds: new Float32Array([2]),
      }),
      this.material,
    );
    this.threads = new THREE.LineSegments(this.linkGeometry(links), this.threadMaterial);
    this.threads.visible = this.threadsOn;
    this.hoverLines = new THREE.LineSegments(new THREE.BufferGeometry(), this.hoverMaterial);
    this.disk.add(this.dustPoints, this.threads, this.hoverLines, this.starPoints, this.ring);

    this.labelEls = renderArmLabels(this.ui.labels, this.layout.arms);
    this.ui.stats.textContent = statsText(this.layout);
    this.setHovered(-1);
    if (first) this.replay(INTRO_SECONDS);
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

  setTheme(name, notify) {
    this.theme = THEMES[name] ? name : 'paper';
    const theme = THEMES[this.theme];
    const ink = new THREE.Color(...theme.ink);
    this.material.uniforms.uInk.value.copy(ink);
    this.threadMaterial.color.copy(ink);
    this.hoverMaterial.color.copy(ink);
    Object.values(THEMES).forEach((t) => this.ui.root.classList.toggle(t.cls, t === theme));
    this.ui.buttons.theme.textContent = this.theme === 'paper' ? 'Slate' : 'Paper';
    if (notify) this.onThemeChange(this.theme);
  }

  setThreads(on) {
    this.threadsOn = on;
    if (this.threads) this.threads.visible = on;
    this.ui.buttons.threads.classList.toggle('is-on', on);
  }

  replay(seconds) {
    if (this.reducedMotion) {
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

  bindPointer() {
    const canvas = this.renderer.domElement;
    const at = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    canvas.addEventListener('pointermove', (e) => { this.pointer = at(e); });
    canvas.addEventListener('pointerleave', () => { this.pointer = null; this.setHovered(-1); });
    canvas.addEventListener('pointerdown', (e) => { this.downAt = at(e); });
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

  tick(now) {
    const dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (!this.reducedMotion) this.disk.rotation.y -= dt * SPIN_SPEED;
    if (this.growth) {
      const t = Math.min(1, (now - this.growth.start) / 1000 / this.growth.seconds);
      this.reveal = easeInOut(t);
      if (t >= 1) this.growth = null;
    }
    this.material.uniforms.uReveal.value = this.reveal * 1.04;
    this.controls.update();
    this.scene.updateMatrixWorld();
    if (this.layout) {
      if (this.pointer) this.setHovered(this.pick(this.pointer));
      this.updateOverlay();
    }
    this.renderer.render(this.scene, this.camera);
    this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.clearObjects();
    this.controls.dispose();
    this.material.dispose();
    this.threadMaterial.dispose();
    this.hoverMaterial.dispose();
    this.renderer.dispose();
    this.ui.root.remove();
  }
}
