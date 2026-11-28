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

export const CARD_WIDTH = 4;
export const CARD_HEIGHT = CARD_WIDTH * (9 / 16);
/** Logical size of the card art: drawing code uses these units, whatever the texture size. */
const ART_WIDTH = 1024;
const ART_HEIGHT = 576;
/** Maximum hover tilt of a card, in radians, when the pointer is on its edge. */
const HOVER_TILT = 0.07;
/**
 * Radii of the dark arc's edge, an ellipse centred on the top-right corner, relative to the
 * card width / height: it starts on the top edge near the left and lands on the right edge
 * about three quarters down (see drawCard).
 */
const ARC_RADII = [0.87, 0.72] as const;
/** Fade across the arc's edge, in multiples of ARC_RADII: [clear, dark]. */
const ARC_FADE = [0.68, 1.3] as const;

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

const corner = new Vector3();

/**
 * The ring of project cards. Lives in camera space (the group is parented to the camera), so it
 * always surrounds the viewer whatever the camera pitch.
 */
export class Cards {
  readonly group = new Group();
  private readonly ring = new Group();
  private readonly geometry = new PlaneGeometry(CARD_WIDTH, CARD_HEIGHT, 24, 12);
  private readonly bend = { value: 0 };
  private readonly curve = { value: 0.04 };
  private readonly meshes: CardMesh[] = [];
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

  /**
   * @param textureWidth width of the card textures in pixels: match the front card's size on
   *   screen in device pixels, or the text gets upscaled and blurry.
   */
  constructor(projects: Project[], anisotropy: number, textureWidth: number) {
    this.group.add(this.ring);
    projects.forEach((project, index) => {
      const scale = textureWidth / ART_WIDTH;
      const canvas = document.createElement('canvas');
      drawCard(canvas, project, scale, null);
      const map = new CanvasTexture(canvas);
      map.colorSpace = SRGBColorSpace;
      map.anisotropy = anisotropy;
      // The screenshot streams in: show the placeholder art until it is decoded.
      if (project.media.cover) {
        const image = new Image();
        image.src = import.meta.env.BASE_URL + project.media.cover;
        image
          .decode()
          .then(() => {
            drawCard(canvas, project, scale, image);
            map.needsUpdate = true;
          })
          .catch(() => {});
      }
      const material = new ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        toneMapped: false,
        uniforms: {
          uMap: { value: map },
          uSize: { value: [CARD_WIDTH, CARD_HEIGHT] },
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
      this.ring.add(mesh);
    });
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
    const h = CARD_HEIGHT / 2;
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
      (mesh.material.uniforms.uMap!.value as CanvasTexture).dispose();
      mesh.material.dispose();
    }
  }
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
  scale: number,
  cover: HTMLImageElement | null,
): void {
  canvas.width = Math.round(ART_WIDTH * scale);
  canvas.height = Math.round(ART_HEIGHT * scale);
  const ctx = canvas.getContext('2d')!;
  // Draw in logical units; the canvas resolution only changes the sharpness.
  ctx.scale(scale, scale);
  const w = ART_WIDTH;
  const h = ART_HEIGHT;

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
  fillArc(vctx, w, h, 1, 1);
  ctx.drawImage(vivid, 0, 0, w, h);

  // The arc: clear inside the ellipse and black outside, so the shade wraps the left and bottom
  // edges and leaves most of the screenshot visible.
  fillArc(ctx, w, h, 0.9, 0.96);

  // Text block, bottom-left: title and one line (wrapped on two lines at most).
  const left = 48;
  const maxWidth = w * 0.56;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 12;
  ctx.font = '500 28px Inter, system-ui, sans-serif';
  const lines = wrapText(ctx, project.tagline, maxWidth).slice(0, 2);
  const taglineTop = h - 52 - (lines.length - 1) * 38;
  const titleBase = taglineTop - 54;
  ctx.fillStyle = 'rgba(232,236,244,0.82)';
  lines.forEach((line, i) => ctx.fillText(line, left, taglineTop + i * 38));
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 68px Inter, system-ui, sans-serif';
  ctx.fillText(project.name, left, titleBase, w - left * 2);
}

/**
 * Fill the card with the arc's black ramp: transparent inside the ellipse (ARC_RADII, centred on
 * the top-right corner), eased up to `edge` across ARC_FADE, then `beyond` towards the corners.
 */
function fillArc(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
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
  ctx.scale(w * ARC_RADII[0], h * ARC_RADII[1]);
  ctx.fillStyle = ramp;
  ctx.fillRect(-1 / ARC_RADII[0], 0, 1 / ARC_RADII[0], 1 / ARC_RADII[1]);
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
