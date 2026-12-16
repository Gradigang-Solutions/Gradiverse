import {
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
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
  facing,
  frame,
  Kit,
  limb,
  mergeParts,
  type Point,
  polar,
  Quads,
  type Rig,
  SLICE_INNER,
  SLICE_OUTER,
  Swarm,
  unitBall,
  washiTexture,
} from './kit.ts';

/**
 * Carnet de l'Arène — a survival arena drawn in a field notebook: a clearing between a dark
 * pine forest and a lake, whose ground is a sheet of squared paper with its red margin.
 *
 * In the foreground, right under the front card, a pile of supplies (crates, sacks, a
 * backpack) waits in the middle of an arc of round starting platforms. Behind it stands the
 * landmark: giant tally marks in the accent colour, four posts crossed by a fifth one lashed to
 * them. Two giant polaroids on stakes, held by a strip of yellowed tape, frame the clearing:
 * one tribute still in, one crossed out. A supply crate glides down under a parachute, a
 * campfire smokes by its log and a few leaves fall.
 *
 * The game is an original one: nothing here may come from the books or films of the genre.
 */

const C = {
  // The site: a notebook on a desk
  desk: '#4a463f',
  paper: '#e7e5dc',
  /** The ground sheet: lighter, the tone mapping greys it. */
  sheet: '#f6f2e2',
  graphite: '#2b2b28',
  pencil: '#b03a2e',
  pencilLight: '#e0685a',
  kraft: '#c9a56f',
  tape: '#d6c996',
  ink: '#5f7fb5',
  // Nature, kept muted
  grass: '#75845a',
  grassDark: '#566a49',
  pine: '#3f5d45',
  pineDark: '#324d3d',
  pineLight: '#50704e',
  trunk: '#5c4735',
  water: '#6f9fb0',
  shore: '#b5ab8b',
  stone: '#8d897d',
  stoneDark: '#6b675d',
  // Supplies
  wood: '#a17c50',
  woodDark: '#6f5437',
  sack: '#bcae8c',
  sackDark: '#9c8e6e',
  // Fire
  ash: '#3b3733',
  flame: '#ee7a3c',
  flameCore: '#ffce5a',
  smoke: '#bdb9b0',
  smokeLight: '#dcd9d0',
} as const;

const LEAVES = ['#c9a56f', '#b5764a', '#8f8a4e', '#b03a2e'] as const;

/** The supply pile: the centre of the clearing, under the front card. */
const PILE_R = 19.5;
/** Starting platforms: distance to the pile, and bearings from the viewer's side (both sides). */
const PLATFORM_R = 5.5;
const PLATFORMS = [1.22, 1.8, 2.38] as const;
const TALLY_R = 48;
/** Campfire: angle (fraction of the half-slice) and distance. */
const FIRE_T = 0.6;
const FIRE_R = 26;
/** Polaroids: angle, distance, turn, tilt, atlas column. */
const POLAROIDS = [
  [-0.7, 24.5, 0, 0.07, 0],
  [0.78, 33, -0.35, -0.06, 1],
] as const;
/** Outline of the clearing (the sheet of paper) and of the lake, as [angle fraction, radius]. */
const CLEARING: Point[] = [
  [-0.8, 12],
  [0.8, 12],
  [0.84, 18],
  [0.74, 25],
  [0.5, 31],
  [0.14, 35],
  [-0.26, 34],
  [-0.56, 30],
  [-0.8, 23],
  [-0.86, 17],
];
const LAKE: Point[] = [
  [-0.3, 66],
  [-0.06, 60],
  [0.24, 61],
  [0.5, 56],
  [0.76, 59],
  [0.88, 68],
  [0.78, 78],
  [0.46, 81],
  [0.12, 77],
  [-0.18, 76],
];

/** The parachute's round: gliding down, resting on the ground, then gone for a while. */
const DROP_FALL = 13;
const DROP_REST = 3;
const DROP_PERIOD = 19;
/** Where it comes from and where it lands, and the point of the fall shown as a still. */
const DROP_FROM = new Vector3(-17, 27, -37);
const DROP_TO = new Vector3(-3.4, 0.06, -17.2);
const DROP_STILL = 0.62;

export function arenaNotebook(ctx: DecorContext): Group {
  const { rand, density } = ctx;
  const half = ctx.halfAngle;
  const A = (t: number) => t * half;
  const between = (min: number, max: number) => min + rand() * (max - min);
  const count = (n: number) => Math.max(1, Math.round(n * density));

  const group = new Group();
  const kit = new Kit();
  const quads = new Quads(paperAtlas());

  const taken: { x: number; z: number; r: number }[] = [];
  const isFree = (x: number, z: number, r: number) =>
    taken.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.r + r) ** 2);
  const take = (x: number, z: number, r: number) => taken.push({ x, z, r });

  // ---- Ground: the forest floor, the sheet of squared paper and the lake --------------------

  group.add(
    forestFloor(half, rand),
    blob(CLEARING, half, 0.05, C.sheet, squaredPaper()),
    blob(LAKE, half, 0.05, C.shore, null, 1.2),
    blob(LAKE, half, 0.09, C.water),
  );
  // The notebook's red margin, down the left of the sheet.
  kit.at(-7.1, 0.05, -23);
  kit.part('box', 0, 0, 0, 0.13, 0.02, 10, C.pencilLight);
  take(0, -22, 10.5);

  // ---- Foreground: the supplies and the starting platforms ----------------------------------

  supplies(kit, 0, -PILE_R);
  for (const bearing of PLATFORMS) {
    for (const side of [-1, 1]) {
      const x = Math.sin(bearing) * PLATFORM_R * side;
      const z = -PILE_R + Math.cos(bearing) * PLATFORM_R;
      kit.at(x, 0.05, z, -bearing * side);
      kit
        .part('cylinder', 0, 0, 0, 2.3, 0.22, 2.3, C.desk)
        .part('cylinder', 0, 0.22, 0, 1.9, 0.14, 1.9, C.stone)
        .part('cylinder', 0, 0.36, 0, 1.3, 0.03, 1.3, C.paper);
    }
  }

  // ---- Landmark: the tally marks ------------------------------------------------------------

  group.add(tallyMarks(ctx, kit));

  // ---- The polaroids ------------------------------------------------------------------------

  for (const [t, r, turn, tilt, column] of POLAROIDS) {
    const [x, z] = polar(r, A(t));
    kit.at(x, 0, z, facing(A(t)) + turn);
    polaroid(kit, quads, tilt, column);
    take(x, z, 2.6);
  }

  // ---- The campfire and its log -------------------------------------------------------------

  const [fireX, fireZ] = polar(FIRE_R, A(FIRE_T));
  kit.at(fireX, 0.05, fireZ, facing(A(FIRE_T)));
  const flames = campfire(kit);
  take(fireX, fireZ, 3);
  const smoke = new Swarm(unitBall, count(8), false);
  for (let i = 0; i < smoke.mesh.count; i++) {
    smoke.color(i, new Color(i % 2 ? C.smoke : C.smokeLight));
  }

  // ---- The supply drop ----------------------------------------------------------------------

  const still = DROP_FROM.clone().lerp(DROP_TO, DROP_STILL);
  kit.at(still.x, still.y, still.z, 0.35);
  const drop = parachute(kit);

  // ---- The forest: deep on the left, a grove on the right, a thin line past the lake --------

  const forest = (n: number, t0: number, t1: number, r0: number, r1: number, size: number) => {
    for (let placed = 0, tries = 0; placed < n && tries < n * 5; tries++) {
      const t = between(t0, t1);
      // sqrt: uniform over the area.
      const r = Math.sqrt(r0 ** 2 + rand() * (r1 ** 2 - r0 ** 2));
      const [x, z] = polar(r, A(t));
      if ((1 - Math.abs(t)) * half * r < 1.8 || !isFree(x, z, 1.5)) continue;
      // Shorter near the slice edges, not to spill into the neighbours' view.
      const s = between(0.75, 1.15) * size * (1 - 0.4 * Math.abs(t) ** 4);
      kit.at(x, floorHeight(half, x, z) - 0.15, z, rand() * Math.PI);
      pine(kit, s, rand);
      take(x, z, 1.3);
      placed++;
    }
  };
  forest(count(58), -0.97, -0.42, 30, 88, 1);
  forest(count(18), 0.52, 0.97, 37, 52, 0.85);
  forest(count(14), -0.35, 0.95, 85, 91, 0.7);

  // Stones and tufts along the edge of the sheet, where the clearing meets the grass.
  for (let i = 0, n = count(34); i < n; i++) {
    const [t, r] = CLEARING[2 + (i % (CLEARING.length - 2))]!;
    const [x, z] = polar(r + between(0.6, 2.6), A(t + Math.sign(t) * between(0.02, 0.1)));
    if (Math.abs(Math.atan2(x, -z)) > half - 0.04 || !taken.slice(1).every(clearOf(x, z))) continue;
    kit.at(x, 0, z, rand() * Math.PI);
    if (i % 3 === 0) {
      const s = between(0.5, 1);
      kit.part('rock', 0, 0.1, 0, s * 1.3, s * 0.8, s, rand() < 0.5 ? C.stone : C.stoneDark);
    } else {
      for (let j = 0; j < 3; j++) {
        const s = between(0.28, 0.42);
        kit.part('cone', between(-0.4, 0.4), 0, between(-0.4, 0.4), s, s * 2.4, s, C.grassDark);
      }
    }
  }

  // ---- Leaves falling over the clearing -----------------------------------------------------

  const leaves = new Swarm(LEAF_GEOMETRY, count(16), false);
  for (let i = 0; i < leaves.mesh.count; i++) {
    leaves.color(i, new Color(LEAVES[i % LEAVES.length]));
  }

  group.add(...kit.build(), smoke.mesh, leaves.mesh);
  const papers = quads.build();
  if (papers) group.add(papers);

  animate(group, (time) => {
    flames.forEach((flame, i) => {
      const lick = Math.sin(time * (8 + i * 1.7) + i * 2.1);
      flame.scale.set(1 - lick * 0.07, 1 + lick * 0.18, 1 - lick * 0.07);
      flame.update();
    });

    // Smoke: rises, swells, leans with the breeze and thins out.
    const puffs = smoke.mesh.count;
    for (let i = 0; i < puffs; i++) {
      const u = (time / 7 + i / puffs) % 1;
      smoke.set(
        i,
        fireX + u * u * 3 + Math.sin(u * 6 + i) * 0.2,
        1.4 + u * 9,
        fireZ + Math.cos(u * 5 + i * 1.7) * 0.2,
        (0.3 + u * 1.4) * Math.min(1, u * 5) * (1 - u ** 3),
        i,
      );
    }
    smoke.commit();

    // The drop glides down swaying, the canopy folds on the ground, then the crate is taken.
    const t = (time + DROP_STILL * DROP_FALL) % DROP_PERIOD;
    const u = Math.min(1, t / DROP_FALL);
    const rest = Math.max(0, t - DROP_FALL);
    const gone = 1 - Math.min(1, Math.max(0, rest - DROP_REST) / 0.5);
    const grow = Math.max(1e-3, Math.min(1, t) * gone);
    const sway = Math.sin(t * 1.3) * 0.12 * Math.min(1, (1 - u) * 6);
    for (const rig of [drop.canopy, drop.crate]) {
      rig.position.lerpVectors(DROP_FROM, DROP_TO, u).sub(still);
      // The rig's frame is turned by the drop's heading: bring the offset into it.
      rig.position.applyAxisAngle(UP, -0.35);
      rig.rotation.z = sway;
      rig.scale.setScalar(grow);
    }
    // Landed: the canopy collapses into a small heap behind the crate.
    const fold = smooth(rest / 1.2);
    drop.canopy.scale.multiplyScalar(1 - 0.52 * fold);
    drop.canopy.scale.y *= 1 - 0.8 * fold;
    drop.canopy.position.z -= 1.9 * fold;
    drop.canopy.position.y -= 0.3 * fold;
    drop.canopy.update();
    drop.crate.update();

    // Leaves rock their way down, each round at another spot.
    for (let i = 0; i < leaves.mesh.count; i++) {
      const life = 9 + (i % 4);
      const c = time / life + i * 0.37;
      const fall = c % 1;
      const round = Math.floor(c);
      const spotX = ((i * 0.618 + round * 0.414) % 1) * 2 - 1;
      const spotZ = (i * 0.755 + round * 0.569) % 1;
      const z = -17 - spotZ * 15;
      leaves.set(
        i,
        spotX * 0.42 * -z + Math.sin(fall * 14 + i) * 0.7,
        0.12 + (1 - fall) * 11,
        z,
        Math.min(1, fall * 8, (1 - fall) * 12),
        i + fall * 5,
        Math.sin(fall * 14 + i) * 0.7,
      );
    }
    leaves.commit();
  });
  return group;
}

const UP = new Vector3(0, 1, 0);

/** Whether an occupied spot leaves (x, z) clear, with a small margin. */
const clearOf = (x: number, z: number) => (o: { x: number; z: number; r: number }) =>
  (o.x - x) ** 2 + (o.z - z) ** 2 > (o.r + 0.5) ** 2;

/** A pointed leaf: a thin four-sided plate, shared by every slice. */
const LEAF_GEOMETRY = new CylinderGeometry(0.26, 0.26, 0.03, 4).scale(1, 1, 0.55);

// ---------------------------------------------------------------------------------------------
// Ground

function smooth(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
}

/**
 * Height of the forest floor: banks under the trees on both sides, flat in the middle, around
 * the lake, at the slice edges and before the rim.
 */
function floorHeight(half: number, x: number, z: number): number {
  const r = Math.sqrt(x * x + z * z);
  const t = Math.atan2(x, -z) / half;
  const side = Math.abs(t);
  if (r < 33 || side < 0.42 || side >= 1) return 0;
  const along =
    t < 0
      ? smooth((r - 33) / 14) * (1 - smooth((r - 74) / 12))
      : smooth((r - 35) / 8) * (1 - smooth((r - 44) / 8));
  const swell = 2.6 + 0.8 * Math.sin(r * 0.21 + 1) + 0.5 * Math.sin(x * 0.4);
  return swell * along * smooth((side - 0.42) / 0.26) * (1 - side ** 8);
}

/** The forest floor: a coarse flat-shaded polar grid, darker under the trees. */
function forestFloor(half: number, rand: () => number): Mesh {
  const na = 30;
  const nr = 34;
  const gap = 0.012;
  const light = new Color(C.grass);
  const dark = new Color(C.grassDark);
  const color = new Color();
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= na; i++) {
    const a = -half + gap + ((2 * (half - gap)) / na) * i;
    for (let j = 0; j <= nr; j++) {
      const r = SLICE_INNER + ((SLICE_OUTER - SLICE_INNER) / nr) * j;
      const [x, z] = polar(r, a);
      const h = floorHeight(half, x, z);
      positions.push(x, 0.02 + h, z);
      uvs.push((x / SLICE_OUTER + 1) / 2, (-z / SLICE_OUTER + 1) / 2);
      color.copy(light).lerp(dark, Math.min(1, h / 2.5) * 0.8 + rand() * 0.2);
      colors.push(color.r, color.g, color.b);
      if (i < na && j < nr) {
        const p = i * (nr + 1) + j;
        const q = p + nr + 1;
        index.push(p, q, p + 1, q, q + 1, p + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return new Mesh(
    geometry,
    new MeshLambertMaterial({ vertexColors: true, flatShading: true, map: washiTexture() }),
  );
}

/**
 * Flat patch with a smooth natural outline through [angle fraction, radius] points, pushed
 * outwards by `grow` metres. Its UVs are in metres.
 */
function blob(
  outline: Point[],
  half: number,
  y: number,
  color: string,
  map: CanvasTexture | null = null,
  grow = 0,
): Mesh {
  const points = outline.map(([t, r]) => {
    const [x, z] = polar(r, t * half);
    return new Vector3(x, -z, 0);
  });
  if (grow) {
    const centre = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length);
    for (const p of points) p.add(p.clone().sub(centre).setLength(grow));
  }
  const curve = new CatmullRomCurve3(points, true, 'centripetal');
  const shape = new Shape(curve.getPoints(48).map((p) => new Vector2(p.x, p.y)));
  const geometry = new ShapeGeometry(shape).rotateX(-Math.PI / 2);
  const mesh = new Mesh(geometry, new MeshLambertMaterial({ color, map }));
  mesh.position.y = y;
  return mesh;
}

// ---------------------------------------------------------------------------------------------
// Props

/** Wooden crate with corner posts and a lid, standing on the current frame's ground. */
function crate(kit: Kit, s: number, color: string): void {
  kit.part('box', 0, 0, 0, s * 0.94, s * 0.94, s * 0.94, color);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      kit.part('box', x * s * 0.44, 0, z * s * 0.44, s * 0.14, s, s * 0.14, C.woodDark);
    }
  }
  kit
    .part('box', 0, s * 0.88, 0, s * 1.02, s * 0.12, s * 1.02, C.woodDark)
    .part('box', 0, s * 0.95, 0, s * 0.8, s * 0.08, s * 0.8, color);
}

/** The pile: crates in the middle, sacks leaning on them and a backpack. */
function supplies(kit: Kit, x0: number, z0: number): void {
  const pile = frame(x0, z0, 0.12);
  const crates: [number, number, number, number, number, string][] = [
    [-0.75, -0.35, 0, 1.4, 0.15, C.wood],
    [0.85, -0.45, 0, 1.25, -0.25, C.kraft],
    [-0.1, -0.4, 1.4, 0.85, 0.5, C.kraft],
    [0.3, 0.95, 0, 0.85, 0.35, C.wood],
    [-2.15, -0.5, 0, 0.95, -0.3, C.kraft],
  ];
  for (const [x, z, y, size, turn, color] of crates) {
    kit.at(...pile.xyz(x, z, 0.05 + y), pile.rot + turn);
    crate(kit, size, color);
  }
  // Sacks: squashed balls with a tied neck.
  for (const [x, z, s, color] of [
    [-1.25, 0.95, 1, C.sack],
    [-0.5, 1.2, 0.8, C.sackDark],
    [2.1, -0.15, 1.05, C.sack],
    [2.45, 0.75, 0.8, C.sackDark],
  ] as const) {
    kit.at(...pile.xyz(x, z, 0.05), x);
    kit
      .part('ball', 0, 0.4 * s, 0, 1.05 * s, 0.9 * s, 0.95 * s, color)
      .part('cylinder', 0, 0.76 * s, 0, 0.26 * s, 0.1 * s, 0.26 * s, C.woodDark)
      .part('cone', 0, 1.14 * s, 0, 0.42 * s, 0.32 * s, 0.42 * s, color, { x: Math.PI });
  }
  // A backpack leaning on the small crate, in pencil red, with its bedroll.
  kit.at(...pile.xyz(1.3, 1.05, 0.05), pile.rot - 0.3);
  kit
    .part('box', 0, 0, 0, 0.75, 0.85, 0.42, C.pencil)
    .part('box', 0, 0.12, 0.24, 0.5, 0.36, 0.16, C.pencilLight)
    .part('cylinder', 0.45, 0.98, 0, 0.3, 0.9, 0.3, C.sack, { z: Math.PI / 2 });
}

/** Four posts crossed by a fifth: the site's logo, lashed together with rope. */
function tallyMarks(ctx: DecorContext, kit: Kit): Mesh {
  const yaw = 0.16;
  const posts = [
    [-5.4, 15.2, 0.03],
    [-1.8, 16, -0.025],
    [1.8, 15.4, 0.02],
    [5.4, 16.2, -0.035],
  ] as const;
  const slope = 0.46;
  const length = 19;
  const middle = 8.2;
  const beamZ = 1.15;
  const part = (x: number, y: number, z: number, w: number, h: number, lean: number) => ({
    primitive: 'box' as const,
    matrix: new Matrix4().compose(
      new Vector3(x, y, z),
      new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), lean),
      new Vector3(w, h, 1.15),
    ),
  });
  const beam = slope - Math.PI / 2;
  const geometry = mergeParts([
    ...posts.map(([x, h, lean]) => part(x, -0.4, 0, 1.15, h, lean)),
    part(
      (Math.sin(beam) * length) / 2,
      middle - (Math.cos(beam) * length) / 2,
      beamZ,
      1.15,
      length,
      beam,
    ),
  ]);
  const mesh = new Mesh(geometry, accentMaterial(ctx, 0.35));
  mesh.position.set(0, 0, -TALLY_R);
  mesh.rotation.y = yaw;
  // The lashings, around each post and the beam.
  kit.at(0, 0, -TALLY_R, yaw);
  for (const [x, , lean] of posts) {
    const y = middle + x * Math.tan(slope);
    kit.part('box', x - lean * y, y - 0.75, beamZ / 2, 1.45, 1.5, 2.6, C.kraft, { z: lean });
  }
  return mesh;
}

const PHOTO_W = 3.4;
const PHOTO_H = 4.25;

/** A giant polaroid taped to a stake, facing the current frame's +Z. */
function polaroid(kit: Kit, quads: Quads, tilt: number, column: 0 | 1): void {
  const y = 3.3;
  const up = PHOTO_H / 2;
  const [dx, dy] = [-Math.sin(tilt) * up, Math.cos(tilt) * up];
  kit
    .part('box', 0, -0.2, -0.2, 0.3, y + up + 0.75, 0.24, C.woodDark)
    .part('box', -dx, y - dy, 0, PHOTO_W, PHOTO_H, 0.14, C.paper, { z: tilt });
  quads.add(kit.matrix, PHOTOS[column], 0, y, 0.08, PHOTO_W, PHOTO_H, { z: tilt });
  quads.add(kit.matrix, TAPE, dx, y + dy, 0.1, 1.9, 0.62, { z: tilt - 0.12 });
}

/** Stones, logs and a seat. Returns the rigs of the flames, pivoting at their base. */
function campfire(kit: Kit): Rig[] {
  kit.part('cylinder', 0, 0, 0, 1.7, 0.05, 1.7, C.ash);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const color = i % 2 ? C.stone : C.stoneDark;
    kit.part('rock', Math.cos(a), 0.12, Math.sin(a), 0.55, 0.4, 0.45, color, { y: a });
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.3;
    limb(kit, [Math.cos(a) * 0.75, 0.06, Math.sin(a) * 0.75], [0, 0.85, 0], 0.15, C.woodDark);
  }
  kit.part('cylinder', 1.3, 0.28, -1.7, 0.56, 2.6, 0.56, C.trunk, { z: Math.PI / 2 });
  return (
    [
      [0, 0, 0.85, 1.5, C.flame],
      [0.26, 0.1, 0.5, 1, C.flame],
      [-0.06, 0.28, 0.45, 0.95, C.flameCore],
    ] as const
  ).map(([x, z, w, h, color]) => {
    const flame = kit.rig(x, 0.08, z);
    kit.into(flame, () => kit.part('glowCone', x, 0.08, z, w, h, w, color));
    return flame;
  });
}

/** A crate hanging from a canopy by four cords. Both rigs pivot at the bottom of the crate. */
function parachute(kit: Kit): { canopy: Rig; crate: Rig } {
  const box = kit.rig();
  kit.into(box, () => crate(kit, 1, C.kraft));
  const canopy = kit.rig();
  kit.into(canopy, () => {
    kit
      .part('coneSmooth', 0, 3.6, 0, 4.4, 1.5, 4.4, C.pencilLight)
      .part('coneSmooth', 0, 4.42, 0, 2.1, 0.75, 2.1, C.paper);
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) {
        limb(kit, [x * 0.45, 1, z * 0.45], [x * 1.4, 3.65, z * 1.4], 0.05, C.graphite);
      }
    }
  });
  return { canopy, crate: box };
}

/** A pine: a trunk and three stacked cones. */
function pine(kit: Kit, s: number, rand: () => number): void {
  const shade = rand();
  const color = shade < 0.4 ? C.pine : shade < 0.75 ? C.pineDark : C.pineLight;
  kit
    .part('cylinder', 0, 0, 0, 0.6 * s, 2 * s, 0.6 * s, C.trunk)
    .part('cone', 0, 1.4 * s, 0, 4 * s, 3.4 * s, 4 * s, color)
    .part('cone', 0, 3.4 * s, 0, 3.1 * s, 3 * s, 3.1 * s, color, { y: 0.5 })
    .part('cone', 0, 5.3 * s, 0, 2.1 * s, 2.9 * s, 2.1 * s, color, { y: 1 });
}

// ---------------------------------------------------------------------------------------------
// Textures (shared, built lazily once)

let squares: CanvasTexture | null = null;

/** Squared paper: one faint ink cell per tile, over UVs in metres. */
function squaredPaper(): CanvasTexture {
  if (squares) return squares;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, size, size);
  g.globalAlpha = 0.45;
  g.fillStyle = C.ink;
  g.fillRect(0, 0, size, 5);
  g.fillRect(0, 0, 5, size);
  squares = new CanvasTexture(canvas);
  squares.colorSpace = SRGBColorSpace;
  squares.wrapS = squares.wrapT = RepeatWrapping;
  squares.repeat.setScalar(1 / 1.5);
  squares.anisotropy = 8;
  return squares;
}

const ATLAS = 512;
const cell = (x: number, y: number, w: number, h: number): AtlasCell => ({
  u0: x / ATLAS,
  u1: (x + w) / ATLAS,
  v0: 1 - (y + h) / ATLAS,
  v1: 1 - y / ATLAS,
});
const PHOTOS = [cell(0, 0, 256, 320), cell(256, 0, 256, 320)] as const;
const TAPE = cell(0, 336, 256, 84);

let atlas: CanvasTexture | null = null;

/** Two portraits like the site's cast (an initial on a flat colour) and a strip of tape. */
function paperAtlas(): CanvasTexture {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS;
  const g = canvas.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const [x, initial, color] of [
    [0, 'A', '#4653b4'],
    [256, 'C', '#8f8f8c'],
  ] as const) {
    g.fillStyle = C.paper;
    g.fillRect(x, 0, 256, 320);
    g.fillStyle = color;
    g.fillRect(x + 18, 18, 220, 238);
    g.fillStyle = '#ffffff';
    g.font = '900 120px "Helvetica Neue", Helvetica, Arial, sans-serif';
    g.fillText(initial, x + 128, 144);
  }
  // The second one is out: crossed with the red pencil.
  g.strokeStyle = C.pencil;
  g.lineWidth = 22;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(308, 56);
  g.lineTo(460, 222);
  g.moveTo(456, 50);
  g.lineTo(304, 226);
  g.stroke();
  // Yellowed tape, with lighter streaks.
  g.fillStyle = C.tape;
  g.fillRect(0, 336, 256, 84);
  g.fillStyle = 'rgba(255, 255, 255, 0.22)';
  for (const y of [346, 372, 402]) g.fillRect(0, y, 256, 7);

  atlas = new CanvasTexture(canvas);
  atlas.colorSpace = SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}
