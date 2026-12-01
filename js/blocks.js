// Block registry: ids, names, texture tiles per face, and physical properties.

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const SAND = 4;
export const LOG = 5;
export const LEAVES = 6;
export const PLANKS = 7;
export const WATER = 8;
export const COBBLE = 9;
export const BEDROCK = 10;
export const SNOW = 11;
export const BRICK = 12;
export const GRAVEL = 13;
export const GLOW = 14;

import { T } from './textures.js';

// tiles: [top, side, bottom]
const defs = {
  [GRASS]:   { name: 'Grass',        tiles: [T.GRASS_TOP, T.GRASS_SIDE, T.DIRT] },
  [DIRT]:    { name: 'Dirt',         tiles: [T.DIRT, T.DIRT, T.DIRT] },
  [STONE]:   { name: 'Stone',        tiles: [T.STONE, T.STONE, T.STONE] },
  [SAND]:    { name: 'Sand',         tiles: [T.SAND, T.SAND, T.SAND] },
  [LOG]:     { name: 'Wood Log',     tiles: [T.LOG_TOP, T.LOG_SIDE, T.LOG_TOP] },
  [LEAVES]:  { name: 'Leaves',       tiles: [T.LEAVES, T.LEAVES, T.LEAVES] },
  [PLANKS]:  { name: 'Planks',       tiles: [T.PLANKS, T.PLANKS, T.PLANKS] },
  [WATER]:   { name: 'Water',        tiles: [T.WATER, T.WATER, T.WATER] },
  [COBBLE]:  { name: 'Cobblestone',  tiles: [T.COBBLE, T.COBBLE, T.COBBLE] },
  [BEDROCK]: { name: 'Bedrock',      tiles: [T.BEDROCK, T.BEDROCK, T.BEDROCK] },
  [SNOW]:    { name: 'Snow',         tiles: [T.SNOW, T.SNOW, T.SNOW] },
  [BRICK]:   { name: 'Bricks',       tiles: [T.BRICK, T.BRICK, T.BRICK] },
  [GRAVEL]:  { name: 'Gravel',       tiles: [T.GRAVEL, T.GRAVEL, T.GRAVEL] },
  [GLOW]:    { name: 'Glowstone',    tiles: [T.GLOW, T.GLOW, T.GLOW] },
};

export const BLOCKS = defs;

export function blockName(id) {
  return defs[id] ? defs[id].name : 'Air';
}
export function blockTiles(id) {
  return defs[id] ? defs[id].tiles : [T.STONE, T.STONE, T.STONE];
}

// Solid = the player collides with it (leaves count, water does not).
export function isSolid(id) {
  return id !== AIR && id !== WATER;
}
// Opaque = fully hides the face behind it (used for AO too).
export function isOpaque(id) {
  return id !== AIR && id !== WATER && id !== LEAVES;
}
export function isWater(id) { return id === WATER; }
export function isLeaves(id) { return id === LEAVES; }

// Blocks you can pick in the hotbar
export const HOTBAR = [GRASS, DIRT, STONE, COBBLE, PLANKS, LOG, LEAVES, SAND, BRICK, GLOW];
