import {
  BoxGeometry,
  type BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  type ColorRepresentation,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  RingGeometry,
  SRGBColorSpace,
  type Texture,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Project } from '../../data/schema.ts';

export type DecorKind = Project['scene']['decor'];

/** A point on the ground of a slice. */
export type Point = [x: number, z: number];

/** Inner and outer radius of a slice, in metres from the disc centre (the viewer). */
export const SLICE_INNER = 7;
export const SLICE_OUTER = 95;

export interface DecorContext {
  rand: () => number;
  accent: Color;
  /** Half the angular width of the slice. Angle 0 points straight ahead (-Z). */
  halfAngle: number;
  /** Prop count multiplier from the quality tier. */
  density: number;
}

export type DecorBuilder = (ctx: DecorContext) => Group;

// ---------------------------------------------------------------------------------------------
// Shared primitives: built once, never disposed with a slice. All of them stand on y = 0
// (except the ball and the rock, centred on the origin) and fit a 1 × 1 × 1 box.

export const unitBox = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
export const unitCone = new ConeGeometry(0.5, 1, 6).translate(0, 0.5, 0);
/** Smoother cone, for big silhouettes (mountains). */
export const unitConeSmooth = new ConeGeometry(0.5, 1, 14).translate(0, 0.5, 0);
/** Square-based pyramid (hip roof), 1 × 1 base. */
export const unitPyramid = new ConeGeometry(Math.SQRT1_2, 1, 4)
  .rotateY(Math.PI / 4)
  .translate(0, 0.5, 0);
/** Triangular prism (gable roof), ridge along Z, gable ends facing ±Z. */
export const unitGable = gableGeometry();
export const unitCylinder = new CylinderGeometry(0.5, 0.5, 1, 8).translate(0, 0.5, 0);
export const unitBall = new IcosahedronGeometry(0.5, 1);
export const unitRock = new DodecahedronGeometry(0.5, 0);

/** Lit, flat-shaded, coloured per instance. */
const propMaterial = new MeshLambertMaterial({ flatShading: true });
/** Unlit, coloured per instance: lanterns, windows, anything that should glow at dusk. */
const glowMaterial = new MeshBasicMaterial();

function gableGeometry(): BufferGeometry {
  const h = 0.5;
  // prettier-ignore
  const p = {
    a: [-h, 0, h], b: [h, 0, h], c: [0, 1, h],     // front gable end
    d: [-h, 0, -h], e: [h, 0, -h], f: [0, 1, -h],  // back gable end
  };
  // prettier-ignore
  const faces = [
    p.a, p.b, p.c,  p.e, p.d, p.f,                 // gable ends
    p.b, p.e, p.f,  p.b, p.f, p.c,                 // right slope
    p.d, p.a, p.c,  p.d, p.c, p.f,                 // left slope
    p.a, p.d, p.e,  p.a, p.e, p.b,                 // bottom
  ];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(faces.flat(), 3));
  geometry.computeVertexNormals();
  return geometry;
}

// ---------------------------------------------------------------------------------------------
// Slice-space helpers

/** Point at distance `r` and angle `a` (radians, 0 = straight ahead, positive = right). */
export function polar(r: number, a: number): [x: number, z: number] {
  return [Math.sin(a) * r, -Math.cos(a) * r];
}

/** Y rotation that makes an object at angle `a` face the viewer (its local +Z points at us). */
export function facing(a: number): number {
  return -a;
}

/** Ground of the slice. Its material and geometry belong to the slice. */
export function slice(ctx: DecorContext, color: string): Group {
  const group = new Group();
  group.add(sector(ctx, SLICE_INNER, SLICE_OUTER, color, 0.02));
  return group;
}

/** Full-width ring band of the slice, slightly tinted by the accent. */
export function sector(
  ctx: DecorContext,
  inner: number,
  outer: number,
  color: string,
  y: number,
): Mesh {
  const tint = new Color(color).lerp(ctx.accent, 0.12);
  return arc(inner, outer, -ctx.halfAngle, ctx.halfAngle, tint, y);
}

const SEAM_GAP = 0.012;

/**
 * Flat ring band between angles `from` and `to` (radians, 0 = ahead). Bands that touch the
 * slice edges keep a tiny gap so neighbouring slices read as separate. Owned by the slice.
 */
export function arc(
  inner: number,
  outer: number,
  from: number,
  to: number,
  color: ColorRepresentation,
  y: number,
  map?: Texture,
): Mesh {
  const a0 = from + SEAM_GAP;
  const a1 = to - SEAM_GAP;
  // RingGeometry lies in XY with angle 0 on +X; after rotating it flat, π/2 points to -Z and
  // angles grow to the left, hence the mirrored start.
  const geometry = new RingGeometry(inner, outer, 24, 1, Math.PI / 2 - a1, a1 - a0);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new Mesh(geometry, new MeshLambertMaterial({ color, map: map ?? null }));
  mesh.position.y = y;
  return mesh;
}

/** Vertical curved wall at radius `r`, from y = 0 to `height` (quays, shores). */
export function arcWall(
  r: number,
  from: number,
  to: number,
  height: number,
  color: ColorRepresentation,
): Mesh {
  const a0 = from + SEAM_GAP;
  const a1 = to - SEAM_GAP;
  // CylinderGeometry: x = sin(θ)·r, z = cos(θ)·r, so θ = π points to -Z.
  const geometry = new CylinderGeometry(r, r, height, 24, 1, true, Math.PI + a0, a1 - a0);
  geometry.translate(0, height / 2, 0);
  return new Mesh(geometry, new MeshLambertMaterial({ color, side: DoubleSide }));
}

/** The slice's signature object, glowing in the project's accent colour. */
export function landmark(
  ctx: DecorContext,
  geometry: BufferGeometry,
  sx: number,
  sy: number,
  sz: number,
  distance: number,
): Mesh {
  const mesh = new Mesh(geometry, accentMaterial(ctx));
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(0, 0, -distance);
  mesh.userData.shared = true;
  return mesh;
}

/** Emissive material in the accent colour, owned by the slice. */
export function accentMaterial(ctx: DecorContext, emissiveIntensity = 0.6): MeshLambertMaterial {
  return new MeshLambertMaterial({
    color: ctx.accent,
    emissive: ctx.accent,
    emissiveIntensity,
    flatShading: true,
  });
}

/**
 * A local frame on the ground (position + heading): converts local (x, z) to world, so a group
 * of objects can be laid out relative to each other.
 */
export function frame(x0: number, z0: number, rot: number) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const local = (x: number, z: number): [x: number, z: number] => [
    x0 + x * c + z * s,
    z0 - x * s + z * c,
  ];
  return {
    rot,
    local,
    xyz: (x: number, z: number, y: number): [number, number, number] => {
      const [wx, wz] = local(x, z);
      return [wx, y, wz];
    },
  };
}

/** A box of square section `thickness` stretched from point `a` to point `b` (frame space). */
export function limb(
  kit: Kit,
  a: [number, number, number],
  b: [number, number, number],
  thickness: number,
  color: string,
): void {
  const direction = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const length = direction.length();
  const rotation = new Euler().setFromQuaternion(
    new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()),
  );
  kit.part('box', a[0], a[1], a[2], thickness, length, thickness, color, rotation);
}

// ---------------------------------------------------------------------------------------------
// Ground shapes: paths, clearings, ponds

/** Smoothed path through a few control points, as dense points. */
export function pathLine(points: Point[]): Point[] {
  const curve = new CatmullRomCurve3(
    points.map(([x, z]) => new Vector3(x, 0, z)),
    false,
    'centripetal',
  );
  return curve.getSpacedPoints(40).map((p): Point => [p.x, p.z]);
}

/** Flat band of width `width` along a polyline. Owned by the slice. */
export function ribbon(points: Point[], width: number, y: number, color: string): Mesh {
  const positions: number[] = [];
  const side = (i: number): Point => {
    const [ax, az] = points[Math.max(0, i - 1)]!;
    const [bx, bz] = points[Math.min(points.length - 1, i + 1)]!;
    const length = Math.hypot(bx - ax, bz - az) || 1;
    return [((az - bz) / length) * (width / 2), ((bx - ax) / length) * (width / 2)];
  };
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i]!;
    const [bx, bz] = points[i + 1]!;
    const [sax, saz] = side(i);
    const [sbx, sbz] = side(i + 1);
    // prettier-ignore
    positions.push(
      ax - sax, y, az - saz,  bx - sbx, y, bz - sbz,  bx + sbx, y, bz + sbz,
      ax - sax, y, az - saz,  bx + sbx, y, bz + sbz,  ax + sax, y, az + saz,
    );
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return new Mesh(geometry, new MeshLambertMaterial({ color, side: DoubleSide }));
}

/** Flat disc on the ground (clearings, ponds). Owned by the slice. */
export function disc(x: number, z: number, radius: number, y: number, color: string): Mesh {
  const geometry = new CircleGeometry(radius, 28).rotateX(-Math.PI / 2);
  const mesh = new Mesh(geometry, new MeshLambertMaterial({ color }));
  mesh.position.set(x, y, z);
  return mesh;
}

export function distanceToLine(line: Point[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!;
    const [bx, bz] = line[i]!;
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const ex = x - ax - t * dx;
    const ez = z - az - t * dz;
    best = Math.min(best, ex * ex + ez * ez);
  }
  return Math.sqrt(best);
}

// ---------------------------------------------------------------------------------------------
// Textures (shared, built lazily once)

let washi: CanvasTexture | null = null;
const washiByRepeat = new Map<number, CanvasTexture>();

/**
 * Japanese-paper grain: soft fibres on white, meant to multiply a material colour.
 * `repeat` tiles it over the UVs: 8 suits a ring band (UVs span the whole ring), ~1/16 suits
 * shapes whose UVs are in metres (ShapeGeometry, ExtrudeGeometry). One texture per repeat,
 * all sharing the same image.
 */
export function washiTexture(repeat = 8): CanvasTexture {
  const cached = washiByRepeat.get(repeat);
  if (cached) return cached;
  if (washi) {
    const copy = washi.clone();
    copy.repeat.set(repeat, repeat);
    washiByRepeat.set(repeat, copy);
    return copy;
  }
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, size, size);
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  // Mottled pulp…
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(120, 110, 95, ${0.02 + rand() * 0.04})`;
    g.beginPath();
    g.arc(rand() * size, rand() * size, 4 + rand() * 18, 0, Math.PI * 2);
    g.fill();
  }
  // …and long thin fibres.
  g.lineCap = 'round';
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const angle = rand() * Math.PI * 2;
    const length = 6 + rand() * 26;
    g.strokeStyle = `rgba(90, 80, 70, ${0.05 + rand() * 0.1})`;
    g.lineWidth = 0.5 + rand() * 0.8;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(
      x + Math.cos(angle + 0.6) * length * 0.5,
      y + Math.sin(angle + 0.6) * length * 0.5,
      x + Math.cos(angle) * length,
      y + Math.sin(angle) * length,
    );
    g.stroke();
  }
  washi = new CanvasTexture(canvas);
  washi.colorSpace = SRGBColorSpace;
  washi.wrapS = washi.wrapT = RepeatWrapping;
  washi.anisotropy = 4;
  return washiTexture(repeat);
}

// ---------------------------------------------------------------------------------------------
// Instanced props

/** Collects random instances of one shared geometry, then bakes them into one InstancedMesh. */
export class Props {
  private readonly matrices: Matrix4[] = [];
  private readonly colors: Color[] = [];
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly up = new Vector3(0, 1, 0);
  private readonly scale = new Vector3();
  private current = { r: 0, angle: 0 };

  constructor(
    private readonly ctx: DecorContext,
    private readonly geometry: BufferGeometry,
    private readonly count: number,
  ) {}

  /** Calls `place` `count` times at random spots of the [inner, outer] band of the slice. */
  scatter(inner: number, outer: number, place: (props: this, r: number) => void): void {
    for (let i = 0; i < this.count; i++) {
      // sqrt → uniform over the area, not clustered near the centre.
      const r = Math.sqrt(inner ** 2 + this.ctx.rand() * (outer ** 2 - inner ** 2));
      const angle = (this.ctx.rand() * 2 - 1) * (this.ctx.halfAngle - 1.5 / r);
      this.current = { r, angle };
      place(this, r);
    }
  }

  add(sx: number, sy: number, sz: number, color: Color): void {
    const { r, angle } = this.current;
    this.position.set(Math.sin(angle) * r, 0, -Math.cos(angle) * r);
    this.rotation.setFromAxisAngle(this.up, this.ctx.rand() * Math.PI);
    this.scale.set(sx, sy, sz);
    this.matrices.push(this.matrix.compose(this.position, this.rotation, this.scale).clone());
    this.colors.push(color);
  }

  build(): InstancedMesh {
    return bake(this.geometry, propMaterial, this.matrices, this.colors);
  }
}

function bake(
  geometry: BufferGeometry,
  material: Material,
  matrices: Matrix4[],
  colors: Color[],
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
  colors.forEach((c, i) => mesh.setColorAt(i, c));
  mesh.computeBoundingSphere();
  mesh.userData.shared = true;
  return mesh;
}

export type Primitive = keyof typeof primitives;

const primitives = {
  box: unitBox,
  cone: unitCone,
  coneSmooth: unitConeSmooth,
  pyramid: unitPyramid,
  gable: unitGable,
  cylinder: unitCylinder,
  ball: unitBall,
  rock: unitRock,
  /** Unlit ball: lanterns. */
  glow: unitBall,
  /** Unlit box: neon strips, lit windows, screens. */
  glowBox: unitBox,
  /** Unlit cylinder: neon rings, light beams, wheel hubs. */
  glowCylinder: unitCylinder,
  /** Unlit cone: flames. */
  glowCone: unitCone,
};

/** Unlit primitives (`glow*`) ignore the scene lights: they read as light sources at dusk. */
function isGlow(primitive: Primitive): boolean {
  return primitive.startsWith('glow');
}

export interface PartRotation {
  x?: number;
  y?: number;
  z?: number;
}

/**
 * Builds composite props (a house, a boat, a fisherman…) out of the shared primitives, with
 * one InstancedMesh per primitive for the whole slice: a decor of hundreds of objects stays at
 * a handful of draw calls.
 *
 * `at()` places a local frame (an object), `part()` adds a primitive inside that frame.
 */
export class Kit {
  private readonly buckets = new Map<Primitive, { matrices: Matrix4[]; colors: Color[] }>();
  private readonly frame = new Matrix4();
  private readonly local = new Matrix4();
  private readonly position = new Vector3();
  private readonly quaternion = new Quaternion();
  private readonly euler = new Euler();
  private readonly scale = new Vector3();
  private readonly colorCache = new Map<ColorRepresentation, Color>();
  /** The baked meshes, by primitive, once `build()` ran (rigs read them). */
  readonly meshes = new Map<Primitive, InstancedMesh>();

  /** Sets the current object frame: position on the ground and heading (Y rotation). */
  at(x: number, y: number, z: number, rotY = 0): this {
    this.position.set(x, y, z);
    this.quaternion.setFromAxisAngle(UP, rotY);
    this.frame.compose(this.position, this.quaternion, ONE);
    return this;
  }

  /** Current frame, e.g. to place a banner or a custom mesh in the same object. */
  get matrix(): Matrix4 {
    return this.frame;
  }

  /** Adds a primitive scaled to `sx × sy × sz`, at a local position of the current frame. */
  part(
    primitive: Primitive,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    color: ColorRepresentation | Color,
    rotation?: PartRotation,
  ): this {
    this.position.set(x, y, z);
    this.euler.set(rotation?.x ?? 0, rotation?.y ?? 0, rotation?.z ?? 0);
    this.quaternion.setFromEuler(this.euler);
    this.scale.set(sx, sy, sz);
    this.local.compose(this.position, this.quaternion, this.scale);
    let bucket = this.buckets.get(primitive);
    if (!bucket) this.buckets.set(primitive, (bucket = { matrices: [], colors: [] }));
    bucket.matrices.push(this.local.clone().premultiply(this.frame));
    bucket.colors.push(this.color(color));
    return this;
  }

  /**
   * A rig pivoting at a local position of the current frame. Fill it with `into()`; it can
   * move its parts once the kit is built.
   */
  rig(x = 0, y = 0, z = 0): Rig {
    return new Rig(this.frame.clone().multiply(new Matrix4().makeTranslation(x, y, z)), this);
  }

  /** Every part `build` adds goes into `rig` as well (rigs must not overlap). */
  into<T>(rig: Rig, build: () => T): T {
    const before = new Map([...this.buckets].map(([p, b]) => [p, b.matrices.length]));
    const result = build();
    for (const [primitive, bucket] of this.buckets) {
      const start = before.get(primitive) ?? 0;
      if (bucket.matrices.length > start) {
        rig.ranges.push({ primitive, start, count: bucket.matrices.length - start });
      }
    }
    return result;
  }

  build(): InstancedMesh[] {
    return [...this.buckets].map(([primitive, { matrices, colors }]) => {
      const mesh = bake(
        primitives[primitive],
        isGlow(primitive) ? glowMaterial : propMaterial,
        matrices,
        colors,
      );
      this.meshes.set(primitive, mesh);
      return mesh;
    });
  }

  private color(value: ColorRepresentation | Color): Color {
    if (value instanceof Color) return value;
    let color = this.colorCache.get(value);
    if (!color) this.colorCache.set(value, (color = new Color(value)));
    return color;
  }
}

/** A point in a local frame. */
export type V3 = [number, number, number];

/** `Kit.part()` with a string colour, as returned by `scaled()`. */
export type Part = (
  primitive: Primitive,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  color: string,
  rotation?: PartRotation,
) => void;

/** `part()` and `limb()` in the current frame, with every size and offset multiplied by `s`. */
export function scaled(kit: Kit) {
  return (s: number) => {
    const part: Part = (primitive, x, y, z, sx, sy, sz, color, rotation) => {
      kit.part(primitive, x * s, y * s, z * s, sx * s, sy * s, sz * s, color, rotation);
    };
    const bone = (a: V3, b: V3, thickness: number, color: string) =>
      limb(
        kit,
        [a[0] * s, a[1] * s, a[2] * s],
        [b[0] * s, b[1] * s, b[2] * s],
        thickness * s,
        color,
      );
    /** A rounded limb: a ball stretched from `a` to `b`. */
    const seg = (a: V3, b: V3, thickness: number, color: string) => {
      const dir = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const length = dir.length();
      const rotation = new Euler().setFromQuaternion(
        new Quaternion().setFromUnitVectors(UP, dir.normalize()),
      );
      part(
        'ball',
        (a[0] + b[0]) / 2,
        (a[1] + b[1]) / 2,
        (a[2] + b[2]) / 2,
        thickness,
        length + thickness,
        thickness,
        color,
        rotation,
      );
    };
    return { part, bone, seg, kit };
  };
}

export type Scaled = ReturnType<typeof scaled>;

const UP = new Vector3(0, 1, 0);
const ONE = new Vector3(1, 1, 1);

/** A rectangle of a texture atlas, in UV space (0..1, v up). */
export interface AtlasCell {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/**
 * Textured quads (flags, sails, signs) sharing one atlas, merged into a single mesh: one draw
 * call for all of them. Geometry and material belong to the slice; the atlas is shared.
 */
export class Quads {
  private readonly geometries: BufferGeometry[] = [];
  private readonly local = new Matrix4();
  private readonly position = new Vector3();
  private readonly quaternion = new Quaternion();
  private readonly euler = new Euler();
  /** The merged mesh, once `build()` ran (rigs read it). */
  mesh: Mesh | null = null;

  constructor(private readonly atlas: Texture) {}

  /** Number of quads added so far: the index the next `add()` gets. */
  get size(): number {
    return this.geometries.length;
  }

  /** Adds a `w × h` quad centred at a local position of `frame`, facing its +Z. */
  add(
    frame: Matrix4,
    cell: AtlasCell,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotation?: PartRotation,
  ): this {
    const geometry = new PlaneGeometry(w, h);
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(
        i,
        cell.u0 + uv.getX(i) * (cell.u1 - cell.u0),
        cell.v0 + uv.getY(i) * (cell.v1 - cell.v0),
      );
    }
    this.position.set(x, y, z);
    this.euler.set(rotation?.x ?? 0, rotation?.y ?? 0, rotation?.z ?? 0);
    this.quaternion.setFromEuler(this.euler);
    this.local.compose(this.position, this.quaternion, ONE).premultiply(frame);
    this.geometries.push(geometry.applyMatrix4(this.local));
    return this;
  }

  /** `unlit`: the quads ignore the lights, for neon signs and screens. */
  build(unlit = false): Mesh | null {
    if (this.geometries.length === 0) return null;
    const merged = mergeGeometries(this.geometries);
    for (const g of this.geometries) g.dispose();
    const material = unlit
      ? new MeshBasicMaterial({ map: this.atlas, side: DoubleSide })
      : new MeshLambertMaterial({ map: this.atlas, side: DoubleSide });
    this.mesh = new Mesh(merged, material);
    return this.mesh;
  }
}

/** Merges transformed copies of shared primitives into one geometry owned by the slice. */
export function mergeParts(parts: { primitive: Primitive; matrix: Matrix4 }[]): BufferGeometry {
  const geometries = parts.map(({ primitive, matrix }) => {
    const source = primitives[primitive];
    // Shared primitives may be indexed or not: normalise so they can be merged together.
    const copy = source.index ? source.toNonIndexed() : source.clone();
    copy.deleteAttribute('uv');
    return copy.applyMatrix4(matrix);
  });
  const merged = mergeGeometries(geometries);
  for (const g of geometries) g.dispose();
  return merged;
}

/** Frees what a slice owns (ground geometries, per-slice materials, instance buffers). */
export function disposeDecor(group: Group): void {
  group.traverse((object) => {
    if (object instanceof InstancedMesh) {
      object.dispose();
      if (object.userData.ownMaterial) (object.material as Material).dispose();
    } else if (object instanceof Mesh) {
      if (!object.userData.shared) object.geometry.dispose();
      // Extruded shapes may carry one material per group (caps, walls).
      const materials = object.material as Material | Material[];
      for (const material of Array.isArray(materials) ? materials : [materials]) material.dispose();
    }
  });
}

// ---------------------------------------------------------------------------------------------
// Animation
//
// Decors are baked into a few InstancedMeshes, so a moving part is not an Object3D of its own:
// a `Rig` remembers which instances (and which textured quads) it owns and rewrites them in
// place, around a pivot. No extra draw call, and only the rewritten ranges are uploaded.

/** Per-frame animation of a slice: `time` in seconds (stops while paused), `dt` the frame time. */
export type DecorTick = (time: number, dt: number) => void;

/** Registers the slice's animation. World only calls it while the slice is visible. */
export function animate(group: Group, tick: DecorTick): void {
  group.userData.tick = tick;
}

const RIG_LOCAL = new Matrix4();
const RIG_MATRIX = new Matrix4();
const RIG_TMP = new Matrix4();
const RIG_QUATERNION = new Quaternion();
const RIG_VERTEX = new Vector3();

interface RigRange {
  primitive: Primitive;
  start: number;
  count: number;
}

/**
 * A moving part of a decor. Set `position`, `rotation` and `scale` (relative to the pivot, as
 * on an Object3D), then call `update()`.
 */
export class Rig {
  readonly position = new Vector3();
  readonly rotation = new Euler();
  readonly scale = new Vector3(1, 1, 1);
  /** @internal Instance ranges, filled by `Kit.into()`. */
  readonly ranges: RigRange[] = [];
  private readonly inverse: Matrix4;
  private readonly quads: { quads: Quads; index: number }[] = [];
  private instances:
    | {
        mesh: InstancedMesh;
        start: number;
        count: number;
        base: Float32Array;
        colors: Float32Array | null;
      }[]
    | null = null;
  private vertices: { attribute: BufferAttribute; start: number; base: Float32Array }[] = [];

  /** `pivot`: the rig's frame in slice space. */
  constructor(
    private readonly pivot: Matrix4,
    private readonly kit?: Kit,
  ) {
    this.inverse = pivot.clone().invert();
  }

  /** A rig with no instances, pivoting at a point of the slice (for quads). */
  static at(x: number, y: number, z: number, rotY = 0): Rig {
    const pivot = new Matrix4().compose(
      new Vector3(x, y, z),
      new Quaternion().setFromAxisAngle(UP, rotY),
      ONE,
    );
    return new Rig(pivot);
  }

  /** Moves quad `index` of `quads` (its index is `quads.size` before adding it) with the rig. */
  attach(quads: Quads, index: number): this {
    this.quads.push({ quads, index });
    return this;
  }

  /** Applies the current transform to the instances and quads of the rig. */
  update(): void {
    this.resolve();
    RIG_QUATERNION.setFromEuler(this.rotation);
    RIG_LOCAL.compose(this.position, RIG_QUATERNION, this.scale);
    RIG_MATRIX.multiplyMatrices(this.pivot, RIG_LOCAL).multiply(this.inverse);
    for (const { mesh, start, count, base } of this.instances!) {
      const target = mesh.instanceMatrix;
      const array = target.array as Float32Array;
      for (let i = 0; i < count; i++) {
        RIG_TMP.fromArray(base, i * 16)
          .premultiply(RIG_MATRIX)
          .toArray(array, (start + i) * 16);
      }
      target.addUpdateRange(start * 16, count * 16);
      target.needsUpdate = true;
    }
    for (const { attribute, start, base } of this.vertices) {
      const array = attribute.array as Float32Array;
      for (let v = 0; v < 4; v++) {
        RIG_VERTEX.fromArray(base, v * 3)
          .applyMatrix4(RIG_MATRIX)
          .toArray(array, (start + v) * 3);
      }
      attribute.addUpdateRange(start * 3, 12);
      attribute.needsUpdate = true;
    }
  }

  /** Multiplies the colour of the rig's instances by `factor` (glowing parts: brighter). */
  setBrightness(factor: number): void {
    this.resolve();
    for (const { mesh, start, count, colors } of this.instances!) {
      const target = mesh.instanceColor;
      if (!target || !colors) continue;
      const array = target.array as Float32Array;
      for (let i = 0; i < count * 3; i++) array[start * 3 + i] = colors[i]! * factor;
      target.addUpdateRange(start * 3, count * 3);
      target.needsUpdate = true;
    }
  }

  private resolve(): void {
    if (this.instances) return;
    this.instances = this.ranges.flatMap(({ primitive, start, count }) => {
      const mesh = this.kit?.meshes.get(primitive);
      if (!mesh) return [];
      const matrices = mesh.instanceMatrix.array as Float32Array;
      const colors = mesh.instanceColor?.array as Float32Array | undefined;
      return [
        {
          mesh,
          start,
          count,
          base: matrices.slice(start * 16, (start + count) * 16),
          colors: colors ? colors.slice(start * 3, (start + count) * 3) : null,
        },
      ];
    });
    this.vertices = this.quads.flatMap(({ quads, index }) => {
      const attribute = quads.mesh?.geometry.getAttribute('position') as
        BufferAttribute | undefined;
      if (!attribute) return [];
      // Each quad is a 1 × 1 segment plane: 4 vertices, merged in the order they were added.
      const start = index * 4;
      const base = (attribute.array as Float32Array).slice(start * 3, (start + 4) * 3);
      return [{ attribute, start, base }];
    });
  }
}

/**
 * A pool of small moving things (music notes, smoke puffs) on one shared geometry: one
 * InstancedMesh, `set()` each instance every frame, then `commit()`.
 */
export class Swarm {
  readonly mesh: InstancedMesh;
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly quaternion = new Quaternion();
  private readonly euler = new Euler();
  private readonly scale = new Vector3();

  constructor(geometry: BufferGeometry, count: number, glow: boolean) {
    this.mesh = new InstancedMesh(geometry, glow ? glowMaterial : propMaterial, count);
    this.mesh.userData.shared = true;
    // Instances wander off their start: the slice is culled as a whole anyway.
    this.mesh.frustumCulled = false;
    for (let i = 0; i < count; i++) this.hide(i);
  }

  set(i: number, x: number, y: number, z: number, s: number, rotY = 0, rotZ = 0): void {
    this.position.set(x, y, z);
    this.quaternion.setFromEuler(this.euler.set(0, rotY, rotZ, 'YXZ'));
    this.scale.setScalar(Math.max(s, 1e-4));
    this.mesh.setMatrixAt(i, this.matrix.compose(this.position, this.quaternion, this.scale));
  }

  color(i: number, color: Color): void {
    this.mesh.setColorAt(i, color);
  }

  hide(i: number): void {
    this.mesh.setMatrixAt(i, this.matrix.makeScale(0, 0, 0));
  }

  commit(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/** Smooth 0 → 1 → 0 bump over `t` in [0, 1] (0 outside). */
export function bump(t: number): number {
  return t <= 0 || t >= 1 ? 0 : Math.sin(Math.PI * t) ** 2;
}

/** Ease-out with a small overshoot, for things popping into place. */
export function easeOutBack(t: number): number {
  const c = 1.7;
  const u = Math.min(1, Math.max(0, t)) - 1;
  return 1 + (c + 1) * u ** 3 + c * u ** 2;
}

/**
 * Show / hide cycle for things popping in and out (pins, chat bubbles): the scale over time,
 * with `shown` and `hidden` durations and a `phase` offset (seconds).
 */
export function popCycle(time: number, shown: number, hidden: number, phase: number): number {
  const pop = 0.35;
  const t = (time + phase) % (shown + hidden);
  if (t < pop) return easeOutBack(t / pop);
  if (t < shown - pop) return 1;
  if (t < shown) return 1 - ((t - shown + pop) / pop) ** 2;
  return 0;
}
