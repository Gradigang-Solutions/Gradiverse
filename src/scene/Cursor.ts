/**
 * Custom "viewfinder" cursor: four corner brackets around the pointer. On the front card the
 * brackets leave the pointer and frame the card itself (its projected corners, so they follow
 * its tilt, fold and motion), with a ↗ badge on the top-right corner: clicking leaves the page.
 *
 * Each corner is its own critically damped spring, so every change of state (idle → framing,
 * framing → drag…) is a continuous glide, never a jump, even if the target changes mid-way.
 * Mouse / pen only: touch keeps the native behaviour.
 */

export type CursorState = 'idle' | 'side' | 'front' | 'drag';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Half size of the bracket square around the pointer, in CSS pixels, per state. */
const HALF_SIZE: Record<Exclude<CursorState, 'front'>, number> = { idle: 13, side: 19, drag: 8 };
/** Length of each bracket arm, in CSS pixels: short around the pointer, long on a card. */
const ARM = { pointer: 7, frame: 26 };
/** How far the brackets sit outside the framed card, in CSS pixels. */
const FRAME_MARGIN = 10;
/** Spring stiffness (rad/s): following the pointer is snappy, wrapping a card is softer. */
const OMEGA = { follow: 30, frame: 17 };
/** Rest angle of the square around the pointer, matching the ring tilt (screen y down). */
const TILT_SIGN = -1;

export class Cursor {
  readonly enabled = matchMedia('(hover: hover) and (pointer: fine)').matches;
  private readonly root = document.createElementNS(SVG_NS, 'svg');
  private readonly paths: SVGPathElement[] = [];
  private readonly dot = document.createElementNS(SVG_NS, 'circle');
  private readonly badge = document.createElement('div');
  /** Corner positions and velocities (TL, TR, BR, BL), x/y interleaved, CSS pixels. */
  private readonly pos = new Float32Array(8);
  private readonly vel = new Float32Array(8);
  private readonly target = new Float32Array(8);
  private arm: number = ARM.pointer;
  private badgeScale = 0;
  private opacity = 0;
  private visible = false;
  private snap = true;
  private x = 0;
  private y = 0;

  constructor(parent: HTMLElement) {
    if (!this.enabled) return;
    this.root.classList.add('cursor');
    this.root.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 4; i++) {
      const path = document.createElementNS(SVG_NS, 'path');
      this.paths.push(path);
      this.root.append(path);
    }
    this.dot.setAttribute('r', '2.5');
    this.root.append(this.dot);
    this.badge.className = 'cursor-badge';
    this.badge.setAttribute('aria-hidden', 'true');
    this.badge.innerHTML = '<svg viewBox="0 0 24 24"><path d="M8 16 16 8M9.5 8H16v6.5" /></svg>';
    parent.append(this.root, this.badge);
    document.body.classList.add('has-custom-cursor');
  }

  /** Pointer position in CSS pixels (client coordinates). */
  move(x: number, y: number): void {
    if (!this.visible) this.snap = true;
    this.x = x;
    this.y = y;
    this.visible = true;
  }

  hide(): void {
    this.visible = false;
  }

  /**
   * @param frame the front card's corners on screen (TL, TR, BR, BL, x/y interleaved, CSS
   *   pixels), required for the `front` state.
   * @param tilt the ring tilt in radians, so the idle brackets lean like the cards.
   * @param link the front card opens a page: show the ↗ badge while framing it.
   */
  update(
    dt: number,
    state: CursorState,
    frame: Float32Array | null,
    tilt: number,
    animate: boolean,
    link = true,
  ): void {
    if (!this.enabled) return;
    const framing = state === 'front' && frame !== null;
    this.computeTarget(state, framing ? frame : null, tilt);

    const omega = framing ? OMEGA.frame : OMEGA.follow;
    if (this.snap || !animate) {
      this.pos.set(this.target);
      this.vel.fill(0);
      this.snap = false;
    } else {
      // Exact critically damped spring step towards a fixed target: stable for any dt.
      const e = Math.exp(-omega * dt);
      for (let i = 0; i < 8; i++) {
        const d = this.pos[i]! - this.target[i]!;
        const c = this.vel[i]! + omega * d;
        this.pos[i] = this.target[i]! + (d + c * dt) * e;
        this.vel[i] = (this.vel[i]! - omega * c * dt) * e;
      }
    }

    const k = animate ? 1 - Math.exp(-dt * 14) : 1;
    this.arm += ((framing ? ARM.frame : ARM.pointer) - this.arm) * k;
    this.badgeScale += ((framing && link ? 1 : 0) - this.badgeScale) * k;
    this.opacity +=
      ((this.visible ? 1 : 0) - this.opacity) * (animate ? 1 - Math.exp(-dt * 20) : 1);

    this.draw();
  }

  dispose(): void {
    this.root.remove();
    this.badge.remove();
    document.body.classList.remove('has-custom-cursor');
  }

  private computeTarget(state: CursorState, frame: Float32Array | null, tilt: number): void {
    const t = this.target;
    if (frame) {
      // Push each corner away from the card's centre, so the brackets sit just outside it.
      const cx = (frame[0]! + frame[2]! + frame[4]! + frame[6]!) / 4;
      const cy = (frame[1]! + frame[3]! + frame[5]! + frame[7]!) / 4;
      for (let i = 0; i < 8; i += 2) {
        const dx = frame[i]! - cx;
        const dy = frame[i + 1]! - cy;
        const len = Math.hypot(dx, dy) || 1;
        t[i] = frame[i]! + (dx / len) * FRAME_MARGIN;
        t[i + 1] = frame[i + 1]! + (dy / len) * FRAME_MARGIN;
      }
      return;
    }
    const half = HALF_SIZE[state === 'front' ? 'side' : state];
    const cos = Math.cos(tilt * TILT_SIGN);
    const sin = Math.sin(tilt * TILT_SIGN);
    // TL, TR, BR, BL around the pointer, rotated like the ring.
    for (let i = 0; i < 4; i++) {
      const sx = i === 0 || i === 3 ? -half : half;
      const sy = i < 2 ? -half : half;
      t[i * 2] = this.x + sx * cos - sy * sin;
      t[i * 2 + 1] = this.y + sx * sin + sy * cos;
    }
  }

  private draw(): void {
    const p = this.pos;
    for (let i = 0; i < 4; i++) {
      const x = p[i * 2]!;
      const y = p[i * 2 + 1]!;
      const prev = ((i + 3) % 4) * 2;
      const next = ((i + 1) % 4) * 2;
      // Each bracket: from the corner, an arm towards each neighbouring corner.
      const arm = Math.min(this.arm, this.edge(i * 2, prev) * 0.45, this.edge(i * 2, next) * 0.45);
      const ax = x + this.dir(p[prev]! - x, p[prev + 1]! - y, 0) * arm;
      const ay = y + this.dir(p[prev]! - x, p[prev + 1]! - y, 1) * arm;
      const bx = x + this.dir(p[next]! - x, p[next + 1]! - y, 0) * arm;
      const by = y + this.dir(p[next]! - x, p[next + 1]! - y, 1) * arm;
      this.paths[i]!.setAttribute(
        'd',
        `M${ax.toFixed(1)} ${ay.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}L${bx.toFixed(1)} ${by.toFixed(1)}`,
      );
    }
    this.dot.setAttribute('cx', this.x.toFixed(1));
    this.dot.setAttribute('cy', this.y.toFixed(1));
    this.root.style.opacity = this.opacity.toFixed(3);

    // The badge rides the top-right bracket, a little outside it.
    const bx = p[2]! + 14;
    const by = p[3]! - 14;
    const s = this.badgeScale;
    this.badge.style.opacity = (s * this.opacity).toFixed(3);
    this.badge.style.transform = `translate3d(${bx.toFixed(1)}px, ${by.toFixed(1)}px, 0) translate(-50%, -50%) scale(${(0.4 + 0.6 * s).toFixed(3)})`;
  }

  private edge(a: number, b: number): number {
    return Math.hypot(this.pos[b]! - this.pos[a]!, this.pos[b + 1]! - this.pos[a + 1]!);
  }

  private dir(dx: number, dy: number, axis: 0 | 1): number {
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) return 0;
    return (axis === 0 ? dx : dy) / len;
  }
}
