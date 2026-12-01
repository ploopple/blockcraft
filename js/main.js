// Blockcraft — entry point: renderer, chunk streaming, game loop.

import * as THREE from 'three';
import { World, CHUNK, WORLD_HEIGHT, SAVE_KEY } from './world.js';
import { buildChunkGeometry } from './mesher.js';
import { buildAtlas } from './textures.js';
import { Player, raycastVoxel } from './player.js';
import { Controls } from './controls.js';
import { Hud } from './hud.js';
import { AIR, WATER, BEDROCK, HOTBAR } from './blocks.js';

const canvas = document.getElementById('scene');
const isMobile = /Android|iPhone|iPad|iPod|Mobile|Silk/i.test(navigator.userAgent) || window.innerWidth < 820;

// ---------- renderer ----------
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: !isMobile,
  powerPreference: 'high-performance',
  stencil: false,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.75 : 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const HORIZON = new THREE.Color(0xcfe6ff);
scene.fog = new THREE.Fog(HORIZON, 40, 90);

const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 600);
camera.rotation.order = 'YXZ';

// gradient sky dome
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
  uniforms: {
    topColor: { value: new THREE.Color(0x3f8fdd) },
    bottomColor: { value: HORIZON.clone() },
  },
  vertexShader: `
    varying vec3 vPos;
    void main() {
      vPos = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform vec3 topColor;
    uniform vec3 bottomColor;
    varying vec3 vPos;
    void main() {
      float h = clamp(normalize(vPos).y * 1.6 + 0.22, 0.0, 1.0);
      gl_FragColor = vec4(mix(bottomColor, topColor, pow(h, 0.85)), 1.0);
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(380, 20, 14), skyMat);
sky.frustumCulled = false;
scene.add(sky);

// ---------- textures & materials ----------
const atlas = buildAtlas();
const texture = new THREE.CanvasTexture(atlas);
texture.magFilter = THREE.NearestFilter;
texture.minFilter = THREE.NearestFilter;
texture.generateMipmaps = false;
texture.colorSpace = THREE.SRGBColorSpace;
texture.needsUpdate = true;

const blockMaterial = new THREE.MeshBasicMaterial({
  map: texture,
  vertexColors: true,
  alphaTest: 0.5,
  side: THREE.FrontSide,
});

const waterMaterial = new THREE.MeshBasicMaterial({
  map: texture,
  vertexColors: true,
  transparent: true,
  opacity: 0.74,
  depthWrite: false,
  side: THREE.DoubleSide,
});

// ---------- world ----------
let saved = null;
try {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw) saved = JSON.parse(raw);
} catch { saved = null; }

const seed = saved && Number.isFinite(saved.seed) ? saved.seed : Math.floor(Math.random() * 1e9);
const world = new World(seed);
if (saved && saved.edits) {
  try { world.loadEdits(saved.edits); } catch { /* ignore corrupt save */ }
}

const player = new Player(world);
player.spawn();

const hud = new Hud(atlas);

// ---------- chunk streaming ----------
const chunkObjects = new Map(); // "cx,cz" -> { cx, cz, opaque, water }
const viewRadius = isMobile ? 4 : 6;
const buildBudgetMs = isMobile ? 7 : 10;

function applyFog() {
  const far = viewRadius * CHUNK;
  scene.fog.near = far * 0.55;
  scene.fog.far = far * 0.98;
  // keep the far plane beyond the sky dome so the sky is never clipped
  camera.far = Math.max(420, far * 2.4);
  camera.updateProjectionMatrix();
}
applyFog();

function disposeEntry(entry) {
  if (entry.opaque) { scene.remove(entry.opaque); entry.opaque.geometry.dispose(); }
  if (entry.water) { scene.remove(entry.water); entry.water.geometry.dispose(); }
}

function buildChunk(cx, cz) {
  const key = cx + ',' + cz;
  const chunk = world.getChunk(cx, cz);
  const { opaque, water } = buildChunkGeometry(world, chunk);

  let entry = chunkObjects.get(key);
  if (entry) disposeEntry(entry);
  else entry = { cx, cz, opaque: null, water: null };

  if (opaque) {
    const mesh = new THREE.Mesh(opaque, blockMaterial);
    mesh.position.set(cx * CHUNK, 0, cz * CHUNK);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    scene.add(mesh);
    entry.opaque = mesh;
  }
  if (water) {
    const mesh = new THREE.Mesh(water, waterMaterial);
    mesh.position.set(cx * CHUNK, 0, cz * CHUNK);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.renderOrder = 2;
    scene.add(mesh);
    entry.water = mesh;
  }

  chunk.dirty = false;
  chunkObjects.set(key, entry);
}

function unloadChunk(key) {
  const entry = chunkObjects.get(key);
  if (!entry) return;
  disposeEntry(entry);
  chunkObjects.delete(key);
}

let chunkQueue = [];

function updateChunks() {
  const pcx = Math.floor(player.pos.x / CHUNK);
  const pcz = Math.floor(player.pos.z / CHUNK);

  // drop chunks that fell out of range
  for (const [key, e] of chunkObjects) {
    if (Math.abs(e.cx - pcx) > viewRadius + 1 || Math.abs(e.cz - pcz) > viewRadius + 1) {
      unloadChunk(key);
    }
  }

  // nearest-first queue, rebuilt only when the player crosses a chunk border
  if (chunkQueue.cx !== pcx || chunkQueue.cz !== pcz) {
    const list = [];
    for (let dz = -viewRadius; dz <= viewRadius; dz++) {
      for (let dx = -viewRadius; dx <= viewRadius; dx++) {
        const d2 = dx * dx + dz * dz;
        if (d2 > (viewRadius + 0.5) * (viewRadius + 0.5)) continue;
        list.push({ cx: pcx + dx, cz: pcz + dz, d2 });
      }
    }
    list.sort((a, b) => a.d2 - b.d2);
    chunkQueue = list;
    chunkQueue.cx = pcx;
    chunkQueue.cz = pcz;
  }

  const t0 = performance.now();
  for (let i = 0; i < chunkQueue.length; i++) {
    const { cx, cz } = chunkQueue[i];
    const key = cx + ',' + cz;
    const chunk = world.getChunk(cx, cz);
    const entry = chunkObjects.get(key);
    if (!entry || chunk.dirty) {
      buildChunk(cx, cz);
      if (performance.now() - t0 > buildBudgetMs) break;
    }
  }
}

// ---------- block highlight ----------
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
  new THREE.LineBasicMaterial({ color: 0x101010, transparent: true, opacity: 0.5 }),
);
highlight.visible = false;
highlight.renderOrder = 3;
scene.add(highlight);

// ---------- interaction ----------
const REACH = 6;
const eyeVec = new THREE.Vector3();
const dirVec = new THREE.Vector3();
let currentTarget = null;

function findTarget() {
  player.eyePosition(eyeVec);
  player.lookDirection(dirVec);
  return raycastVoxel(world, eyeVec, dirVec, REACH);
}

function intersectsPlayer(bx, by, bz) {
  const r = player.radius;
  const p = player.pos;
  const minX = p.x - r, maxX = p.x + r;
  const minY = p.y, maxY = p.y + player.height;
  const minZ = p.z - r, maxZ = p.z + r;
  return (bx + 1 > minX && bx < maxX && by + 1 > minY && by < maxY && bz + 1 > minZ && bz < maxZ);
}

function doBreak() {
  if (!running) return;
  const t = findTarget();
  if (!t) return;
  if (t.id === BEDROCK) { hud.toast('Bedrock is unbreakable'); return; }
  world.setBlock(t.x, t.y, t.z, AIR);
  scheduleSave();
}

function doPlace() {
  if (!running) return;
  const t = findTarget();
  if (!t) return;
  const [px, py, pz] = t.prev;
  if (py < 0 || py >= WORLD_HEIGHT) return;
  const existing = world.getBlock(px, py, pz);
  if (existing !== AIR && existing !== WATER) return;
  if (intersectsPlayer(px, py, pz)) return;
  world.setBlock(px, py, pz, hud.block);
  scheduleSave();
}

// ---------- saving ----------
let saveTimer = null;
function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ seed, edits: world.serializeEdits() }));
    } catch { /* storage full or blocked — keep playing */ }
  }, 900);
}

// ---------- controls ----------
const controls = new Controls({
  canvas,
  stickZone: document.getElementById('stickZone'),
  stickBase: document.getElementById('stickBase'),
  stickKnob: document.getElementById('stickKnob'),
  onBreak: doBreak,
  onPlace: doPlace,
  onFly: () => {
    player.flying = !player.flying;
    player.vel.y = 0;
    hud.toast(player.flying ? 'Flying — tap ✈ to land' : 'Walking');
  },
  onSelect: (i, relative) => { if (relative) hud.cycle(i); else hud.select(i); },
  onPause: () => pause(),
});

// ---------- overlay ----------
const overlay = document.getElementById('overlay');
const btnPlay = document.getElementById('btnPlay');
let running = false;

document.getElementById('seedLine').textContent = 'world seed ' + seed;
document.getElementById('controlHelp').innerHTML = isMobile
  ? `<div><b>Left thumb</b> — move</div>
     <div><b>Right side drag</b> — look around</div>
     <div><b>⛏</b> break &nbsp; <b>▣</b> place &nbsp; <b>⤒</b> jump</div>
     <div><b>Hotbar</b> — pick a block &nbsp; <b>✈</b> fly</div>`
  : `<div><b>WASD</b> move &nbsp; <b>Space</b> jump &nbsp; <b>Shift</b> sprint</div>
     <div><b>Mouse</b> look &nbsp; <b>Left click</b> break &nbsp; <b>Right click</b> place</div>
     <div><b>1–9</b> pick block &nbsp; <b>F</b> fly &nbsp; <b>Esc</b> pause</div>`;

function play() {
  overlay.classList.add('hidden');
  running = true;
  controls.setEnabled(true);
  if (!isMobile) {
    try {
      const p = canvas.requestPointerLock?.();
      if (p && p.catch) p.catch(() => {});
    } catch { /* pointer lock needs a gesture; keyboard/mouse still work */ }
  }
}

function pause() {
  if (!running) return;
  running = false;
  overlay.classList.remove('hidden');
  controls.setEnabled(false);
  btnPlay.textContent = 'RESUME';
  if (document.pointerLockElement) document.exitPointerLock?.();
}

btnPlay.addEventListener('click', play);

// ---------- resize ----------
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 250));

// ---------- loop ----------
let last = performance.now();
let fpsAccum = 0, fpsFrames = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;

  const look = controls.consumeLook();
  if (running && (look.dx || look.dy)) player.addLook(look.dx, look.dy, 0.0026);

  if (running) player.update(dt, controls.poll());

  player.eyePosition(eyeVec);
  camera.position.copy(eyeVec);
  camera.rotation.set(player.pitch, player.yaw, 0);
  sky.position.copy(camera.position);

  updateChunks();

  // block highlight follows what you're aiming at
  currentTarget = running ? findTarget() : null;
  if (currentTarget) {
    highlight.position.set(currentTarget.x + 0.5, currentTarget.y + 0.5, currentTarget.z + 0.5);
    highlight.visible = true;
  } else {
    highlight.visible = false;
  }

  renderer.render(scene, camera);

  // hud
  fpsAccum += dt; fpsFrames++;
  if (fpsAccum >= 0.5) {
    hud.setFps(Math.round(fpsFrames / fpsAccum));
    hud.setPos(player.pos.x, player.pos.y, player.pos.z);
    fpsAccum = 0; fpsFrames = 0;
  }
}

requestAnimationFrame(frame);

// expose for debugging / automated checks
window.__blockcraft = {
  world, player, hud, controls,
  get running() { return running; },
  play, pause,
  breakBlock: doBreak,
  placeBlock: doPlace,
  stats: () => ({
    chunks: chunkObjects.size,
    triangles: renderer.info.render.triangles,
    calls: renderer.info.render.calls,
    pos: [player.pos.x, player.pos.y, player.pos.z],
    onGround: player.onGround,
    target: currentTarget,
  }),
};
