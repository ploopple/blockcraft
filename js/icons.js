// Isometric cube icons for the hotbar, drawn from the texture atlas.
import { TILE, ATLAS_COLS } from './textures.js';

export function blockIcon(atlas, tiles, size = 32) {
  const [top, side] = tiles;
  const S = size;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;

  const tmp = document.createElement('canvas');
  tmp.width = TILE; tmp.height = TILE;
  const tg = tmp.getContext('2d');
  tg.imageSmoothingEnabled = false;

  const w = S * 0.44, h = S * 0.22, H = S * 0.52;
  const cx = S * 0.5, cy = S * 0.30;

  // m = [a, b, c, d, e, f] mapping the unit square onto a parallelogram
  const face = (tile, m, tint) => {
    tg.clearRect(0, 0, TILE, TILE);
    const tx = (tile % ATLAS_COLS) * TILE;
    const ty = Math.floor(tile / ATLAS_COLS) * TILE;
    tg.drawImage(atlas, tx, ty, TILE, TILE, 0, 0, TILE, TILE);
    g.save();
    g.setTransform(m[0] / TILE, m[1] / TILE, m[2] / TILE, m[3] / TILE, m[4], m[5]);
    g.drawImage(tmp, 0, 0);
    if (tint) { g.fillStyle = tint; g.fillRect(0, 0, TILE, TILE); }
    g.restore();
  };

  face(side, [0, H, w, h, cx - w, cy], 'rgba(0,0,0,0.30)');       // left
  face(side, [0, H, w, -h, cx, cy + h], 'rgba(0,0,0,0.12)');      // right
  face(top, [w, -h, w, h, cx - w, cy], 'rgba(255,255,255,0.06)'); // top

  return c;
}
