import {
  CanvasTexture,
  CatmullRomCurve3,
  ExtrudeGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Quaternion,
  Shape,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from 'three';
import {
  accentMaterial,
  animate,
  arc,
  type AtlasCell,
  bump,
  type DecorContext,
  facing,
  frame,
  Kit,
  limb,
  mergeParts,
  polar,
  Quads,
  type Rig,
  SLICE_INNER,
  SLICE_OUTER,
  washiTexture,
} from './kit.ts';

/**
 * Kanji Battle — an old Japanese harbour at dusk, in the colours of the game (navy, crimson,
 * tatami gold, washi cream).
 *
 * The viewer stands on a stone quay: two market stalls on the sides, a row of nobori banners
 * showing the game modes, and a wooden pier leading the eye to the landmark — a vermilion torii
 * standing in the water — framed by bamboo groves and a big tanuki. Two wooded shores frame the
 * bay (funaya boathouses and a stone lighthouse on the left, a pagoda on the right) and open on
 * the sea, which ends with the slice's clean edge. Sampans and a junk with a kanji sail float on woodblock-print
 * waves.
 */

const C = {
  navy: '#1f2a4d',
  crimson: '#c8314a',
  tatami: '#d9cf98',
  washi: '#f4eedc',
  wood: '#7a5236',
  darkWood: '#4a3324',
  hull: '#6e3524',
  roof: '#3a4152',
  stone: '#a39b89',
  sand: '#d8c48d',
  stoneDark: '#7d7566',
  water: '#3f78a3',
  foam: '#dcebf0',
  land: '#6f7a4a',
  bamboo: '#9cb54f',
  leaves: '#5f8a3c',
  bambooLeaves: '#86ad4c',
  pine: '#2f5a3a',
  skin: '#e2b48c',
  straw: '#c9a45c',
  indigo: '#2b3a66',
  tanuki: '#6b4b34',
  belly: '#e8d6b3',
  lantern: '#ff8a4c',
  sailGreen: '#3d6b4f',
  fish: '#b9c4cc',
} as const;

/** Radius of the quay edge, and heights of the land and of the water. */
const QUAY = 25;
const QUAY_Y = 0.9;
const WATER_Y = 0.15;

/**
 * Natural shores, as (fraction of the half-slice, radius) control points from an end of the quay
 * out to the slice's outer edge, smoothed with a Catmull-Rom curve. Bays and promontories
 * alternate, and each shore leans outwards so the bay opens on the sea.
 */
const RIGHT_SHORE: [t: number, r: number][] = [
  [0.62, QUAY],
  [0.72, 29],
  [0.74, 36],
  [0.6, 44],
  [0.62, 50],
  [0.72, 57],
  [0.7, 65],
  [0.78, 74],
  [0.86, 84],
  [0.9, SLICE_OUTER],
];
const LEFT_SHORE: [t: number, r: number][] = [
  [-0.55, QUAY],
  [-0.66, 29],
  [-0.7, 35],
  [-0.57, 42],
  [-0.6, 49],
  [-0.72, 55],
  [-0.66, 63],
  [-0.74, 72],
  [-0.84, 83],
  [-0.9, SLICE_OUTER],
];

type Point = [x: number, z: number];

export function kanjiHarbor(ctx: DecorContext): Group {
  const { rand, density } = ctx;
  const half = ctx.halfAngle;
  /** Angle from a fraction of the half-slice (-1 = left edge, 1 = right edge). */
  const A = (t: number) => t * half;
  const between = (min: number, max: number) => min + rand() * (max - min);
  const count = (n: number) => Math.max(1, Math.round(n * density));

  const group = new Group();
  const kit = new Kit();
  const quads = new Quads(bannerAtlas());

  // ---- Ground: two shores and a paved quay around the bay, the sea underneath --------------

  const right = shoreLine(RIGHT_SHORE, A);
  const left = shoreLine(LEFT_SHORE, A);
  // Quay edge from left to right.
  const quayEdge: Point[] = [];
  for (let i = 0; i <= 16; i++) quayEdge.push(polar(QUAY, A(-0.55 + (1.17 * i) / 16)));
  // The bay, closed along the slice's outer edge: what counts as open water for placements.
  const seaEdge = arcPoints(SLICE_OUTER, A(0.9), A(-0.9), 8);
  const bay = [...quayEdge, ...right.slice(1, -1), ...seaEdge, ...left.slice(1, -1).reverse()];
  const isWater = (x: number, z: number) => insidePolygon(bay, x, z);
  const toShore = (x: number, z: number) => distanceToPolygon(bay, x, z);
  /** Inside the slice with `margin` metres to spare on every side. */
  const inSlice = (x: number, z: number, margin: number) => {
    const r = Math.sqrt(x * x + z * z);
    return Math.abs(Math.atan2(x, -z)) < half - margin / r && r < SLICE_OUTER - margin;
  };

  group.add(
    land(half, A, right, quayEdge, left),
    // The sandy quay; the bamboo groves on its sides grow in the grass.
    arc(SLICE_INNER, QUAY, A(-0.76), A(0.82), C.sand, QUAY_Y + 0.01, washiTexture()),
    arc(QUAY - 1, SLICE_OUTER, -half, half, C.water, WATER_Y, washiTexture()),
  );

  // Simple occupancy map, so objects never overlap each other.
  const taken: { x: number; z: number; r: number }[] = [];
  const isFree = (x: number, z: number, r: number) =>
    taken.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.r + r) ** 2);
  const take = (x: number, z: number, r: number) => taken.push({ x, z, r });

  // ---- Landmark: the torii in the water, at the end of the pier axis ------------------------

  const axis = A(-0.1);
  // Just past the end of the pier (which reaches r ≈ QUAY + 9.6), at 70 % of full size.
  const toriiScale = 0.7;
  const [toriiX, toriiZ] = polar(QUAY + 12.5, axis);
  group.add(torii(ctx, toriiX, toriiZ, facing(axis), toriiScale));
  kit.at(toriiX, WATER_Y, toriiZ, facing(axis));
  kit
    .part('rock', -4.6 * toriiScale, 0, 0, 1.8, 0.8, 1.8, C.stoneDark)
    .part('rock', 4.6 * toriiScale, 0, 0, 1.8, 0.8, 1.8, C.stoneDark);
  take(toriiX, toriiZ, 6.5);

  // ---- The junk, bow turned towards the viewer, its sails trimmed at an angle -------------------

  const junkAngle = A(0.24);
  const [junkX, junkZ] = polar(58, junkAngle);
  kit.at(junkX, WATER_Y - 0.3, junkZ, facing(junkAngle) - 0.4);
  const rigging = junk(kit, quads);
  take(junkX, junkZ, 11);

  // ---- The quay: one composition around the pier axis ---------------------------------------

  // Plaza frame: origin on the quay edge, local -Z towards the water, +X to the viewer's right.
  const plaza = frame(...polar(QUAY, axis), facing(axis));

  // Wooden pier on posts, a sampan moored alongside.
  kit.at(...plaza.xyz(0, 0, QUAY_Y), plaza.rot);
  // Its top stands 2 cm above the quay it rests on, so the two do not z-fight.
  kit.part('box', 0, -0.23, -4.6, 3.2, 0.25, 9.6, C.wood);
  for (const z of [-2, -5, -8.5]) {
    for (const x of [-1.4, 1.4]) {
      kit.part('cylinder', x, WATER_Y - QUAY_Y - 0.2, z, 0.3, QUAY_Y - WATER_Y, 0.3, C.darkWood);
    }
  }
  take(...plaza.local(0, -5), 4);
  kit.at(...plaza.xyz(3.5, -6.5, WATER_Y - 0.25), plaza.rot + Math.PI / 2);
  sampan(kit, () => 0.9);
  take(...plaza.local(3.5, -6.5), 3);
  for (const [x, z, turn] of [
    [0.5, -8.6, 0.3],
    [-0.7, -4.2, 2.4],
  ] as const) {
    kit.at(...plaza.xyz(x, z, QUAY_Y), plaza.rot + turn);
    person(kit, C.indigo, true);
  }

  // Stone lanterns at the head of the pier.
  for (const x of [-2.7, 2.7]) {
    kit.at(...plaza.xyz(x, 1.6, QUAY_Y), plaza.rot);
    toro(kit);
  }

  // Two nobori banners flanking the plaza, written with the game's name.
  const nobori: Rig[] = [];
  (
    [
      [-4.6, 0],
      [4.6, 3],
    ] as const
  ).forEach(([x, i]) => {
    kit.at(...plaza.xyz(x, 3.2, QUAY_Y), plaza.rot);
    kit
      .part('cylinder', 0, 0, 0, 0.12, 5.6, 0.12, C.darkWood)
      // Top rod holding the cloth.
      .part('cylinder', 0, 5.42, 0, 0.07, 1.1, 0.07, C.darkWood, { z: -Math.PI / 2 });
    // The cloth flutters around its pole.
    nobori.push(kit.rig().attach(quads, quads.size));
    quads.add(kit.matrix, NOBORI[i]!, 0.55, 3.6, 0, 1.0, 3.6);
  });

  // Two market stalls on the sides, turned towards the centre, with their customers.
  for (const side of [-1, 1] as const) {
    // Off-centre to the left, so neither stall runs into the tanuki beside it.
    const angle = A(side === -1 ? -0.6 : 0.3);
    const stallFrame = frame(...polar(18.5, angle), facing(angle) - 0.45 * side);
    kit.at(...stallFrame.xyz(0, 0, QUAY_Y), stallFrame.rot);
    stall(kit, side);
    kit.at(...stallFrame.xyz(0, -0.3, QUAY_Y), stallFrame.rot);
    person(kit, C.crimson, false);
    for (const [x, z, robe] of [
      [-0.9, 2.5, C.indigo],
      [1.0, 2.8, C.tatami],
    ] as const) {
      kit.at(...stallFrame.xyz(x, z, QUAY_Y), stallFrame.rot + Math.PI + between(-0.3, 0.3));
      // The customer nearest the viewer, at the right stall, is a samurai.
      if (side === 1 && robe === C.tatami) samurai(kit);
      else person(kit, robe, robe === C.indigo);
    }
  }
  // A passer-by on the plaza.
  kit.at(...plaza.xyz(1.9, 7.4, QUAY_Y), rand() * Math.PI * 2);
  person(kit, C.tatami, true);

  // Tanuki: a big one guarding the right bamboo grove, a small one by the left stall.
  const heads: Rig[] = [];
  for (const [t, r, size] of [
    [0.74, 19.5, 3.2],
    [-0.27, 19.5, 1.5],
  ] as const) {
    kit.at(...xyz(r, A(t), QUAY_Y), facing(A(t)) - 0.25 * Math.sign(t));
    heads.push(tanuki(kit, size));
  }

  // Bamboo groves framing the quay.
  bamboo(kit, rand, A(-0.98), A(-0.8), 16, 27, count(14));
  bamboo(kit, rand, A(0.87), A(0.98), 16, 24, count(10));

  // ---- Shores: a few funaya along the far part of the left shore, rocks along both -----------

  walkShore(left, 6.8, isWater, (p, n) => {
    const r = Math.hypot(...p);
    if (r < 44 || r > 62) return false;
    const fx = p[0] + n[0] * 2.6;
    const fz = p[1] + n[1] * 2.6;
    if (!isFree(fx, fz, 3.6)) return false;
    kit.at(fx, WATER_Y, fz, Math.atan2(n[0], n[1]));
    funaya(kit, rand);
    take(fx, fz, 3.6);
    return true;
  });

  // Landmarks of the two promontories: a stone lighthouse on the left, a pagoda on the right.
  for (const [t, r, build] of [
    [-0.8, 53, lighthouse],
    [0.84, 47, pagoda],
  ] as const) {
    const [x, z] = polar(r, A(t));
    kit.at(x, QUAY_Y, z, facing(A(t)));
    build(kit);
    take(x, z, 4.5);
  }

  for (const shore of [left, right]) {
    walkShore(shore, 3.2, isWater, (p, n) => {
      if (rand() < 0.45) return false;
      const x = p[0] + n[0] * 0.4;
      const z = p[1] + n[1] * 0.4;
      if (!inSlice(x, z, 2) || !isFree(x, z, 0.8)) return false;
      const s = between(1, 2.2);
      kit.at(x, WATER_Y, z, rand() * Math.PI);
      kit.part('rock', 0, 0.1, 0, s * 1.3, s * 0.8, s, rand() < 0.5 ? C.stoneDark : C.stone);
      return true;
    });
  }

  // Pines on the shores, clear of the quay, the water's edge and everything placed above.
  // Sample only the two side bands where the land is: far fewer rejected tries.
  for (let placed = 0, tries = 0, n = count(26); placed < n && tries < 200; tries++) {
    const r = between(QUAY + 3, SLICE_OUTER - 3);
    const angle = rand() < 0.5 ? between(-half, A(-0.55)) : between(A(0.58), half);
    const [x, z] = polar(r, angle);
    if (!inSlice(x, z, 2.5) || !isFree(x, z, 2) || isWater(x, z) || toShore(x, z) < 2.5) continue;
    kit.at(x, QUAY_Y, z, rand() * Math.PI);
    pine(kit, between(4, 7.5));
    take(x, z, 1.6);
    placed++;
  }

  // ---- Water: sampans and woodblock-print wave lines ----------------------------------------

  // Only in the near half of the bay: nothing hides behind the junk.
  for (let placed = 0, tries = 0, n = count(4); placed < n && tries < 300; tries++) {
    const [x, z] = polar(between(QUAY + 5, 48), between(-half, half));
    if (!isFree(x, z, 4) || !isWater(x, z) || toShore(x, z) < 4.5) continue;
    const angle = Math.atan2(x, -z);
    // Hulls sit a little in the water.
    kit.at(x, WATER_Y - 0.25, z, facing(angle) + between(-0.6, 0.6));
    sampan(kit, rand);
    take(x, z, 4);
    placed++;
  }
  for (let i = 0, n = count(120); i < n; i++) {
    const [x, z] = polar(between(QUAY + 1.5, SLICE_OUTER), between(-half, half));
    const length = between(1.5, 5.5);
    const reach = length * 0.65 + 1;
    if (!isFree(x, z, reach) || !isWater(x, z) || toShore(x, z) < reach) continue;
    kit.at(x, WATER_Y + 0.02, z, facing(Math.atan2(x, -z)) + between(-0.12, 0.12));
    kit.part('box', 0, 0, 0, length, 0.06, 0.32, C.foam);
    if (rand() < 0.4) kit.part('box', length * 0.3, 0, 0.9, length * 0.6, 0.06, 0.28, C.foam);
  }

  group.add(...kit.build());
  const banners = quads.build();
  if (banners) group.add(banners);

  animate(group, (time) => {
    // Sails breathing in the breeze, each on its own beat; the pennant and the nobori flap.
    rigging.sails.forEach((sail, i) => {
      sail.rotation.y = 0.05 * Math.sin(time * 0.8 + i * 1.7) + 0.02 * Math.sin(time * 2.1 + i);
      sail.update();
    });
    rigging.pennant.rotation.y = 0.3 * Math.sin(time * 3.2) + 0.12 * Math.sin(time * 7.9);
    rigging.pennant.update();
    nobori.forEach((cloth, i) => {
      cloth.rotation.y = 0.14 * Math.sin(time * 1.6 + i * 2.3) + 0.05 * Math.sin(time * 4.3 + i);
      cloth.update();
    });
    // The tanuki greet the visitors with a slow bow of the head, now and then.
    heads.forEach((head, i) => {
      const period = 6.5 + i * 1.3;
      const t = ((time + i * 2.4) % period) / 1.6;
      head.rotation.x = 0.38 * bump(t);
      head.update();
    });
  });
  return group;
}

// ---------------------------------------------------------------------------------------------
// Ground

/** Smoothed natural shore, as dense points along its control points. */
function shoreLine(points: [t: number, r: number][], A: (t: number) => number): Point[] {
  const curve = new CatmullRomCurve3(
    points.map(([t, r]) => {
      const [x, z] = polar(r, A(t));
      return new Vector3(x, 0, z);
    }),
    false,
    'centripetal',
  );
  return curve.getSpacedPoints(48).map((p): Point => [p.x, p.z]);
}

/** Points along a circle of radius `r`, from angle `from` to `to` (inclusive). */
function arcPoints(r: number, from: number, to: number, steps: number): Point[] {
  const points: Point[] = [];
  for (let i = 0; i <= steps; i++) points.push(polar(r, from + ((to - from) * i) / steps));
  return points;
}

/**
 * The land around the bay, extruded to the quay height: one outline running along the slice's
 * inner arc, up its right edge, down the right shore, along the quay, out along the left shore
 * and back down the left edge. Its side walls form the shore.
 */
function land(
  half: number,
  A: (t: number) => number,
  right: Point[],
  quayEdge: Point[],
  left: Point[],
): Mesh {
  const edge = half - 0.012; // tiny gap at the seams with the neighbouring slices
  const outline: Point[] = [
    ...arcPoints(SLICE_INNER, -edge, edge, 24),
    ...arcPoints(SLICE_OUTER, edge, A(0.9), 3),
    ...right.slice(1, -1).reverse(),
    ...quayEdge.slice().reverse(),
    ...left.slice(1, -1),
    ...arcPoints(SLICE_OUTER, A(-0.9), -edge, 3),
  ];
  // Shape space is (x, -z): after the rotation below it maps back to world (x, z).
  const shape = new Shape(outline.map(([x, z]) => new Vector2(x, -z)));
  const geometry = new ExtrudeGeometry(shape, {
    depth: QUAY_Y,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geometry.rotateX(-Math.PI / 2);
  // Group 0: top and bottom caps (grass with a paper grain), group 1: the shore walls.
  return new Mesh(geometry, [
    new MeshLambertMaterial({ color: C.land, map: washiTexture(1 / 16) }),
    new MeshLambertMaterial({ color: C.stoneDark }),
  ]);
}

/**
 * Walks the shore and calls `place` every `spacing` metres (after a successful placement) with
 * the point and the unit normal pointing into the water. `place` returns whether it placed
 * something; if not, the walk retries at the next point.
 */
function walkShore(
  shore: Point[],
  spacing: number,
  isWater: (x: number, z: number) => boolean,
  place: (p: Point, n: Point) => boolean,
): void {
  let travelled = spacing;
  for (let i = 1; i < shore.length - 1; i++) {
    const [px, pz] = shore[i - 1]!;
    const [x, z] = shore[i]!;
    const [nx, nz] = shore[i + 1]!;
    travelled += Math.hypot(x - px, z - pz);
    if (travelled < spacing) continue;
    const tx = nx - px;
    const tz = nz - pz;
    const length = Math.hypot(tx, tz) || 1;
    // Perpendicular to the shore, flipped if needed so it points into the water.
    const sign = isWater(x - (tz / length) * 1.5, z + (tx / length) * 1.5) ? 1 : -1;
    if (place([x, z], [(-tz / length) * sign, (tx / length) * sign])) travelled = 0;
  }
}
// ---------------------------------------------------------------------------------------------
// Objects. Each one is drawn in the current kit frame: origin on the ground, facing +Z.

/** Two-storey boathouse on stilts, gable end facing the water. */
function funaya(kit: Kit, rand: () => number): void {
  const w = 5 + rand();
  const d = 6;
  const deck = 1.3;
  for (const x of [-w / 2 + 0.3, w / 2 - 0.3]) {
    for (const z of [-d / 2 + 0.3, 0, d / 2 - 0.3])
      kit.part('cylinder', x, -0.3, z, 0.3, deck + 0.3, 0.3, C.darkWood);
  }
  const h = 3.4 + rand() * 0.9;
  kit
    .part('box', 0, deck, 0, w, 0.25, d + 1.4, C.darkWood)
    // Ground floor: dark boat garage. Upper floor: wood and shoji.
    .part('box', 0, deck + 0.25, -0.5, w, h * 0.45, d - 1, C.darkWood)
    .part('box', 0, deck + 0.25 + h * 0.45, 0, w, h * 0.55, d, C.wood)
    .part('box', 0, deck + 0.25 + h * 0.55, d / 2 + 0.02, w * 0.75, h * 0.3, 0.05, C.washi)
    .part('gable', 0, deck + 0.25 + h, 0, w + 0.9, 1.7, d + 1.2, C.roof)
    // Little eave over the balcony.
    .part('box', 0, deck + 0.25 + h * 0.45, d / 2 + 0.5, w + 0.4, 0.12, 1.1, C.roof);
}

/** Market stall facing +Z; its barrels and crates are stacked on the `side` (-1 left, 1 right). */
function stall(kit: Kit, side: -1 | 1): void {
  const w = 4.2;
  const d = 2.4;
  // Awning: hinged at (y 2.75, z 0.15), sloping down towards the front.
  const slope = 0.22;
  const awningAt = (z: number) => 2.75 - (z - 0.15) * Math.tan(slope);
  // Each post reaches the underside of the awning above it.
  for (const x of [-w / 2, w / 2]) {
    for (const z of [-d / 2, d / 2]) {
      kit.part('cylinder', x, 0, z, 0.14, awningAt(z), 0.14, C.darkWood);
    }
  }
  kit
    .part('box', 0, 0, d / 2 - 0.4, w - 0.3, 0.95, 0.8, C.wood)
    .part('box', 0, 0.95, d / 2 - 0.4, w - 0.4, 0.12, 0.7, C.tatami);
  // Fish on the counter.
  for (let i = 0; i < 5; i++) {
    kit.part('ball', -1.4 + i * 0.7, 1.15, d / 2 - 0.4, 0.55, 0.18, 0.22, C.fish, { y: 0.3 });
  }
  // Striped awning (crimson and cream), tilted towards the front.
  const stripes = 7;
  for (let i = 0; i < stripes; i++) {
    const x = -w / 2 + (w / stripes) * (i + 0.5);
    // Stripes overlap by 1 cm: the cream ones are a touch thicker, so the seams do not z-fight.
    const thick = i % 2 ? 0.12 : 0.1;
    kit.part(
      'box',
      x,
      2.76 - thick / 2,
      0.15,
      w / stripes + 0.01,
      thick,
      d + 1.1,
      i % 2 ? C.washi : C.crimson,
      {
        x: slope,
      },
    );
  }
  // Little noren curtain in navy, hanging straight down from the awning's front edge.
  const norenZ = 0.15 + 1.6;
  kit.part('box', 0, awningAt(norenZ) - 0.5, norenZ, w * 0.7, 0.48, 0.04, C.navy);
  // One paper lantern hanging from the awning's front edge, on the outer side.
  const lx = -side * (w / 2 - 0.3);
  const top = awningAt(norenZ);
  kit
    .part('cylinder', lx, top - 0.35, norenZ, 0.03, 0.35, 0.03, C.darkWood)
    .part('cylinder', lx, top - 0.47, norenZ, 0.36, 0.12, 0.36, C.navy)
    .part('glow', lx, top - 0.85, norenZ, 0.55, 0.75, 0.55, C.lantern);
  // Barrels and crates, neatly stacked against the stall's front outer post.
  const x0 = side * (w / 2 + 0.55);
  for (const z of [d / 2 + 0.15, d / 2 - 0.8]) {
    kit
      .part('cylinder', x0, 0, z, 0.9, 1.1, 0.9, C.wood)
      .part('cylinder', x0, 1.1, z, 0.92, 0.08, 0.92, C.darkWood);
  }
  kit
    .part('box', x0 + side * 0.95, 0, d / 2 - 0.3, 1.1, 0.8, 1.1, C.tatami)
    .part('box', x0 + side * 0.95, 0.8, d / 2 - 0.3, 0.9, 0.6, 0.9, C.wood);
}

/** A stylised figure; `x, y, z` offset it inside the current frame (e.g. on a deck). */
function person(kit: Kit, robe: string, hat: boolean, x = 0, y = 0, z = 0): void {
  const s = 1.15; // a little larger than life, so they read from 12 m up
  kit
    .part('cone', x, y, z, 0.75 * s, 1.45 * s, 0.75 * s, robe)
    .part('ball', x, y + 1.6 * s, z, 0.42 * s, 0.42 * s, 0.42 * s, C.skin);
  if (hat) kit.part('cone', x, y + 1.72 * s, z, 1.05 * s, 0.35 * s, 1.05 * s, C.straw); // kasa
}

/** A samurai: topknot, obi, and a sheathed katana at the left hip (handle forward). */
function samurai(kit: Kit): void {
  const s = 1.15;
  person(kit, C.navy, false);
  kit
    .part('ball', 0, 1.6 * s + 0.26, -0.08, 0.2, 0.2, 0.3, C.navy) // topknot
    .part('box', 0, 0.98, 0, 0.62, 0.12, 0.62, C.crimson); // obi
  // Facing +Z, the figure's left is +X. Handle forward and up, scabbard sloping back and down.
  const x = 0.34;
  limb(kit, [x, 1.0, 0.05], [x, 1.12, 0.45], 0.09, C.indigo); // handle
  kit.part('cylinder', x, 1.0, 0.05, 0.2, 0.04, 0.2, C.straw, { x: Math.PI / 2 - 0.3 }); // tsuba
  limb(kit, [x, 1.0, 0.05], [x + 0.05, 0.68, -1.0], 0.08, C.darkWood); // scabbard
}

/** Shigaraki-style tanuki: round belly, straw hat, sake bottle. */
/** Returns the rig of its head (hat included), pivoting at the neck. */
function tanuki(kit: Kit, size: number): Rig {
  const s = size / 1.7;
  kit
    .part('ball', 0, 0.55 * s, 0, 1.1 * s, 1.1 * s, 1.0 * s, C.tanuki)
    .part('ball', 0, 0.5 * s, 0.3 * s, 0.75 * s, 0.8 * s, 0.55 * s, C.belly);
  const head = kit.rig(0, 1.02 * s, 0.05 * s);
  kit.into(head, () =>
    kit
      .part('ball', 0, 1.3 * s, 0.05 * s, 0.72 * s, 0.66 * s, 0.66 * s, C.tanuki)
      .part('ball', 0, 1.24 * s, 0.36 * s, 0.32 * s, 0.24 * s, 0.24 * s, C.belly)
      .part('ball', -0.27 * s, 1.62 * s, 0, 0.2 * s, 0.24 * s, 0.14 * s, C.tanuki)
      .part('ball', 0.27 * s, 1.62 * s, 0, 0.2 * s, 0.24 * s, 0.14 * s, C.tanuki)
      .part('cone', 0, 1.55 * s, 0, 1.1 * s, 0.32 * s, 1.1 * s, C.straw),
  );
  kit
    .part('cylinder', 0.48 * s, 0.12 * s, 0.25 * s, 0.24 * s, 0.5 * s, 0.24 * s, C.washi)
    .part('box', 0, 0, 0, 1.2 * s, 0.12 * s, 1.1 * s, C.stoneDark);
  return head;
}

function toro(kit: Kit): void {
  kit
    .part('box', 0, 0, 0, 1.1, 0.3, 1.1, C.stoneDark)
    .part('cylinder', 0, 0.3, 0, 0.45, 1.2, 0.45, C.stone)
    .part('box', 0, 1.5, 0, 0.9, 0.2, 0.9, C.stone)
    .part('box', 0, 1.7, 0, 0.75, 0.7, 0.75, C.stone)
    .part('glow', 0, 2.05, 0, 0.5, 0.4, 0.8, C.lantern)
    .part('pyramid', 0, 2.4, 0, 1.4, 0.6, 1.4, C.stoneDark);
}

function pine(kit: Kit, h: number): void {
  kit
    .part('cylinder', 0, 0, 0, 0.35, h * 0.45, 0.35, C.darkWood)
    .part('cone', 0, h * 0.3, 0, h * 0.62, h * 0.45, h * 0.62, C.pine)
    .part('cone', 0, h * 0.55, 0, h * 0.42, h * 0.45, h * 0.42, C.pine);
}

/** Jōyatō: a stone lighthouse with a glowing lantern room. */
function lighthouse(kit: Kit): void {
  kit
    .part('box', 0, 0, 0, 3.2, 0.9, 3.2, C.stoneDark)
    .part('box', 0, 0.9, 0, 2.2, 0.5, 2.2, C.stone)
    .part('cylinder', 0, 1.4, 0, 1.5, 4.6, 1.5, C.stone)
    .part('box', 0, 6, 0, 2, 0.25, 2, C.stoneDark)
    .part('glow', 0, 6.8, 0, 1.3, 1.1, 1.3, C.lantern);
  for (const [x, z] of [
    [-0.75, -0.75],
    [0.75, -0.75],
    [-0.75, 0.75],
    [0.75, 0.75],
  ] as const) {
    kit.part('box', x, 6.25, z, 0.25, 1.35, 0.25, C.darkWood);
  }
  kit.part('pyramid', 0, 7.6, 0, 2.8, 1.2, 2.8, C.roof);
}

function pagoda(kit: Kit): void {
  let w = 5;
  let y = 0;
  for (let floor = 0; floor < 4; floor++) {
    kit.part('box', 0, y, 0, w * 0.6, 1.9, w * 0.6, floor === 0 ? C.crimson : C.wood);
    kit.part('pyramid', 0, y + 1.9, 0, w * 1.05, 0.9, w * 1.05, C.roof);
    y += 2.4;
    w *= 0.85;
  }
  kit.part('cylinder', 0, y, 0, 0.18, 3, 0.18, C.tatami);
}

function sampan(kit: Kit, rand: () => number): void {
  kit
    .part('box', 0, 0, 0, 5, 0.6, 1.6, C.hull)
    .part('box', 2.7, 0.15, 0, 1, 0.5, 1.3, C.hull, { z: 0.35 })
    .part('box', 0, 0.6, 0, 5, 0.08, 1.7, C.darkWood);
  if (rand() < 0.5) kit.part('gable', -0.4, 0.68, 0, 2.4, 1.1, 1.9, C.straw, { y: Math.PI / 2 });
  // Fisherman with a long oar.
  kit
    .part('cone', -1.9, 0.68, 0, 0.75, 1.5, 0.75, C.indigo)
    .part('ball', -1.9, 2.35, 0, 0.45, 0.45, 0.45, C.skin)
    .part('cone', -1.9, 2.45, 0, 1.1, 0.35, 1.1, C.straw)
    .part('cylinder', -2.4, 0.2, 0.3, 0.1, 3.8, 0.1, C.darkWood, { z: 0.65 });
}

/**
 * A big trading junk, drawn in the kit frame: length along local X, bow towards +X, deck at
 * y 2.6. Three masts with fan-shaped battened sails, a high stern castle, painted bow eyes.
 * Returns the rigs of the sails (turning on their mast) and of the pennant.
 */
function junk(kit: Kit, quads: Quads): { sails: Rig[]; pennant: Rig } {
  const DECK = 2.6;
  kit
    // Hull: keel, body, deck, and painted wales along both sides.
    .part('box', 0, -0.9, 0, 14, 1.2, 3, C.hull)
    .part('box', 0, -0.2, 0, 16, 2.6, 4.6, C.hull)
    .part('box', 0, 2.4, 0, 16.4, 0.2, 4.8, C.darkWood);
  for (const z of [-2.33, 2.33]) {
    kit
      .part('box', 0, 1.6, z, 16.1, 0.35, 0.08, C.tatami)
      .part('box', 0, 0.8, z, 15.6, 0.25, 0.08, C.crimson);
  }
  // Raised prow, bowsprit and the painted eyes that let the ship see its way.
  kit
    .part('box', 8.4, 0.7, 0, 3, 2.3, 4.2, C.hull, { z: 0.35 })
    .part('cylinder', 9.4, 2.9, 0, 0.22, 4.2, 0.22, C.darkWood, { z: -1.2 });
  for (const side of [-1, 1]) {
    kit
      .part('ball', 8.3, 1.7, side * 2.12, 0.95, 0.95, 0.15, C.washi)
      .part('ball', 8.4, 1.7, side * 2.2, 0.45, 0.45, 0.12, C.navy);
  }
  // Stern castle: two storeys, shoji windows, a tiled roof, lanterns at the eaves, the rudder.
  kit
    .part('box', -6.4, DECK, 0, 4.6, 2.4, 4.8, C.hull)
    .part('box', -6.4, DECK + 0.6, 2.44, 3.6, 1.1, 0.05, C.washi)
    .part('box', -7, DECK + 2.4, 0, 3.2, 1.6, 4.4, C.wood)
    .part('box', -7, DECK + 2.75, 2.22, 2.4, 0.9, 0.05, C.washi)
    .part('pyramid', -7, DECK + 4, 0, 4.2, 1.1, 5, C.roof)
    .part('box', -8.6, -0.2, 0, 1.2, 5, 4.9, C.hull)
    .part('box', -9.6, -1.2, 0, 1.8, 3.6, 0.25, C.darkWood);
  for (const z of [-2, 2]) {
    kit
      .part('cylinder', -8.6, DECK + 3.45, z, 0.03, 0.55, 0.03, C.darkWood)
      .part('glow', -8.6, DECK + 3.1, z, 0.55, 0.7, 0.55, C.lantern);
  }
  // Railings along the open deck.
  for (const z of [-2.3, 2.3]) {
    for (let x = -3.8; x <= 7; x += 1.35) kit.part('box', x, DECK, z, 0.12, 0.8, 0.12, C.darkWood);
    kit.part('box', 1.6, DECK + 0.75, z, 11, 0.1, 0.12, C.darkWood);
  }
  // Mid-deck pavilion, as on the Nanban screens, and a few sailors.
  kit
    .part('box', 1, DECK, 0, 3.6, 1.6, 3, C.wood)
    .part('pyramid', 1, DECK + 1.6, 0, 4.6, 1.1, 3.8, C.crimson);
  person(kit, C.indigo, true, 5.6, DECK, 0.9);
  person(kit, C.tatami, false, -3, DECK, 1.3);
  person(kit, C.indigo, true, 6.4, DECK, -1);

  // Masts and fan-shaped battened sails, trimmed at an angle to the hull. The mast sits at the
  // sail's front third, as on real junks; panels widen aft towards the top.
  const trim = 0.95;
  const along = [Math.cos(trim), -Math.sin(trim)]; // sail's horizontal axis, towards the bow
  const normal = [Math.sin(trim), Math.cos(trim)]; // its front face
  const masts = [
    { x: 7, h: 9, w: 4.2, sh: 6, color: C.washi },
    { x: 3.6, h: 15, w: 6.4, sh: 10, color: C.sailGreen },
    { x: -3.4, h: 11, w: 5, sh: 7.5, color: C.washi },
  ];
  const PANELS = 5;
  const sails: Rig[] = [];
  for (const { x, h, w, sh, color } of masts) {
    kit.part('cylinder', x, DECK, 0, 0.3, h, 0.3, C.darkWood);
    const sail = kit.rig(x, 0, 0);
    sails.push(sail);
    const bottom = DECK + h - sh - 0.5;
    const ph = sh / PANELS;
    /** Point of the sail plane, `a` metres along the sail from the mast. */
    const on = (a: number, depth: number): [number, number] => [
      x + along[0]! * a + normal[0]! * depth,
      along[1]! * a + normal[1]! * depth,
    ];
    kit.into(sail, () => {
      for (let k = 0; k < PANELS; k++) {
        const width = w * (0.78 + (0.22 * k) / (PANELS - 1));
        // Front edge (luff) fixed 30 % ahead of the mast; the panel grows aft.
        const [px, pz] = on(w * 0.3 - width / 2, -0.12);
        kit.part('box', px, bottom + k * ph, pz, width, ph - 0.02, 0.1, color, { y: trim });
        const [bx, bz] = on(w * 0.3 - width / 2, -0.04);
        kit.part('box', bx, bottom + k * ph - 0.06, bz, width + 0.3, 0.12, 0.12, C.darkWood, {
          y: trim,
        });
      }
      const [tx, tz] = on(w * 0.3 - w / 2, -0.04);
      kit.part('box', tx, bottom + sh - 0.06, tz, w + 0.3, 0.12, 0.12, C.darkWood, { y: trim });
    });
    if (color === C.sailGreen) {
      // The kanji painted on the main sail.
      const [kx, kz] = on(w * 0.3 - (w * 0.89) / 2, -0.06);
      sail.attach(quads, quads.size);
      quads.add(kit.matrix, SAIL, kx, bottom + sh / 2, kz, w * 0.6, w * 0.6, { y: trim });
    }
  }
  // Rigging from the mastheads to the bowsprit tip (13.3, 4.4) and the stern.
  const top = DECK + 15;
  rope(kit, 3.6, top, 13.2, 4.4);
  rope(kit, 3.6, top, -8.8, DECK + 4.5);
  rope(kit, 7, DECK + 9, 13.2, 4.4);
  // Pennant flying from the main masthead.
  const pennant = kit.rig(3.6, top - 0.4, 0);
  kit.into(pennant, () => kit.part('box', 3.6 + 1.2, top - 0.7, 0, 2.4, 0.6, 0.05, C.crimson));
  return { sails, pennant };
}

/** Straight line in the frame's XY plane (z = 0), from (x1, y1) to (x2, y2). */
function rope(kit: Kit, x1: number, y1: number, x2: number, y2: number): void {
  const length = Math.hypot(x2 - x1, y2 - y1);
  const angle = Math.atan2(y2 - y1, x2 - x1);
  kit.part('box', (x1 + x2) / 2, (y1 + y2) / 2, 0, length, 0.05, 0.05, C.darkWood, { z: angle });
}

/** Bamboo stalks with feathery leaf sprigs, scattered in an angular range of the quay. */
function bamboo(
  kit: Kit,
  rand: () => number,
  from: number,
  to: number,
  inner: number,
  outer: number,
  n: number,
): void {
  for (let i = 0; i < n; i++) {
    const r = inner + rand() * (outer - inner);
    const angle = from + rand() * (to - from);
    const h = 5.5 + rand() * 3;
    const lean = (rand() - 0.5) * 0.2;
    kit.at(...xyz(r, angle, QUAY_Y), rand() * Math.PI * 2);
    kit.part('cylinder', 0, 0, 0, 0.24, h, 0.24, C.bamboo, { z: lean });
    // Node rings.
    for (let y = 1.4; y < h - 0.5; y += 1.6) {
      kit.part('cylinder', -Math.sin(lean) * y, y * Math.cos(lean), 0, 0.3, 0.08, 0.3, C.leaves, {
        z: lean,
      });
    }
    // Leaf sprigs: thin, drooping blades fanning out along the top half of the stalk.
    for (let k = 0; k < 6; k++) {
      const y = h * (0.5 + 0.5 * (k / 5));
      const dir = rand() * Math.PI * 2;
      const out = 0.6;
      kit.part(
        'rock',
        -Math.sin(lean) * y + Math.cos(dir) * out,
        y * Math.cos(lean),
        Math.sin(dir) * out,
        1.5,
        0.14,
        0.42,
        k % 2 ? C.bambooLeaves : C.leaves,
        { y: -dir, z: -0.35 },
      );
    }
  }
}

/** The landmark: a vermilion torii in the accent colour, merged into one mesh. */
function torii(ctx: DecorContext, x: number, z: number, rotY: number, scale: number): Mesh {
  const m = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rz = 0) =>
    new Matrix4().compose(
      new Vector3(x, y, z),
      new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), rz),
      new Vector3(sx, sy, sz),
    );
  const geometry = mergeParts([
    { primitive: 'cylinder', matrix: m(-4.6, 0, 0, 1.1, 13.4, 1.1, 0.03) },
    { primitive: 'cylinder', matrix: m(4.6, 0, 0, 1.1, 13.4, 1.1, -0.03) },
    { primitive: 'box', matrix: m(0, 10.4, 0, 12, 0.8, 0.8) }, // nuki
    { primitive: 'box', matrix: m(0, 12.4, 0, 15, 0.9, 1.3) }, // shimaki
    { primitive: 'box', matrix: m(-7.4, 12.7, 0, 1.6, 0.8, 1.3, 0.18) }, // upturned ends
    { primitive: 'box', matrix: m(7.4, 12.7, 0, 1.6, 0.8, 1.3, -0.18) },
    { primitive: 'box', matrix: m(0, 11.2, 0, 1, 1.2, 0.6) }, // gakuzuka
  ]);
  const mesh = new Mesh(geometry, accentMaterial(ctx, 0.45));
  mesh.position.set(x, WATER_Y, z);
  mesh.scale.setScalar(scale);
  mesh.rotation.y = rotY;
  return mesh;
}

// ---------------------------------------------------------------------------------------------
// Helpers

function xyz(r: number, angle: number, y: number): [number, number, number] {
  const [x, z] = polar(r, angle);
  return [x, y, z];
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

function distanceToPolygon(polygon: Point[], x: number, z: number): number {
  // Squared distances in the loop (Math.hypot is slow in hot loops), one sqrt at the end.
  let best = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, az] = polygon[j]!;
    const [bx, bz] = polygon[i]!;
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
// Banner atlas: four nobori (the game modes) and the junk's sail, drawn once on a canvas.

const ATLAS_W = 512;
const ATLAS_H = 256;
const NOBORI: AtlasCell[] = [0, 1, 2, 3].map((i) => ({
  u0: (i * 64) / ATLAS_W,
  u1: ((i + 1) * 64) / ATLAS_W,
  v0: 0,
  v1: 1,
}));
const SAIL: AtlasCell = { u0: 0.5, u1: 1, v0: 0, v1: 1 };

let atlas: CanvasTexture | null = null;

function bannerAtlas(): CanvasTexture {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const g = canvas.getContext('2d')!;
  const font = (px: number) =>
    `600 ${px}px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", "Noto Serif CJK JP", serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  const nobori = [
    { text: '漢字', bg: C.crimson, fg: C.washi },
    { text: 'かるた', bg: C.washi, fg: C.navy },
    { text: '読み', bg: C.navy, fg: C.washi },
    { text: '戦', bg: C.washi, fg: C.crimson },
  ];
  nobori.forEach(({ text, bg, fg }, i) => {
    const x = i * 64;
    g.fillStyle = bg;
    g.fillRect(x, 0, 64, ATLAS_H);
    // Top band and side hem, as on real nobori.
    g.fillStyle = fg;
    g.globalAlpha = 0.85;
    g.fillRect(x, 0, 64, 18);
    g.fillRect(x + 58, 0, 6, ATLAS_H);
    g.globalAlpha = 1;
    const chars = [...text];
    const size = chars.length > 2 ? 46 : 54;
    const step = Math.min(64, (ATLAS_H - 40) / chars.length);
    const top = 18 + (ATLAS_H - 18 - step * chars.length) / 2;
    g.font = font(size);
    chars.forEach((c, j) => g.fillText(c, x + 29, top + step * (j + 0.5)));
  });

  // Junk sail: cream canvas, a navy 漢 inside a crimson circle.
  g.fillStyle = C.washi;
  g.fillRect(256, 0, 256, 256);
  g.strokeStyle = C.crimson;
  g.lineWidth = 12;
  g.beginPath();
  g.arc(384, 128, 104, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = C.navy;
  g.font = font(150);
  g.fillText('漢', 384, 136);

  atlas = new CanvasTexture(canvas);
  atlas.colorSpace = SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}
