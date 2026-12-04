import {
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Quaternion,
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from 'three';
import {
  accentMaterial,
  animate,
  arc,
  type AtlasCell,
  type DecorContext,
  distanceToLine,
  Kit,
  mergeParts,
  type Point,
  Quads,
  Rig,
  scaled,
  type Scaled,
  SLICE_INNER,
  SLICE_OUTER,
  washiTexture,
} from './kit.ts';

/**
 * GradiRunning — an athletics track reshaped to fill the slice.
 *
 * A flat oval would leave most of the slice empty, so the track is a lasso: in the foreground,
 * right under the front card, the finish straight runs towards the viewer (finish line, a
 * truss gantry carrying the app's wordmark, a race clock, crowd barriers, cheering spectators
 * and the logo on feather banners); behind it the lanes open into a loop that follows the
 * slice's shape, around a mown infield left free for later decorations. At the back of the
 * loop stands the landmark, an inflatable start arch in the accent colour, flanked by two
 * flags with the logo, and low-poly mountains close the view.
 *
 * Runners go round: they pop out under the start arch, run the loop, turn into the finish
 * straight and run towards the viewer across the line.
 */

const C = {
  grass: '#7cbf52',
  infield: '#86c95a',
  infieldStripe: '#79bb50',
  track: '#3f74c9',
  line: '#f4f4ee',
  // Mountains
  foot: '#6aa35a',
  rock: '#8b95a3',
  snow: '#f1f4f7',
  pine: '#2f7a4a',
  pineDark: '#24603c',
  trunk: '#7a5236',
  // Event gear
  truss: '#3a3f48',
  trussLight: '#5a616d',
  barrier: '#c9ced6',
  barrierFoot: '#7f8691',
  pole: '#d8dbe0',
  ballast: '#2a2d34',
  clock: '#1d2026',
  // People
  black: '#24242a',
  white: '#f4f4f0',
} as const;

const SKINS = ['#f1c49a', '#d9a274', '#a8714a', '#6e4a32', '#f5d3b5'] as const;
const HAIRS = ['#2a1f1a', '#6b4a32', '#c9953f', '#1a1a1e', '#8a3a24'] as const;
const SHIRTS = ['#ff6b5a', '#ffcf33', '#4fd1c5', '#a970ff', '#ff8fc0', '#f4f4f0'] as const;
const SHORTS = ['#24242a', '#2f3f6a', '#3a3f48', '#f4f4f0'] as const;
const SHOES = ['#ffcf33', '#ff6b5a', '#f4f4f0', '#4fd1c5'] as const;

/** Six lanes, a little wider than real ones: the runners are stylised 1.3× life size. */
const LANES = 6;
const LANE = 1.3;
const HALF_W = (LANES * LANE) / 2;
/** The finish straight runs on the axis from under the viewer to the loop. */
const STEM_FROM = 6;
const LOOP_NEAR = 36;
/** The finish line, just under the front card. */
const FINISH_R = 21;
/** The back of the loop, where the start arch stands. */
const LOOP_BACK = 73;
/** The loop's centre line, from the back of the loop round the right side (x > 0) first. */
const LOOP_RIGHT: Point[] = [
  [0, -LOOP_BACK],
  [10, -72.5],
  [19.5, -69],
  [24.5, -61],
  [22.5, -52],
  [18, -44],
  [11, -38.5],
];
/** The mountains: their foot, the mean radius of their crest, their end and highest peak. */
const HILL_START = 79;
const HILL_CREST = 87;
const HILL_END = SLICE_OUTER - 1.5;
const HILL_PEAK = 22;
/** People are stylised ~1.3× life size. */
const S = 1.3;
/** Runners' speed, in m/s. */
const PACE = 5.5;

export function runningTrack(ctx: DecorContext): Group {
  const { rand, density } = ctx;
  const half = ctx.halfAngle;
  const between = (min: number, max: number) => min + rand() * (max - min);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;
  const count = (n: number) => Math.max(1, Math.round(n * density));

  const group = new Group();
  const kit = new Kit();
  const quads = new Quads(trackAtlas());
  const lit = new Quads(clockTexture());

  // ---- Ground: grass, the infield, the track and its lines ----------------------------------

  const loop = closedLine([
    ...LOOP_RIGHT,
    [0, -LOOP_NEAR],
    ...LOOP_RIGHT.slice(1)
      .reverse()
      .map(([x, z]): Point => [-x, z]),
  ]);
  const stem: Point[] = [
    [0, -STEM_FROM],
    [0, -LOOP_NEAR],
  ];

  group.add(arc(SLICE_INNER, SLICE_OUTER, -half, half, C.grass, 0.02, washiTexture()));
  group.add(infield(loop));

  const surface = new Strips();
  surface.add(loop, true, -HALF_W, HALF_W, 0.05);
  surface.add(stem, false, -HALF_W, HALF_W, 0.048);
  group.add(surface.mesh(C.track));

  // Lane lines. The loop's outer line opens where the finish straight joins it, and the
  // straight's lines stop at that opening.
  const lines = new Strips();
  const loopNormals = normals(loop, true);
  const bottom = loop.findIndex(([x, z]) => Math.abs(x) < 0.5 && z > -LOOP_NEAR - 1);
  const outer = loopNormals.nz[bottom]! > 0 ? HALF_W : -HALF_W;
  const opening = (x: number, z: number) => Math.abs(x) < HALF_W - 0.05 && z > -LOOP_NEAR;
  const joint = -LOOP_NEAR + HALF_W - 0.2;
  for (let k = 0; k <= LANES; k++) {
    const d = -HALF_W + k * LANE;
    lines.add(loop, true, d - 0.05, d + 0.05, 0.07, d === outer ? opening : undefined);
    lines.add(
      [
        [0, -STEM_FROM],
        [0, joint],
      ],
      false,
      d - 0.05,
      d + 0.05,
      0.07,
    );
  }
  // The finish line.
  lines.add(
    [
      [-HALF_W, -FINISH_R],
      [HALF_W, -FINISH_R],
    ],
    false,
    -0.25,
    0.25,
    0.07,
  );
  group.add(lines.mesh(C.line));

  // A checkered band just past the line, and the lane numbers before it, read from the stands.
  const flat = { x: -Math.PI / 2 };
  kit.at(0, 0, 0);
  quads.add(kit.matrix, CHECKER, 0, 0.075, -FINISH_R - 0.75, LANES * LANE - 0.2, 0.9, flat);
  for (let lane = 0; lane < LANES; lane++) {
    const x = -HALF_W + (lane + 0.5) * LANE;
    quads.add(kit.matrix, NUMBERS[lane]!, x, 0.075, -FINISH_R + 2.2, 0.9, 0.9, flat);
  }

  const taken: { x: number; z: number; r: number }[] = [];
  const isFree = (x: number, z: number, r: number) =>
    taken.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.r + r) ** 2);
  const take = (x: number, z: number, r: number) => taken.push({ x, z, r });

  // ---- Landmark: the inflatable start arch, at the back of the loop -------------------------

  group.add(startArch(ctx, LOOP_BACK));
  kit.at(0, 0, -LOOP_BACK);
  for (const side of [-1, 1]) {
    kit.part('box', side * (HALF_W + 1.6), 0, 0, 1.6, 0.6, 1.6, C.ballast);
  }
  quads.add(kit.matrix, START, 0, 7.55, 0.95, 5.4, 1.35);
  take(0, -LOOP_BACK, 9);

  // Two flags with the logo, on tall poles on either side of the arch, behind the track.
  const flags: Rig[] = [];
  for (const side of [-1, 1]) {
    const [x, z] = [side * 12.5, -LOOP_BACK - 7.5];
    const y = hillHeight(half, Math.atan2(x, -z), Math.hypot(x, z));
    kit.at(x, y, z, Math.atan2(-x, -z));
    kit.part('cylinder', 0, -0.4, 0, 0.22, 13.4, 0.22, C.pole);
    kit.part('ball', 0, 13, 0, 0.42, 0.42, 0.42, C.pole);
    // The flag flies away from the arch.
    const rig = Rig.at(x, y + 11.1, z, Math.atan2(-x, -z));
    rig.attach(quads, quads.size);
    quads.add(kit.matrix, FLAG, side * 2.35, 11.1, 0, 4.5, 3);
    flags.push(rig);
    take(x, z, 2);
  }

  // ---- The finish: gantry, clock, barriers, banners and the crowd ---------------------------

  kit.at(0, 0, -FINISH_R);
  finishGantry(kit);
  quads.add(kit.matrix, WORDMARK, 0, 3.85, 0.22, 5.6, 1.55);
  // The race clock, on a stand by the line, facing the runners (and us).
  kit.at(-HALF_W - 1.9, 0, -FINISH_R - 1.4, 0.25);
  kit
    .part('box', 0, 0, 0, 0.9, 0.12, 0.9, C.clock)
    .part('box', 0, 0, 0, 0.22, 2.3, 0.22, C.trussLight)
    .part('box', 0, 2.2, 0, 2.3, 0.85, 0.35, C.clock);
  lit.add(kit.matrix, CLOCK, 0, 2.625, 0.18, 2.1, 0.62);

  // Crowd barriers along the straight, open at the gantry.
  for (const side of [-1, 1]) {
    for (let z = -12.5; z > -33; z -= 2.3) {
      if (Math.abs(z + FINISH_R) < 1.2) continue;
      kit.at(side * (HALF_W + 1.0), 0, z - 1.1, 0);
      barrier(kit);
    }
  }

  // Feather banners with the logo, outside the barriers.
  const banners: Rig[] = [];
  for (const [x, z, turn] of [
    [-7.7, -FINISH_R + 3.2, 0.5],
    [-7.2, -FINISH_R - 4.2, 0.4],
    [7.4, -FINISH_R + 2.6, -0.5],
    [7.2, -FINISH_R - 4.2, -0.4],
  ] as const) {
    kit.at(x, 0, z, turn);
    kit
      .part('cylinder', 0, 0, 0, 0.12, 4.2, 0.12, C.pole)
      .part('box', 0.55, 4.1, 0, 1.2, 0.06, 0.06, C.pole)
      .part('box', 0, 0, 0, 0.7, 0.14, 0.7, C.ballast);
    const rig = Rig.at(x, 0, z, turn);
    rig.attach(quads, quads.size);
    quads.add(kit.matrix, BANNER, 0.6, 2.55, 0.05, 1.1, 3.0);
    banners.push(rig);
    take(x, z, 1.2);
  }

  // Spectators behind the barriers, cheering the runners in.
  const cheerers: Rig[] = [];
  for (const [x, z, pose] of [
    [-6.2, -17.6, 'cheer'],
    [-6.4, -25.5, 'clap'],
    [-6.9, -28.2, 'cheer'],
    [6.3, -16.4, 'clap'],
    [6.2, -26.6, 'cheer'],
  ] as const) {
    // Facing the straight, turned a little towards us.
    kit.at(x, 0, z, Math.atan2(-x, 4));
    const rig = kit.rig();
    kit.into(rig, () => spectator(scaled(kit), S, pose, pick));
    cheerers.push(rig);
    take(x, z, 1);
  }

  // ---- Mountains and pines -------------------------------------------------------------------

  group.add(mountains(half));
  const inLoop = (x: number, z: number) => insidePolygon(loop, x, z);
  for (let placed = 0, tries = 0, n = count(34); placed < n && tries < 400; tries++) {
    const r = between(30, HILL_CREST - 1);
    const a = between(-half, half);
    const x = Math.sin(a) * r;
    const z = -Math.cos(a) * r;
    if (Math.abs(a) > half - 2.2 / r) continue;
    // Keep the arch's silhouette clear, and the infield free.
    if (Math.abs(x) < 16 && r > LOOP_BACK - 2) continue;
    if (!isFree(x, z, 2) || inLoop(x, z)) continue;
    if (distanceToLine(loop, x, z) < HALF_W + 2.2 || Math.abs(x) < HALF_W + 6) continue;
    const y = Math.max(0, hillHeight(half, a, r) - 0.3);
    if (y > 7) continue;
    kit.at(x, y, z, rand() * Math.PI);
    pine(kit, between(0.8, 1.3), rand() < 0.5 ? C.pine : C.pineDark);
    take(x, z, 1.8);
    placed++;
  }

  // ---- Runners --------------------------------------------------------------------------------

  const course = runnerCourse(loop);
  const runnerCount = Math.max(3, Math.round(6 * Math.min(1, density)));
  const runners = Array.from({ length: runnerCount }, (_, i) => {
    const look: RunnerLook = {
      skin: pick(SKINS),
      hair: pick(HAIRS),
      shirt: SHIRTS[i % SHIRTS.length]!,
      shorts: pick(SHORTS),
      shoes: pick(SHOES),
      cap: rand() < 0.4,
    };
    const lane = [-1.95, 0.65, -0.65, 1.95, -3.25, 3.25][i % LANES]!;
    // Spread along the course; the first one is about to cross the line in front of us.
    const { length, total } = course;
    let s0 = (((length - 12 - (i * total) / runnerCount) % total) + total) % total;
    if (s0 >= length) s0 -= total - length;
    return new Runner(kit, course, lane, s0, look, i);
  });

  group.add(...kit.build());
  for (const mesh of [quads.build(), lit.build(true)]) if (mesh) group.add(mesh);
  // Mid-stride, even when the decor never animates.
  for (const runner of runners) runner.pose(0);

  let clockSecond = -1;
  animate(group, (time) => {
    for (const runner of runners) runner.pose(time);
    // The race clock runs.
    const second = Math.floor(time);
    if (second !== clockSecond) {
      clockSecond = second;
      drawClock(42 * 60 + 17 + second);
    }
    // The flags fly and the banners sway in the breeze.
    flags.forEach((flag, i) => {
      flag.rotation.y = 0.18 * Math.sin(time * 1.3 + i * 2) + 0.06 * Math.sin(time * 3.1 + i);
      flag.scale.set(0.94 + 0.06 * Math.sin(time * 2.2 + i), 1, 1);
      flag.update();
    });
    banners.forEach((banner, i) => {
      banner.rotation.y = 0.12 * Math.sin(time * 1.1 + i * 1.7);
      banner.update();
    });
    // Spectators hop and cheer, each on their own beat.
    cheerers.forEach((cheerer, i) => {
      const u = (time * (1.4 + i * 0.13) + i * 0.37) % 1;
      cheerer.position.y = 0.22 * Math.sin(Math.PI * Math.min(1, u * 2.2)) * (u < 0.46 ? 1 : 0);
      cheerer.update();
    });
  });
  return group;
}

// ---------------------------------------------------------------------------------------------
// Ground shapes

/** A closed smoothed loop through a few control points, as dense points (no repeat). */
function closedLine(points: Point[]): Point[] {
  const curve = new CatmullRomCurve3(
    points.map(([x, z]) => new Vector3(x, 0, z)),
    true,
    'centripetal',
  );
  return curve
    .getSpacedPoints(180)
    .slice(0, -1)
    .map((p): Point => [p.x, p.z]);
}

/** Sideways unit normals of a polyline. */
function normals(points: Point[], closed: boolean): { nx: Float32Array; nz: Float32Array } {
  const n = points.length;
  const nx = new Float32Array(n);
  const nz = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [ax, az] = points[closed ? (i - 1 + n) % n : Math.max(0, i - 1)]!;
    const [bx, bz] = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!;
    const length = Math.hypot(bx - ax, bz - az) || 1;
    nx[i] = -(bz - az) / length;
    nz[i] = (bx - ax) / length;
  }
  return { nx, nz };
}

/** Flat strips along polylines, offset sideways, merged into one mesh owned by the slice. */
class Strips {
  private readonly positions: number[] = [];

  /** A strip from `from` to `to` metres off the line; `skip` drops segments by their middle. */
  add(
    points: Point[],
    closed: boolean,
    from: number,
    to: number,
    y: number,
    skip?: (x: number, z: number) => boolean,
  ): void {
    const { nx, nz } = normals(points, closed);
    const n = points.length;
    for (let i = 0, segments = closed ? n : n - 1; i < segments; i++) {
      const j = (i + 1) % n;
      const [ax, az] = points[i]!;
      const [bx, bz] = points[j]!;
      if (skip?.((ax + bx) / 2, (az + bz) / 2)) continue;
      const a0 = [ax + nx[i]! * from, y, az + nz[i]! * from];
      const a1 = [ax + nx[i]! * to, y, az + nz[i]! * to];
      const b0 = [bx + nx[j]! * from, y, bz + nz[j]! * from];
      const b1 = [bx + nx[j]! * to, y, bz + nz[j]! * to];
      // Wind every quad counter-clockwise seen from above, so its front face is the lit one.
      const up = (b0[2]! - a0[2]!) * (a1[0]! - a0[0]!) - (b0[0]! - a0[0]!) * (a1[2]! - a0[2]!) > 0;
      if (up) this.positions.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1);
      else this.positions.push(...a0, ...b1, ...b0, ...a0, ...a1, ...b1);
    }
  }

  mesh(color: string): Mesh {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    const up = new Float32Array(this.positions.length);
    for (let i = 1; i < up.length; i += 3) up[i] = 1;
    geometry.setAttribute('normal', new Float32BufferAttribute(up, 3));
    return new Mesh(geometry, new MeshLambertMaterial({ color, side: DoubleSide }));
  }
}

/** The mown infield inside the loop (the track covers its edge). */
function infield(loop: Point[]): Mesh {
  const shape = new Shape(loop.map(([x, z]) => new Vector2(x, -z)));
  const geometry = new ShapeGeometry(shape).rotateX(-Math.PI / 2);
  const mesh = new Mesh(
    geometry,
    new MeshLambertMaterial({ color: '#ffffff', map: mowedTexture() }),
  );
  mesh.position.y = 0.04;
  return mesh;
}

function insidePolygon(polygon: Point[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i]!;
    const [xj, zj] = polygon[j]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Height of the mountains at angle `a`, radius `r`: a ridge with a few peaks, the highest
 * ones off-centre so they peek out on each side of the start arch, sinking to the ground at
 * the slice edges so they never spill into the neighbours.
 */
function hillHeight(half: number, a: number, r: number): number {
  if (r <= HILL_START || r >= HILL_END) return 0;
  const t = a / half;
  const edge = 1 - Math.abs(t) ** 5;
  let peaks = 0;
  for (const [at, h] of PEAKS) peaks = Math.max(peaks, h * Math.exp(-(((t - at) / 0.17) ** 2)));
  const ridge = 4 + 1.5 * Math.sin(a * 23 + 1);
  const peak = Math.max(ridge, peaks) * edge;
  const crest = HILL_CREST + 2 * Math.sin(a * 7 + 0.5);
  const rise =
    r < crest
      ? Math.sin(((r - HILL_START) / (crest - HILL_START)) * (Math.PI / 2)) ** 2
      : Math.cos(((r - crest) / (HILL_END - crest)) * (Math.PI / 2));
  return peak * rise;
}

/** Peaks: position along the slice (-1 left edge … 1 right edge) and height. */
const PEAKS = [
  [-0.78, 11],
  [-0.42, HILL_PEAK - 3],
  [-0.08, 13],
  [0.3, HILL_PEAK],
  [0.72, 12.5],
] as const;

/** The low-poly mountains: one flat-shaded mesh, green at the foot, rock, then snow. */
function mountains(half: number): Mesh {
  const na = 56;
  const nr = 12;
  const gap = 0.012;
  const foot = new Color(C.foot);
  const rock = new Color(C.rock);
  const snow = new Color(C.snow);
  const color = new Color();
  const positions: number[] = [];
  const colors: number[] = [];
  for (let i = 0; i <= na; i++) {
    const a = -half + gap + ((2 * (half - gap)) / na) * i;
    for (let j = 0; j <= nr; j++) {
      const r = HILL_START + ((HILL_END - HILL_START) / nr) * j;
      // A little jitter breaks the grid into facets.
      const h =
        hillHeight(half, a, r) * (j === 0 || j === nr ? 1 : 1 + 0.08 * Math.sin(i * 7.3 + j * 3.1));
      positions.push(Math.sin(a) * r, 0.03 + h, -Math.cos(a) * r);
      if (h < 5) color.lerpColors(foot, rock, Math.max(0, h - 2) / 3);
      else if (h < 12.5) color.copy(rock);
      else color.lerpColors(rock, snow, Math.min(1, (h - 12.5) / 1.2));
      colors.push(color.r, color.g, color.b);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < na; i++) {
    for (let j = 0; j < nr; j++) {
      const p = i * (nr + 1) + j;
      const q = p + nr + 1;
      index.push(p, p + 1, q, q, p + 1, q + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return new Mesh(
    geometry,
    new MeshLambertMaterial({ vertexColors: true, flatShading: true, side: DoubleSide }),
  );
}

// ---------------------------------------------------------------------------------------------
// Props

const UP = new Vector3(0, 1, 0);

/** A box or cylinder from `a` to `b`, as a matrix for `mergeParts`. */
function beam(a: Vector3, b: Vector3, thickness: number): Matrix4 {
  const direction = b.clone().sub(a);
  const length = direction.length();
  return new Matrix4().compose(
    a,
    new Quaternion().setFromUnitVectors(UP, direction.normalize()),
    new Vector3(thickness, length, thickness),
  );
}

/** The landmark: an inflatable arch over the track, a fat tube bent into a rounded gate. */
function startArch(ctx: DecorContext, distance: number): Mesh {
  const parts: Parameters<typeof mergeParts>[0] = [];
  const width = HALF_W + 1.6;
  const height = 7.6;
  const tube = 1.5;
  // Straight legs, then a half ellipse on top: a gate rather than a rainbow.
  const legTop = height - 3.2;
  const points: Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = Math.PI - (i / 12) * Math.PI;
    points.push(new Vector3(Math.cos(t) * width, legTop + Math.sin(t) * 3.2, 0));
  }
  for (const side of [-1, 1]) {
    parts.push({
      primitive: 'cylinder',
      matrix: beam(new Vector3(side * width, 0.4, 0), new Vector3(side * width, legTop, 0), tube),
    });
  }
  for (let i = 0; i < points.length - 1; i++) {
    parts.push({ primitive: 'cylinder', matrix: beam(points[i]!, points[i + 1]!, tube) });
    parts.push({
      primitive: 'ball',
      matrix: new Matrix4().compose(
        points[i + 1]!,
        new Quaternion(),
        new Vector3(tube, tube, tube),
      ),
    });
  }
  const mesh = new Mesh(mergeParts(parts), accentMaterial(ctx, 0.35));
  mesh.position.set(0, 0, -distance);
  return mesh;
}

/** The finish gantry: two truss towers and a beam over the track. Faces +Z. */
function finishGantry(kit: Kit): void {
  const x = HALF_W + 0.5;
  for (const side of [-1, 1]) {
    kit.part('box', side * x, 0, 0, 0.5, 0.2, 0.5, C.ballast);
    kit.part('box', side * x, 0, 0, 0.36, 4.75, 0.36, C.truss);
    for (let y = 0.5; y < 4.5; y += 0.6) {
      kit.part('box', side * x, y, 0, 0.42, 0.06, 0.42, C.trussLight);
    }
  }
  kit.part('box', 0, 4.6, 0, 2 * x + 0.36, 0.5, 0.36, C.truss);
  kit.part('box', 0, 4.55, 0, 2 * x + 0.42, 0.06, 0.42, C.trussLight);
  kit.part('box', 0, 5.05, 0, 2 * x + 0.42, 0.06, 0.42, C.trussLight);
  // Cords holding the banner.
  for (const side of [-1, 1]) kit.part('box', side * 2.6, 4.6, 0.2, 0.03, 0.03, 0.03, C.black);
}

/** One crowd barrier, 2.2 m long, along Z. */
function barrier(kit: Kit): void {
  for (const z of [-1, 1]) {
    kit.part('box', 0, 0, z, 0.7, 0.05, 0.12, C.barrierFoot);
    kit.part('box', 0, 0, z, 0.06, 1.1, 0.06, C.barrier);
  }
  kit.part('box', 0, 1.05, 0, 0.07, 0.07, 2.1, C.barrier);
  kit.part('box', 0, 0.3, 0, 0.03, 0.72, 2.0, C.barrier);
}

function pine(kit: Kit, s: number, color: string): void {
  kit
    .part('cylinder', 0, 0, 0, 0.4 * s, 1.4 * s, 0.4 * s, C.trunk)
    .part('cone', 0, 1.1 * s, 0, 2.8 * s, 3 * s, 2.8 * s, color)
    .part('cone', 0, 2.8 * s, 0, 2.1 * s, 2.6 * s, 2.1 * s, color)
    .part('cone', 0, 4.3 * s, 0, 1.3 * s, 2 * s, 1.3 * s, color);
}

/** A spectator behind a barrier, facing +Z: both arms up, or clapping. */
function spectator(
  at: Scaled,
  s: number,
  pose: 'cheer' | 'clap',
  pick: <T>(list: readonly T[]) => T,
): void {
  const { part, bone } = at(s);
  const skin = pick(SKINS);
  const shirt = pick(SHIRTS);
  const legs = pick(SHORTS);
  for (const side of [-1, 1]) {
    part('box', 0.11 * side, 0, 0.03, 0.15, 0.1, 0.26, C.black);
    part('box', 0.11 * side, 0.08, 0, 0.17, 0.72, 0.18, legs);
  }
  part('box', 0, 0.78, 0, 0.42, 0.62, 0.24, shirt);
  part('cylinder', 0, 1.38, 0, 0.12, 0.1, 0.12, skin);
  part('ball', 0, 1.6, 0, 0.3, 0.34, 0.3, skin);
  part('ball', 0, 1.7, -0.03, 0.32, 0.22, 0.31, pick(HAIRS));
  for (const side of [-1, 1]) {
    if (pose === 'cheer') {
      bone([0.24 * side, 1.32, 0], [0.42 * side, 1.78, 0.05], 0.11, shirt);
      bone([0.42 * side, 1.78, 0.05], [0.5 * side, 2.15, 0.08], 0.09, skin);
    } else {
      bone([0.24 * side, 1.32, 0], [0.27 * side, 1.02, 0.12], 0.11, shirt);
      bone([0.27 * side, 1.02, 0.12], [0.06 * side, 1.18, 0.34], 0.09, skin);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Runners

interface RunnerLook {
  skin: string;
  hair: string;
  shirt: string;
  shorts: string;
  shoes: string;
  cap: boolean;
}

/**
 * The course the runners follow, resampled every `STEP` metres: from the start arch round
 * the loop's right side, a turn into the finish straight, then down it past the line.
 */
interface Course {
  x: Float32Array;
  z: Float32Array;
  heading: Float32Array;
  /** Length of the course; past it a runner is out of sight, until `total`. */
  length: number;
  total: number;
}

const STEP = 0.5;

function runnerCourse(loop: Point[]): Course {
  // The loop starts at the back of the arch and goes round the right side first.
  const exit = loop.findIndex(([x, z], i) => i > 10 && z > -42 && x < 9);
  const turn = new CatmullRomCurve3(
    [
      loop[exit - 4]!,
      loop[exit]!,
      [3.4, -34.2] as Point,
      [0.6, -29.5] as Point,
      [0, -24] as Point,
      [0, -STEM_FROM] as Point,
    ].map(([x, z]) => new Vector3(x, 0, z)),
    false,
    'centripetal',
  );
  const raw: Point[] = [
    ...loop.slice(0, exit - 4),
    ...turn.getSpacedPoints(60).map((p): Point => [p.x, p.z]),
  ];
  // Resample at a fixed step.
  const xs: number[] = [];
  const zs: number[] = [];
  let carry = 0;
  for (let i = 1; i < raw.length; i++) {
    const [ax, az] = raw[i - 1]!;
    const [bx, bz] = raw[i]!;
    const length = Math.hypot(bx - ax, bz - az);
    let d = carry;
    while (d < length) {
      xs.push(ax + ((bx - ax) * d) / length);
      zs.push(az + ((bz - az) * d) / length);
      d += STEP;
    }
    carry = d - length;
  }
  const n = xs.length;
  const heading = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 2);
    const b = Math.min(n - 1, i + 2);
    heading[i] = Math.atan2(xs[b]! - xs[a]!, zs[b]! - zs[a]!);
  }
  const length = (n - 1) * STEP;
  return {
    x: Float32Array.from(xs),
    z: Float32Array.from(zs),
    heading,
    length,
    total: length + 25,
  };
}

/** A runner: a body rig carrying it along the course, and four limb rigs that swing. */
class Runner {
  private readonly body: Rig;
  private readonly limbs: {
    rig: Rig;
    pivot: [number, number, number];
    amplitude: number;
    phase: number;
  }[] = [];
  private readonly baseX: number;
  private readonly baseZ: number;
  private readonly baseHeading: number;
  private readonly at = { x: 0, z: 0, heading: 0 };

  constructor(
    kit: Kit,
    private readonly course: Course,
    private readonly lane: number,
    private readonly s0: number,
    look: RunnerLook,
    private readonly seed: number,
  ) {
    this.sample(s0);
    this.baseX = this.at.x;
    this.baseZ = this.at.z;
    this.baseHeading = this.at.heading;
    kit.at(this.baseX, 0, this.baseZ, this.baseHeading);
    const { part, bone } = scaled(kit)(S);

    this.body = kit.rig();
    kit.into(this.body, () => {
      part('box', 0, 0.68, 0, 0.36, 0.28, 0.22, look.shorts);
      part('box', 0, 0.9, 0.0, 0.38, 0.5, 0.22, look.shirt, { x: 0.18 });
      part('box', 0, 1.02, 0.13, 0.22, 0.16, 0.02, C.white, { x: 0.18 });
      part('cylinder', 0, 1.36, 0.1, 0.11, 0.1, 0.11, look.skin);
      part('ball', 0, 1.56, 0.14, 0.28, 0.32, 0.28, look.skin);
      part('ball', 0, 1.65, 0.1, 0.3, 0.22, 0.3, look.hair);
      if (look.cap) {
        part('box', 0, 1.7, 0.12, 0.3, 0.1, 0.3, look.shirt);
        part('box', 0, 1.69, 0.3, 0.24, 0.03, 0.14, look.shirt);
      }
    });
    for (const side of [-1, 1]) {
      // Legs pivot at the hip, arms at the shoulder; each swings against the other side.
      const hip: [number, number, number] = [0.1 * side * S, 0.82 * S, 0];
      const leg = kit.rig(...hip);
      kit.into(leg, () => {
        part('box', 0.1 * side, 0.08, 0, 0.14, 0.76, 0.15, look.skin);
        part('box', 0.1 * side, 0, 0.04, 0.15, 0.1, 0.3, look.shoes);
      });
      this.limbs.push({ rig: leg, pivot: hip, amplitude: 0.55, phase: side > 0 ? 0 : Math.PI });
      const shoulder: [number, number, number] = [0.24 * side * S, 1.3 * S, 0.08 * S];
      const arm = kit.rig(...shoulder);
      kit.into(arm, () => {
        bone([0.24 * side, 1.3, 0.08], [0.27 * side, 1.06, 0.02], 0.1, look.skin);
        bone([0.27 * side, 1.06, 0.02], [0.25 * side, 1.12, 0.26], 0.09, look.skin);
      });
      this.limbs.push({
        rig: arm,
        pivot: shoulder,
        amplitude: 0.5,
        phase: side > 0 ? Math.PI : 0,
      });
    }
  }

  /** Moves the runner to where it is at `time` (seconds), mid-stride. */
  pose(time: number): void {
    const { course } = this;
    const s = (this.s0 + time * PACE) % course.total;
    const visible = s < course.length;
    this.sample(visible ? s : 0);
    // Pop out of the start arch.
    const k = visible ? Math.min(1, 0.05 + s / 2) : 1e-4;
    const stride = time * PACE * 0.9 + this.seed * 1.7;
    const bob = Math.abs(Math.sin(stride)) * 0.09 * S;

    // The body's move relative to where it was built.
    const dx = this.at.x - this.baseX;
    const dz = this.at.z - this.baseZ;
    const c = Math.cos(this.baseHeading);
    const sn = Math.sin(this.baseHeading);
    const px = dx * c - dz * sn;
    const pz = dx * sn + dz * c;
    const turn = this.at.heading - this.baseHeading;
    this.body.position.set(px, bob, pz);
    this.body.rotation.set(0, turn, 0);
    this.body.scale.setScalar(k);
    this.body.update();

    // Limbs: the same move, about their own pivot h (p - h + k·R·h), plus their swing.
    const ct = Math.cos(turn);
    const st = Math.sin(turn);
    for (const { rig, pivot, amplitude, phase } of this.limbs) {
      const [hx, hy, hz] = pivot;
      rig.position.set(
        px + k * (hx * ct + hz * st) - hx,
        bob + (k - 1) * hy,
        pz + k * (-hx * st + hz * ct) - hz,
      );
      rig.rotation.set(amplitude * Math.sin(stride + phase), turn, 0, 'YXZ');
      rig.scale.setScalar(k);
      rig.update();
    }
  }

  private sample(s: number): void {
    const { x, z, heading } = this.course;
    const i = Math.min(x.length - 2, Math.floor(s / STEP));
    const f = Math.min(1, s / STEP - i);
    const h0 = heading[i]!;
    let dh = heading[i + 1]! - h0;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    const h = h0 + dh * f;
    // Lane offset: to the runner's right.
    this.at.x = x[i]! + (x[i + 1]! - x[i]!) * f + Math.cos(h) * this.lane;
    this.at.z = z[i]! + (z[i + 1]! - z[i]!) * f - Math.sin(h) * this.lane;
    this.at.heading = h;
  }
}

// ---------------------------------------------------------------------------------------------
// Textures: the event atlas (logo banners, flags, checker, lane numbers) and the race clock.

const ATLAS_W = 1024;
const ATLAS_H = 512;
const cell = (x: number, y: number, w: number, h: number): AtlasCell => ({
  u0: x / ATLAS_W,
  u1: (x + w) / ATLAS_W,
  v0: 1 - (y + h) / ATLAS_H,
  v1: 1 - y / ATLAS_H,
});
const BANNER = cell(0, 0, 192, 512);
const WORDMARK = cell(192, 0, 576, 160);
const FLAG = cell(192, 160, 384, 256);
const START = cell(576, 160, 448, 112);
const CHECKER = cell(576, 272, 448, 56);
const NUMBERS = Array.from({ length: LANES }, (_, i) => cell(192 + i * 64, 416, 64, 64));

const LOGO_PATH = 'projects/gradirunning/logo.webp';
/** The wordmark inside the square logo (fractions of its side). */
const WORD = { x: 0.04, y: 0.58, w: 0.95, h: 0.29 };

let atlas: CanvasTexture | null = null;

function trackAtlas(): CanvasTexture {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const g = canvas.getContext('2d')!;
  const font = (px: number) =>
    `900 ${px}px "Arial Black", "Helvetica Neue", Helvetica, Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#121214';
  g.fillRect(0, 0, 768, 416);

  // The start banner on the arch.
  g.fillStyle = '#121214';
  g.fillRect(576, 160, 448, 112);
  g.fillStyle = C.white;
  g.font = font(70);
  g.fillText('START', 800, 219);

  // Finish checker.
  for (let i = 0; i < 16; i++) {
    for (let j = 0; j < 2; j++) {
      g.fillStyle = (i + j) % 2 ? C.white : '#121214';
      g.fillRect(576 + i * 28, 272 + j * 28, 28, 28);
    }
  }

  // Lane numbers, white on the track's blue.
  g.font = font(44);
  for (let i = 0; i < LANES; i++) {
    g.fillStyle = C.track;
    g.fillRect(192 + i * 64, 416, 64, 64);
    g.fillStyle = C.line;
    g.fillText(String(i + 1), 192 + i * 64 + 32, 450);
  }

  atlas = new CanvasTexture(canvas);
  atlas.colorSpace = SRGBColorSpace;
  atlas.anisotropy = 4;

  // The logo streams in: the banners stay plain black until it is decoded.
  const texture = atlas;
  const image = new Image();
  image.src = import.meta.env.BASE_URL + LOGO_PATH;
  image
    .decode()
    .then(() => {
      const side = image.width;
      // Feather banner: the logo, a yellow hem.
      g.drawImage(image, 0, 110, 192, 192);
      g.fillStyle = '#ffcf33';
      g.fillRect(0, 488, 192, 24);
      // Gantry banner: the wordmark only.
      g.drawImage(
        image,
        WORD.x * side,
        WORD.y * side,
        WORD.w * side,
        WORD.h * side,
        192 + 18,
        8,
        540,
        (540 * WORD.h) / WORD.w,
      );
      // Flag: the logo, centred.
      g.drawImage(image, 192 + 72, 160 + 16, 224, 224);
      texture.needsUpdate = true;
    })
    .catch(() => {});
  return atlas;
}

const CLOCK: AtlasCell = { u0: 0, u1: 1, v0: 0, v1: 1 };
let clock: { texture: CanvasTexture; g: CanvasRenderingContext2D } | null = null;

function clockTexture(): CanvasTexture {
  if (!clock) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const g = canvas.getContext('2d')!;
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    clock = { texture, g };
    drawClock(42 * 60 + 17);
  }
  return clock.texture;
}

/** Shows `seconds` of race time on the clock, as h:mm:ss in LED digits. */
function drawClock(seconds: number): void {
  if (!clock) return;
  const { g, texture } = clock;
  const h = Math.floor(seconds / 3600) % 10;
  const m = Math.floor(seconds / 60) % 60;
  const s = seconds % 60;
  g.fillStyle = '#0c0d10';
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#ff5a3c';
  g.font = '700 46px "SF Mono", Menlo, Consolas, monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(`${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`, 128, 34);
  texture.needsUpdate = true;
}

let mowed: CanvasTexture | null = null;

/** Mowing stripes, in metres (ShapeGeometry UVs are the shape coordinates). */
function mowedTexture(): CanvasTexture {
  if (mowed) return mowed;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d')!;
  g.fillStyle = C.infield;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = C.infieldStripe;
  g.fillRect(32, 0, 32, 64);
  mowed = new CanvasTexture(canvas);
  mowed.colorSpace = SRGBColorSpace;
  mowed.wrapS = mowed.wrapT = RepeatWrapping;
  mowed.repeat.set(1 / 8, 1 / 8);
  return mowed;
}
