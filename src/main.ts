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

  private viewW = 0;
  private viewH = 0;
  private dpr = 1;

  constructor() {
    const canvas = document.getElementById('game') as HTMLCanvasElement | null;
    const readout = document.getElementById('tick-readout');
    if (!canvas || !readout) throw new Error('missing game DOM');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    this.canvas = canvas;
    this.ctx = ctx;
    this.readout = readout;

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.updateReadout();

    // Test hook for the phone probe: read-only state + teleport.
    (window as unknown as { __hv: unknown }).__hv = {
      tick: () => this.clock.tick,
      cycle: () => this.clock.cycle,
      alpha: () => this.clock.alpha,
      tile: () => ({ ...this.tile }),
      facing: () => ({ ...this.facing }),
      pixel: () => this.playerPixel(),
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

  /** ONE tick of logic: step at most one tile in the held direction. */
  private onTick(): void {
    const dir = this.input.dir;
    this.steppedThisTick = false;
    if (dir) {
      const nx = this.tile.x + dir.x;
      const ny = this.tile.y + dir.y;
      // World edges stop the player from walking off.
      if (this.world.inside(nx, ny)) {
        this.prevTile = { ...this.tile };
        this.tile = { x: nx, y: ny };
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
    // RuneScape-style: the tick shown cycles 0-3 and resets to 0
    // every 4 ticks.
    this.readout.textContent =
      `HOLLOWVALE · tick ${this.clock.cycle} · tile (${this.tile.x}, ${this.tile.y})`;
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
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const p = this.playerPixel();
    // Camera follows the player, clamped to the world edges.
    let camX = p.x - this.viewW / 2;
    let camY = p.y - this.viewH / 2;
    camX = Math.max(0, Math.min(this.world.pixelWidth - this.viewW, camX));
    camY = Math.max(0, Math.min(this.world.pixelHeight - this.viewH, camY));
    // If the viewport is wider than the world, centre the world.
    if (this.world.pixelWidth < this.viewW) camX = (this.world.pixelWidth - this.viewW) / 2;
    if (this.world.pixelHeight < this.viewH) camY = (this.world.pixelHeight - this.viewH) / 2;

    ctx.fillStyle = '#2c5a24';
    ctx.fillRect(0, 0, this.viewW, this.viewH);
    this.world.draw(ctx, camX, camY, this.viewW, this.viewH);

    // Walk bob: a small hop mid-step while the sprite glides.
    const bob = this.steppedThisTick ? -Math.sin(this.clock.alpha * Math.PI) * 2 : 0;
    this.drawPlayer(ctx, p.x - camX, p.y - camY + bob);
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
