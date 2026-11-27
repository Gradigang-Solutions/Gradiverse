import {
  CanvasTexture,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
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

export interface CardLayout {
  /** Distance from the camera to the card ring. */
  radius: number;
  /** Distance between neighbouring cards, relative to their width (1 = touching). */
  gap: number;
  /** Resting fold of the cards, relative to their width (0 = flat). */
  curve: number;
  /** Card opacity, even for the front one (1 = opaque). */
  opacity: number;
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
  uniform float uAlpha;
  uniform float uHover;
  varying vec2 vUv;

  void main() {
    // Sharp rectangle, no border: only anti-alias the edges (useful when MSAA is off).
    vec2 q = abs(vUv - 0.5) * uSize - uSize * 0.5;
    float d = max(q.x, q.y);
    float aa = fwidth(d);
    float alpha = 1.0 - smoothstep(-aa, 0.0, d);
    // See-through cards to glimpse the decor behind; the text area stays a bit denser.
    float material = mix(uAlpha, 1.0, smoothstep(0.45, 0.0, vUv.y) * 0.5);
    // Hovered: almost opaque.
    material = mix(material, max(material, 0.97), uHover);
    alpha *= material * uOpacity;
    if (alpha < 0.01) discard;

    vec3 color = texture2D(uMap, vUv).rgb * mix(0.4, 1.0, uFocus);
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`;

type CardMesh = Mesh<PlaneGeometry, ShaderMaterial>;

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
  private readonly alpha = { value: 0.85 };
  private readonly meshes: CardMesh[] = [];
  private layout: CardLayout = {
    radius: 5,
    gap: 1.06,
    curve: 0.04,
    opacity: 0.85,
    tilt: 0.17,
    height: 0,
  };
  private hoveredIndex = -1;

  /**
   * @param textureWidth width of the card textures in pixels: match the front card's size on
   *   screen in device pixels, or the text gets upscaled and blurry.
   */
  constructor(projects: Project[], anisotropy: number, textureWidth: number) {
    this.group.add(this.ring);
    projects.forEach((project, index) => {
      const map = new CanvasTexture(drawCard(project, textureWidth / ART_WIDTH));
      map.colorSpace = SRGBColorSpace;
      map.anisotropy = anisotropy;
      const material = new ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        toneMapped: false,
        uniforms: {
          uMap: { value: map },
          uSize: { value: [CARD_WIDTH, CARD_HEIGHT] },
          uFocus: { value: 0 },
          uOpacity: { value: 1 },
          uHover: { value: 0 },
          uBend: this.bend,
          uCurve: this.curve,
          uAlpha: this.alpha,
        },
      });
      const mesh = new Mesh(this.geometry, material);
      mesh.userData.index = index;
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
    this.alpha.value = layout.opacity;
    this.ring.position.set(0, layout.height, 0);
    this.ring.rotation.z = layout.tilt;
  }

  setHovered(index: number): void {
    this.hoveredIndex = index;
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

    for (const [i, mesh] of this.meshes.entries()) {
      const offset = carousel.offsetOf(i);
      const angle = offset * spacing;
      mesh.visible = Math.abs(angle) < maxAngle;
      if (!mesh.visible) continue;

      mesh.position.set(Math.sin(angle) * radius, 0, -Math.cos(angle) * radius);
      mesh.rotation.y = -angle;

      const uniforms = mesh.material.uniforms;
      const focus = 1 - smoothstep(0, 0.9, Math.abs(offset));
      const hovered = i === this.hoveredIndex;
      const hover = hovered ? 0.25 : 0;
      uniforms.uFocus!.value += (Math.min(1, focus + hover) - uniforms.uFocus!.value) * k;
      uniforms.uHover!.value += ((hovered ? 1 : 0) - uniforms.uHover!.value) * k;
      uniforms.uOpacity!.value = 1 - smoothstep(maxAngle - spacing, maxAngle, Math.abs(angle));
      mesh.scale.setScalar(0.86 + 0.14 * focus + hover * 0.08);
    }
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
 * Placeholder card art, drawn on a canvas from the project data: an abstract "key art" in the
 * project's accent colour, then the streaming-style title block. Replaced by `media.cover`
 * once real covers exist.
 */
function drawCard(project: Project, scale: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(ART_WIDTH * scale);
  canvas.height = Math.round(ART_HEIGHT * scale);
  const ctx = canvas.getContext('2d')!;
  // Draw in logical units; the canvas resolution only changes the sharpness.
  ctx.scale(scale, scale);
  const w = ART_WIDTH;
  const h = ART_HEIGHT;
  const accent = project.scene.accent;
  const rand = seededRandom(project.id);

  // Key art: dark base, accent glow and a few soft shapes.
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

  // Legibility gradient behind the text.
  const shade = ctx.createLinearGradient(0, h * 0.25, 0, h);
  shade.addColorStop(0, 'rgba(5,6,10,0)');
  shade.addColorStop(1, 'rgba(5,6,10,0.95)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);

  // Kind · year pill.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '700 24px Inter, system-ui, sans-serif';
  const pill = `${project.kind.toUpperCase()} · ${project.year}`;
  const pillWidth = ctx.measureText(pill).width + 32;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.roundRect(48, 44, pillWidth, 44, 22);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(pill, 64, 75);

  // Title + one line (wrapped on two lines at most).
  ctx.font = '500 30px Inter, system-ui, sans-serif';
  const lines = wrapText(ctx, project.tagline, w - 96).slice(0, 2);
  const taglineTop = h - 48 - (lines.length - 1) * 40;
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 72px Inter, system-ui, sans-serif';
  ctx.fillText(project.name, 48, taglineTop - 56, w - 96);
  ctx.fillStyle = 'rgba(232,236,244,0.78)';
  ctx.font = '500 30px Inter, system-ui, sans-serif';
  lines.forEach((line, i) => ctx.fillText(line, 48, taglineTop + i * 40));
  return canvas;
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
