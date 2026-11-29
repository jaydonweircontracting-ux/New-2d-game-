// TickClock — the game's heartbeat, RuneScape-style.
// All game logic advances ONLY on tick boundaries (600ms per tick).
// The render loop never advances logic; it only draws, interpolating
// entity positions between the previous and current tile using `alpha`.
// Everything future (NPCs, actions, timers) schedules in ticks against
// this clock — it is the foundation, not a one-off.

export class TickClock {
  /** Length of one game tick in milliseconds. */
  static readonly TICK_MS = 600;

  /** Ever-increasing tick counter. Tick 0 is the world as loaded. */
  tick = 0;

  /**
   * RuneScape-style 4-tick cycle: 0, 1, 2, 3, 0, 1, 2, 3... The
   * counter resets to 0 every 4 ticks. Game logic schedules against
   * the absolute `tick`; this is the cycle the player sees and the
   * beat future systems (attack speeds, actions) align to.
   */
  get cycle(): number {
    return this.tick % 4;
  }

  /** Real time accumulated since the last fired tick. */
  private acc = 0;

  /** Timestamp of the last update() call (performance.now()). */
  private last = 0;

  /**
   * Feed the clock a frame timestamp. Fires `onTick` once per 600ms of
   * accumulated real time. Long stalls (tab switch) are clamped so the
   * game never bursts through a backlog of ticks at once.
   */
  update(now: number, onTick: () => void): void {
    if (this.last === 0) {
      this.last = now;
      return;
    }
    let dt = now - this.last;
    this.last = now;
    if (dt > 2000) dt = 2000;
    if (dt < 0) dt = 0;
    this.acc += dt;
    let guard = 0;
    while (this.acc >= TickClock.TICK_MS && guard < 8) {
      this.acc -= TickClock.TICK_MS;
      this.tick += 1;
      onTick();
    }
    // If we somehow fell many ticks behind, drop the backlog rather
    // than fast-forwarding the world.
    if (guard >= 8) this.acc = 0;
  }

  /** 0..1 progress through the current tick — the render interpolation factor. */
  get alpha(): number {
    return Math.min(1, this.acc / TickClock.TICK_MS);
  }

  /**
   * Fire a tick immediately and restart the phase: the next regular
   * tick comes a full 600ms later. Used when a fresh direction is
   * pressed, so the first step happens at once instead of waiting up
   * to a full tick for the next boundary. The tick counter still
   * advances by exactly one, so logic stays tick-bound.
   */
  fireNow(onTick: () => void): void {
    this.acc = 0;
    this.tick += 1;
    onTick();
  }

  /** Schedule a callback to run after `ticks` ticks from now. */
  static atTick(fromTick: number, ticks: number): number {
    return fromTick + ticks;
  }
}
