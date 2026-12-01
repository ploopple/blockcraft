// Voxel world: chunk storage, procedural terrain, block edits and saving.

import { fbm2, hash3 } from './noise.js';
import {
  AIR, GRASS, DIRT, STONE, SAND, LOG, LEAVES, WATER, BEDROCK, SNOW, GRAVEL,
} from './blocks.js';

export const CHUNK = 16;
export const WORLD_HEIGHT = 72;
export const SEA_LEVEL = 24;
export const SAVE_KEY = 'blockcraft.world.v1';

const idx = (x, y, z) => (y * CHUNK + z) * CHUNK + x;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export class Chunk {
  constructor(cx, cz) {
    this.cx = cx;
    this.cz = cz;
    this.data = new Uint8Array(CHUNK * CHUNK * WORLD_HEIGHT);
    this.generated = false;
    this.dirty = true;
  }
  get(x, y, z) {
    if (x < 0 || x >= CHUNK || z < 0 || z >= CHUNK || y < 0 || y >= WORLD_HEIGHT) return AIR;
    return this.data[idx(x, y, z)];
  }
  set(x, y, z, id) {
    if (x < 0 || x >= CHUNK || z < 0 || z >= CHUNK || y < 0 || y >= WORLD_HEIGHT) return;
    this.data[idx(x, y, z)] = id;
  }
}

export class World {
  constructor(seed = 20261201) {
    this.seed = seed;
    this.chunks = new Map();
    this.edits = new Map(); // "x,y,z" -> block id
    this.onEdit = null;
  }

  key(cx, cz) { return cx + ',' + cz; }

  getChunk(cx, cz, create = true) {
    const k = this.key(cx, cz);
    let c = this.chunks.get(k);
    if (!c && create) {
      c = new Chunk(cx, cz);
      this.chunks.set(k, c);
      this.generate(c);
    }
    return c || null;
  }

  // ---------- terrain shape ----------
  heightAt(x, z) {
    const s = this.seed;
    const cont = fbm2(x * 0.0055, z * 0.0055, s, 4);          // continents
    const hills = fbm2(x * 0.028, z * 0.028, s + 91, 3);      // rolling hills
    const ridge = fbm2(x * 0.0032, z * 0.0032, s + 517, 2);   // mountain ridges
    const land = smoothstep(0.44, 0.62, cont);                // 0 = ocean, 1 = inland
    const mountain = Math.max(0, ridge - 0.55) * 2.4;

    let h = 13 + land * 21 + hills * 6 + mountain * 26 * land;
    h += (fbm2(x * 0.11, z * 0.11, s + 7, 2) - 0.5) * 1.8;    // fine detail
    return clamp(Math.floor(h), 2, WORLD_HEIGHT - 14);
  }

  surfaceType(h, slope) {
    if (h <= SEA_LEVEL + 1) return SAND;
    if (h > 54) return SNOW;
    if (h > 48 || slope >= 3) return STONE;
    return GRASS;
  }

  // ---------- generation ----------
  generate(chunk) {
    if (chunk.generated) return;
    const ox = chunk.cx * CHUNK;
    const oz = chunk.cz * CHUNK;

    // heightmap for the chunk plus a padded margin (trees + slope lookups)
    const PAD = 3;
    const W = CHUNK + PAD * 2;
    const hm = new Int16Array(W * W);
    const hAt = (px, pz) => hm[(pz + PAD) * W + (px + PAD)];
    for (let pz = -PAD; pz < CHUNK + PAD; pz++) {
      for (let px = -PAD; px < CHUNK + PAD; px++) {
        hm[(pz + PAD) * W + (px + PAD)] = this.heightAt(ox + px, oz + pz);
      }
    }

    for (let z = 0; z < CHUNK; z++) {
      for (let x = 0; x < CHUNK; x++) {
        const wx = ox + x, wz = oz + z;
        const h = hAt(x, z);
        const slope = Math.max(
          Math.abs(h - hAt(x + 1, z)), Math.abs(h - hAt(x - 1, z)),
          Math.abs(h - hAt(x, z + 1)), Math.abs(h - hAt(x, z - 1)),
        );
        const top = this.surfaceType(h, slope);
        const beach = h <= SEA_LEVEL + 1;

        for (let y = 0; y < h; y++) {
          let id;
          if (y === 0) id = BEDROCK;
          else if (y < h - 4) id = STONE;
          else if (y < h - 1) id = (top === SAND) ? SAND : DIRT;
          else id = top;
          if (id === STONE && hash3(wx, y, wz, 7) < 0.02) id = GRAVEL;
          chunk.set(x, y, z, id);
        }
        for (let y = h; y < SEA_LEVEL; y++) chunk.set(x, y, z, WATER);
      }
    }

    // trees, sampled over a padded area so trunks and leaves cross chunk borders
    for (let pz = -3; pz < CHUNK + 3; pz++) {
      for (let px = -3; px < CHUNK + 3; px++) {
        const wx = ox + px, wz = oz + pz;
        if (hash3(wx, 0, wz, this.seed + 31) > 0.016) continue;
        const h = hAt(px, pz);
        if (h <= SEA_LEVEL + 1 || h > 46) continue;
        const slope = Math.max(
          Math.abs(h - hAt(px + 1, pz)), Math.abs(h - hAt(px - 1, pz)),
          Math.abs(h - hAt(px, pz + 1)), Math.abs(h - hAt(px, pz - 1)),
        );
        if (this.surfaceType(h, slope) !== GRASS) continue;

        // keep trees from growing on top of each other
        let crowded = false;
        for (let dz = -2; dz <= 2 && !crowded; dz++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (dx === 0 && dz === 0) continue;
            if (hash3(wx + dx, 0, wz + dz, this.seed + 31) <= 0.016) {
              const hh = hAt(px + dx, pz + dz);
              if (hh > SEA_LEVEL + 1 && hh <= 46) { crowded = true; break; }
            }
          }
        }
        if (crowded) continue;

        const trunk = 4 + Math.floor(hash3(wx, 1, wz, this.seed + 77) * 3);
        for (let y = h; y < h + trunk; y++) {
          if (px >= 0 && px < CHUNK && pz >= 0 && pz < CHUNK) chunk.set(px, y, pz, LOG);
        }
        const topY = h + trunk;
        for (let dy = -2; dy <= 1; dy++) {
          const r = dy <= -1 ? 2 : 1;
          for (let dz = -r; dz <= r; dz++) {
            for (let dx = -r; dx <= r; dx++) {
              if (Math.abs(dx) === r && Math.abs(dz) === r &&
                  hash3(wx + dx, topY + dy, wz + dz, 5) < 0.6) continue;
              if (dx === 0 && dz === 0 && dy < 1) continue;
              const lx = px + dx, lz = pz + dz, ly = topY + dy;
              if (lx < 0 || lx >= CHUNK || lz < 0 || lz >= CHUNK) continue;
              if (ly < 0 || ly >= WORLD_HEIGHT) continue;
              if (chunk.get(lx, ly, lz) === AIR) chunk.set(lx, ly, lz, LEAVES);
            }
          }
        }
      }
    }

    // re-apply saved edits that land in this chunk
    for (const [k, id] of this.edits) {
      const [ex, ey, ez] = k.split(',').map(Number);
      if (ex >= ox && ex < ox + CHUNK && ez >= oz && ez < oz + CHUNK) {
        chunk.set(ex - ox, ey, ez - oz, id);
      }
    }

    chunk.generated = true;
  }

  // ---------- block access ----------
  getBlock(x, y, z) {
    if (y < 0 || y >= WORLD_HEIGHT) return AIR;
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    const c = this.getChunk(cx, cz);
    if (!c) return AIR;
    return c.get(x - cx * CHUNK, y, z - cz * CHUNK);
  }

  setBlock(x, y, z, id, record = true) {
    if (y < 0 || y >= WORLD_HEIGHT) return false;
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    const c = this.getChunk(cx, cz);
    if (!c) return false;
    const lx = x - cx * CHUNK, lz = z - cz * CHUNK;
    if (c.get(lx, y, lz) === id) return false;
    c.set(lx, y, lz, id);
    c.dirty = true;

    // neighbouring chunks need remeshing when a border block changes
    if (lx === 0) this.markDirty(cx - 1, cz);
    if (lx === CHUNK - 1) this.markDirty(cx + 1, cz);
    if (lz === 0) this.markDirty(cx, cz - 1);
    if (lz === CHUNK - 1) this.markDirty(cx, cz + 1);

    if (record) {
      this.edits.set(`${x},${y},${z}`, id);
      if (this.onEdit) this.onEdit();
    }
    return true;
  }

  markDirty(cx, cz) {
    const c = this.chunks.get(this.key(cx, cz));
    if (c) c.dirty = true;
  }

  // highest solid block in a column (for spawning)
  surfaceY(x, z) {
    for (let y = WORLD_HEIGHT - 1; y >= 0; y--) {
      const id = this.getBlock(x, y, z);
      if (id !== AIR && id !== WATER && id !== LEAVES) return y;
    }
    return 0;
  }

  // a dry, walkable spot near the origin
  findSpawn() {
    for (let r = 0; r < 90; r++) {
      for (let a = 0; a < Math.max(1, r * 6); a++) {
        const ang = (a / Math.max(1, r * 6)) * Math.PI * 2;
        const x = Math.round(Math.cos(ang) * r) + 8;
        const z = Math.round(Math.sin(ang) * r) + 8;
        const h = this.heightAt(x, z);
        if (h > SEA_LEVEL + 1 && h < 46) {
          const id = this.getBlock(x, h - 1, z);
          if (id === GRASS || id === SAND || id === STONE || id === SNOW) return { x, z, y: h };
        }
      }
    }
    return { x: 8, z: 8, y: this.surfaceY(8, 8) + 1 };
  }

  // ---------- persistence ----------
  serializeEdits() {
    const out = [];
    for (const [k, v] of this.edits) out.push(k + ':' + v);
    return out.join('|');
  }

  loadEdits(str) {
    if (!str) return;
    this.edits.clear();
    for (const part of str.split('|')) {
      if (!part) continue;
      const i = part.lastIndexOf(':');
      if (i < 0) continue;
      this.edits.set(part.slice(0, i), Number(part.slice(i + 1)));
    }
    for (const c of this.chunks.values()) {
      c.generated = false;
      c.data.fill(0);
      this.generate(c);
      c.dirty = true;
    }
  }
}
