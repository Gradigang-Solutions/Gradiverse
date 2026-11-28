import {
  CanvasTexture,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  type Camera,
  type Object3D,
} from 'three';
import type { Project } from '../data/schema.ts';
import { clamp, type Carousel } from './Carousel.ts';
import { seededRandom } from './random.ts';

/** Card width in world units, the same in both formats (only the height changes). */
export const CARD_WIDTH = 4;
/** Maximum hover tilt of a card, in radians, when the pointer is on its edge. */
const HOVER_TILT = 0.07;
/** Fade across the arc's edge, in multiples of the arc radii: [clear, dark]. */
const ARC_FADE = [0.68, 1.3] as const;

/**
 * Landscape cards (16:9 screenshot) on wide screens; portrait "posters" (3:4, phone
 * screenshot) on tall screens, where a 16:9 card would be tiny and its text unreadable.
 */
export type CardFormat = 'landscape' | 'portrait';

interface FormatSpec {
  /** Height / width of the card. */
  ratio: number;
  /** Logical size of the card art: drawing code uses these units, whatever the texture size. */
  art: readonly [number, number];
  /**
   * Radii of the dark arc's edge, an ellipse centred on the top-right corner, relative to the
   * card width / height: it starts on the top edge near the left and lands on the right edge
   * about three quarters down (see drawCard).
   */
  arc: readonly [number, number];
  /** Text block, bottom-left, in art units. */
  text: {
    left: number;
    bottom: number;
    maxWidth: number;
    title: number;
    tagline: number;
    leading: number;
    lines: number;
  };
}

const FORMATS: Record<CardFormat, FormatSpec> = {
  landscape: {
    ratio: 9 / 16,
    art: [1024, 576],
    arc: [0.87, 0.72],
    text: { left: 48, bottom: 52, maxWidth: 0.56, title: 68, tagline: 28, leading: 38, lines: 2 },
  },
  portrait: {
    ratio: 4 / 3,
    art: [768, 1024],
    // Phone screenshots are text-heavy: the shade climbs higher, so it does not show through.
    arc: [1.1, 0.54],
    // Seen at ~300 px wide: the title lands around 32 px on screen, the tagline around 15 px.
    text: { left: 44, bottom: 60, maxWidth: 0.86, title: 82, tagline: 38, leading: 50, lines: 3 },
  },
};

/**
 * Width of the card textures for a front card `screenWidth` device pixels wide (hover makes it
 * ~8 % bigger), rounded up to a 256 px step, between 768 and 2048.
 */
export function cardTextureWidth(screenWidth: number): number {
  return Math.min(2048, Math.max(768, Math.ceil((screenWidth * 1.1) / 256) * 256));
}

export interface CardLayout {
  /** Distance from the camera to the card ring. */
  radius: number;
  /** Distance between neighbouring cards, relative to their width (1 = touching). */
  gap: number;
  /** Resting fold of the cards, relative to their width (0 = flat). */
  curve: number;
  /** Roll of the ring: >0 makes cards come from the top-right and leave bottom-left. */
  tilt: number;
  /** Vertical offset of the ring in camera space. */
  height: number;
}

const vertexShader = /* glsl */ `
  uniform float uBend;
  uniform float uCurve;
  uniform vec2 uSize;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    float x = uv.x * 2.0 - 1.0;
    float y = uv.y * 2.0 - 1.0;
    // The middle of the card lags behind its edges, like a sheet dragged through the air…
    // Amplitudes are relative to the card size (uSize.x).
    p.x -= uBend * 0.12 * uSize.x * (1.0 - y * y);
    // …bulges away from the viewer and shears a little along the direction of travel.
    p.z -= abs(uBend) * 0.13 * uSize.x * (1.0 - x * x);
    p.y += uBend * 0.04 * uSize.x * x;
    // Resting shape: a slight fold, edges towards the viewer like a curved screen.
    p.z += uCurve * uSize.x * x * x;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uSize;
  uniform float uFocus;
  uniform float uOpacity;
  uniform float uGlare;
  varying vec2 vUv;

  void main() {
    // Sharp rectangle, no border: only anti-alias the edges (useful when MSAA is off).
    vec2 q = abs(vUv - 0.5) * uSize - uSize * 0.5;
    float d = max(q.x, q.y);
    float aa = fwidth(d);
    float alpha = 1.0 - smoothstep(-aa, 0.0, d);
    // Opaque cards; uOpacity only fades them in and out at the edges of the view.
    alpha *= uOpacity;
    if (alpha < 0.01) discard;

    vec3 color = texture2D(uMap, vUv).rgb * mix(0.4, 1.0, uFocus);

    // Glass: a soft diagonal reflection sliding across as the card turns or tilts (uGlare). It
    // brightens what is underneath, with a touch of white light, rather than a white haze.
    float diag = vUv.x + vUv.y * 0.7 - uGlare;
    float glare = exp(-diag * diag * 30.0) * mix(0.5, 1.0, uFocus);
    color = color * (1.0 + glare * 0.15) + glare * 0.012;

    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`;

type CardMesh = Mesh<PlaneGeometry, ShaderMaterial>;

interface Card {
  project: Project;
  mesh: CardMesh;
  canvas: HTMLCanvasElement;
}

const corner = new Vector3();

/**
 * The ring of project cards. Lives in camera space (the group is parented to the camera), so it
 * always surrounds the viewer whatever the camera pitch.
 */
export class Cards {
  readonly group = new Group();
  private readonly ring = new Group();
  private geometry: PlaneGeometry;
  private format: CardFormat = 'landscape';
  private textureWidth = 0;
  private readonly bend = { value: 0 };
  private readonly curve = { value: 0.04 };
  private readonly cards: Card[] = [];
  private readonly meshes: CardMesh[] = [];
  /** Decoded screenshots by path, shared between formats. */
  private readonly images = new Map<string, Promise<HTMLImageElement>>();
  private anisotropy: number;
  private layout: CardLayout = {
    radius: 5,
    gap: 1.06,
    curve: 0.04,
    tilt: 0.17,
    height: 0,
  };
  private hoveredIndex = -1;
  /** Pointer position on the hovered card, -1..1 from its centre (x right, y up). */
  private readonly hoverPoint = new Vector2();

  constructor(projects: Project[], anisotropy: number) {
    this.anisotropy = anisotropy;
    this.geometry = createGeometry(this.format);
    this.group.add(this.ring);
    projects.forEach((project, index) => {
      const material = new ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        toneMapped: false,
        uniforms: {
          uMap: { value: null },
          uSize: { value: [CARD_WIDTH, CARD_WIDTH * FORMATS[this.format].ratio] },
          uGlare: { value: 0 },
          uFocus: { value: 0 },
          uOpacity: { value: 1 },
          uBend: this.bend,
          uCurve: this.curve,
        },
      });
      const mesh = new Mesh(this.geometry, material);
      mesh.userData.index = index;
      mesh.userData.tilt = new Vector2();
      mesh.userData.hover = 0;
      // Turn around the ring first (Y), then tilt on the card's own axis (X).
      mesh.rotation.order = 'YXZ';
      mesh.renderOrder = 10;
      this.meshes.push(mesh);
      this.cards.push({ project, mesh, canvas: document.createElement('canvas') });
      this.ring.add(mesh);
    });
  }

  /** Card height in world units, for the current format. */
  get height(): number {
    return CARD_WIDTH * FORMATS[this.format].ratio;
  }

  /**
   * Switch the card shape and (re)draw the textures. Cheap when nothing changes, so it can be
   * called on every resize.
   * @param textureWidth width of the card textures in pixels: match the front card's size on
   *   screen in device pixels, or the text gets upscaled and blurry (see cardTextureWidth).
   */
  setFormat(format: CardFormat, textureWidth: number): void {
    // Textures only grow: shrinking the window must not trigger a redraw.
    if (format === this.format && textureWidth <= this.textureWidth) return;
    if (format !== this.format) {
      this.format = format;
      this.geometry.dispose();
      this.geometry = createGeometry(format);
    }
    this.textureWidth = textureWidth;
    const spec = FORMATS[format];
    const scale = this.textureWidth / spec.art[0];
    for (const card of this.cards) {
      const { mesh, project } = card;
      mesh.geometry = this.geometry;
      const uniforms = mesh.material.uniforms;
      uniforms.uSize!.value = [CARD_WIDTH, this.height];
      // A new canvas each time: a texture cannot change size once uploaded.
      const canvas = document.createElement('canvas');
      card.canvas = canvas;
      drawCard(canvas, project, spec, scale, null);
      const map = new CanvasTexture(canvas);
      map.colorSpace = SRGBColorSpace;
      map.anisotropy = this.anisotropy;
      (uniforms.uMap!.value as CanvasTexture | null)?.dispose();
      uniforms.uMap!.value = map;
      // The screenshot streams in: show the placeholder art until it is decoded.
      const cover = coverFor(project, format);
      if (!cover) continue;
      this.loadImage(cover)
        .then((image) => {
          if (card.canvas !== canvas) return; // the format changed meanwhile
          drawCard(canvas, project, spec, scale, image);
          map.needsUpdate = true;
        })
        .catch(() => {});
    }
  }

  private loadImage(path: string): Promise<HTMLImageElement> {
    let promise = this.images.get(path);
    if (!promise) {
      const image = new Image();
      image.src = import.meta.env.BASE_URL + path;
      promise = image.decode().then(() => image);
      this.images.set(path, promise);
    }
    return promise;
  }

  get pickables(): Object3D[] {
    return this.meshes.filter((mesh) => mesh.visible);
  }

  setLayout(layout: CardLayout): void {
    this.layout = layout;
    this.curve.value = layout.curve;
    this.ring.position.set(0, layout.height, 0);
    this.ring.rotation.z = layout.tilt;
  }

  /** @param uv where the pointer is on the hovered card (texture coordinates). */
  setHovered(index: number, uv?: Vector2): void {
    this.hoveredIndex = index;
    if (uv && Number.isFinite(uv.x) && Number.isFinite(uv.y)) {
      this.hoverPoint.set(uv.x * 2 - 1, uv.y * 2 - 1);
    }
  }

  /** Angle between two neighbouring cards: the angle a card subtends, times the gap. */
  get spacing(): number {
    const { radius, gap } = this.layout;
    return 2 * Math.asin(Math.min(1, CARD_WIDTH / (2 * radius))) * gap;
  }

  update(carousel: Carousel, dt: number, animate: boolean, halfFov: number): void {
    const { radius } = this.layout;
    const spacing = this.spacing;
    const maxAngle = halfFov + spacing;
    // Carousel velocity → sideways speed of the cards (they move opposite to `current`).
    this.bend.value = animate ? clamp(-carousel.velocity * 0.11, -1, 1) : 0;
    const k = 1 - Math.exp(-dt * 10);
    // Hover eases in and out more slowly, so the card grows and turns smoothly.
    const kHover = 1 - Math.exp(-dt * 6);

    for (const [i, mesh] of this.meshes.entries()) {
      const offset = carousel.offsetOf(i);
      const angle = offset * spacing;
      mesh.visible = Math.abs(angle) < maxAngle;
      if (!mesh.visible) continue;

      mesh.position.set(Math.sin(angle) * radius, 0, -Math.cos(angle) * radius);
      const uniforms = mesh.material.uniforms;
      const focus = 1 - smoothstep(0, 0.9, Math.abs(offset));
      const hovered = i === this.hoveredIndex;
      uniforms.uFocus!.value +=
        (Math.min(1, focus + (hovered ? 0.25 : 0)) - uniforms.uFocus!.value) * k;
      const hover = (mesh.userData.hover +=
        ((hovered ? 1 : 0) - (mesh.userData.hover as number)) * kHover) as number;
      uniforms.uOpacity!.value = 1 - smoothstep(maxAngle - spacing, maxAngle, Math.abs(angle));
      mesh.scale.setScalar(0.86 + 0.14 * focus + hover * 0.03);

      // Hovered card turns slightly under the pointer: the side it points at sinks away.
      const tilt = mesh.userData.tilt as Vector2;
      const tx = hovered && animate ? this.hoverPoint.x * HOVER_TILT : 0;
      const ty = hovered && animate ? -this.hoverPoint.y * HOVER_TILT : 0;
      tilt.x += (tx - tilt.x) * kHover;
      tilt.y += (ty - tilt.y) * kHover;
      mesh.rotation.set(tilt.y, -angle + tilt.x, 0);
      // The glass reflections slide with the card's angle on the ring and its hover tilt.
      uniforms.uGlare!.value = 0.75 + angle * 0.9 + tilt.x * 4 - tilt.y * 2;
    }
  }

  /**
   * Corners of a card on screen (TL, TR, BR, BL, x/y interleaved, CSS pixels), with its fold
   * and speed shear. Call after the matrices are up to date (after render). False if hidden.
   */
  screenCorners(
    index: number,
    camera: Camera,
    width: number,
    height: number,
    out: Float32Array,
  ): boolean {
    const mesh = this.meshes[index];
    if (!mesh?.visible) return false;
    const w = CARD_WIDTH / 2;
    const h = this.height / 2;
    for (let i = 0; i < 4; i++) {
      const x = i === 0 || i === 3 ? -1 : 1;
      const y = i < 2 ? 1 : -1;
      // Same displacement as the vertex shader, at the corners (x² = y² = 1).
      corner.set(
        x * w,
        y * h + this.bend.value * 0.04 * CARD_WIDTH * x,
        this.curve.value * CARD_WIDTH,
      );
      mesh.localToWorld(corner).project(camera);
      out[i * 2] = (corner.x * 0.5 + 0.5) * width;
      out[i * 2 + 1] = (0.5 - corner.y * 0.5) * height;
    }
    return true;
  }

  dispose(): void {
    this.geometry.dispose();
    for (const mesh of this.meshes) {
      (mesh.material.uniforms.uMap!.value as CanvasTexture | null)?.dispose();
      mesh.material.dispose();
    }
  }
}

function createGeometry(format: CardFormat): PlaneGeometry {
  const ratio = FORMATS[format].ratio;
  // Enough segments along both axes for the bend shader, whatever the shape.
  return new PlaneGeometry(CARD_WIDTH, CARD_WIDTH * ratio, 24, Math.round(24 * ratio));
}

/** Portrait cards prefer the phone screenshot; both formats fall back to the other one. */
function coverFor(project: Project, format: CardFormat): string | undefined {
  const { cover, coverMobile } = project.media;
  return format === 'portrait' ? (coverMobile ?? cover) : (cover ?? coverMobile);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Card art, drawn on a canvas: the app screenshot (`media.cover`) or, until one exists, an
 * abstract key art in the project's accent colour; then a black arc fading out towards the
 * top-right corner, which carries the text in the bottom-left.
 */
function drawCard(
  canvas: HTMLCanvasElement,
  project: Project,
  spec: FormatSpec,
  scale: number,
  cover: HTMLImageElement | null,
): void {
  const [w, h] = spec.art;
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d')!;
  // Draw in logical units; the canvas resolution only changes the sharpness.
  ctx.scale(scale, scale);

  if (cover) drawCover(ctx, cover, w, h);
  else drawKeyArt(ctx, project, w, h);

  // Darkening also dulls colours (a darker colour looks greyer). Under the fade, blend in a
  // more saturated copy of the art, so what still shows through keeps its vibrancy.
  const vivid = document.createElement('canvas');
  vivid.width = canvas.width;
  vivid.height = canvas.height;
  const vctx = vivid.getContext('2d')!;
  vctx.filter = 'saturate(1.6)';
  vctx.drawImage(canvas, 0, 0);
  vctx.filter = 'none';
  vctx.scale(scale, scale);
  vctx.globalCompositeOperation = 'destination-in';
  fillArc(vctx, w, h, spec.arc, 1, 1);
  ctx.drawImage(vivid, 0, 0, w, h);

  // The arc: clear inside the ellipse and black outside, so the shade wraps the left and bottom
  // edges and leaves most of the screenshot visible.
  fillArc(ctx, w, h, spec.arc, 0.9, 0.96);

  // Text block, bottom-left: title and one line (wrapped on a few lines at most).
  const text = spec.text;
  const left = text.left;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 12;
  ctx.font = `500 ${text.tagline}px Inter, system-ui, sans-serif`;
  const lines = wrapText(ctx, project.tagline, w * text.maxWidth).slice(0, text.lines);
  const taglineTop = h - text.bottom - (lines.length - 1) * text.leading;
  const titleBase = taglineTop - text.title * 0.8;
  ctx.fillStyle = 'rgba(232,236,244,0.82)';
  lines.forEach((line, i) => ctx.fillText(line, left, taglineTop + i * text.leading));
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${text.title}px Inter, system-ui, sans-serif`;
  ctx.fillText(project.name, left, titleBase, w - left * 2);
}

/**
 * Fill the card with the arc's black ramp: transparent inside the ellipse (`radii`, centred on
 * the top-right corner), eased up to `edge` across ARC_FADE, then `beyond` towards the corners.
 */
function fillArc(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  radii: readonly [number, number],
  edge: number,
  beyond: number,
) {
  const [clear, dark] = ARC_FADE;
  const reach = 1.6;
  const ramp = ctx.createRadialGradient(0, 0, 0, 0, 0, reach);
  // Eased (smoothstep) ramp sampled on a few stops, so the fade has no visible edge.
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const alpha = edge * t * t * (3 - 2 * t);
    ramp.addColorStop((clear + (dark - clear) * t) / reach, `rgba(0,0,0,${alpha.toFixed(3)})`);
  }
  ramp.addColorStop(1, `rgba(0,0,0,${beyond})`);
  ctx.save();
  ctx.translate(w, 0);
  ctx.scale(w * radii[0], h * radii[1]);
  ctx.fillStyle = ramp;
  ctx.fillRect(-1 / radii[0], 0, 1 / radii[0], 1 / radii[1]);
  ctx.restore();
}

/** Scale the screenshot to cover the card (centre crop if its ratio differs). */
function drawCover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, w: number, h: number) {
  const ratio = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const dw = image.naturalWidth * ratio;
  const dh = image.naturalHeight * ratio;
  ctx.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

/** Placeholder art: dark base, accent glow, a few soft shapes and the initial. */
function drawKeyArt(ctx: CanvasRenderingContext2D, project: Project, w: number, h: number) {
  const accent = project.scene.accent;
  const rand = seededRandom(project.id);
  ctx.fillStyle = '#0b0d14';
  ctx.fillRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(w * 0.75, h * 0.3, 0, w * 0.75, h * 0.3, w * 0.75);
  glow.addColorStop(0, accent);
  glow.addColorStop(1, 'transparent');
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    ctx.globalAlpha = 0.06 + rand() * 0.12;
    ctx.fillStyle = i % 2 ? accent : '#ffffff';
    ctx.beginPath();
    ctx.arc(w * (0.35 + rand() * 0.7), h * rand(), 40 + rand() * 220, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${h * 0.75}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(project.name.charAt(0), w * 0.95, h * 0.42);
  ctx.globalAlpha = 1;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}
