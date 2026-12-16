/**
 * Rotation model shared by the cards and the world disc.
 *
 * Positions are expressed in "project" units: 0 = project 0 in front, 1 = project 1 in front…
 * The position is unbounded and loops (use `offsetOf`), so the carousel spins forever both ways.
 *
 * The carousel moves **step by step**: `anchor` is always a whole card. Dragging or scrolling
 * only pulls the ring a little (with a rubber-band resistance) until the gesture crosses
 * `STEP_THRESHOLD`; then it commits one step and the pull starts again from zero, so a long
 * drag walks card after card. Released below the threshold, the ring springs back, unless the
 * release was a flick. A flick only counts when the drag has not stepped yet, and further steps
 * of one drag need both a long extra distance and a short pause, so a quick swipe that crosses
 * the threshold never turns two cards by accident.
 *
 * `current` follows the goal (`anchor` + pull) with a critically damped spring: it starts
 * gently, never overshoots and lands softly, instead of the jump-start of an exponential ease.
 * `velocity` (units/s) is the spring's own speed and drives the card deformation.
 */

/** Drag or scroll distance (in cards) needed to commit a step. */
const STEP_THRESHOLD = 0.3;
/** During a long drag, distance (in cards) between two further steps. */
const STEP_REPEAT = 1.2;
/** During a long drag, minimum time (ms) between two steps. */
const STEP_COOLDOWN = 280;
/** Furthest the ring follows the pull before a step is committed (in cards). */
const PULL_MAX = 0.16;
/** Release speed (cards/s) that counts as a flick even below the threshold. */
const FLICK_SPEED = 1.2;
/** How many steps may be queued ahead of the displayed position. */
const MAX_AHEAD = 2;
/** Spring angular frequency (rad/s): settling to a new card, following a pull, reduced motion. */
const OMEGA_STEP = 8.5;
const OMEGA_PULL = 18;
const OMEGA_REDUCED = 26;
/** Wheel: a pause this long (ms) ends a gesture; a step locks the wheel until then. */
const WHEEL_GAP = 160;
/** Wheel: after a step, a new swipe can unlock early once this long (ms) has passed. */
const WHEEL_RELOCK = 260;
/** Wheel: the idle pull relaxes back after this long (s). */
const WHEEL_RELAX = 0.12;

export class Carousel {
  current: number;
  velocity = 0;
  /** Whole card the carousel is heading to. */
  private anchor: number;
  /** Uncommitted gesture distance, in cards (signed). */
  private pull = 0;
  /** Drag distance still to absorb (signed) before the next step of a long drag. */
  private slack = 0;
  private dragging = false;
  private dragVelocity = 0;
  private lastDragTime = 0;
  /** Steps committed by the current drag, and when the last one was. */
  private dragSteps = 0;
  private lastDragStep = -Infinity;
  private wheelLocked = false;
  private lastWheelTime = -Infinity;
  private lastWheelStep = -Infinity;
  private lastWheelAbs = 0;
  private relaxDelay = 0;

  /** @param start index of the project in front at first. */
  constructor(
    readonly count: number,
    start: number,
  ) {
    this.current = start;
    this.anchor = start;
  }

  /** Index of the project closest to the front. */
  get index(): number {
    return mod(Math.round(this.current), this.count);
  }

  /** Where the ring is heading, pull included. */
  get target(): number {
    return this.anchor + rubber(this.pull);
  }

  /** Signed distance of project `i` from the front, in [-count/2, count/2). */
  offsetOf(i: number): number {
    return wrap(i - this.current, this.count);
  }

  beginDrag(): void {
    this.dragging = true;
    this.dragVelocity = 0;
    this.pull = 0;
    this.slack = 0;
    this.relaxDelay = 0;
    this.dragSteps = 0;
  }

  drag(units: number, now: number): void {
    const dt = (now - this.lastDragTime) / 1000;
    this.lastDragTime = now;
    if (dt > 0 && dt < 0.1) this.dragVelocity += (units / dt - this.dragVelocity) * 0.4;
    if (this.slack !== 0) {
      if (Math.sign(units) === Math.sign(this.slack)) {
        // Still absorbing the gap after a step: the drag keeps a card-like pace.
        const absorbed = Math.min(Math.abs(units), Math.abs(this.slack)) * Math.sign(units);
        this.slack -= absorbed;
        units -= absorbed;
      } else {
        this.slack = 0;
      }
    }
    this.pull += units;
    if (this.dragSteps > 0 && now - this.lastDragStep < STEP_COOLDOWN) {
      // Too soon after the last step (a fast swipe): hold the pull, do not step again yet.
      this.pull = clamp(this.pull, -STEP_THRESHOLD * 0.99, STEP_THRESHOLD * 0.99);
      return;
    }
    if (this.commitPull()) {
      this.slack = Math.sign(units) * (STEP_REPEAT - STEP_THRESHOLD);
      this.dragSteps++;
      this.lastDragStep = now;
    }
  }

  endDrag(now: number): void {
    this.dragging = false;
    // The pointer stopped before being released: no flick.
    if (now - this.lastDragTime > 80) this.dragVelocity = 0;
    // The drag already stepped: the release speed is just the end of that motion, not a flick.
    if (this.dragSteps === 0 && Math.abs(this.dragVelocity) > FLICK_SPEED) {
      const flick = Math.sign(this.dragVelocity) as 1 | -1;
      // A flick commits a step in its direction, unless the pull points the other way.
      if (Math.sign(this.pull) !== -flick) this.move(flick);
    }
    this.pull = 0;
  }

  /** Wheel / trackpad: one step per gesture, momentum included. */
  scroll(units: number, now: number): void {
    const abs = Math.abs(units);
    if (this.wheelLocked) {
      const pause = now - this.lastWheelTime > WHEEL_GAP;
      // A fresh swipe during the momentum tail: the deltas grow again.
      const newSwipe = now - this.lastWheelStep > WHEEL_RELOCK && abs > this.lastWheelAbs * 1.5;
      if (pause || newSwipe) this.wheelLocked = false;
    }
    this.lastWheelTime = now;
    this.lastWheelAbs = abs;
    if (this.wheelLocked) return;
    this.pull += units;
    this.relaxDelay = WHEEL_RELAX;
    if (this.commitPull()) {
      this.pull = 0;
      this.wheelLocked = true;
      this.lastWheelStep = now;
    }
  }

  step(direction: 1 | -1): void {
    this.pull = 0;
    this.move(direction);
  }

  /** Rotate to project `i` the short way round. */
  goTo(i: number): void {
    this.pull = 0;
    this.anchor += wrap(i - this.anchor, this.count);
  }

  update(dt: number, reducedMotion: boolean): void {
    if (this.relaxDelay > 0) {
      this.relaxDelay -= dt;
      if (this.relaxDelay <= 0 && !this.dragging) this.pull = 0;
    }
    const omega = reducedMotion
      ? OMEGA_REDUCED
      : this.dragging && this.pull !== 0
        ? OMEGA_PULL
        : OMEGA_STEP;
    const goal = this.target;
    // Critically damped spring, integrated in small fixed substeps so it stays stable and
    // frame-rate independent.
    let remaining = dt;
    while (remaining > 1e-6) {
      const h = Math.min(remaining, 1 / 240);
      remaining -= h;
      const accel = omega * omega * (goal - this.current) - 2 * omega * this.velocity;
      this.velocity += accel * h;
      this.current += this.velocity * h;
    }
    if (Math.abs(goal - this.current) < 1e-4 && Math.abs(this.velocity) < 1e-3) {
      this.current = goal;
      this.velocity = 0;
    }
  }

  /** Commits whole steps out of the pull; returns whether one was taken. */
  private commitPull(): boolean {
    let moved = false;
    while (Math.abs(this.pull) >= STEP_THRESHOLD) {
      const direction = Math.sign(this.pull) as 1 | -1;
      if (!this.move(direction)) {
        // Too far ahead already: hold the pull at the threshold until the ring catches up.
        this.pull = direction * STEP_THRESHOLD;
        break;
      }
      // The next step starts from scratch: carrying the leftover would make long drags loose.
      this.pull = 0;
      moved = true;
    }
    return moved;
  }

  /** Moves the anchor one card, unless too many steps are already queued. */
  private move(direction: 1 | -1): boolean {
    const next = this.anchor + direction;
    if (Math.abs(next - this.current) > MAX_AHEAD) return false;
    this.anchor = next;
    return true;
  }
}

/** Rubber-band resistance: follows 1:1 at first, then tends to `PULL_MAX`. */
function rubber(x: number): number {
  return Math.sign(x) * PULL_MAX * (1 - Math.exp(-Math.abs(x) / PULL_MAX));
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
