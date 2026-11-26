/**
 * Rotation model shared by the cards and the world disc.
 *
 * Positions are expressed in "project" units: 0 = project 0 in front, 1 = project 1 in front…
 * The position is unbounded and loops (use `offsetOf`), so the carousel spins forever both ways.
 * `target` is where we want to go; `current` eases towards it every frame, which gives the
 * smooth glide, and `velocity` (units/s) drives the card deformation.
 */
export class Carousel {
  current = 0;
  target = 0;
  velocity = 0;
  private dragging = false;
  private dragVelocity = 0;
  private lastDragTime = 0;
  private snapDelay = 0;

  constructor(readonly count: number) {}

  /** Index of the project closest to the front. */
  get index(): number {
    return mod(Math.round(this.current), this.count);
  }

  /** Signed distance of project `i` from the front, in [-count/2, count/2). */
  offsetOf(i: number): number {
    return wrap(i - this.current, this.count);
  }

  beginDrag(): void {
    this.dragging = true;
    this.dragVelocity = 0;
    this.snapDelay = 0;
  }

  drag(units: number, now: number): void {
    const dt = (now - this.lastDragTime) / 1000;
    this.lastDragTime = now;
    this.target += units;
    if (dt > 0 && dt < 0.1) this.dragVelocity += (units / dt - this.dragVelocity) * 0.4;
  }

  endDrag(now: number): void {
    this.dragging = false;
    // The pointer stopped before being released: no fling.
    if (now - this.lastDragTime > 80) this.dragVelocity = 0;
    const fling = clamp(this.dragVelocity * 0.2, -3, 3);
    this.target = Math.round(this.target + fling);
  }

  /** Free scroll (wheel / trackpad); snaps once the input stops. */
  scroll(units: number): void {
    this.target += units;
    this.snapDelay = 0.14;
  }

  step(direction: 1 | -1): void {
    this.target = Math.round(this.target) + direction;
  }

  /** Rotate to project `i` the short way round. */
  goTo(i: number): void {
    const base = Math.round(this.target);
    this.target = base + wrap(i - base, this.count);
  }

  update(dt: number, reducedMotion: boolean): void {
    if (this.snapDelay > 0) {
      this.snapDelay -= dt;
      if (this.snapDelay <= 0 && !this.dragging) this.target = Math.round(this.target);
    }
    const stiffness = reducedMotion ? 30 : this.dragging ? 16 : 6;
    const previous = this.current;
    this.current += (this.target - this.current) * (1 - Math.exp(-dt * stiffness));
    if (Math.abs(this.target - this.current) < 1e-4) this.current = this.target;
    const instant = dt > 0 ? (this.current - previous) / dt : 0;
    this.velocity += (instant - this.velocity) * (1 - Math.exp(-dt * 12));
  }
}

export function mod(x: number, n: number): number {
  return ((x % n) + n) % n;
}

/** Wraps `x` into [-n/2, n/2). */
export function wrap(x: number, n: number): number {
  return mod(x + n / 2, n) - n / 2;
}

export function clamp(x: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, x));
}
