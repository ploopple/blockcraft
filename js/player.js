// First-person player: AABB collision, gravity, swimming, flying, voxel raycast.

import * as THREE from 'three';
import { AIR, WATER, GRASS, isSolid } from './blocks.js';

export const EYE_HEIGHT = 1.62;
export const PLAYER_HEIGHT = 1.8;
export const PLAYER_RADIUS = 0.3;

const GRAVITY = 30;
const JUMP_VELOCITY = 8.9;
const WALK = 4.6;
const SPRINT = 7.0;
const FLY = 10.5;
const MAX_FALL = 58;

export class Player {
  constructor(world) {
    this.world = world;
    this.pos = new THREE.Vector3(8.5, 40, 8.5);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = -0.15;
    this.onGround = false;
    this.flying = false;
    this.inWater = false;
    this.autoJump = true;
    this.radius = PLAYER_RADIUS;
    this.height = PLAYER_HEIGHT;
    this.bob = 0;
  }

  spawn() {
    const s = this.world.findSpawn();
    this.pos.set(s.x + 0.5, s.y + 0.05, s.z + 0.5);
    this.vel.set(0, 0, 0);
    this.yaw = Math.PI * 0.25;
    this.pitch = -0.12;
    this.flying = false;
  }

  // does the player box overlap any solid block at this position?
  collides(px, py, pz) {
    const r = this.radius;
    const minX = Math.floor(px - r + 0.0001);
    const maxX = Math.floor(px + r - 0.0001);
    const minY = Math.floor(py + 0.0001);
    const maxY = Math.floor(py + this.height - 0.0001);
    const minZ = Math.floor(pz - r + 0.0001);
    const maxZ = Math.floor(pz + r - 0.0001);

    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (isSolid(this.world.getBlock(x, y, z))) return true;
        }
      }
    }
    return false;
  }

  // move with axis-separated collision, sub-stepped so we never tunnel
  move(dx, dy, dz) {
    const dist = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
    const steps = Math.max(1, Math.ceil(dist / 0.18));
    const sx = dx / steps, sy = dy / steps, sz = dz / steps;
    let blockedX = false, blockedZ = false;

    for (let i = 0; i < steps; i++) {
      if (sx !== 0) {
        const nx = this.pos.x + sx;
        if (!this.collides(nx, this.pos.y, this.pos.z)) this.pos.x = nx;
        else { this.vel.x = 0; blockedX = true; }
      }
      if (sz !== 0) {
        const nz = this.pos.z + sz;
        if (!this.collides(this.pos.x, this.pos.y, nz)) this.pos.z = nz;
        else { this.vel.z = 0; blockedZ = true; }
      }
      if (sy !== 0) {
        const ny = this.pos.y + sy;
        if (!this.collides(this.pos.x, ny, this.pos.z)) this.pos.y = ny;
        else {
          if (sy < 0) this.onGround = true;
          this.vel.y = 0;
        }
      }
    }
    return { blockedX, blockedZ };
  }

  update(dt, input) {
    dt = Math.min(dt, 0.05);
    const world = this.world;

    // water check at the feet
    const feetId = world.getBlock(
      Math.floor(this.pos.x), Math.floor(this.pos.y + 0.2), Math.floor(this.pos.z),
    );
    this.inWater = feetId === WATER;

    // ---- horizontal input in world space ----
    let fwd = input.forward || 0;
    let str = input.strafe || 0;
    const len = Math.hypot(fwd, str);
    if (len > 1) { fwd /= len; str /= len; }

    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const wishX = -sin * fwd + cos * str;
    const wishZ = -cos * fwd - sin * str;

    const baseSpeed = this.flying ? FLY : this.inWater ? 3.2 : (input.sprint ? SPRINT : WALK);
    const targetVX = wishX * baseSpeed;
    const targetVZ = wishZ * baseSpeed;

    const accel = (this.onGround || this.flying || this.inWater) ? 16 : 6;
    const k = Math.min(1, accel * dt);
    this.vel.x += (targetVX - this.vel.x) * k;
    this.vel.z += (targetVZ - this.vel.z) * k;

    // ---- vertical ----
    this.onGround = false;
    if (this.flying) {
      let vy = 0;
      if (input.jump) vy += FLY * 0.8;
      if (input.down) vy -= FLY * 0.8;
      this.vel.y += (vy - this.vel.y) * Math.min(1, 14 * dt);
    } else if (this.inWater) {
      this.vel.y -= 9 * dt;
      if (this.vel.y < -5) this.vel.y = -5;
      if (input.jump) this.vel.y = 4.2;
      this.vel.y *= 0.98;
    } else {
      this.vel.y -= GRAVITY * dt;
      if (this.vel.y < -MAX_FALL) this.vel.y = -MAX_FALL;
      if (input.jump && this.onGround) {
        this.vel.y = JUMP_VELOCITY;
        this.onGround = false;
      }
    }

    // ---- integrate ----
    const res = this.move(this.vel.x * dt, this.vel.y * dt, this.vel.z * dt);

    // gentle auto-jump so one-block steps don't stop you on a phone
    if (this.autoJump && !this.flying && !this.inWater && (res.blockedX || res.blockedZ) && this.onGround) {
      this.vel.y = JUMP_VELOCITY;
    }

    // head bob for a bit of life while walking
    const speed = Math.hypot(this.vel.x, this.vel.z);
    if (this.onGround && speed > 0.6) this.bob += dt * speed * 1.7;
    else this.bob += (0 - (this.bob % (Math.PI * 2))) * 0;

    // fell out of the world
    if (this.pos.y < -8) this.spawn();
  }

  eyePosition(out = new THREE.Vector3()) {
    const bobY = this.onGround ? Math.sin(this.bob) * 0.035 : 0;
    return out.set(this.pos.x, this.pos.y + EYE_HEIGHT + bobY, this.pos.z);
  }

  lookDirection(out = new THREE.Vector3()) {
    const cp = Math.cos(this.pitch);
    return out.set(
      -Math.sin(this.yaw) * cp,
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * cp,
    ).normalize();
  }

  addLook(dx, dy, sensitivity = 0.0032) {
    this.yaw -= dx * sensitivity;
    this.pitch -= dy * sensitivity;
    const lim = Math.PI / 2 - 0.02;
    if (this.pitch > lim) this.pitch = lim;
    if (this.pitch < -lim) this.pitch = -lim;
  }
}

// Voxel ray march: returns the first solid block and the empty cell before it.
export function raycastVoxel(world, origin, dir, maxDist = 6) {
  const startX = Math.floor(origin.x), startY = Math.floor(origin.y), startZ = Math.floor(origin.z);
  if (isSolid(world.getBlock(startX, startY, startZ))) return null;

  const step = 0.02;
  let prev = [startX, startY, startZ];

  for (let t = step; t <= maxDist; t += step) {
    const bx = Math.floor(origin.x + dir.x * t);
    const by = Math.floor(origin.y + dir.y * t);
    const bz = Math.floor(origin.z + dir.z * t);

    if (bx === prev[0] && by === prev[1] && bz === prev[2]) continue;

    const id = world.getBlock(bx, by, bz);
    if (id !== AIR && id !== WATER) {
      return { x: bx, y: by, z: bz, id, prev };
    }
    prev = [bx, by, bz];
  }
  return null;
}

export { GRASS };
