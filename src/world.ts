// World — a flat green grass field. Plain grass only by design (v1 blank
// scope): a whisper of deterministic per-tile variation so the field does
// not read as a dead solid colour, nothing else.

export const TILE = 32;

export class World {
  readonly width: number;
  readonly height: number;

  constructor(width = 64, height = 64) {
    this.width = width;
    this.height = height;
  }

  get pixelWidth(): number {
    return this.width * TILE;
  }

  get pixelHeight(): number {
    return this.height * TILE;
  }

  inside(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  /** Deterministic 0..1 hash for a tile — same tile, same variation, every load. */
  static hash(tx: number, ty: number): number {
    let h = (tx * 374761393 + ty * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (((h ^ (h >>> 16)) >>> 0) % 1000) / 1000;
  }

  /** Draw every visible grass tile. Speckles are individual fillRect dots. */
  draw(ctx: CanvasRenderingContext2D, camX: number, camY: number, viewW: number, viewH: number): void {
    const x0 = Math.max(0, Math.floor(camX / TILE));
    const y0 = Math.max(0, Math.floor(camY / TILE));
    const x1 = Math.min(this.width - 1, Math.floor((camX + viewW) / TILE));
    const y1 = Math.min(this.height - 1, Math.floor((camY + viewH) / TILE));

    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        // World coordinates: the render transform already applies the
        // camera + zoom, so do NOT subtract camX/camY here. Subtracting
        // them too (the v4 zoom bug) applied the camera twice and
        // shifted the terrain off-screen, leaving flat background fill
        // across most of the view. camX/camY are only for culling above.
        const px = tx * TILE;
        const py = ty * TILE;
        const v = World.hash(tx, ty);
        // Base grass with a ±4% lightness whisper.
        const light = 42 + Math.floor(v * 8) - 4; // 38..46
        ctx.fillStyle = `hsl(108, 46%, ${light}%)`;
        ctx.fillRect(px, py, TILE, TILE);
        // One or two darker blades of grass on some tiles.
        if (v > 0.72) {
          ctx.fillStyle = 'rgba(0, 60, 0, 0.18)';
          const ox = Math.floor(World.hash(tx + 1000, ty) * 26) + 2;
          const oy = Math.floor(World.hash(tx, ty + 1000) * 26) + 2;
          ctx.fillRect(px + ox, py + oy, 2, 3);
          ctx.fillRect(px + ((ox + 9) % 28), py + ((oy + 13) % 28), 2, 3);
        }
      }
    }
  }
}
