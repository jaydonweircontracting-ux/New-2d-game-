// Hollowvale v1 — blank world: green grass + player sprite + tick clock.
// Game loop: requestAnimationFrame ONLY draws. All logic advances on the
// 600ms tick clock (see tick.ts). While a direction is held the player
// steps exactly 1 tile per tick; the sprite glides between tiles.

import { TickClock } from './tick';
import { World, TILE } from './world';
import { Input, type Dir } from './input';

interface Vec {
  x: number;
  y: number;
}

const WORLD_W = 64;
const WORLD_H = 64;

/** RuneScape run speed: tiles stepped per 600ms tick. */
const RUN_TILES_PER_TICK = 2;
/** Zoom limits and per-tap step (x1.25). */
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_STEP = 1.25;
/** Minimap: 64 tiles x 2px = 128px square. */
const MINIMAP_SCALE = 2;
const MINIMAP_PX = 128;

class Game {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private readout: HTMLElement;
  private world = new World(WORLD_W, WORLD_H);
  private input = new Input();
  private clock = new TickClock();

  /** Current tile the player logically occupies. */
  private tile: Vec = { x: 32, y: 32 };
  /** Tile the player occupied before the current step (render interpolation). */
  private prevTile: Vec = { x: 32, y: 32 };
  /** Facing direction (for the sprite's eyes). */
  private facing: Dir = { x: 0, y: 1 };
  /** True while the player stepped on the most recent tick. */
  private steppedThisTick = false;
  /** Camera zoom (1 = one world pixel per CSS pixel). Buttons step x1.25. */
  private zoom = 1;
  /** Character: name, health and experience. Nothing in the blank
   * world damages the player or grants XP yet — the bars show real
   * state (full HP, 0 XP) and the methods below are what future
   * systems (combat, gathering, skills) will call. Walking and
   * clicking never grant XP. */
  private name = 'Adventurer';
  private hp = 100;
  private maxHp = 100;
  private xp = 0;
  private level = 1;

  /** XP needed to go from `level` to `level + 1`. */
  private static xpForLevel(level: number): number {
    return 100 * level;
  }

  /** Set the character name (empty falls back to Adventurer). */
  private setName(name: string): void {
    this.name = name.trim() || 'Adventurer';
    this.updateHud();
  }

  /** Grant XP from a real action. Levels up as thresholds are passed. */
  private gainXp(n: number): void {
    if (n <= 0) return;
    this.xp += n;
    while (this.xp >= Game.xpForLevel(this.level)) {
      this.xp -= Game.xpForLevel(this.level);
      this.level += 1;
    }
    this.updateHud();
  }

  /** Take damage (future combat). Clamped at 0. */
  private damage(n: number): void {
    this.hp = Math.max(0, this.hp - n);
    this.updateHud();
  }

  /** Heal (future systems). Clamped at max HP. */
  private heal(n: number): void {
    this.hp = Math.min(this.maxHp, this.hp + n);
    this.updateHud();
  }

  /** Refresh the HUD bars from current state. */
  private updateHud(): void {
    const nameEl = document.getElementById('hud-name-text');
    const levelEl = document.getElementById('hud-level');
    const hpFill = document.getElementById('hp-fill') as HTMLElement | null;
    const hpText = document.getElementById('hp-text');
    const xpFill = document.getElementById('xp-fill') as HTMLElement | null;
    const xpText = document.getElementById('xp-text');
    if (nameEl) nameEl.textContent = this.name;
    if (levelEl) levelEl.textContent = `Lv ${this.level}`;
    if (hpFill) hpFill.style.width = `${(this.hp / this.maxHp) * 100}%`;
    if (hpText) hpText.textContent = `${this.hp}/${this.maxHp}`;
    const need = Game.xpForLevel(this.level);
    if (xpFill) xpFill.style.width = `${(this.xp / need) * 100}%`;
    if (xpText) xpText.textContent = `${this.xp}/${need} XP`;
  }

  /** Run (2 tiles/tick) vs walk (1 tile/tick). Default run. */
  private runMode = true;
  /** Options toggles. */
  private showMinimap = true;
  private showReadout = true;
  /** Minimap: the DOM canvas + its context + the pre-rendered grass. */
  private minimap: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D;
  private minimapGrass: HTMLCanvasElement;
  /** Current camera view in world pixels (for the minimap viewport rect). */
  private viewRect = { x: 0, y: 0, w: 0, h: 0 };

  private viewW = 0;
  private viewH = 0;
  private dpr = 1;

  constructor() {
    const canvas = document.getElementById('game') as HTMLCanvasElement | null;
    const readout = document.getElementById('tick-readout');
    const minimap = document.getElementById('minimap') as HTMLCanvasElement | null;
    if (!canvas || !readout || !minimap) throw new Error('missing game DOM');
    const ctx = canvas.getContext('2d');
    const minimapCtx = minimap.getContext('2d');
    if (!ctx || !minimapCtx) throw new Error('no 2d context');
    this.canvas = canvas;
    this.ctx = ctx;
    this.readout = readout;
    this.minimap = minimap;
    this.minimapCtx = minimapCtx;
    this.minimapGrass = this.buildMinimapGrass();

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.updateReadout();
    this.updateHud();
    this.wireControls();

    (window as unknown as { __hv: unknown }).__hv = {
      tick: () => this.clock.tick,
      cycle: () => this.clock.cycle,
      alpha: () => this.clock.alpha,
      tile: () => ({ ...this.tile }),
      facing: () => ({ ...this.facing }),
      pixel: () => this.playerPixel(),
      zoom: () => this.zoom,
      setZoom: (z: number) => this.setZoom(z),
      speed: () => (this.runMode ? RUN_TILES_PER_TICK : 1),
      runMode: () => this.runMode,
      name: () => this.name,
      hp: () => this.hp,
      maxHp: () => this.maxHp,
      xp: () => this.xp,
      level: () => this.level,
      setName: (n: string) => this.setName(n),
      gainXp: (n: number) => this.gainXp(n),
      damage: (n: number) => this.damage(n),
      heal: (n: number) => this.heal(n),
      worldSize: () => ({ w: WORLD_W, h: WORLD_H }),
      teleport: (x: number, y: number) => {
        if (!this.world.inside(x, y)) return false;
        this.tile = { x, y };
        this.prevTile = { x, y };
        return true;
      },
    };

    requestAnimationFrame((t) => this.frame(t));
  }

  /** Wire the zoom, menu and options buttons + the overlay panels. */
  private wireControls(): void {
    // Zoom buttons (+ / -): tap steps the zoom x1.25, clamped 0.5x..3x.
    document.querySelectorAll<HTMLButtonElement>('#zoom button[data-zoom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setZoom(this.zoom * (btn.dataset.zoom === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP));
      });
    });

    const overlay = document.getElementById('overlay') as HTMLElement | null;
    const menuPanel = document.getElementById('menu-panel') as HTMLElement | null;
    const optionsPanel = document.getElementById('options-panel') as HTMLElement | null;
    if (!overlay || !menuPanel || !optionsPanel) return;
    const showOverlay = (panel: 'menu' | 'options') => {
      overlay.hidden = false;
      menuPanel.hidden = panel !== 'menu';
      optionsPanel.hidden = panel !== 'options';
    };
    const hideOverlay = () => {
      overlay.hidden = true;
    };
    document.querySelectorAll<HTMLButtonElement>('#menubtns button[data-panel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        showOverlay(btn.dataset.panel === 'options' ? 'options' : 'menu');
      });
    });
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) hideOverlay();
    });
    document.getElementById('menu-resume')?.addEventListener('click', hideOverlay);
    document.getElementById('menu-options')?.addEventListener('click', () => showOverlay('options'));
    document.getElementById('opt-back')?.addEventListener('click', () => showOverlay('menu'));

    // Options toggles — every one wires to real state and updates its label.
    const nameInput = document.getElementById('opt-name') as HTMLInputElement | null;
    nameInput?.addEventListener('input', () => {
      this.setName(nameInput.value);
    });
    const speedBtn = document.getElementById('opt-speed') as HTMLButtonElement | null;
    speedBtn?.addEventListener('click', () => {
      this.runMode = !this.runMode;
      speedBtn.textContent = this.runMode ? 'Movement: Run (2/tick)' : 'Movement: Walk (1/tick)';
    });
    const minimapBtn = document.getElementById('opt-minimap') as HTMLButtonElement | null;
    minimapBtn?.addEventListener('click', () => {
      this.showMinimap = !this.showMinimap;
      this.minimap.style.display = this.showMinimap ? '' : 'none';
      minimapBtn.textContent = this.showMinimap ? 'Minimap: On' : 'Minimap: Off';
    });
    const readoutBtn = document.getElementById('opt-readout') as HTMLButtonElement | null;
    readoutBtn?.addEventListener('click', () => {
      this.showReadout = !this.showReadout;
      this.readout.style.display = this.showReadout ? '' : 'none';
      readoutBtn.textContent = this.showReadout ? 'Tick readout: On' : 'Tick readout: Off';
    });
  }

  /** Pre-render the minimap grass once: 64x64 tiles at 2px each. */
  private buildMinimapGrass(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = MINIMAP_PX;
    c.height = MINIMAP_PX;
    const g = c.getContext('2d');
    if (!g) return c;
    for (let ty = 0; ty < WORLD_H; ty++) {
      for (let tx = 0; tx < WORLD_W; tx++) {
        const v = World.hash(tx, ty);
        const light = 42 + Math.floor(v * 8) - 4;
        g.fillStyle = `hsl(108, 46%, ${light}%)`;
        g.fillRect(tx * MINIMAP_SCALE, ty * MINIMAP_SCALE, MINIMAP_SCALE, MINIMAP_SCALE);
      }
    }
    return c;
  }

  /** Draw the minimap: grass + viewport rect + player dot. */
  private drawMinimap(): void {
    if (!this.showMinimap) return;
    const g = this.minimapCtx;
    g.clearRect(0, 0, MINIMAP_PX, MINIMAP_PX);
    g.drawImage(this.minimapGrass, 0, 0);
    // Viewport rectangle (what the main view shows right now).
    g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    g.lineWidth = 1;
    g.strokeRect(
      (this.viewRect.x / TILE) * MINIMAP_SCALE,
      (this.viewRect.y / TILE) * MINIMAP_SCALE,
      (this.viewRect.w / TILE) * MINIMAP_SCALE,
      (this.viewRect.h / TILE) * MINIMAP_SCALE,
    );
    // Player dot.
    const cx = (this.tile.x + 0.5) * MINIMAP_SCALE;
    const cy = (this.tile.y + 0.5) * MINIMAP_SCALE;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(cx, cy, 3, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(0, 0, 0, 0.6)';
    g.stroke();
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // iOS Safari changes innerHeight when the toolbar shows/hides;
    // resetting the canvas backing store blanks a frame (a flash),
    // so only resize when the dimensions actually changed.
    if (w === this.viewW && h === this.viewH) return;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.viewW = w;
    this.viewH = h;
    this.canvas.width = Math.floor(this.viewW * this.dpr);
    this.canvas.height = Math.floor(this.viewH * this.dpr);
  }

  /** Camera zoom, clamped to the allowed range. Returns the applied zoom. */
  private setZoom(z: number): number {
    this.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
    return this.zoom;
  }

  /** ONE tick of logic: step in the held direction (running: 2 tiles/tick). */
  private onTick(): void {
    const dir = this.input.dir;
    this.steppedThisTick = false;
    if (dir) {
      // Run speed: 2 tiles per 600ms tick (walk: 1). The render anchor
      // is the tile before this tick's movement, so the glide spans
      // the stepped tiles smoothly. Near an edge, move 1 if the 2nd is outside.
      const start = { ...this.tile };
      let moved = false;
      const tiles = this.runMode ? RUN_TILES_PER_TICK : 1;
      for (let s = 0; s < tiles; s++) {
        const nx = this.tile.x + dir.x;
        const ny = this.tile.y + dir.y;
        // World edges stop the player from walking off.
        if (!this.world.inside(nx, ny)) break;
        this.tile = { x: nx, y: ny };
        moved = true;
      }
      if (moved) {
        this.prevTile = start;
        this.facing = dir;
        this.steppedThisTick = true;
      }
    }
    // No step this tick: pin the render anchor to the logical tile.
    // Without this, playerPixel() keeps interpolating prevTile -> tile
    // while alpha cycles 0..1 each tick, so the sprite snaps back to
    // the previous tile at every tick boundary and flashes in place
    // instead of standing still.
    if (!this.steppedThisTick) this.prevTile = { ...this.tile };
    // Readout updates every tick so the tick number never goes stale
    // while the player stands still or is blocked at an edge.
    this.updateReadout();
  }

  private updateReadout(): void {
    // Area title + coords only. The tick counter is hidden by design;
    // the 600ms tick clock (and its 0-3 cycle) still drives all logic.
    this.readout.textContent =
      `HOLLOWVALE · tile (${this.tile.x}, ${this.tile.y})`;
  }

  private frame(now: number): void {
    this.clock.update(now, () => this.onTick());
    this.render();
    requestAnimationFrame((t) => this.frame(t));
  }

  /** Interpolated pixel position of the player (tile centres). */
  private playerPixel(): Vec {
    const a = this.clock.alpha;
    const cx = (this.prevTile.x + (this.tile.x - this.prevTile.x) * a + 0.5) * TILE;
    const cy = (this.prevTile.y + (this.tile.y - this.prevTile.y) * a + 0.5) * TILE;
    return { x: cx, y: cy };
  }

  private render(): void {
    const ctx = this.ctx;

    const p = this.playerPixel();
    // Visible world size at the current zoom (world pixels).
    const visW = this.viewW / this.zoom;
    const visH = this.viewH / this.zoom;
    // Camera follows the player, clamped to the world edges.
    let camX = p.x - visW / 2;
    let camY = p.y - visH / 2;
    camX = Math.max(0, Math.min(this.world.pixelWidth - visW, camX));
    camY = Math.max(0, Math.min(this.world.pixelHeight - visH, camY));
    // If the viewport (at this zoom) is wider than the world, centre it.
    if (this.world.pixelWidth < visW) camX = (this.world.pixelWidth - visW) / 2;
    if (this.world.pixelHeight < visH) camY = (this.world.pixelHeight - visH) / 2;
    this.viewRect = { x: camX, y: camY, w: visW, h: visH };

    // World-space transform: everything below draws in world pixels.
    ctx.setTransform(this.dpr * this.zoom, 0, 0, this.dpr * this.zoom, -camX * this.dpr * this.zoom, -camY * this.dpr * this.zoom);
    ctx.fillStyle = '#2c5a24';
    ctx.fillRect(camX, camY, visW, visH);
    this.world.draw(ctx, camX, camY, visW, visH);

    // Run bob: a small hop mid-step while the sprite glides.
    const bob = this.steppedThisTick ? -Math.sin(this.clock.alpha * Math.PI) * 3 : 0;
    this.drawPlayer(ctx, p.x, p.y + bob);

    this.drawMinimap();
  }

  /** Original blocky character, drawn from canvas rects. ~24×28px. */
  private drawPlayer(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
    // Shadow.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 12, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Legs (dark boots).
    ctx.fillStyle = '#3a2a1a';
    ctx.fillRect(cx - 7, cy + 6, 5, 6);
    ctx.fillRect(cx + 2, cy + 6, 5, 6);
    // Body — blue tunic.
    ctx.fillStyle = '#2f6fb2';
    ctx.fillRect(cx - 8, cy - 4, 16, 11);
    // Belt.
    ctx.fillStyle = '#7a5a2a';
    ctx.fillRect(cx - 8, cy + 3, 16, 2);
    // Arms — skin.
    ctx.fillStyle = '#e8b98a';
    ctx.fillRect(cx - 11, cy - 3, 3, 9);
    ctx.fillRect(cx + 8, cy - 3, 3, 9);
    // Head — skin.
    ctx.fillStyle = '#e8b98a';
    ctx.fillRect(cx - 7, cy - 15, 14, 11);
    // Hair — brown cap on top + sides.
    ctx.fillStyle = '#5a3a1a';
    ctx.fillRect(cx - 7, cy - 16, 14, 4);
    ctx.fillRect(cx - 7, cy - 12, 2, 5);
    ctx.fillRect(cx + 5, cy - 12, 2, 5);
    // Eyes — offset by facing direction.
    ctx.fillStyle = '#1a1a1a';
    const ex = this.facing.x * 1.5;
    const ey = this.facing.y * 1;
    ctx.fillRect(cx - 4 + ex, cy - 11 + ey, 2, 3);
    ctx.fillRect(cx + 2 + ex, cy - 11 + ey, 2, 3);
  }
}

new Game();
