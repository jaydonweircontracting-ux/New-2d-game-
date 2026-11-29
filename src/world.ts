// World — an unbounded field of empty green chunks.
// There is no border: walking past the edge of generated terrain
// generates the next chunk (16x16 tiles of grass, nothing else).
// Every tile's look is a deterministic hash of its coordinates, so the
// same tile looks the same on every load, in any direction — including
// negative coordinates west and north of spawn.

export const TILE = 32;

/** Tiles per chunk edge. */
export const CHUNK_TILES = 16;

export interface Chunk {
  cx: number;
  cy: number;
}

export class World {
  /** Generated chunks, keyed "cx,cy". */
  private chunks = new Map<string, Chunk>();

  /** Chunk coords containing tile (tx, ty). Floor division, so negative tiles work. */
  static chunkFor(tx: number, ty: number): { cx: number; cy: number } {
    return { cx: Math.floor(tx / CHUNK_TILES), cy: Math.floor(ty / CHUNK_TILES) };
  }

  /** Generate the chunk at (cx, cy) if it does not exist yet. */
  ensureChunk(cx: number, cy: number): Chunk {
    const key = cx + ',' + cy;
    let c = this.chunks.get(key);
    if (!c) {
      c = { cx, cy };
      this.chunks.set(key, c);
    }
    return c;
  }

  /** Generate the chunk containing tile (tx, ty). */
  ensureTile(tx: number, ty: number): Chunk {
    const { cx, cy } = World.chunkFor(tx, ty);
    return this.ensureChunk(cx, cy);
  }

  hasChunk(cx: number, cy: number): boolean {
    return this.chunks.has(cx + ',' + cy);
  }

  get chunkCount(): number {
    return this.chunks.size;
  }

  /** Min/max generated chunk coords, or null before anything generates.
   * The world map fits its view to this extent. */
  get chunkBounds(): { minCx: number; maxCx: number; minCy: number; maxCy: number } | null {
    if (this.chunks.size === 0) return null;
    let minCx = Infinity;
    let maxCx = -Infinity;
    let minCy = Infinity;
    let maxCy = -Infinity;
    for (const c of this.chunks.values()) {
      if (c.cx < minCx) minCx = c.cx;
      if (c.cx > maxCx) maxCx = c.cx;
      if (c.cy < minCy) minCy = c.cy;
      if (c.cy > maxCy) maxCy = c.cy;
    }
    return { minCx, maxCx, minCy, maxCy };
  }

  /** Deterministic 0..1 hash for a tile — same tile, same variation, every load. */
  static hash(tx: number, ty: number): number {
    let h = (tx * 374761393 + ty * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (((h ^ (h >>> 16)) >>> 0) % 1000) / 1000;
  }

  /** Draw every visible grass tile. Speckles are individual fillRect dots. */
  draw(ctx: CanvasRenderingContext2D, camX: number, camY: number, viewW: number, viewH: number): void {
    const x0 = Math.floor(camX / TILE);
    const y0 = Math.floor(camY / TILE);
    const x1 = Math.floor((camX + viewW) / TILE);
    const y1 = Math.floor((camY + viewH) / TILE);

    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        // Generate the chunk this tile belongs to as it comes into view.
        this.ensureTile(tx, ty);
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
