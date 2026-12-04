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
  type V3,
} from './kit.ts';

/**
 * GradiRunning — an athletics track reshaped to fill the slice, over rolling hills.
 *
 * A flat oval would leave most of the slice empty, so the track is a lasso: in the foreground,
 * right under the front card, the finish straight runs towards the viewer (finish line, a
 * truss gantry in the accent colour carrying the app's wordmark, a race clock, crowd barriers,
 * cheering spectators and the logo on feather banners); behind it the lanes open into a loop
 * that follows the slice's shape around a free infield, left for later decorations. The
 * ground is flat around the finish, then rolls into hills: the loop climbs over one on each
 * side and over a low one at the back, and taller hills close the view, two of them crowned
 * with a flag bearing the logo.
 *
 * Runners go round: some lap the loop, others come over the right-hand hill, turn into the
 * finish straight and run towards the viewer across the line.
 */

const C = {
  grass: '#7cbf52',
  grassHigh: '#a3d466',
  infield: '#8bcc5c',
  track: '#3f74c9',
  line: '#f4f4ee',
  pine: '#2f7a4a',
  pineDark: '#24603c',
  trunk: '#7a5236',
  // Event gear
  trussLight: '#5a616d',
  barrier: '#c9ced6',
  barrierFoot: '#7f8691',
  pole: '#d8dbe0',
  ballast: '#2a2d34',
  clock: '#1d2026',
  // People
  black: '#24242a',
  white: '#f4f4f0',
  // The lake
  water: '#4fa8dc',
  shore: '#d9c48f',
  reed: '#4f8a3a',
  reedTop: '#7a5a34',
  stone: '#9a9a92',
  duck: '#f4f1e8',
  mallard: '#2f7a5a',
  duckBrown: '#8a6a4a',
  beak: '#f0a030',
  tuft: '#4f9a3c',
  tuftDark: '#3f8a3a',
  // The cheetah
  coat: '#f0b23a',
  coatLight: '#f8e2ae',
  spot: '#2a2220',
} as const;

const FLOWERS = ['#ffffff', '#ffd84a', '#ff8fb0'] as const;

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
/** The loop's centre line, from the back of the loop round the right side (x > 0) first. */
const LOOP_RIGHT: Point[] = [
  [0, -73],
  [10, -72.5],
  [19.5, -69],
  [24.5, -61],
  [22.5, -52],
  [18, -44],
  [11, -38.5],
];

/**
 * The hills: centre (x, z), height and spread (σ, metres). One under each side of the loop
 * and a low one under its back, then taller ones closing the view.
 */
const HILLS: readonly (readonly [number, number, number, number])[] = [
  [23.5, -57.5, 8, 6.5],
  [-23, -60, 6.5, 6.5],
  [3, -77, 2.5, 7],
  [-15, -87, 10, 7],
  [13, -88, 12, 7.5],
  [33, -83, 7, 6],
  [-34, -80, 7, 6],
];
/** The ground stays flat around the finish, rises past `FLAT_END`, and sinks again at the rim. */
const FLAT_END = 39;
const RISE_END = 47;
const RIM_START = 88.5;
const GROUND_END = SLICE_OUTER - 1;

/** The lake in the middle of the infield: centre, half-width (x), half-depth (z). */
const LAKE_X = 0;
const LAKE_Z = -55;
const LAKE_A = 10;
const LAKE_B = 7.5;
/** Its water surface, and how far (in lake units) its shore reaches. */
const WATER_Y = 0.08;
const LAKE_BANK = 1.6;

/** Track and paint float a little over the ground. */
const TRACK_Y = 0.18;
const PAINT_Y = 0.21;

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
  const ground = (x: number, z: number) => groundHeight(half, x, z);

  const group = new Group();
  const kit = new Kit();
  const quads = new Quads(trackAtlas());
  const lit = new Quads(clockTexture());

  // ---- Ground: the hills, the track and its lines --------------------------------------------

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
  // A lighter polygon is enough to tell the infield apart.
  const coarseLoop = loop.filter((_, i) => i % 4 === 0);
  const inLoop = (x: number, z: number) => insidePolygon(coarseLoop, x, z);

  group.add(terrain(half, inLoop), lakeWater());

  const lay = new Ground(ground);
  const surface = new Strips(lay);
  // One strip per lane, so the track hugs the hills across its width too.
  for (let k = 0; k < LANES; k++) {
    const d = -HALF_W + k * LANE;
    surface.add(loop, true, d, d + LANE, TRACK_Y);
    surface.add(stem, false, d, d + LANE, TRACK_Y - 0.002);
  }
  group.add(surface.mesh(C.track));

  // Lane lines. The loop's outer line opens where the finish straight joins it, and the
  // straight's lines stop at that opening.
  const lines = new Strips(lay);
  const loopNormals = lay.normals(loop, true);
  const bottom = loop.findIndex(([x, z]) => Math.abs(x) < 0.5 && z > -LOOP_NEAR - 1);
  const outer = loopNormals.nz[bottom]! > 0 ? HALF_W : -HALF_W;
  const opening = (x: number, z: number) => Math.abs(x) < HALF_W - 0.05 && z > -LOOP_NEAR;
  const stemLines: Point[] = [
    [0, -STEM_FROM],
    [0, -LOOP_NEAR + HALF_W - 0.2],
  ];
  for (let k = 0; k <= LANES; k++) {
    const d = -HALF_W + k * LANE;
    lines.add(loop, true, d - 0.05, d + 0.05, PAINT_Y, d === outer ? opening : undefined, d);
    lines.add(stemLines, false, d - 0.05, d + 0.05, PAINT_Y, undefined, d);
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
    PAINT_Y,
  );
  group.add(lines.mesh(C.line));

  // A checkered band just past the line, and the lane numbers before it, read from the stands.
  const flat = { x: -Math.PI / 2 };
  const paint = PAINT_Y + 0.005;
  kit.at(0, 0, 0);
  quads.add(kit.matrix, CHECKER, 0, paint, -FINISH_R - 0.75, LANES * LANE - 0.2, 0.9, flat);
  for (let lane = 0; lane < LANES; lane++) {
    const x = -HALF_W + (lane + 0.5) * LANE;
    quads.add(kit.matrix, NUMBERS[lane]!, x, paint, -FINISH_R + 2.2, 0.9, 0.9, flat);
  }

  const taken: { x: number; z: number; r: number }[] = [];
  const isFree = (x: number, z: number, r: number) =>
    taken.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.r + r) ** 2);
  const take = (x: number, z: number, r: number) => taken.push({ x, z, r });

  // ---- Two flags with the logo, on the tallest hills -----------------------------------------

  const flags: Rig[] = [];
  for (const [hill, side] of [
    [HILLS[3]!, -1],
    [HILLS[4]!, 1],
  ] as const) {
    const [x, z] = hill;
    const y = ground(x, z) - 0.3;
    const rot = Math.atan2(-x, -z);
    kit.at(x, y, z, rot);
    kit.part('cylinder', 0, 0, 0, 0.22, 9.4, 0.22, C.pole);
    kit.part('ball', 0, 9.4, 0, 0.42, 0.42, 0.42, C.pole);
    // The flag flies away from the axis.
    const rig = Rig.at(x, y + 7.6, z, rot);
    rig.attach(quads, quads.size);
    quads.add(kit.matrix, FLAG, side * 2.35, 7.6, 0, 4.5, 3);
    flags.push(rig);
    take(x, z, 3);
  }

  // ---- The finish (the landmark): gantry, clock, barriers, banners and the crowd ------------

  group.add(finishGantry(ctx));
  kit.at(0, 0, -FINISH_R);
  gantryDetails(kit);
  quads.add(kit.matrix, WORDMARK, 0, 3.85, 0.26, 5.6, 1.55);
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

  // ---- The lake's shore: reeds, stones, and two ducks paddling round --------------------------

  for (let i = 0; i < 7; i++) {
    const theta = (i / 7) * Math.PI * 2 + 0.4 + between(-0.15, 0.15);
    const [x, z] = lakePoint(theta, 1.12);
    kit.at(x, ground(x, z), z, rand() * Math.PI);
    if (i % 2 === 0) {
      for (let k = 0; k < 6; k++) {
        const ox = between(-0.7, 0.7);
        const oz = between(-0.7, 0.7);
        const h = between(1.1, 1.8);
        kit.part('cone', ox, -0.1, oz, 0.18, h, 0.18, C.reed);
        if (k % 2 === 0) kit.part('cylinder', ox, h * 0.55, oz, 0.12, 0.35, 0.12, C.reedTop);
      }
    } else {
      kit.part('rock', 0, 0.1, 0, between(0.9, 1.4), between(0.5, 0.8), between(0.8, 1.2), C.stone);
      kit.part('rock', 0.8, 0.05, 0.4, 0.6, 0.4, 0.5, C.stone);
    }
  }
  kit.at(LAKE_X, WATER_Y, LAKE_Z);
  const ducks = kit.rig();
  kit.into(ducks, () => {
    duck(kit, 4.6, 0, false);
    duck(kit, 5.6, 0.45, true);
  });

  // ---- Grass tufts and flowers, off the track and out of the water --------------------------

  const offTrack = (x: number, z: number, margin: number) => {
    const r2 = x * x + z * z;
    if (r2 < 40 * 40 && Math.abs(x) < HALF_W + 2.5) return false;
    if (lakeQ(x, z) < 1.4) return false;
    return distanceToLine(loop, x, z) > HALF_W + margin;
  };
  for (let i = 0, n = count(55); i < n; i++) {
    const r = between(15, GROUND_END - 2);
    const a = between(-half + 1.5 / r, half - 1.5 / r);
    const x = Math.sin(a) * r;
    const z = -Math.cos(a) * r;
    if (!isFree(x, z, 0.8) || !offTrack(x, z, 1)) continue;
    const y = ground(x, z);
    for (let k = 0, blades = 2 + Math.floor(rand() * 3); k < blades; k++) {
      const s = between(0.3, 0.55);
      kit.at(x + between(-0.5, 0.5), y - 0.05, z + between(-0.5, 0.5), rand() * Math.PI);
      kit.part('cone', 0, 0, 0, s, s * 2.2, s, rand() < 0.5 ? C.tuft : C.tuftDark);
    }
  }
  for (let i = 0, n = count(60); i < n; i++) {
    const r = between(15, GROUND_END - 2);
    const a = between(-half + 1 / r, half - 1 / r);
    const x = Math.sin(a) * r;
    const z = -Math.cos(a) * r;
    if (!isFree(x, z, 0.3) || !offTrack(x, z, 0.6)) continue;
    kit.at(x, ground(x, z) + 0.1, z, 0);
    kit.part('ball', 0, 0, 0, 0.3, 0.16, 0.3, FLOWERS[i % FLOWERS.length]!);
  }

  // ---- Pines on the hills, outside the loop ---------------------------------------------------

  for (let placed = 0, tries = 0, n = count(36); placed < n && tries < 400; tries++) {
    const r = between(32, GROUND_END - 3);
    const a = between(-half, half);
    const x = Math.sin(a) * r;
    const z = -Math.cos(a) * r;
    if (Math.abs(a) > half - 2.2 / r) continue;
    if (r < FLAT_END + 2 && Math.abs(x) < 11) continue;
    if (!isFree(x, z, 2) || inLoop(x, z)) continue;
    if (distanceToLine(loop, x, z) < HALF_W + 2.2) continue;
    kit.at(x, ground(x, z) - 0.3, z, rand() * Math.PI);
    pine(kit, between(0.8, 1.3), rand() < 0.5 ? C.pine : C.pineDark);
    take(x, z, 1.8);
    placed++;
  }

  // ---- Runners --------------------------------------------------------------------------------

  // Finishers come over the right-hand hill (out of sight behind its crest), then turn into the
  // finish straight; laps go round the loop for good.
  const finish = finishCourse(loop);
  const laps = resample(loop, true);
  const share = Math.min(1, density);
  const finishers = Math.max(2, Math.round(3 * share));
  const lappers = Math.max(1, Math.round(3 * share));
  const lanes = [-1.95, 0.65, -0.65, 1.95, -3.25, 3.25];
  const runners = Array.from({ length: finishers + lappers }, (_, i) => {
    const look: RunnerLook = {
      skin: pick(SKINS),
      hair: pick(HAIRS),
      shirt: SHIRTS[i % SHIRTS.length]!,
      shorts: pick(SHORTS),
      shoes: pick(SHOES),
      cap: rand() < 0.4,
    };
    const figure = runnerFigure(look);
    if (i < finishers) {
      // Spread along the course; the first one has just crossed the line in front of us.
      const { length, total } = finish;
      let s0 = (((length - 12 - (i * total) / finishers) % total) + total) % total;
      if (s0 >= length) s0 -= total - length;
      return new Runner(kit, finish, lanes[i]!, s0, figure, i, ground);
    }
    const j = i - finishers;
    const s0 = (laps.length * (j + 0.3)) / lappers;
    return new Runner(kit, laps, lanes[i]!, s0, figure, i, ground);
  });
  // The logo's colours, on four legs: a cheetah laps the loop, overtaking everyone.
  runners.push(new Runner(kit, laps, 0, laps.length * 0.62, cheetahFigure(), 7, ground));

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
    // The ducks paddle round the lake, bobbing a little.
    ducks.rotation.y = -time * 0.12;
    ducks.position.y = 0.03 * Math.sin(time * 2.3);
    ducks.update();
    cheerers.forEach((cheerer, i) => {
      const u = (time * (1.4 + i * 0.13) + i * 0.37) % 1;
      cheerer.position.y = 0.22 * Math.sin(Math.PI * Math.min(1, u * 2.2)) * (u < 0.46 ? 1 : 0);
      cheerer.update();
    });
  });
  return group;
}

// ---------------------------------------------------------------------------------------------
// Ground

/**
 * Height of the ground at (x, z): flat around the finish, then the sum of the hills, sinking
 * to nothing at the slice edges (no cliff against the neighbours) and towards the stone rim.
 */
function groundHeight(half: number, x: number, z: number): number {
  const r2 = x * x + z * z;
  if (r2 < FLAT_END * FLAT_END) return 0;
  const r = Math.sqrt(r2);
  let h = 0;
  for (const [hx, hz, height, sigma] of HILLS) {
    const d2 = (x - hx) ** 2 + (z - hz) ** 2;
    // Past 3.5 σ a hill adds nothing visible: skip the exp.
    if (d2 < 12 * sigma * sigma) h += height * Math.exp(-d2 / (2 * sigma * sigma));
  }
  if (h > 0) {
    const rise = smooth((r - FLAT_END) / (RISE_END - FLAT_END));
    const rim =
      r < RIM_START
        ? 1
        : Math.cos(Math.min(1, (r - RIM_START) / (GROUND_END - RIM_START)) * (Math.PI / 2));
    const edge = 1 - Math.min(1, Math.abs(Math.atan2(x, -z)) / half) ** 6;
    h *= rise * rim * edge;
  }
  // The lake: a shallow bowl, ringed by a low bank where the hills fade out.
  const q = lakeQ(x, z);
  if (q >= LAKE_BANK) return h;
  if (q < 1) return -0.7 * (1 - q);
  const bank = 0.25 * smooth((q - 1) / 0.25) * (1 - smooth((q - 1.25) / 0.35));
  return h * smooth((q - 1) / (LAKE_BANK - 1)) + bank;
}

/**
 * Where (x, z) stands relative to the lake: below 1 under water, 1 on its shoreline. An
 * ellipse with a wobble, so the shore reads natural.
 */
function lakeQ(x: number, z: number): number {
  const dx = x - LAKE_X;
  const dz = z - LAKE_Z;
  if (Math.abs(dx) > LAKE_A * 2 || Math.abs(dz) > LAKE_B * 2) return Infinity;
  const theta = Math.atan2(dz, dx);
  return ((dx / LAKE_A) ** 2 + (dz / LAKE_B) ** 2) * lakeWobble(theta);
}

function lakeWobble(theta: number): number {
  return 1 + 0.12 * Math.sin(3 * theta + 1) + 0.06 * Math.sin(5 * theta + 2);
}

/** The point of the lake at angle `theta` where `lakeQ` equals `q`. */
function lakePoint(theta: number, q: number): Point {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const r = Math.sqrt(q / (((c / LAKE_A) ** 2 + (s / LAKE_B) ** 2) * lakeWobble(theta)));
  return [LAKE_X + c * r, LAKE_Z + s * r];
}

/** The water: one flat sheet a little past the shore, the bank hides its edge. */
function lakeWater(): Mesh {
  const outline: Vector2[] = [];
  for (let i = 0; i < 48; i++) {
    const [x, z] = lakePoint((i / 48) * Math.PI * 2, 1.2);
    outline.push(new Vector2(x, -z));
  }
  const geometry = new ShapeGeometry(new Shape(outline)).rotateX(-Math.PI / 2);
  const mesh = new Mesh(geometry, new MeshLambertMaterial({ color: C.water }));
  mesh.position.y = WATER_Y;
  return mesh;
}

function smooth(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
}

/** The ground of the slice: one flat-shaded mesh, the infield a touch lighter, tops sunlit. */
function terrain(half: number, inLoop: (x: number, z: number) => boolean): Mesh {
  const na = 48;
  const nr = 36;
  const gap = 0.012;
  const grass = new Color(C.grass);
  const high = new Color(C.grassHigh);
  const infield = new Color(C.infield);
  const shore = new Color(C.shore);
  const color = new Color();
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i <= na; i++) {
    const a = -half + gap + ((2 * (half - gap)) / na) * i;
    for (let j = 0; j <= nr; j++) {
      const r = SLICE_INNER + ((SLICE_OUTER - SLICE_INNER) / nr) * j;
      const x = Math.sin(a) * r;
      const z = -Math.cos(a) * r;
      const h = groundHeight(half, x, z);
      positions.push(x, 0.02 + h, z);
      uvs.push(x / 9, z / 9);
      if (h < 0.12 && lakeQ(x, z) < 1.35) color.copy(shore);
      else color.copy(r > 38 && r < 76 && inLoop(x, z) ? infield : grass);
      color.lerp(high, Math.min(1, h / 12) * 0.7);
      // A little per-vertex variation: patches of lighter and darker grass between facets.
      const jitter = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453;
      color.offsetHSL(0, 0, (jitter - Math.floor(jitter) - 0.5) * 0.07);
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
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  return new Mesh(
    geometry,
    new MeshLambertMaterial({
      vertexColors: true,
      flatShading: true,
      side: DoubleSide,
      map: grassTexture(),
    }),
  );
}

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

/**
 * Strips along polylines, offset sideways, laid on the ground at `y` above it, merged into one
 * mesh owned by the slice. Ground heights are sampled once per line and offset (`Ground`), so
 * the lanes and their lines share them.
 */
class Strips {
  private readonly positions: number[] = [];

  constructor(private readonly ground: Ground) {}

  /**
   * A strip from `from` to `to` metres off the line; `skip` drops segments by their middle.
   * `sample` takes the height at that offset for both edges (thin lines).
   */
  add(
    points: Point[],
    closed: boolean,
    from: number,
    to: number,
    y: number,
    skip?: (x: number, z: number) => boolean,
    sample?: number,
  ): void {
    const { nx, nz } = this.ground.normals(points, closed);
    const h0 = this.ground.along(points, closed, sample ?? from);
    const h1 = this.ground.along(points, closed, sample ?? to);
    const n = points.length;
    const p = this.positions;
    for (let i = 0, segments = closed ? n : n - 1; i < segments; i++) {
      const j = (i + 1) % n;
      const [ax, az] = points[i]!;
      const [bx, bz] = points[j]!;
      if (skip?.((ax + bx) / 2, (az + bz) / 2)) continue;
      const a0x = ax + nx[i]! * from;
      const a0z = az + nz[i]! * from;
      const a1x = ax + nx[i]! * to;
      const a1z = az + nz[i]! * to;
      const b0x = bx + nx[j]! * from;
      const b0z = bz + nz[j]! * from;
      const b1x = bx + nx[j]! * to;
      const b1z = bz + nz[j]! * to;
      const a0y = h0[i]! + y;
      const a1y = h1[i]! + y;
      const b0y = h0[j]! + y;
      const b1y = h1[j]! + y;
      // Wind every quad counter-clockwise seen from above, so its front face is the lit one.
      if ((b0z - a0z) * (a1x - a0x) - (b0x - a0x) * (a1z - a0z) > 0) {
        p.push(a0x, a0y, a0z, b0x, b0y, b0z, b1x, b1y, b1z);
        p.push(a0x, a0y, a0z, b1x, b1y, b1z, a1x, a1y, a1z);
      } else {
        p.push(a0x, a0y, a0z, b1x, b1y, b1z, b0x, b0y, b0z);
        p.push(a0x, a0y, a0z, a1x, a1y, a1z, b1x, b1y, b1z);
      }
    }
  }

  mesh(color: string): Mesh {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    // Flat shading takes the face normals from the pixels: no normal attribute to compute.
    return new Mesh(
      geometry,
      new MeshLambertMaterial({ color, side: DoubleSide, flatShading: true }),
    );
  }
}

/** The slice's ground height, with normals and heights along lines cached for the build. */
class Ground {
  private readonly normalsCache = new Map<Point[], { nx: Float32Array; nz: Float32Array }>();
  private readonly heights = new Map<Point[], Map<number, Float32Array>>();

  constructor(readonly height: (x: number, z: number) => number) {}

  normals(points: Point[], closed: boolean): { nx: Float32Array; nz: Float32Array } {
    let cached = this.normalsCache.get(points);
    if (!cached) this.normalsCache.set(points, (cached = normals(points, closed)));
    return cached;
  }

  /** Ground height at each point of a line, `offset` metres to its side. */
  along(points: Point[], closed: boolean, offset: number): Float32Array {
    let byOffset = this.heights.get(points);
    if (!byOffset) this.heights.set(points, (byOffset = new Map()));
    let heights = byOffset.get(offset);
    if (!heights) {
      const { nx, nz } = this.normals(points, closed);
      heights = new Float32Array(points.length);
      for (let i = 0; i < points.length; i++) {
        const [x, z] = points[i]!;
        heights[i] = this.height(x + nx[i]! * offset, z + nz[i]! * offset);
      }
      byOffset.set(offset, heights);
    }
    return heights;
  }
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

// ---------------------------------------------------------------------------------------------
// Props

/** The landmark: the finish gantry's two towers and beam, in the accent colour. Faces +Z. */
function finishGantry(ctx: DecorContext): Mesh {
  const x = HALF_W + 0.5;
  const box = (px: number, py: number, sx: number, sy: number, sz: number) => ({
    primitive: 'box' as const,
    matrix: new Matrix4().compose(
      new Vector3(px, py, 0),
      new Quaternion(),
      new Vector3(sx, sy, sz),
    ),
  });
  const mesh = new Mesh(
    mergeParts([
      box(-x, 0, 0.4, 4.75, 0.4),
      box(x, 0, 0.4, 4.75, 0.4),
      box(0, 4.6, 2 * x + 0.4, 0.5, 0.4),
    ]),
    accentMaterial(ctx, 0.3),
  );
  mesh.position.set(0, 0, -FINISH_R);
  return mesh;
}

/** The gantry's ballast, truss rungs and the cords of its banner. Faces +Z. */
function gantryDetails(kit: Kit): void {
  const x = HALF_W + 0.5;
  for (const side of [-1, 1]) {
    kit.part('box', side * x, 0, 0, 0.6, 0.2, 0.6, C.ballast);
    for (let y = 0.5; y < 4.5; y += 0.6) {
      kit.part('box', side * x, y, 0, 0.46, 0.06, 0.46, C.trussLight);
    }
    kit.part('box', side * 2.6, 4.45, 0.24, 0.03, 0.18, 0.03, C.black);
  }
  kit.part('box', 0, 4.55, 0, 2 * x + 0.46, 0.06, 0.46, C.trussLight);
  kit.part('box', 0, 5.05, 0, 2 * x + 0.46, 0.06, 0.46, C.trussLight);
}

/**
 * A duck on the water at `radius` from the lake's centre (the current frame), `ahead` radians
 * further round, swimming the way the ducks' rig turns. A mallard has a green head.
 */
function duck(kit: Kit, radius: number, ahead: number, mallard: boolean): void {
  const angle = ahead;
  const x = Math.cos(angle) * radius;
  const z = -Math.sin(angle) * radius;
  // Heading: along the circle, the way the rig turns it.
  const heading = angle;
  const f = (fx: number, fz: number): [number, number] => [
    x + fx * Math.cos(heading) + fz * Math.sin(heading),
    z - fx * Math.sin(heading) + fz * Math.cos(heading),
  ];
  const body = mallard ? C.duckBrown : C.duck;
  const head = mallard ? C.mallard : C.duck;
  const rotation = { y: heading };
  const at = (
    fx: number,
    y: number,
    fz: number,
    sx: number,
    sy: number,
    sz: number,
    color: string,
    p: 'ball' | 'box' = 'ball',
  ) => {
    const [px, pz] = f(fx, fz);
    kit.part(p, px, y, pz, sx, sy, sz, color, rotation);
  };
  at(0, 0.12, 0, 0.75, 0.42, 1.05, body);
  at(0, 0.28, -0.42, 0.3, 0.32, 0.3, body);
  at(0, 0.62, 0.36, 0.34, 0.34, 0.36, head);
  at(0, 0.52, 0.32, 0.22, 0.28, 0.22, head);
  at(0, 0.58, 0.58, 0.16, 0.08, 0.22, C.beak, 'box');
  for (const side of [-1, 1]) at(side * 0.13, 0.68, 0.46, 0.06, 0.06, 0.04, C.black, 'box');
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

/** A course the runners follow, resampled every `STEP` metres. */
interface Course {
  x: Float32Array;
  z: Float32Array;
  heading: Float32Array;
  closed: boolean;
  /** Length of the course; on an open one a runner is out of sight past it, until `total`. */
  length: number;
  total: number;
}

const STEP = 0.5;

/**
 * From behind the crest of the right-hand hill, down the loop's right side, a turn into the
 * finish straight, then down it past the line.
 */
function finishCourse(loop: Point[]): Course {
  // The loop starts at its back and goes round the right side first.
  const spawn = loop.findIndex(([x, z]) => x > 15 && z > -66);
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
  return resample(
    [...loop.slice(spawn, exit - 4), ...turn.getSpacedPoints(60).map((p): Point => [p.x, p.z])],
    false,
  );
}

function resample(raw: Point[], closed: boolean): Course {
  const points = closed ? [...raw, raw[0]!] : raw;
  const xs: number[] = [];
  const zs: number[] = [];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1]!;
    const [bx, bz] = points[i]!;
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
  const at = (i: number) => (closed ? (i + n) % n : Math.min(n - 1, Math.max(0, i)));
  const heading = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = at(i - 2);
    const b = at(i + 2);
    heading[i] = Math.atan2(xs[b]! - xs[a]!, zs[b]! - zs[a]!);
  }
  const length = (closed ? n : n - 1) * STEP;
  return {
    x: Float32Array.from(xs),
    z: Float32Array.from(zs),
    heading,
    closed,
    length,
    total: closed ? length : length + 20,
  };
}

/** `part`, `bone` and `seg` at a figure's scale, in its frame. */
type Parts = ReturnType<Scaled>;

/** Something that runs the course: its body, and limbs that swing about a pivot. */
interface Figure {
  scale: number;
  /** Speed, in m/s. */
  pace: number;
  /** Stride phase per metre run. */
  cadence: number;
  /** Bounce at each stride, in model units. */
  bob: number;
  body: (at: Parts) => void;
  limbs: { pivot: V3; amplitude: number; phase: number; build: (at: Parts) => void }[];
}

/** A runner, facing +Z: shorts, a shirt with a bib, legs and swinging arms. */
function runnerFigure(look: RunnerLook): Figure {
  const limbs: Figure['limbs'] = [];
  for (const side of [-1, 1]) {
    // Legs pivot at the hip, arms at the shoulder; each swings against the other side.
    limbs.push({
      pivot: [0.1 * side, 0.82, 0],
      amplitude: 0.55,
      phase: side > 0 ? 0 : Math.PI,
      build: ({ part }) => {
        part('box', 0.1 * side, 0.08, 0, 0.14, 0.76, 0.15, look.skin);
        part('box', 0.1 * side, 0, 0.04, 0.15, 0.1, 0.3, look.shoes);
      },
    });
    limbs.push({
      pivot: [0.24 * side, 1.3, 0.08],
      amplitude: 0.5,
      phase: side > 0 ? Math.PI : 0,
      build: ({ bone }) => {
        bone([0.24 * side, 1.3, 0.08], [0.27 * side, 1.06, 0.02], 0.1, look.skin);
        bone([0.27 * side, 1.06, 0.02], [0.25 * side, 1.12, 0.26], 0.09, look.skin);
      },
    });
  }
  return {
    scale: S,
    pace: PACE,
    cadence: 0.9,
    bob: 0.09,
    body: ({ part }) => {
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
    },
    limbs,
  };
}

/**
 * A cheetah, facing +Z: a long, low body with black spots, a small head with its tear marks,
 * a long tail ending in black, and four legs in a gallop (each pair a little out of step).
 */
function cheetahFigure(): Figure {
  const spots: V3[] = [
    [0.2, 0.78, 0.15],
    [0.21, 0.7, -0.1],
    [0.2, 0.8, -0.3],
    [0.19, 0.68, 0.32],
    [0.19, 0.7, -0.47],
    [-0.2, 0.76, 0.1],
    [-0.21, 0.72, -0.15],
    [-0.2, 0.8, -0.36],
    [-0.19, 0.7, 0.3],
    [-0.19, 0.68, -0.5],
    [0.08, 0.9, 0.05],
    [-0.07, 0.9, -0.22],
    [0.05, 0.92, 0.32],
    [-0.04, 0.89, -0.45],
  ];
  const limbs: Figure['limbs'] = [];
  for (const side of [-1, 1]) {
    const x = 0.13 * side;
    limbs.push({
      pivot: [x, 0.78, 0.36],
      amplitude: 0.75,
      phase: side > 0 ? 0.5 : 0,
      build: ({ part, seg }) => {
        seg([x, 0.78, 0.36], [x, 0.42, 0.42], 0.13, C.coat);
        seg([x, 0.42, 0.42], [x, 0.07, 0.4], 0.09, C.coat);
        part('ball', x, 0.05, 0.46, 0.12, 0.08, 0.16, C.coat);
      },
    });
    limbs.push({
      pivot: [x, 0.76, -0.42],
      amplitude: 0.75,
      phase: Math.PI + (side > 0 ? 0.5 : 0),
      build: ({ part, seg }) => {
        part('ball', x, 0.62, -0.42, 0.2, 0.34, 0.28, C.coat);
        seg([x, 0.55, -0.42], [x, 0.32, -0.56], 0.11, C.coat);
        seg([x, 0.32, -0.56], [x, 0.07, -0.48], 0.08, C.coat);
        part('ball', x, 0.05, -0.43, 0.12, 0.08, 0.16, C.coat);
      },
    });
  }
  return {
    scale: 1.5,
    pace: 9.5,
    cadence: 1.4,
    bob: 0.06,
    body: ({ part, seg }) => {
      part('ball', 0, 0.72, -0.05, 0.42, 0.36, 1.15, C.coat);
      part('ball', 0, 0.76, 0.32, 0.46, 0.44, 0.55, C.coat);
      part('ball', 0, 0.74, -0.42, 0.4, 0.38, 0.42, C.coat);
      part('ball', 0, 0.62, 0.02, 0.3, 0.2, 0.8, C.coatLight);
      for (const [x, y, z] of spots) part('ball', x, y, z, 0.08, 0.08, 0.08, C.spot);
      // Neck and head: a light muzzle, black nose and eyes, the tear marks, small ears.
      seg([0, 0.82, 0.45], [0, 0.94, 0.68], 0.22, C.coat);
      part('ball', 0, 0.97, 0.76, 0.3, 0.27, 0.32, C.coat);
      part('ball', 0, 0.91, 0.9, 0.17, 0.13, 0.15, C.coatLight);
      part('box', 0, 0.93, 0.97, 0.07, 0.04, 0.03, C.spot);
      for (const side of [-1, 1]) {
        part('ball', 0.08 * side, 1.01, 0.89, 0.05, 0.05, 0.04, C.spot);
        part('box', 0.07 * side, 0.85, 0.9, 0.025, 0.14, 0.02, C.spot);
        part('cone', 0.11 * side, 1.05, 0.7, 0.09, 0.1, 0.06, C.coat);
      }
      // The long tail, curling up at its black tip.
      seg([0, 0.78, -0.6], [0, 0.62, -1.05], 0.09, C.coat);
      seg([0, 0.62, -1.05], [0, 0.68, -1.4], 0.08, C.coat);
      part('ball', 0, 0.64, -1.18, 0.1, 0.1, 0.06, C.spot);
      part('ball', 0, 0.7, -1.42, 0.1, 0.1, 0.12, C.spot);
    },
    limbs,
  };
}

/** A runner (or the cheetah): a body rig carrying it along the course, limb rigs that swing. */
class Runner {
  private readonly body: Rig;
  private readonly limbs: { rig: Rig; pivot: V3; amplitude: number; phase: number }[] = [];
  private readonly baseX: number;
  private readonly baseY: number;
  private readonly baseZ: number;
  private readonly baseHeading: number;
  private readonly at = { x: 0, z: 0, heading: 0 };

  constructor(
    kit: Kit,
    private readonly course: Course,
    private readonly lane: number,
    private readonly s0: number,
    private readonly figure: Figure,
    private readonly seed: number,
    private readonly ground: (x: number, z: number) => number,
  ) {
    this.sample(s0);
    this.baseX = this.at.x;
    this.baseZ = this.at.z;
    this.baseY = ground(this.baseX, this.baseZ) + TRACK_Y;
    this.baseHeading = this.at.heading;
    kit.at(this.baseX, this.baseY, this.baseZ, this.baseHeading);
    const at = scaled(kit)(figure.scale);

    this.body = kit.rig();
    kit.into(this.body, () => figure.body(at));
    for (const { pivot, amplitude, phase, build } of figure.limbs) {
      const scaledPivot: V3 = [
        pivot[0] * figure.scale,
        pivot[1] * figure.scale,
        pivot[2] * figure.scale,
      ];
      const rig = kit.rig(...scaledPivot);
      kit.into(rig, () => build(at));
      this.limbs.push({ rig, pivot: scaledPivot, amplitude, phase });
    }
  }

  /** Moves the runner to where it is at `time` (seconds), mid-stride. */
  pose(time: number): void {
    const { course } = this;
    const { pace, cadence, bob: bounce, scale } = this.figure;
    const s = (this.s0 + time * pace) % course.total;
    const visible = course.closed || s < course.length;
    this.sample(visible ? s : 0);
    // Finishers grow in as they come over the crest of the hill (out of sight).
    const k = course.closed ? 1 : visible ? Math.min(1, 0.05 + s / 2) : 1e-4;
    const stride = time * pace * cadence + this.seed * 1.7;
    const bob = Math.abs(Math.sin(stride)) * bounce * scale;

    // The body's move relative to where it was built, up and down the hills.
    const dx = this.at.x - this.baseX;
    const dz = this.at.z - this.baseZ;
    const dy = this.ground(this.at.x, this.at.z) + TRACK_Y - this.baseY + bob;
    const c = Math.cos(this.baseHeading);
    const sn = Math.sin(this.baseHeading);
    const px = dx * c - dz * sn;
    const pz = dx * sn + dz * c;
    const turn = this.at.heading - this.baseHeading;
    this.body.position.set(px, dy, pz);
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
        dy + (k - 1) * hy,
        pz + k * (-hx * st + hz * ct) - hz,
      );
      rig.rotation.set(amplitude * Math.sin(stride + phase), turn, 0, 'YXZ');
      rig.scale.setScalar(k);
      rig.update();
    }
  }

  private sample(s: number): void {
    const { x, z, heading, closed } = this.course;
    const n = x.length;
    let i = Math.floor(s / STEP);
    let j: number;
    if (closed) {
      i %= n;
      j = (i + 1) % n;
    } else {
      i = Math.min(n - 2, i);
      j = i + 1;
    }
    const f = Math.min(1, s / STEP - Math.floor(s / STEP));
    const h0 = heading[i]!;
    let dh = heading[j]! - h0;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    const h = h0 + dh * f;
    // Lane offset: to the runner's right.
    this.at.x = x[i]! + (x[j]! - x[i]!) * f + Math.cos(h) * this.lane;
    this.at.z = z[i]! + (z[j]! - z[i]!) * f - Math.sin(h) * this.lane;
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

let grass: CanvasTexture | null = null;

/**
 * Grass grain, meant to multiply the ground's colours: soft mottled patches and short blade
 * strokes on near-white, tiled every 9 m.
 */
function grassTexture(): CanvasTexture {
  if (grass) return grass;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#f2f2f2';
  g.fillRect(0, 0, size, size);
  let seed = 11;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  // Patches, drawn three times shifted so the tile wraps without a seam.
  const wrap = (draw: (x: number, y: number) => void, x: number, y: number) => {
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) draw(x + dx, y + dy);
  };
  for (let i = 0; i < 90; i++) {
    const light = rand() < 0.45;
    const radius = 8 + rand() * 26;
    g.fillStyle = light
      ? `rgba(255, 255, 235, ${0.25 + rand() * 0.3})`
      : `rgba(70, 95, 40, ${0.08 + rand() * 0.1})`;
    wrap(
      (x, y) => {
        g.beginPath();
        g.arc(x, y, radius, 0, Math.PI * 2);
        g.fill();
      },
      rand() * size,
      rand() * size,
    );
  }
  // Blades: short strokes, mostly upright, darker and lighter.
  g.lineCap = 'round';
  for (let i = 0; i < 1400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const length = 3 + rand() * 6;
    const lean = (rand() - 0.5) * 0.8;
    g.strokeStyle =
      rand() < 0.6
        ? `rgba(60, 90, 30, ${0.12 + rand() * 0.18})`
        : `rgba(255, 255, 220, ${0.25 + rand() * 0.3})`;
    g.lineWidth = 0.8 + rand() * 0.8;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + lean * length, y - length);
    g.stroke();
  }
  grass = new CanvasTexture(canvas);
  grass.colorSpace = SRGBColorSpace;
  grass.wrapS = grass.wrapT = RepeatWrapping;
  grass.anisotropy = 4;
  return grass;
}
