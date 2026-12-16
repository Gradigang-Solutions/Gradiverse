import {
  ACESFilmicToneMapping,
  Clock,
  DirectionalLight,
  Fog,
  HemisphereLight,
  MathUtils,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
} from 'three';
import type { Project } from '../data/schema.ts';
import { Carousel } from './Carousel.ts';
import { CARD_WIDTH, Cards, cardTextureWidth } from './Cards.ts';
import { Cursor, type CursorState } from './Cursor.ts';
import { detectQuality } from './quality.ts';
import { createClouds, createSky, SKY } from './Sky.ts';
import { World, ZONE_ANGLE } from './World.ts';

export interface ExperienceEvents {
  /** The front card was clicked: open the project. */
  onOpen: (id: string) => void;
  /** The project in front changed. */
  onFocus?: (id: string) => void;
  /** First user interaction with the carousel. */
  onInteract?: () => void;
}

/** Live-tunable layout (exposed in the dev debug panel). */
const tunables = {
  cameraHeight: 12,
  pitchDeg: 14,
  fovDeg: 45,
  /** Share of the screen width taken by the front card (landscape / portrait). */
  cardScreenWidth: 0.52,
  cardScreenWidthPortrait: 0.68,
  /** Spacing between cards, relative to their width (1 = touching). */
  cardGap: 1.06,
  /** Vertical offset of the ring, relative to its radius (landscape / portrait). */
  cardHeight: 0,
  /** Portrait: lift the poster cards so the decor shows below them. */
  cardHeightPortrait: 0.14,
  /** Resting fold of the cards (0 = flat). */
  cardCurve: 0.04,
  /** How long the disc trails behind the cards (higher = tighter). */
  discFollow: 3,
  /** Roll of the ring (landscape / portrait: a narrow screen needs less, or the neighbours fly off). */
  tiltDeg: 10,
  tiltDegPortrait: 5,
};

const DRAG_THRESHOLD = 6;

export class Experience {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  /**
   * Near plane at 1 m: nothing is drawn closer (the card ring is ~5 m away at the least), and
   * depth precision scales with it, so thin layers far down on the disc do not z-fight.
   */
  private readonly camera = new PerspectiveCamera(55, 1, 1, 800);
  private readonly clock = new Clock();
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2(Number.POSITIVE_INFINITY, 0);
  private readonly carousel: Carousel;
  private readonly cards: Cards;
  private readonly world: World;
  private readonly cursor: Cursor;
  /** Front card corners on screen, for the cursor (reused every frame). */
  private readonly frame = new Float32Array(8);
  private hoveredIndex = -1;
  /** Follows the camera position (not its rotation), synced in tick. */
  private readonly sky = createSky();
  private readonly clouds = createClouds();
  /** Slow drift of the clouds (radians), on top of their parallax with the disc. */
  private cloudDrift = 0;
  private readonly resizeObserver: ResizeObserver;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly quality = detectQuality();
  private pixelRatio: number;
  /** Current roll of the ring, in radians (depends on the screen orientation). */
  private tilt = 0;
  private pointerDirty = false;
  private drag: { x: number; y: number; moved: boolean; id: number } | null = null;
  private focusedIndex = -1;
  private interacted = false;
  private frameTimes = { sum: 0, count: 0 };
  /**
   * The decors' own animations. Turned off for good if frames stay slow once the pixel ratio
   * cannot go lower: smoothness of the rotation comes first.
   */
  private readonly motion = {
    decors: new URLSearchParams(location.search).get('motion') !== 'off',
  };
  private debug?: { update(): void };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly projects: Project[],
    private readonly events: ExperienceEvents,
  ) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: this.quality.antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.setClearColor(SKY.fog);
    this.pixelRatio = Math.min(window.devicePixelRatio, this.quality.maxPixelRatio);

    this.scene.fog = new Fog(SKY.fog, 45, 170);
    this.scene.add(new HemisphereLight('#d4e8ff', '#6e5d4a', 1.7));
    const sun = new DirectionalLight('#fff3e0', 2.3);
    sun.position.set(-40, 60, 30);
    this.scene.add(sun);

    // Every visit opens on a random project.
    const start = Math.floor(Math.random() * projects.length);
    this.carousel = new Carousel(projects.length, start);
    this.world = new World(projects, this.quality.density, start);
    this.cards = new Cards(projects, this.renderer.capabilities.getMaxAnisotropy());
    this.camera.add(this.cards.group);
    this.scene.add(this.world.group, this.camera, this.sky, this.clouds);
    this.cursor = new Cursor(document.body);

    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointercancel', this.handlePointerUp);
    canvas.addEventListener('pointerleave', this.handlePointerLeave);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    window.addEventListener('keydown', this.handleKey);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();

    if (import.meta.env.DEV) {
      import('./debug.ts').then(async ({ setupDebug }) => {
        const debug = await setupDebug(this.renderer);
        const folder = debug.gui.addFolder('Layout');
        folder.add(tunables, 'cameraHeight', 2, 40, 0.5);
        folder.add(tunables, 'pitchDeg', 0, 60, 0.5);
        folder.add(tunables, 'fovDeg', 30, 90, 1);
        folder.add(tunables, 'cardScreenWidth', 0.2, 1, 0.01);
        folder.add(tunables, 'cardScreenWidthPortrait', 0.3, 1, 0.01);
        folder.add(tunables, 'cardGap', 0.9, 1.6, 0.01);
        folder.add(tunables, 'cardHeight', -0.5, 0.5, 0.01);
        folder.add(tunables, 'cardHeightPortrait', -0.5, 0.5, 0.01);
        folder.add(tunables, 'cardCurve', -0.2, 0.2, 0.005);
        folder.add(tunables, 'discFollow', 0.5, 20, 0.1);
        folder.add(tunables, 'tiltDeg', -30, 30, 0.5);
        folder.add(tunables, 'tiltDegPortrait', -30, 30, 0.5);
        folder.onChange(() => this.applyLayout());
        folder.add({ quality: this.quality.tier }, 'quality').disable();
        debug.gui.add(this.motion, 'decors').name('decor animations').listen();
        // `H` hides the cards, to inspect the decor without them.
        const cardsToggle = debug.gui.add(this.cards.group, 'visible').name('cards (H)');
        window.addEventListener('keydown', (event) => {
          if (event.key.toLowerCase() !== 'h' || event.repeat || isTyping(event)) return;
          if (event.metaKey || event.ctrlKey || event.altKey) return;
          this.cards.group.visible = !this.cards.group.visible;
          cardsToggle.updateDisplay();
        });
        this.debug = debug;
      });
    }

    this.renderer.setAnimationLoop(this.tick);
  }

  /** Rotate to a project. */
  select(id: string): void {
    const index = this.projects.findIndex((p) => p.id === id);
    if (index >= 0) this.carousel.goTo(index);
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('keydown', this.handleKey);
    this.cursor.dispose();
    this.cards.dispose();
    this.world.dispose();
    this.clouds.geometry.dispose();
    this.clouds.material.dispose();
    this.renderer.dispose();
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (w === 0 || h === 0) return;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.applyLayout();
  }

  private applyLayout(): void {
    const { camera } = this;
    const portrait = camera.aspect < 1;
    camera.fov = portrait ? Math.max(tunables.fovDeg, 70) : tunables.fovDeg;
    camera.position.set(0, tunables.cameraHeight, 0);
    camera.rotation.set(-MathUtils.degToRad(tunables.pitchDeg), 0, 0);
    camera.updateProjectionMatrix();
    // Size the ring from the screen: the front card takes a fixed share of the width, so a
    // laptop shows ~3 cards (the two outer ones cut by the edges), whatever the resolution.
    const share = portrait ? tunables.cardScreenWidthPortrait : tunables.cardScreenWidth;
    const radius = CARD_WIDTH / (2 * share * Math.tan(this.halfHorizontalFov));
    // Tall screens get portrait "posters": a 16:9 card would only fill a fifth of the height.
    const screenWidth = this.canvas.clientWidth * this.renderer.getPixelRatio() * share;
    this.cards.setFormat(portrait ? 'portrait' : 'landscape', cardTextureWidth(screenWidth));
    this.tilt = MathUtils.degToRad(portrait ? tunables.tiltDegPortrait : tunables.tiltDeg);
    this.cards.setLayout({
      radius,
      gap: tunables.cardGap,
      height: (portrait ? tunables.cardHeightPortrait : tunables.cardHeight) * radius,
      curve: tunables.cardCurve,
      tilt: this.tilt,
    });
  }

  private get halfHorizontalFov(): number {
    const halfV = MathUtils.degToRad(this.camera.fov) / 2;
    return Math.atan(Math.tan(halfV) * this.camera.aspect);
  }

  // —— Input ————————————————————————————————————————————————————————————————

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    // Touch has no hover: pick from where the press happened, not the last pointermove.
    this.setPointer(event);
    this.canvas.setPointerCapture(event.pointerId);
    this.drag = { x: event.clientX, y: event.clientY, moved: false, id: event.pointerId };
    this.carousel.beginDrag();
    this.canvas.classList.add('is-grabbing');
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    this.setPointer(event);
    const drag = this.drag;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    if (!drag.moved) {
      drag.moved = true;
      this.markInteracted();
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    // Project the motion on the tilted ring direction (screen y points down).
    const along = dx * Math.cos(this.tilt) - dy * Math.sin(this.tilt);
    const pixelsPerCard = Math.max(220, this.canvas.clientWidth * 0.28);
    this.carousel.drag(-along / pixelsPerCard, event.timeStamp);
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const drag = this.drag;
    if (!drag || drag.id !== event.pointerId) return;
    this.drag = null;
    this.canvas.classList.remove('is-grabbing');
    this.carousel.endDrag(event.timeStamp);
    if (!drag.moved && event.type === 'pointerup') this.handleClick();
  };

  private readonly handlePointerLeave = (): void => {
    this.pointer.set(Number.POSITIVE_INFINITY, 0);
    this.pointerDirty = true;
    this.cursor.hide();
  };

  private readonly handleWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    const scale = event.deltaMode === 1 ? 0.12 : 0.004;
    this.carousel.scroll(delta * scale, event.timeStamp);
    this.markInteracted();
  };

  private readonly handleKey = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea')) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') this.carousel.step(1);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') this.carousel.step(-1);
    else return;
    event.preventDefault();
    this.markInteracted();
  };

  private handleClick(): void {
    const index = this.pick().index;
    if (index < 0) return;
    if (index === this.carousel.index) this.events.onOpen(this.projects[index]!.id);
    else this.carousel.goTo(index);
  }

  private setPointer(event: PointerEvent): void {
    if (event.pointerType !== 'touch') this.cursor.move(event.clientX, event.clientY);
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.pointerDirty = true;
  }

  private pick(): { index: number; uv?: Vector2 } {
    // Pointer out of the canvas (set to infinity): an infinite pointer makes a NaN ray, which
    // three.js still reports as a hit with NaN coordinates.
    if (!Number.isFinite(this.pointer.x)) return { index: -1 };
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.cards.pickables, false)[0];
    return { index: (hit?.object.userData.index as number | undefined) ?? -1, uv: hit?.uv };
  }

  private markInteracted(): void {
    if (this.interacted) return;
    this.interacted = true;
    this.events.onInteract?.();
  }

  // —— Loop ———————————————————————————————————————————————————————————————————

  private readonly tick = (): void => {
    const delta = Math.min(this.clock.getDelta(), 0.1);
    const animate = !this.reducedMotion.matches;

    this.carousel.update(delta, !animate);

    // Cards slide under a still pointer while the carousel turns (wheel, keys): pick again.
    if (this.carousel.velocity !== 0) this.pointerDirty = true;
    if (this.pointerDirty && !this.drag?.moved) {
      // Raycast once per frame at most, never while dragging.
      this.pointerDirty = false;
      const { index, uv } = this.pick();
      this.hoveredIndex = index;
      this.cards.setHovered(index, uv);
      if (!this.cursor.enabled) {
        // The front card of a project with nothing to open is not a link.
        const inert = index === this.carousel.index && !this.projects[index]?.url;
        this.canvas.style.cursor = index >= 0 && !inert ? 'pointer' : '';
      }
    }

    const halfFov = this.halfHorizontalFov;
    this.cards.update(this.carousel, delta, animate, halfFov);
    // The pitched camera sees a wider ground angle near the bottom corners: add a margin.
    this.world.update(
      this.carousel,
      delta,
      animate,
      halfFov + 0.35,
      tunables.discFollow,
      animate && this.motion.decors,
    );
    this.sky.position.copy(this.camera.position);
    // Far clouds turn a little with the disc (parallax) and drift on their own.
    if (animate) this.cloudDrift += delta * 0.004;
    this.clouds.position.copy(this.camera.position);
    this.clouds.rotation.y = this.carousel.current * ZONE_ANGLE * 0.2 + this.cloudDrift;

    const focused = this.carousel.index;
    if (focused !== this.focusedIndex) {
      this.focusedIndex = focused;
      this.events.onFocus?.(this.projects[focused]!.id);
    }

    this.renderer.render(this.scene, this.camera);
    this.updateCursor(delta, animate);
    this.debug?.update();
    this.adaptResolution(delta);
  };

  /** After render, so the card matrices the cursor frames are this frame's. */
  private updateCursor(delta: number, animate: boolean): void {
    if (!this.cursor.enabled) return;
    let state: CursorState = 'idle';
    let frame: Float32Array | null = null;
    if (this.drag?.moved) state = 'drag';
    else if (this.hoveredIndex >= 0 && this.hoveredIndex === this.carousel.index) {
      state = 'front';
      const { clientWidth: w, clientHeight: h } = this.canvas;
      if (this.cards.screenCorners(this.hoveredIndex, this.camera, w, h, this.frame)) {
        frame = this.frame;
      }
    } else if (this.hoveredIndex >= 0) state = 'side';
    const link = !!this.projects[this.carousel.index]?.url;
    this.cursor.update(delta, state, frame, this.tilt, animate, link);
  }

  /** Lowers the pixel ratio step by step if the average frame stays slow. */
  private adaptResolution(delta: number): void {
    // Ignore hitches (tab switch, a slice being built): only sustained slowness counts.
    if (delta > 0.1) return;
    this.frameTimes.sum += delta;
    this.frameTimes.count++;
    if (this.frameTimes.sum < 2) return;
    const average = this.frameTimes.sum / this.frameTimes.count;
    this.frameTimes = { sum: 0, count: 0 };
    if (average > 1 / 45 && this.pixelRatio > 1) {
      this.pixelRatio = Math.max(1, this.pixelRatio - 0.25);
      this.resize();
    } else if (average > 1 / 27 && this.pixelRatio <= 1 && this.motion.decors) {
      // Already at the lowest resolution and still below ~27 fps (a steady 30 fps cap, as in
      // low-power mode, is not lag): drop the decor animations, they freeze in place.
      this.motion.decors = false;
      if (import.meta.env.DEV) console.info('[Gradiverse] slow frames: decor animations off');
    }
  }
}

function isTyping(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null;
  return !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}
