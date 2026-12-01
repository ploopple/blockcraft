// Unified input: touch joystick + drag-look + action buttons, plus keyboard/mouse.

export class Controls {
  constructor(opts) {
    this.canvas = opts.canvas;
    this.stickZone = opts.stickZone;
    this.stickBase = opts.stickBase;
    this.stickKnob = opts.stickKnob;
    this.onBreak = opts.onBreak || (() => {});
    this.onPlace = opts.onPlace || (() => {});
    this.onFly = opts.onFly || (() => {});
    this.onSelect = opts.onSelect || (() => {});
    this.onPause = opts.onPause || (() => {});

    this.enabled = false;
    this.lookDX = 0;
    this.lookDY = 0;
    this.sensitivity = 1;

    this.touchF = 0;
    this.touchS = 0;
    this.keyF = 0;
    this.keyS = 0;
    this.touchJump = false;
    this.keyJump = false;
    this.down = false;
    this.sprint = false;

    this.stickId = null;
    this.stickOrigin = null;
    this.lookId = null;
    this.lastLookX = 0;
    this.lastLookY = 0;
    this.breakTimer = null;
    this.placeTimer = null;
    this.pointerLocked = false;

    this._bindTouch();
    this._bindMouse();
    this._bindKeys();
  }

  // ---------- touch ----------
  _bindTouch() {
    const zone = this.stickZone;
    const base = this.stickBase;
    const knob = this.stickKnob;
    const R = 52;

    const resetStick = () => {
      this.stickId = null;
      this.stickOrigin = null;
      this.touchF = 0;
      this.touchS = 0;
      knob.style.transform = 'translate(0px, 0px)';
      base.classList.remove('active');
      base.style.left = '';
      base.style.top = '';
      base.style.bottom = '';
    };

    zone.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (this.stickId !== null) return;
      e.preventDefault();
      this.stickId = e.pointerId;
      this.stickOrigin = { x: e.clientX, y: e.clientY };
      try { zone.setPointerCapture(e.pointerId); } catch { /* ignore */ }

      const rect = zone.getBoundingClientRect();
      const bw = base.offsetWidth || 118;
      base.style.left = (e.clientX - rect.left - bw / 2) + 'px';
      base.style.top = (e.clientY - rect.top - bw / 2) + 'px';
      base.style.bottom = 'auto';
      base.classList.add('active');
    }, { passive: false });

    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickId || !this.stickOrigin) return;
      e.preventDefault();
      let dx = e.clientX - this.stickOrigin.x;
      let dy = e.clientY - this.stickOrigin.y;
      const len = Math.hypot(dx, dy);
      if (len > R) { dx = (dx / len) * R; dy = (dy / len) * R; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.touchS = dx / R;
      this.touchF = -dy / R;
      // small dead zone so a resting thumb doesn't drift
      if (Math.abs(this.touchS) < 0.14) this.touchS = 0;
      if (Math.abs(this.touchF) < 0.14) this.touchF = 0;
    }, { passive: false });

    const end = (e) => {
      if (e.pointerId === this.stickId) resetStick();
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    zone.addEventListener('lostpointercapture', end);

    // look by dragging anywhere on the scene
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.pointerType === 'mouse') return; // mouse uses pointer lock
      if (this.lookId !== null) return;
      this.lookId = e.pointerId;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
    }, { passive: true });

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookId) return;
      const dx = e.clientX - this.lastLookX;
      const dy = e.clientY - this.lastLookY;
      this.lastLookX = e.clientX;
      this.lastLookY = e.clientY;
      this.lookDX += dx * 1.5;
      this.lookDY += dy * 1.5;
    }, { passive: true });

    const endLook = (e) => { if (e.pointerId === this.lookId) this.lookId = null; };
    this.canvas.addEventListener('pointerup', endLook);
    this.canvas.addEventListener('pointercancel', endLook);

    // action buttons with hold-to-repeat
    const hold = (el, fn, repeatMs) => {
      let timer = null;
      const start = (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        el.classList.add('down');
        fn();
        if (repeatMs) timer = setInterval(fn, repeatMs);
      };
      const stop = () => {
        el.classList.remove('down');
        if (timer) { clearInterval(timer); timer = null; }
      };
      el.addEventListener('pointerdown', start, { passive: false });
      el.addEventListener('pointerup', stop);
      el.addEventListener('pointercancel', stop);
      el.addEventListener('pointerleave', stop);
      return stop;
    };

    hold(el('btnBreak'), () => this.onBreak(), 230);
    hold(el('btnPlace'), () => this.onPlace(), 260);
    hold(el('btnJump'), () => { this.touchJump = true; }, 0);

    const jumpEl = el('btnJump');
    const jumpUp = () => { this.touchJump = false; };
    jumpEl.addEventListener('pointerup', jumpUp);
    jumpEl.addEventListener('pointercancel', jumpUp);
    jumpEl.addEventListener('pointerleave', jumpUp);

    el('btnFly').addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.onFly();
    });

    function el(id) { return document.getElementById(id); }
  }

  // ---------- mouse / pointer lock ----------
  _bindMouse() {
    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this.pointerLocked) {
        this.canvas.requestPointerLock?.();
        return;
      }
      if (e.button === 0) { this.onBreak(); this._repeat('break'); }
      if (e.button === 2) { this.onPlace(); this._repeat('place'); }
    });

    window.addEventListener('mouseup', () => this._stopRepeat());
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.pointerLocked || !this.enabled) return;
      this.lookDX += e.movementX * 1.0;
      this.lookDY += e.movementY * 1.0;
    });

    this.canvas.addEventListener('wheel', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.onSelect(e.deltaY > 0 ? 1 : -1, true);
    }, { passive: false });
  }

  _repeat(kind) {
    this._stopRepeat();
    this._repeatKind = kind;
    this._repeatTimer = setInterval(() => {
      if (kind === 'break') this.onBreak();
      else this.onPlace();
    }, 210);
  }

  _stopRepeat() {
    if (this._repeatTimer) { clearInterval(this._repeatTimer); this._repeatTimer = null; }
  }

  // ---------- keyboard ----------
  _bindKeys() {
    const down = new Set();
    const apply = () => {
      let f = 0, s = 0;
      if (down.has('KeyW') || down.has('ArrowUp')) f += 1;
      if (down.has('KeyS') || down.has('ArrowDown')) f -= 1;
      if (down.has('KeyD') || down.has('ArrowRight')) s += 1;
      if (down.has('KeyA') || down.has('ArrowLeft')) s -= 1;
      this.keyF = f;
      this.keyS = s;
      this.keyJump = down.has('Space');
      this.sprint = down.has('ShiftLeft') || down.has('ShiftRight');
      this.down = down.has('KeyC') || down.has('ControlLeft');
    };

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') { this.onPause(); return; }
      if (!this.enabled) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      down.add(e.code);
      apply();
      if (e.code === 'KeyF') this.onFly();
      if (e.code.startsWith('Digit')) {
        const n = Number(e.code.slice(5));
        if (n >= 1 && n <= 9) this.onSelect(n - 1);
      }
      if (e.code === 'KeyE') this.onBreak();
      if (e.code === 'KeyR') this.onPlace();
    });

    window.addEventListener('keyup', (e) => { down.delete(e.code); apply(); });
    window.addEventListener('blur', () => { down.clear(); apply(); });
  }

  // ---------- per-frame ----------
  poll() {
    return {
      forward: Math.max(-1, Math.min(1, this.touchF + this.keyF)),
      strafe: Math.max(-1, Math.min(1, this.touchS + this.keyS)),
      jump: this.touchJump || this.keyJump,
      down: this.down,
      sprint: this.sprint,
    };
  }

  consumeLook() {
    const d = { dx: this.lookDX, dy: this.lookDY };
    this.lookDX = 0;
    this.lookDY = 0;
    return d;
  }

  setEnabled(v) {
    this.enabled = v;
    if (!v) {
      this.touchF = 0; this.touchS = 0; this.keyF = 0; this.keyS = 0;
      this.touchJump = false; this.keyJump = false;
      this._stopRepeat();
    }
  }
}
