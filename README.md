# Blockcraft

A tiny Minecraft-style voxel sandbox that runs in a phone browser. Dig, build, explore — no install, no assets to download.

**Play:** open the Netlify URL on your phone and tap **PLAY**.

## Features

- **Infinite procedural world** — continents, oceans, beaches, hills, mountains and forests generated from value-noise fBm, streamed in 16×16×72 chunks around you.
- **Real voxel editing** — break and place 10 block types; every change is saved to `localStorage` so your build survives a reload.
- **Baked ambient occlusion** — smooth corner shading and per-face lighting, all computed once per chunk at mesh time.
- **Mobile-first controls** — left-thumb joystick, drag-to-look, hold-to-break, and a hotbar you can tap.
- **Physics** — AABB collision, gravity, jumping, auto-step-up over single blocks, swimming, and a fly mode.
- **Zero dependencies at runtime** — three.js is vendored, textures are drawn procedurally on a canvas at load.

## Controls

| Action | Phone | Desktop |
| --- | --- | --- |
| Move | Left joystick | `WASD` / arrows |
| Look | Drag anywhere on the scene | Mouse (click to lock) |
| Break block | ⛏ button (hold to repeat) | Left click / `E` |
| Place block | ▣ button (hold to repeat) | Right click / `R` |
| Jump | ⤒ | `Space` |
| Sprint | — | `Shift` |
| Fly | ✈ | `F` |
| Pick block | Tap a hotbar slot | `1`–`9` / scroll wheel |
| Pause | — | `Esc` |

## Run locally

It's a static site with ES modules, so it needs to be served over HTTP (not `file://`):

```bash
python -m http.server 5173
# then open http://127.0.0.1:5173
```

## Deploy

The repo root is the publish directory — there is no build step.

- **Netlify:** connect the repo, leave the build command empty, publish directory `.`
- **GitHub Pages:** Settings → Pages → deploy from the `main` branch root
- **Anything else:** copy the folder to any static host

## How it works

| File | Role |
| --- | --- |
| `js/main.js` | renderer, chunk streaming, game loop, interaction |
| `js/world.js` | chunk storage, terrain generation, block edits, saving |
| `js/mesher.js` | voxel → geometry, face culling, ambient occlusion |
| `js/player.js` | AABB collision, gravity, swimming, voxel raycast |
| `js/controls.js` | touch joystick, drag-look, buttons, keyboard/mouse |
| `js/textures.js` | procedural pixel-art texture atlas |
| `js/blocks.js` | block registry and material rules |
| `js/hud.js`, `js/icons.js` | hotbar, toasts, isometric block icons |

Chunks are meshed lazily with a per-frame time budget, so the world keeps filling in without stuttering. Only faces touching air are emitted, and water gets its own transparent pass.

## License

MIT
