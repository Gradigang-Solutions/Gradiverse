import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  type BufferGeometry,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Quaternion,
  RingGeometry,
  Vector3,
} from 'three';
import type { Project } from '../data/schema.ts';

export type DecorKind = Project['scene']['decor'];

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

// Shared by every slice: built once, never disposed with a slice.
const unitBox = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const unitCone = new ConeGeometry(0.5, 1, 6).translate(0, 0.5, 0);
const unitCylinder = new CylinderGeometry(0.5, 0.5, 1, 8).translate(0, 0.5, 0);
const unitRock = new DodecahedronGeometry(0.5, 0);
const propMaterial = new MeshLambertMaterial({ flatShading: true });

/**
 * Placeholder decors made of low-poly primitives. Each project will eventually get its own
 * bespoke decor (GLB); until then `scene.decor` picks one of these.
 * Every builder returns a group in slice space: x/z around -Z, y up, ground at y = 0.
 */
export const decorBuilders: Record<DecorKind, (ctx: DecorContext) => Group> = {
  city(ctx) {
    const group = slice(ctx, '#2c2a35');
    const props = new Props(ctx, unitBox, Math.round(170 * ctx.density));
    props.scatter(24, 85, (p, r) => {
      // Taller towards the back, so the skyline reads against the sky.
      const tall = (r - 24) / 61;
      p.add(3 + ctx.rand() * 2, 2 + ctx.rand() * (3 + 12 * tall), 3 + ctx.rand() * 2, greyish(ctx));
    });
    group.add(props.build(), landmark(ctx, unitBox, 3, 24, 3, 55));
    return group;
  },

  port(ctx) {
    const group = slice(ctx, '#3a3328');
    group.add(sector(ctx, 40, SLICE_OUTER, '#2f6f8f', 0.05));
    const houses = new Props(ctx, unitBox, Math.round(70 * ctx.density));
    houses.scatter(20, 38, (p) =>
      p.add(3 + ctx.rand() * 2, 2 + ctx.rand() * 3, 3 + ctx.rand() * 2, warmish(ctx)),
    );
    const boats = new Props(ctx, unitCone, Math.round(30 * ctx.density));
    boats.scatter(46, 85, (p) => p.add(2, 3 + ctx.rand() * 3, 2, new Color('#f3ede0')));
    group.add(houses.build(), boats.build(), landmark(ctx, unitCylinder, 3, 22, 3, 36));
    return group;
  },

  forest(ctx) {
    const group = slice(ctx, '#23402c');
    const trees = new Props(ctx, unitCone, Math.round(320 * ctx.density));
    trees.scatter(18, 85, (p) => {
      const s = 2 + ctx.rand() * 3;
      p.add(
        s,
        s * (2 + ctx.rand()),
        s,
        new Color().setHSL(0.3 + ctx.rand() * 0.08, 0.45, 0.22 + ctx.rand() * 0.12),
      );
    });
    group.add(trees.build(), landmark(ctx, unitCone, 10, 30, 10, 50));
    return group;
  },

  peaks(ctx) {
    const group = slice(ctx, '#4a4452');
    const mountains = new Props(ctx, unitCone, Math.round(26 * ctx.density));
    mountains.scatter(45, 92, (p) => {
      const s = 14 + ctx.rand() * 18;
      p.add(
        s,
        s * (0.8 + ctx.rand() * 0.6),
        s,
        new Color().setHSL(0.7, 0.08, 0.35 + ctx.rand() * 0.15),
      );
    });
    const rocks = new Props(ctx, unitRock, Math.round(60 * ctx.density));
    rocks.scatter(18, 45, (p) => {
      const s = 1 + ctx.rand() * 3;
      p.add(s, s, s, new Color().setHSL(0.7, 0.05, 0.4 + ctx.rand() * 0.2));
    });
    group.add(mountains.build(), rocks.build(), landmark(ctx, unitCone, 6, 26, 6, 40));
    return group;
  },

  meadow(ctx) {
    const group = slice(ctx, '#3f6b2f');
    const grass = new Props(ctx, unitCone, Math.round(260 * ctx.density));
    grass.scatter(14, 70, (p) => {
      const s = 0.8 + ctx.rand() * 1.2;
      p.add(
        s,
        s * 1.6,
        s,
        new Color().setHSL(0.25 + ctx.rand() * 0.06, 0.55, 0.3 + ctx.rand() * 0.1),
      );
    });
    const rocks = new Props(ctx, unitRock, Math.round(30 * ctx.density));
    rocks.scatter(18, 80, (p) => {
      const s = 1.5 + ctx.rand() * 4;
      p.add(s, s * 0.7, s, new Color('#8b8f86'));
    });
    group.add(grass.build(), rocks.build(), landmark(ctx, unitCylinder, 12, 1.5, 12, 40));
    return group;
  },
};

/** Ground of the slice. Its material and geometry belong to the slice. */
function slice(ctx: DecorContext, color: string): Group {
  const group = new Group();
  group.add(sector(ctx, SLICE_INNER, SLICE_OUTER, color, 0.02));
  return group;
}

function sector(ctx: DecorContext, inner: number, outer: number, color: string, y: number): Mesh {
  const gap = 0.012;
  const half = ctx.halfAngle - gap;
  // RingGeometry lies in XY with angle 0 on +X; after rotating it flat, π/2 points to -Z.
  const geometry = new RingGeometry(inner, outer, 24, 1, Math.PI / 2 - half, half * 2);
  geometry.rotateX(-Math.PI / 2);
  const tint = new Color(color).lerp(ctx.accent, 0.12);
  const mesh = new Mesh(geometry, new MeshLambertMaterial({ color: tint }));
  mesh.position.y = y;
  return mesh;
}

/** The slice's signature object, glowing in the project's accent colour. */
function landmark(
  ctx: DecorContext,
  geometry: BufferGeometry,
  sx: number,
  sy: number,
  sz: number,
  distance: number,
): Mesh {
  const material = new MeshLambertMaterial({
    color: ctx.accent,
    emissive: ctx.accent,
    emissiveIntensity: 0.6,
    flatShading: true,
  });
  const mesh = new Mesh(geometry, material);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(0, 0, -distance);
  mesh.userData.shared = true;
  return mesh;
}

function greyish(ctx: DecorContext): Color {
  return new Color()
    .setHSL(0.65, 0.08, 0.3 + ctx.rand() * 0.25)
    .lerp(ctx.accent, ctx.rand() * 0.15);
}

function warmish(ctx: DecorContext): Color {
  return new Color().setHSL(0.07 + ctx.rand() * 0.05, 0.35, 0.45 + ctx.rand() * 0.2);
}

/** Collects random instances of one shared geometry, then bakes them into one InstancedMesh. */
class Props {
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
    const mesh = new InstancedMesh(this.geometry, propMaterial as Material, this.matrices.length);
    this.matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    this.colors.forEach((c, i) => mesh.setColorAt(i, c));
    mesh.computeBoundingSphere();
    mesh.userData.shared = true;
    return mesh;
  }
}

/** Frees what a slice owns (ground geometries, per-slice materials, instance buffers). */
export function disposeDecor(group: Group): void {
  group.traverse((object) => {
    if (object instanceof InstancedMesh) object.dispose();
    else if (object instanceof Mesh) {
      if (!object.userData.shared) object.geometry.dispose();
      (object.material as Material).dispose();
    }
  });
}
