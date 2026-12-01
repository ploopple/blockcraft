// Turns chunk voxel data into render geometry: face culling + baked ambient occlusion.

import * as THREE from 'three';
import { CHUNK, WORLD_HEIGHT } from './world.js';
import { AIR, WATER, isOpaque, blockTiles } from './blocks.js';
import { ATLAS_COLS, ATLAS_ROWS } from './textures.js';

// face: normal n, in-plane axes u/v, and the corner the quad starts from.
// Vertex = base + u*sx + v*sy with (sx,sy) walking (0,0) (1,0) (1,1) (0,1),
// which keeps every quad counter-clockwise seen from outside.
const FACES = [
  { n: [0, 0, 1],  u: [1, 0, 0],  v: [0, 1, 0], base: [0, 0, 1], shade: 0.90 }, // +Z
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0], base: [1, 0, 0], shade: 0.90 }, // -Z
  { n: [1, 0, 0],  u: [0, 0, -1], v: [0, 1, 0], base: [1, 0, 1], shade: 0.76 }, // +X
  { n: [-1, 0, 0], u: [0, 0, 1],  v: [0, 1, 0], base: [0, 0, 0], shade: 0.76 }, // -X
  { n: [0, 1, 0],  u: [0, 0, 1],  v: [1, 0, 0], base: [0, 1, 0], shade: 1.00 }, // +Y
  { n: [0, -1, 0], u: [1, 0, 0],  v: [0, 0, 1], base: [0, 0, 0], shade: 0.52 }, // -Y
];

const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];
const AO_LEVELS = [0.44, 0.64, 0.83, 1.0];
const PAD_X = CHUNK + 2;
const PAD_Z = CHUNK + 2;
const padIndex = (x, y, z) => (y * PAD_Z + (z + 1)) * PAD_X + (x + 1);

// Copy the chunk plus a one-block skirt of neighbours into a flat array,
// so meshing never has to do map lookups.
function buildPad(world, chunk) {
  const pad = new Uint8Array(PAD_X * WORLD_HEIGHT * PAD_Z);
  const ox = chunk.cx * CHUNK;
  const oz = chunk.cz * CHUNK;
  const cache = new Map();

  const chunkAt = (cx, cz) => {
    const k = cx + ',' + cz;
    let c = cache.get(k);
    if (!c) { c = world.getChunk(cx, cz); cache.set(k, c); }
    return c;
  };

  for (let z = -1; z <= CHUNK; z++) {
    for (let x = -1; x <= CHUNK; x++) {
      const wx = ox + x, wz = oz + z;
      const cx = Math.floor(wx / CHUNK), cz = Math.floor(wz / CHUNK);
      const c = chunkAt(cx, cz);
      const lx = wx - cx * CHUNK;
      const lz = wz - cz * CHUNK;
      const src = c.data;
      for (let y = 0; y < WORLD_HEIGHT; y++) {
        pad[padIndex(x, y, z)] = src[(y * CHUNK + lz) * CHUNK + lx];
      }
    }
  }
  return pad;
}

export function buildChunkGeometry(world, chunk) {
  const pad = buildPad(world, chunk);
  const get = (x, y, z) => {
    if (y < 0 || y >= WORLD_HEIGHT) return AIR;
    if (x < -1 || x > CHUNK || z < -1 || z > CHUNK) return AIR;
    return pad[padIndex(x, y, z)];
  };

  const op = { pos: [], uv: [], col: [], idx: [] };
  const wt = { pos: [], uv: [], col: [], idx: [] };

  for (let y = 0; y < WORLD_HEIGHT; y++) {
    for (let z = 0; z < CHUNK; z++) {
      for (let x = 0; x < CHUNK; x++) {
        const id = get(x, y, z);
        if (id === AIR) continue;

        const water = id === WATER;
        const target = water ? wt : op;
        const tiles = blockTiles(id);

        for (let fi = 0; fi < 6; fi++) {
          const f = FACES[fi];
          const nid = get(x + f.n[0], y + f.n[1], z + f.n[2]);

          if (water) {
            if (nid !== AIR) continue;              // only the water surface is drawn
          } else {
            if (isOpaque(nid)) continue;            // hidden behind a solid block
            if (nid === id) continue;               // leaves next to leaves
          }

          const tile = fi === 4 ? tiles[0] : fi === 5 ? tiles[2] : tiles[1];
          const tx = tile % ATLAS_COLS;
          const ty = Math.floor(tile / ATLAS_COLS);
          const pad0 = 0.02;
          const u0 = (tx + pad0) / ATLAS_COLS;
          const u1 = (tx + 1 - pad0) / ATLAS_COLS;
          const v1 = 1 - (ty + pad0) / ATLAS_ROWS;
          const v0 = 1 - (ty + 1 - pad0) / ATLAS_ROWS;

          const base = target.pos.length / 3;
          const aoVals = [3, 3, 3, 3];

          for (let ci = 0; ci < 4; ci++) {
            const sx = CORNERS[ci][0];
            const sy = CORNERS[ci][1];

            let vx = f.base[0] + f.u[0] * sx + f.v[0] * sy;
            let vy = f.base[1] + f.u[1] * sx + f.v[1] * sy;
            let vz = f.base[2] + f.u[2] * sx + f.v[2] * sy;

            let ao = 1;
            if (!water) {
              const ux = f.u[0] * (2 * sx - 1), uy = f.u[1] * (2 * sx - 1), uz = f.u[2] * (2 * sx - 1);
              const wx2 = f.v[0] * (2 * sy - 1), wy2 = f.v[1] * (2 * sy - 1), wz2 = f.v[2] * (2 * sy - 1);
              const s1 = isOpaque(get(x + f.n[0] + ux, y + f.n[1] + uy, z + f.n[2] + uz)) ? 1 : 0;
              const s2 = isOpaque(get(x + f.n[0] + wx2, y + f.n[1] + wy2, z + f.n[2] + wz2)) ? 1 : 0;
              const s3 = isOpaque(get(x + f.n[0] + ux + wx2, y + f.n[1] + uy + wy2, z + f.n[2] + uz + wz2)) ? 1 : 0;
              const level = (s1 && s2) ? 0 : 3 - (s1 + s2 + s3);
              aoVals[ci] = level;
              ao = AO_LEVELS[level];
            }

            // water sits a little below the top of its cell
            if (water && f.n[1] === 1) vy -= 0.12;

            target.pos.push(x + vx, y + vy, z + vz);
            target.uv.push(ci === 0 || ci === 3 ? u0 : u1, ci < 2 ? v0 : v1);

            const shade = f.shade * ao;
            target.col.push(shade, shade, shade);
          }

          // split the quad along the diagonal that keeps AO smooth
          if (aoVals[0] + aoVals[2] > aoVals[1] + aoVals[3]) {
            target.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
          } else {
            target.idx.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
          }
        }
      }
    }
  }

  const make = (d) => {
    if (d.idx.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(d.col, 3));
    g.setIndex(d.idx);
    g.computeBoundingSphere();
    return g;
  };

  return { opaque: make(op), water: make(wt) };
}
