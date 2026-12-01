// Procedural pixel-art texture atlas — no image files needed.
// 4x4 grid of 16x16 tiles drawn on a canvas, used with NearestFilter.

export const TILE = 16;
export const ATLAS_COLS = 4;
export const ATLAS_ROWS = 4;

// Tile indices
export const T = {
  GRASS_TOP: 0,
  GRASS_SIDE: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  LOG_SIDE: 5,
  LOG_TOP: 6,
  LEAVES: 7,
  PLANKS: 8,
  WATER: 9,
  COBBLE: 10,
  BEDROCK: 11,
  SNOW: 12,
  BRICK: 13,
  GRAVEL: 14,
  GLOW: 15,
};

// Small deterministic PRNG so textures look the same every load.
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shade(hex, amount) {
  const r = Math.max(0, Math.min(255, ((hex >> 16) & 255) + amount));
  const g = Math.max(0, Math.min(255, ((hex >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (hex & 255) + amount));
  return `rgb(${r},${g},${b})`;
}

function noiseTile(ctx, ox, oy, base, spread, rnd, alpha = 1) {
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const v = (rnd() - 0.5) * 2 * spread;
      ctx.fillStyle = shade(base, Math.round(v));
      ctx.globalAlpha = alpha;
      ctx.fillRect(ox + x, oy + y, 1, 1);
    }
  }
  ctx.globalAlpha = 1;
}

function px(ctx, ox, oy, x, y, color, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(ox + x, oy + y, 1, 1);
  ctx.globalAlpha = 1;
}

export function buildAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = TILE * ATLAS_COLS;
  canvas.height = TILE * ATLAS_ROWS;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const rnd = mulberry32(1337);
  const at = (i) => [(i % ATLAS_COLS) * TILE, Math.floor(i / ATLAS_COLS) * TILE];

  // 0 — grass top
  {
    const [ox, oy] = at(T.GRASS_TOP);
    noiseTile(ctx, ox, oy, 0x5d9c3a, 26, rnd);
    for (let i = 0; i < 26; i++) {
      const x = Math.floor(rnd() * TILE), y = Math.floor(rnd() * TILE);
      px(ctx, ox, oy, x, y, shade(0x5d9c3a, 34 + rnd() * 20));
    }
  }
  // 1 — grass side (dirt with green cap)
  {
    const [ox, oy] = at(T.GRASS_SIDE);
    noiseTile(ctx, ox, oy, 0x8a5a2b, 24, rnd);
    const cap = 4 + Math.floor(rnd() * 2);
    for (let y = 0; y < cap; y++) {
      for (let x = 0; x < TILE; x++) {
        const edge = y === cap - 1 && rnd() < 0.45;
        if (edge) continue;
        px(ctx, ox, oy, x, y, shade(0x5d9c3a, Math.round((rnd() - 0.5) * 30)));
      }
    }
  }
  // 2 — dirt
  {
    const [ox, oy] = at(T.DIRT);
    noiseTile(ctx, ox, oy, 0x8a5a2b, 26, rnd);
    for (let i = 0; i < 18; i++) {
      px(ctx, ox, oy, Math.floor(rnd() * TILE), Math.floor(rnd() * TILE), shade(0x6b4520, 10));
    }
  }
  // 3 — stone
  {
    const [ox, oy] = at(T.STONE);
    noiseTile(ctx, ox, oy, 0x8b8b8b, 20, rnd);
    for (let i = 0; i < 10; i++) {
      const x = Math.floor(rnd() * (TILE - 3)), y = Math.floor(rnd() * TILE);
      for (let k = 0; k < 3; k++) px(ctx, ox, oy, x + k, y, shade(0x8b8b8b, -22));
    }
  }
  // 4 — sand
  {
    const [ox, oy] = at(T.SAND);
    noiseTile(ctx, ox, oy, 0xe0d29a, 16, rnd);
  }
  // 5 — log side
  {
    const [ox, oy] = at(T.LOG_SIDE);
    noiseTile(ctx, ox, oy, 0x6b4a24, 16, rnd);
    for (let x = 0; x < TILE; x++) {
      if (rnd() < 0.3) {
        for (let y = 0; y < TILE; y++) px(ctx, ox, oy, x, y, shade(0x4e3418, Math.round((rnd() - 0.5) * 18)));
      }
    }
    for (let y = 0; y < TILE; y++) { px(ctx, ox, oy, 0, y, shade(0x3f2a12, 0)); px(ctx, ox, oy, 15, y, shade(0x3f2a12, 0)); }
  }
  // 6 — log top (rings)
  {
    const [ox, oy] = at(T.LOG_TOP);
    noiseTile(ctx, ox, oy, 0xa87c48, 12, rnd);
    const cx = 7.5, cy = 7.5;
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d > 7.2) px(ctx, ox, oy, x, y, shade(0x6b4a24, Math.round((rnd() - 0.5) * 16)));
        else if (Math.abs((d % 2.4) - 1.2) < 0.55) px(ctx, ox, oy, x, y, shade(0x8a6338, 0));
      }
    }
  }
  // 7 — leaves (with transparent gaps for alphaTest)
  {
    const [ox, oy] = at(T.LEAVES);
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        if (rnd() < 0.14) continue; // hole
        const v = Math.round((rnd() - 0.5) * 46);
        px(ctx, ox, oy, x, y, shade(0x3f7a2a, v));
      }
    }
  }
  // 8 — planks
  {
    const [ox, oy] = at(T.PLANKS);
    noiseTile(ctx, ox, oy, 0xb08a52, 14, rnd);
    for (let y = 0; y < TILE; y += 4) {
      for (let x = 0; x < TILE; x++) px(ctx, ox, oy, x, y, shade(0x8a6a3a, 0));
    }
    for (let y = 0; y < TILE; y += 4) {
      const sx = (y / 4) % 2 === 0 ? 5 : 11;
      for (let k = 0; k < 4 && y + k < TILE; k++) px(ctx, ox, oy, sx, y + k, shade(0x8a6a3a, 0));
    }
  }
  // 9 — water
  {
    const [ox, oy] = at(T.WATER);
    noiseTile(ctx, ox, oy, 0x3f7fd0, 7, rnd);
    for (let i = 0; i < 5; i++) {
      const x = Math.floor(rnd() * TILE), y = Math.floor(rnd() * TILE);
      px(ctx, ox, oy, x, y, shade(0x6fb0f0, 0), 0.7);
    }
  }
  // 10 — cobblestone
  {
    const [ox, oy] = at(T.COBBLE);
    noiseTile(ctx, ox, oy, 0x7a7a7a, 14, rnd);
    const cells = [[0,0,7,7],[8,0,8,5],[0,8,5,8],[6,6,4,4],[11,6,5,4],[6,11,10,5],[0,0,0,0]];
    for (const [x, y, w, h] of cells) {
      if (w === 0) continue;
      for (let i = 0; i < w; i++) {
        px(ctx, ox, oy, x + i, y, shade(0x5e5e5e, 0));
        px(ctx, ox, oy, x + i, y + h - 1, shade(0x5e5e5e, 0));
      }
      for (let j = 0; j < h; j++) {
        px(ctx, ox, oy, x, y + j, shade(0x5e5e5e, 0));
        px(ctx, ox, oy, x + w - 1, y + j, shade(0x5e5e5e, 0));
      }
    }
  }
  // 11 — bedrock
  {
    const [ox, oy] = at(T.BEDROCK);
    noiseTile(ctx, ox, oy, 0x3a3a3a, 30, rnd);
    for (let i = 0; i < 22; i++) {
      const x = Math.floor(rnd() * TILE), y = Math.floor(rnd() * TILE);
      px(ctx, ox, oy, x, y, shade(0x1e1e1e, 0));
    }
  }
  // 12 — snow
  {
    const [ox, oy] = at(T.SNOW);
    noiseTile(ctx, ox, oy, 0xf2f7ff, 8, rnd);
  }
  // 13 — brick
  {
    const [ox, oy] = at(T.BRICK);
    noiseTile(ctx, ox, oy, 0xa8483a, 12, rnd);
    for (let y = 0; y < TILE; y += 4) {
      for (let x = 0; x < TILE; x++) px(ctx, ox, oy, x, y, shade(0xd8d0c0, 0));
      const off = (y / 4) % 2 === 0 ? 0 : 4;
      for (let x = off; x < TILE; x += 8) {
        for (let k = 1; k < 4 && y + k < TILE; k++) px(ctx, ox, oy, x, y + k, shade(0xd8d0c0, 0));
      }
    }
  }
  // 14 — gravel
  {
    const [ox, oy] = at(T.GRAVEL);
    noiseTile(ctx, ox, oy, 0x8d8378, 30, rnd);
    for (let i = 0; i < 30; i++) {
      px(ctx, ox, oy, Math.floor(rnd() * TILE), Math.floor(rnd() * TILE), shade(0x6a625a, 0));
    }
  }
  // 15 — glowstone
  {
    const [ox, oy] = at(T.GLOW);
    noiseTile(ctx, ox, oy, 0xe8c46a, 22, rnd);
    for (let i = 0; i < 20; i++) {
      px(ctx, ox, oy, Math.floor(rnd() * TILE), Math.floor(rnd() * TILE), shade(0xfff3c0, 0));
    }
  }

  return canvas;
}

