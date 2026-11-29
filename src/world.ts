// World — an unbounded field of empty green chunks.
// There is no border: walking past the edge of generated terrain
// generates the next chunk (16x16 tiles of grass, nothing else).
// Every tile's look is a deterministic hash of its coordinates, so the
// same tile looks the same on every load, in any direction — including
// negative coordinates west and north of spawn.

export const TILE = 32;

/** Tiles per chunk edge. */
export const CHUNK_TILES = 16;

/** Foot traffic: passes over one tile before it is fully dirt. */
export const DIRT_WEAR_FULL = 10;

export interface Chunk {
  cx: number;
  cy: number;
}

export class World {
  /** Generated chunks, keyed "cx,cy". */
  private chunks = new Map<string, Chunk>();
  /** Foot traffic: passes over each tile, keyed "tx,ty". Walking the
   * same tiles wears the grass into a dirt path (see landColor). */
  private wear = new Map<string, number>();

  /** Passes the player has made over tile (tx, ty). */
  wearAt(tx: number, ty: number): number {
    return this.wear.get(tx + ',' + ty) ?? 0;
  }

  /** Record one pass over tile (tx, ty). Capped so values stay small. */
  addWear(tx: number, ty: number): void {
    const k = tx + ',' + ty;
    this.wear.set(k, Math.min((this.wear.get(k) ?? 0) + 1, 50));
  }

  /** 0..1: how far tile (tx, ty) has worn from grass toward dirt. */
  wearFraction(tx: number, ty: number): number {
    return Math.min(this.wearAt(tx, ty) / DIRT_WEAR_FULL, 1);
  }

  /** Land colour for a tile: grass green blended toward dirt brown
   * as foot traffic wears it (hue 108 -> 30, sat 46 -> 40), keeping
   * the per-tile lightness whisper so a path is not flat. */
  static landColor(tx: number, ty: number, wearF: number): string {
    const v = World.hash(tx, ty);
    const light = 42 + Math.floor(v * 8) - 4 + Math.round(2 * wearF); // 38..46, +2 dirt
    if (wearF <= 0) return `hsl(108, 46%, ${light}%)`;
    const hue = Math.round(108 - 78 * wearF);
    const sat = Math.round(46 - 6 * wearF);
    return `hsl(${hue}, ${sat}%, ${light}%)`;
  }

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

  /**
   * The ocean's western coastline: tiles west of this x (at latitude
   * ty) are ocean. A wavy coast around x = -12, so from spawn (32,32)
   * the sea is ~38 tiles west.
   */
  static coastX(ty: number): number {
    return -12 + 8 * Math.sin(ty * 0.05) + 4 * Math.sin(ty * 0.13 + 1.7);
  }

  /** Deep water: the ocean west of the coast. Blocks movement (no swimming yet). */
  static isOcean(tx: number, ty: number): boolean {
    return tx < World.coastX(ty);
  }

  /**
   * Rivers run east-west, one every 64 tiles of latitude, winding
   * toward the ocean. Deep enough to block: you cannot walk across
   * (no bridges or fords yet) — they are real barriers, and the wide
   * 64-tile bands between them are open land.
   */
  static isRiver(tx: number, ty: number): boolean {
    const k0 = Math.round(ty / 64);
    for (let k = k0 - 1; k <= k0 + 1; k++) {
      const center = 64 * k + 6 * Math.sin(tx * 0.045 + k * 2.1) + 3 * Math.sin(tx * 0.11 + k * 1.3);
      if (Math.abs(ty - center) < 1.2) return true;
    }
    return false;
  }

  /** Any water: ocean or river. */
  static isWater(tx: number, ty: number): boolean {
    return World.isOcean(tx, ty) || World.isRiver(tx, ty);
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
        if (World.isWater(tx, ty)) {
          // Water: blue with a ±3% lightness whisper, no grass speckles.
          const light = 46 + Math.floor(v * 6) - 3; // 43..49
          ctx.fillStyle = `hsl(212, 62%, ${light}%)`;
          ctx.fillRect(px, py, TILE, TILE);
          continue;
        }
        // Base grass with a ±4% lightness whisper, blended toward
        // dirt brown where foot traffic has worn the tile.
        const wearF = this.wearFraction(tx, ty);
        ctx.fillStyle = World.landColor(tx, ty, wearF);
        ctx.fillRect(px, py, TILE, TILE);
        // One or two darker blades of grass on some tiles — they
        // thin out as the dirt takes over (gone past half-worn).
        if (v > 0.72 && wearF < 0.5) {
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
