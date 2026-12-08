import {
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from 'three';
import {
  accentMaterial,
  animate,
  type AtlasCell,
  type DecorContext,
  disc,
  distanceToLine,
  facing,
  frame,
  Kit,
  limb,
  mergeParts,
  pathLine,
  type Point,
  polar,
  type Part,
  Quads,
  ribbon,
  type Rig,
  scaled,
  type Scaled,
  Swarm,
  unitBall,
  SLICE_INNER,
  SLICE_OUTER,
  type V3,
  washiTexture,
} from './kit.ts';

/**
 * Pokésino — a sunny meadow from the early Pokémon games, where a trainer camps with the three
 * Kanto starters.
 *
 * In the foreground, right under the front card, a campfire in a sandy clearing: the trainer
 * (red cap, red vest, jeans, a Poké Ball in hand) stands behind it facing us, Squirtle at his
 * side, Charmander and Bulbasaur warming up on either side. A sandy path winds from the camp to
 * the landmark, a Pokémon Center whose red roof is in the accent colour. Two patches of berry
 * trees behind small white fences frame the camp, a pond lies on the left, tufts of tall grass
 * and round trees dot the plain, and a wooden sign by the path shows the game's slot-machine
 * logo.
 *
 * The meadow is not flat: it swells gently, and towards the back it rises in grassy terraces
 * with soft rounded banks, like the one-way ledges of the routes (two steps on the right, one on the
 * left). Everything the scene is built around (camp, path, Center, pond, berry patches, sign)
 * stays on flat ground.
 */

const C = {
  grass: '#79b94a',
  grassDark: '#3f8a3a',
  grassHigh: '#9ccc5a',
  ledge: '#5f8f3a',
  tallGrass: '#2f7a3a',
  sand: '#e2c48a',
  soil: '#7a4a2c',
  soilEdge: '#5a3520',
  fence: '#f3f0e6',
  water: '#5cb4e0',
  lily: '#4f9a3c',
  stone: '#9a9a92',
  stoneDark: '#77776f',
  trunk: '#7a5236',
  log: '#6a4428',
  ash: '#3b3330',
  leaves: '#3f9a45',
  leavesLight: '#5cb54c',
  leavesDark: '#2f7d3c',
  // Pokémon Center
  wall: '#f6f1e4',
  wallBase: '#d8d0c0',
  glass: '#8fcfe8',
  frame: '#56606e',
  stripe: '#d9453c',
  // Trainer
  skin: '#f1c49a',
  hair: '#6b4a32',
  cap: '#d8343a',
  vest: '#d8403a',
  black: '#24242a',
  white: '#f4f4f0',
  jeans: '#4f9fd0',
  pack: '#e6bd3e',
  // Starters
  charmander: '#f08a3c',
  cream: '#f6e2ae',
  charEye: '#2f7d8a',
  squirtle: '#82c7dc',
  shell: '#a8683a',
  rim: '#f0dca0',
  squirtleEye: '#7a3048',
  bulbasaur: '#7ccaa6',
  spot: '#4f9a7c',
  bulb: '#5aa860',
  bulbDark: '#3f8a48',
  eyeRed: '#c8303a',
  bulbLight: '#7cc070',
  plate: '#c9a86a',
  pupil: '#1a1a22',
  // Mouths: a thin line in a darker shade of each body.
  charMouth: '#8a4a28',
  squirtleMouth: '#3f6f86',
  bulbaMouth: '#3f7a62',
  // Fire
  flame: '#ff7a2e',
  flameRed: '#f0462a',
  flameCore: '#ffd24a',
  ember: '#ffb04a',
  smoke: '#c9c6c0',
  smokeLight: '#e4e1db',
} as const;

/** Berry colours: Cheri, Pecha, Oran, Sitrus, Chesto. */
const BERRIES = ['#d8323c', '#ef86b6', '#4a7fd8', '#f0c93a', '#7a4bb0'] as const;

/** Where the camp sits: close to the viewer, under the front card. */
const CAMP_R = 18.6;
const CAMP_T = 0.02;
/** The Pokémon Center, at the end of the path. */
const CENTER_R = 64;
const CENTER_T = 0.1;
/** The pond on the left. */
const POND_R = 40;
const POND_T = -0.5;
const POND_RADIUS = 5.5;
/** Berry patches framing the camp: angle (fraction of the half-slice), distance, turn. */
const PATCHES = [
  [-0.62, 21.5, 0.25],
  [0.64, 22.5, -0.3],
] as const;
/** The Pokésino sign by the path. */
const SIGN_R = 26.5;
const SIGN_T = 0.42;
/**
 * Terraces at the back: centre (angle fraction, distance), radii across and along the view,
 * number of steps. Each step is a flat top ending in a ledge of `LEDGE` metres.
 */
const TERRACES = [
  [0.74, 60, 14, 12, 2],
  [-0.7, 62, 15, 11, 1],
] as const;
const LEDGE = 1.6;

export function pokeCamp(ctx: DecorContext): Group {
  const { rand, density } = ctx;
  const half = ctx.halfAngle;
  const A = (t: number) => t * half;
  const between = (min: number, max: number) => min + rand() * (max - min);
  const count = (n: number) => Math.max(1, Math.round(n * density));

  const group = new Group();
  const kit = new Kit();
  const quads = new Quads(signAtlas());

  const taken: { x: number; z: number; r: number }[] = [];
  const isFree = (x: number, z: number, r: number) =>
    taken.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.r + r) ** 2);
  const take = (x: number, z: number, r: number) => taken.push({ x, z, r });
  const inSlice = (x: number, z: number, margin: number) => {
    const r = Math.sqrt(x * x + z * z);
    return Math.abs(Math.atan2(x, -z)) < half - margin / r && r < SLICE_OUTER - margin;
  };

  // ---- Ground: the meadow, the camp clearing and the path to the Center ---------------------

  const [campX, campZ] = polar(CAMP_R, A(CAMP_T));
  const centerAngle = A(CENTER_T);
  const center = frame(...polar(CENTER_R, centerAngle), facing(centerAngle));
  const [doorX, doorZ] = center.local(0, 7);

  const path = pathLine([
    [campX, campZ],
    polar(27, A(0.2)),
    polar(38, A(0.24)),
    polar(48, A(0.06)),
    [doorX, doorZ],
  ]);
  const toPath = (x: number, z: number) => distanceToLine(path, x, z);

  // Where the ground must stay flat: around what the scene is built on. Each zone is (x, z,
  // radius kept flat, width of the blend back into the relief).
  const [pondX, pondZ] = polar(POND_R, A(POND_T));
  const patches = PATCHES.map(([t, r, turn]) => frame(...polar(r, A(t)), facing(A(t)) + turn));
  const [signX, signZ] = polar(SIGN_R, A(SIGN_T));
  const flatZones: [number, number, number, number][] = [
    [campX, campZ, 6.5, 6],
    [...center.local(0, 2), 15, 6],
    [pondX, pondZ, POND_RADIUS + 2.2, 4],
    ...patches.map((p): [number, number, number, number] => [...p.local(0, -0.3), 5, 4]),
    [signX, signZ, 2.5, 3],
  ];
  const flatness = (x: number, z: number) => {
    let k = smooth((toPath(x, z) - 3) / 5);
    for (const [fx, fz, radius, blend] of flatZones) {
      if (k === 0) break;
      k = Math.min(k, smooth((Math.hypot(x - fx, z - fz) - radius) / blend));
    }
    return k;
  };
  const terraces = TERRACES.map(([t, r, across, along, steps]) => {
    const [x, z] = polar(r, A(t));
    return { x, z, rot: facing(A(t)), across, along, steps };
  });
  const ground = (x: number, z: number) => meadowHeight(half, x, z, terraces, flatness);
  const steep = (x: number, z: number, d: number) => {
    const h = ground(x, z);
    return Math.max(
      Math.abs(ground(x + d, z) - h),
      Math.abs(ground(x - d, z) - h),
      Math.abs(ground(x, z + d) - h),
      Math.abs(ground(x, z - d) - h),
    );
  };

  group.add(
    meadow(half, ground),
    ribbon(path, 2.6, 0.04, C.sand),
    disc(campX, campZ, 4.6, 0.05, C.sand),
  );
  take(campX, campZ, 5.2);

  // ---- Landmark: the Pokémon Center ---------------------------------------------------------

  kit.at(...center.xyz(0, 0, 0), center.rot);
  pokemonCenter(kit, quads);
  group.add(centerRoof(ctx, center.xyz(0, 0, 0), center.rot));
  // Its forecourt, where the path ends.
  kit.at(...center.xyz(0, 7.2, 0.03), center.rot);
  kit.part('box', 0, 0, 0, 9, 0.04, 4.6, C.sand);
  take(...center.local(0, 0), 12);
  take(...center.local(0, 7.2), 4);

  // ---- The camp: a campfire, the trainer and the three starters -----------------------------

  const camp = frame(campX, campZ, facing(A(CAMP_T)));
  kit.at(campX, 0.05, campZ, camp.rot);
  const fire = campfire(kit);
  // Smoke rising from the fire, carried a little to the side by the breeze.
  const smokeFrom = new Vector3(0, 2.2, 0).applyMatrix4(kit.matrix);
  const smoke = new Swarm(unitBall, Math.max(5, Math.round(9 * density)), false);
  for (let i = 0; i < smoke.mesh.count; i++) {
    smoke.color(i, new Color(i % 2 ? C.smoke : C.smokeLight));
  }
  group.add(smoke.mesh);

  /** Heading of an object at camp-local (x, z): towards the fire, turned towards us by `toView`. */
  const heading = (x: number, z: number, toView: number) => {
    const [wx, wz] = camp.local(x, z);
    const toFire = Math.atan2(campX - wx, campZ - wz);
    const toViewer = Math.atan2(-wx, -wz);
    let delta = toViewer - toFire;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    return toFire + delta * toView;
  };
  const place = (x: number, z: number, toView: number) => {
    kit.at(...camp.xyz(x, z, 0.05), heading(x, z, toView));
    return scaled(kit);
  };

  trainer(place(1.1, -2.8, 0.85), 1.3);
  squirtle(place(-1.5, -2.4, 0.6), 1.25);
  const tail = charmander(place(-2.9, 0.2, 0.45), 1.25);
  bulbasaur(place(2.8, 0.4, 0.45), 1.25);

  // A log to sit on, behind the fire.
  kit.at(...camp.xyz(-0.2, -3.9, 0.05), camp.rot);
  kit.part('cylinder', 0, 0.22, 0, 0.5, 2.4, 0.5, C.log, { z: Math.PI / 2 });

  // ---- Berry patches framing the camp -------------------------------------------------------

  for (const patch of patches) {
    kit.at(...patch.xyz(0, 0, 0), patch.rot);
    berryPatch(kit, rand);
    take(...patch.local(0, -0.3), 4.6);
  }

  // ---- The Pokésino sign by the path ---------------------------------------------------------

  {
    const angle = A(SIGN_T);
    const [x, z] = [signX, signZ];
    kit.at(x, 0, z, facing(angle) - 0.25);
    kit
      .part('cylinder', -1.3, 0, 0, 0.16, 2.5, 0.16, C.log)
      .part('cylinder', 1.3, 0, 0, 0.16, 2.5, 0.16, C.log)
      .part('box', 0, 1.2, 0, 3.0, 1.25, 0.1, C.log);
    quads.add(kit.matrix, SIGN, 0, 1.82, 0.06, 2.85, 1.07);
    take(x, z, 2);
  }

  // ---- A pond on the left --------------------------------------------------------------------

  {
    const [x, z] = [pondX, pondZ];
    const radius = POND_RADIUS;
    group.add(disc(x, z, radius, 0.06, C.water));
    for (let i = 0, n = 16; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + between(-0.1, 0.1);
      const s = between(0.7, 1.3);
      kit.at(x + Math.cos(a) * radius, 0.05, z + Math.sin(a) * radius, rand() * Math.PI);
      kit.part('rock', 0, 0.1, 0, s * 1.4, s * 0.7, s, rand() < 0.5 ? C.stone : C.stoneDark);
    }
    for (const [dx, dz, s] of [
      [-1.6, 1.2, 1.1],
      [1.8, -0.6, 0.9],
      [0.4, 2.6, 0.7],
    ] as const) {
      kit.at(x + dx, 0.07, z + dz, rand() * Math.PI);
      kit.part('cylinder', 0, 0, 0, s, 0.04, s, C.lily);
    }
    take(x, z, radius + 1.2);
  }

  // ---- Round trees on the plain, then tall grass and flowers -------------------------------

  for (let placed = 0, tries = 0, n = count(22); placed < n && tries < 260; tries++) {
    const r = between(28, SLICE_OUTER - 3);
    const angle = rand() < 0.5 ? between(-half, A(-0.3)) : between(A(0.42), half);
    const [x, z] = polar(r, angle);
    if (!inSlice(x, z, 3) || !isFree(x, z, 2.4) || toPath(x, z) < 4) continue;
    // Not on a ledge: a trunk there would hang over the drop.
    if (steep(x, z, 1.2) > 0.35) continue;
    kit.at(x, ground(x, z) - 0.1, z, rand() * Math.PI);
    roundTree(kit, between(0.8, 1.25), rand);
    take(x, z, 2.2);
    placed++;
  }

  for (let placed = 0, tries = 0, n = count(16); placed < n && tries < 200; tries++) {
    const [x, z] = polar(between(24, 70), between(-half, half));
    if (!inSlice(x, z, 2) || !isFree(x, z, 1.6) || toPath(x, z) < 2.6) continue;
    if (steep(x, z, 1.2) > 0.35) continue;
    for (let i = 0, blades = 5 + Math.floor(rand() * 4); i < blades; i++) {
      const s = between(0.5, 0.8);
      const [bx, bz] = [x + between(-1.1, 1.1), z + between(-1.1, 1.1)];
      kit.at(bx, ground(bx, bz) - 0.05, bz, rand() * Math.PI);
      kit.part('cone', 0, 0, 0, s, s * 2.2, s, rand() < 0.5 ? C.tallGrass : C.grassDark);
    }
    take(x, z, 1.4);
    placed++;
  }

  const flowers = ['#ffffff', '#ffd84a', '#ff8fb0'] as const;
  for (let i = 0, n = count(90); i < n; i++) {
    const [x, z] = polar(between(16, 70), between(-half, half));
    if (!inSlice(x, z, 1) || !isFree(x, z, 0.3) || toPath(x, z) < 1.8) continue;
    if (steep(x, z, 0.5) > 0.2) continue;
    kit.at(x, ground(x, z) + 0.12, z, 0);
    kit.part('ball', 0, 0, 0, 0.32, 0.18, 0.32, flowers[i % flowers.length]!);
  }

  group.add(...kit.build());
  const signs = quads.build();
  if (signs) group.add(signs);

  animate(group, (time) => {
    // Flames lick up and down, each on its own rhythm, and the whole fire crackles in brightness.
    const flames = [...fire.flames, ...tail];
    flames.forEach((flame, i) => {
      const lick = Math.sin(time * (9 + i * 1.7) + i * 2.1) * 0.5 + Math.sin(time * 15.3 + i) * 0.5;
      flame.scale.set(1 - lick * 0.08, 1 + lick * 0.22, 1 - lick * 0.08);
      flame.rotation.z = 0.08 * Math.sin(time * 5.1 + i * 1.3);
      flame.update();
      flame.setBrightness(0.9 + 0.18 * Math.sin(time * 23 + i * 3.7) * Math.sin(time * 7.7 + i));
    });
    // Embers: sparks shooting up from the logs, fading out as they go.
    fire.embers.forEach((ember, i) => {
      const life = 1.3 + i * 0.25;
      const u = ((time + i * 0.47) % life) / life;
      ember.position.set(
        0.4 * Math.sin(u * 5 + i * 2) * u,
        -1.4 + u * 2.6,
        0.25 * Math.cos(u * 4 + i) * u,
      );
      ember.scale.setScalar(Math.max(1e-3, Math.min(1, u * 6) * (1 - u) * 1.4));
      ember.update();
    });
    // Smoke puffs: rise, swell and drift with the breeze, then thin out.
    const n = smoke.mesh.count;
    for (let i = 0; i < n; i++) {
      const life = 5;
      const u = ((time + (i * life) / n) % life) / life;
      const drift = u * u * 3.2;
      smoke.set(
        i,
        smokeFrom.x + drift + Math.sin(u * 6 + i) * 0.25,
        smokeFrom.y + u * 7.5,
        smokeFrom.z + Math.cos(u * 5 + i * 1.7) * 0.25,
        (0.35 + u * 1.5) * Math.min(1, u * 5) * (1 - u ** 3),
        i,
      );
    }
    smoke.commit();
  });
  return group;
}

// ---------------------------------------------------------------------------------------------
// Ground

type Terrace = { x: number; z: number; rot: number; across: number; along: number; steps: number };

function smooth(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
}

/**
 * Height of the meadow at (x, z): a gentle swell (a few crossed waves, so it never repeats the
 * same bump), plus the terraces, all flattened where `flatness` is 0, near the viewer, at the
 * slice edges and towards the stone rim.
 */
function meadowHeight(
  half: number,
  x: number,
  z: number,
  terraces: readonly Terrace[],
  flatness: (x: number, z: number) => number,
): number {
  const r = Math.hypot(x, z);
  if (r < 14) return 0;
  const k = flatness(x, z);
  if (k === 0) return 0;
  const swell =
    0.7 * Math.sin(x * 0.13 + 1.3) * Math.sin(z * 0.1 + 0.4) +
    0.45 * Math.sin((x * 0.6 + z) * 0.19 + 2.1) +
    0.3 * Math.sin((x - z * 0.4) * 0.31 + 0.7);
  let h = (swell + 0.6) * smooth((r - 14) / 18);
  for (const t of terraces) h += terraceHeight(t, x, z);
  const edge = 1 - Math.min(1, Math.abs(Math.atan2(x, -z)) / half) ** 8;
  const rim = 1 - smooth((r - (SLICE_OUTER - 9)) / 8);
  return Math.max(0, h) * k * edge * rim;
}

/**
 * A terrace: an irregular blob cut in flat steps, each ending in a soft, rounded bank.
 */
function terraceHeight(t: Terrace, x: number, z: number): number {
  const dx = x - t.x;
  const dz = z - t.z;
  if (Math.abs(dx) > 30 || Math.abs(dz) > 30) return 0;
  // Into the terrace's frame (local +Z towards the viewer).
  const c = Math.cos(t.rot);
  const s = Math.sin(t.rot);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const theta = Math.atan2(lz, lx);
  const wobble = 1 + 0.12 * Math.sin(3 * theta + t.x) + 0.07 * Math.sin(5 * theta + t.z);
  const q = Math.sqrt((lx / t.across) ** 2 + (lz / t.along) ** 2) * wobble;
  if (q >= 1) return 0;
  // 0 at the outline, `steps` at the heart; each unit is one step.
  const v = Math.min(t.steps, smooth(1 - q) * (t.steps + 0.8));
  const level = Math.floor(v);
  // A wide, rounded bank: soft enough for the grid to follow it without jagged facets.
  const bank = 0.65;
  const u = Math.min(1, (v - level) / bank);
  return (level + u * u * u * (u * (u * 6 - 15) + 10)) * LEDGE;
}

/** The meadow: one flat-shaded grid on the height field, banks a darker green, tops sunlit. */
function meadow(half: number, height: (x: number, z: number) => number): Mesh {
  const na = 72;
  const nr = 80;
  const gap = 0.012;
  const grass = new Color(C.grass);
  const high = new Color(C.grassHigh);
  const ledge = new Color(C.ledge);
  const color = new Color();
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const grid: Point[] = [];
  for (let i = 0; i <= na; i++) {
    const a = -half + gap + ((2 * (half - gap)) / na) * i;
    for (let j = 0; j <= nr; j++) {
      const r = SLICE_INNER + ((SLICE_OUTER - SLICE_INNER) / nr) * j;
      grid.push([Math.sin(a) * r, -Math.cos(a) * r]);
    }
  }
  for (const [x, z] of grid) {
    const h = height(x, z);
    positions.push(x, 0.02 + h, z);
    // Same mapping as a flat ring band, so the paper grain matches the other slices.
    uvs.push((x / SLICE_OUTER + 1) / 2, (-z / SLICE_OUTER + 1) / 2);
    const slope = Math.max(
      Math.abs(height(x + 0.6, z) - h),
      Math.abs(height(x - 0.6, z) - h),
      Math.abs(height(x, z + 0.6) - h),
      Math.abs(height(x, z - 0.6) - h),
    );
    color.copy(grass).lerp(high, Math.min(1, h / (LEDGE * 2.2)) * 0.6);
    color.lerp(ledge, smooth((slope - 0.05) / 0.35) * 0.55);
    colors.push(color.r, color.g, color.b);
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
      map: washiTexture(),
    }),
  );
}

// ---------------------------------------------------------------------------------------------
// Props

/** Returns the rigs of the flames (pivoting at their base) and of the embers. */
function campfire(kit: Kit): { flames: Rig[]; embers: Rig[] } {
  // Ash bed and a ring of stones.
  kit.part('cylinder', 0, 0, 0, 2.1, 0.05, 2.1, C.ash);
  for (let i = 0, n = 10; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    kit.part(
      'rock',
      Math.cos(a) * 1.25,
      0.14,
      Math.sin(a) * 1.25,
      0.6,
      0.42,
      0.5,
      i % 2 ? C.stone : C.stoneDark,
      { y: a },
    );
  }
  // Logs leaning together in a tent.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    limb(kit, [Math.cos(a) * 0.95, 0.08, Math.sin(a) * 0.95], [0, 1.0, 0], 0.17, C.log);
  }
  // Flames: an orange body, red tongues on the sides and a yellow core peeking out in front.
  const flames = (
    [
      [0, 0, 1.05, 1.9, C.flame, {}],
      [0.32, -0.12, 0.6, 1.25, C.flameRed, { z: -0.18 }],
      [-0.34, 0.05, 0.62, 1.4, C.flameRed, { z: 0.2 }],
      [0.05, 0.32, 0.6, 1.3, C.flameCore, {}],
      [-0.12, 0.42, 0.34, 0.8, C.flameCore, { x: 0.15 }],
    ] as const
  ).map(([x, z, w, h, color, rotation]) => {
    const flame = kit.rig(x, 0.1, z);
    kit.into(flame, () => kit.part('glowCone', x, 0.1, z, w, h, w, color, rotation));
    return flame;
  });
  const embers = (
    [
      [0.3, 2.3, 0.1],
      [-0.25, 2.6, -0.1],
      [0.05, 2.95, 0.15],
    ] as const
  ).map(([x, y, z]) => {
    const ember = kit.rig(x, y, z);
    kit.into(ember, () => kit.part('glow', x, y, z, 0.12, 0.12, 0.12, C.ember));
    return ember;
  });
  return { flames, embers };
}

/** The trainer from the first games, facing +Z, a Poké Ball above his right hand. */
function trainer(at: Scaled, s: number): void {
  const { part, bone } = at(s);
  for (const side of [-1, 1]) {
    part('box', 0.13 * side, 0, 0.03, 0.18, 0.12, 0.32, C.black);
    part('box', 0.13 * side, 0.1, 0.0, 0.17, 0.06, 0.22, C.cap);
    part('cylinder', 0.13 * side, 0.14, 0, 0.22, 0.7, 0.22, C.jeans);
  }
  part('box', 0, 0.78, 0, 0.46, 0.16, 0.25, C.jeans);
  part('box', 0, 0.9, 0, 0.42, 0.5, 0.24, C.black);
  part('box', 0, 0.92, 0, 0.47, 0.47, 0.27, C.vest);
  part('box', 0, 0.92, 0.137, 0.07, 0.45, 0.01, C.white);
  part('box', 0, 1.36, 0.0, 0.32, 0.1, 0.26, C.white);
  part('box', 0, 0.94, -0.22, 0.38, 0.44, 0.18, C.pack);
  // Arms: the left hand in a pocket, the right one forward under the Poké Ball.
  for (const side of [-1, 1]) part('ball', 0.27 * side, 1.3, 0, 0.18, 0.18, 0.18, C.black);
  bone([-0.29, 1.3, 0], [-0.31, 1.1, 0], 0.14, C.black);
  bone([-0.31, 1.1, 0], [-0.26, 0.82, 0.06], 0.1, C.skin);
  bone([0.29, 1.3, 0], [0.31, 1.1, 0.02], 0.14, C.black);
  bone([0.31, 1.1, 0.02], [0.33, 0.96, 0.08], 0.1, C.skin);
  bone([0.33, 0.96, 0.08], [0.34, 1.06, 0.34], 0.1, C.skin);
  part('ball', 0.34, 1.04, 0.28, 0.12, 0.12, 0.12, C.black);
  part('ball', 0.34, 1.1, 0.37, 0.12, 0.08, 0.12, C.skin);
  part('ball', 0.34, 1.3, 0.38, 0.15, 0.15, 0.15, C.cap);
  part('cylinder', 0.34, 1.28, 0.38, 0.16, 0.03, 0.16, C.white);
  // Blocky head like the body: face, hair sticking out under the cap, eyes, the cap.
  part('cylinder', 0, 1.38, 0, 0.12, 0.08, 0.12, C.skin);
  part('box', 0, 1.44, 0, 0.3, 0.3, 0.28, C.skin);
  part('box', 0, 1.5, -0.06, 0.33, 0.2, 0.2, C.hair);
  for (const side of [-1, 1]) {
    part('box', 0.15 * side, 1.56, 0.02, 0.06, 0.1, 0.2, C.hair, { z: 0.3 * side });
    part('box', 0.065 * side, 1.56, 0.141, 0.045, 0.07, 0.02, C.black);
  }
  part('box', 0, 1.69, -0.01, 0.34, 0.12, 0.32, C.cap);
  part('box', 0, 1.68, 0.15, 0.2, 0.1, 0.03, C.white);
  part('box', 0, 1.67, 0.2, 0.3, 0.03, 0.16, C.cap);
}

/** Eyes of a starter on each side: white, a coloured iris, a dark pupil and a highlight. */
function eyes(
  part: Part,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  iris: string,
  turn = 0,
): void {
  for (const side of [-1, 1]) {
    const rotation = { y: turn * side };
    part('ball', x * side, y, z, w, h, 0.06, C.white, rotation);
    part(
      'ball',
      (x + 0.005) * side,
      y - h * 0.08,
      z + 0.02,
      w * 0.72,
      h * 0.75,
      0.05,
      iris,
      rotation,
    );
    part(
      'ball',
      (x + 0.01) * side,
      y - h * 0.12,
      z + 0.035,
      w * 0.38,
      h * 0.42,
      0.03,
      C.pupil,
      rotation,
    );
    part('ball', (x - w * 0.12) * side, y + h * 0.16, z + 0.045, w * 0.26, w * 0.26, 0.02, C.white);
  }
}

/** Returns the rigs of the flame at the tip of its tail. */
function charmander(at: Scaled, s: number): Rig[] {
  const { part, seg, kit } = at(s);
  for (const side of [-1, 1]) {
    // One stubby leg each side, sunk into the body, and arms reaching out from it.
    part('ball', 0.14 * side, 0.16, 0.04, 0.26, 0.32, 0.32, C.charmander);
    seg([0.17 * side, 0.64, 0.04], [0.38 * side, 0.56, 0.16], 0.13, C.charmander);
  }
  part('ball', 0, 0.36, 0.0, 0.56, 0.5, 0.48, C.charmander);
  part('ball', 0, 0.58, 0.0, 0.48, 0.5, 0.42, C.charmander);
  part('ball', 0, 0.46, 0.1, 0.38, 0.5, 0.32, C.cream);
  // Big round head, a snout and a small smile.
  part('ball', 0, 1.0, 0.03, 0.6, 0.54, 0.54, C.charmander);
  part('ball', 0, 0.92, 0.15, 0.44, 0.3, 0.3, C.charmander);
  part('box', 0, 0.86, 0.285, 0.16, 0.025, 0.03, C.charMouth);
  eyes(part, 0.13, 1.06, 0.26, 0.12, 0.16, C.charEye, 0.3);
  // Tail sweeping to the side and up, a flame at its tip.
  seg([0, 0.3, -0.18], [0.18, 0.28, -0.5], 0.17, C.charmander);
  seg([0.18, 0.28, -0.5], [0.34, 0.5, -0.62], 0.13, C.charmander);
  const flame = kit.rig(0.36 * s, 0.52 * s, -0.62 * s);
  kit.into(flame, () => {
    part('glowCone', 0.36, 0.52, -0.64, 0.24, 0.5, 0.24, C.flame);
    part('glowCone', 0.36, 0.52, -0.58, 0.14, 0.32, 0.14, C.flameCore);
  });
  return [flame];
}

function squirtle(at: Scaled, s: number): void {
  const { part, seg } = at(s);
  for (const side of [-1, 1]) {
    part('ball', 0.15 * side, 0.16, 0.04, 0.26, 0.32, 0.32, C.squirtle);
    seg([0.2 * side, 0.64, 0.04], [0.4 * side, 0.5, 0.14], 0.14, C.squirtle);
  }
  // Shell, its cream rim, the body and the belly plate.
  part('ball', 0, 0.52, -0.12, 0.62, 0.7, 0.48, C.shell);
  part('ball', 0, 0.52, -0.05, 0.68, 0.74, 0.2, C.rim);
  part('ball', 0, 0.5, 0.0, 0.5, 0.66, 0.42, C.squirtle);
  part('ball', 0, 0.48, 0.08, 0.4, 0.52, 0.32, C.rim);
  for (const y of [0.4, 0.55]) part('box', 0, y, 0.235, 0.28, 0.018, 0.02, C.plate);
  part('box', 0, 0.3, 0.235, 0.018, 0.34, 0.02, C.plate);
  // Head, eyes and a small smile.
  part('ball', 0, 1.0, 0.03, 0.58, 0.52, 0.52, C.squirtle);
  part('box', 0, 0.88, 0.275, 0.12, 0.022, 0.03, C.squirtleMouth);
  eyes(part, 0.13, 1.04, 0.25, 0.13, 0.17, C.squirtleEye, 0.3);
  // Curled tail behind the shell.
  seg([0, 0.24, -0.36], [0, 0.34, -0.62], 0.2, C.squirtle);
  part('ball', 0, 0.5, -0.66, 0.2, 0.24, 0.2, C.squirtle);
  part('ball', 0, 0.62, -0.56, 0.16, 0.16, 0.16, C.squirtle);
  part('ball', 0, 0.58, -0.47, 0.11, 0.11, 0.11, C.squirtle);
}

function bulbasaur(at: Scaled, s: number): void {
  const { part } = at(s);
  for (const side of [-1, 1]) {
    for (const z of [0.14, -0.24]) {
      part('ball', 0.18 * side, 0.15, z, 0.24, 0.3, 0.26, C.bulbasaur);
    }
    part('cone', 0.22 * side, 0.78, 0.32, 0.13, 0.2, 0.1, C.bulbasaur, { z: -0.5 * side });
    // Dark spots on the flanks.
    part('ball', 0.29 * side, 0.46, 0.02, 0.04, 0.12, 0.16, C.spot);
    part('ball', 0.26 * side, 0.5, -0.24, 0.04, 0.1, 0.12, C.spot);
  }
  part('ball', 0, 0.37, -0.05, 0.62, 0.48, 0.74, C.bulbasaur);
  // Wide head, a wide smile and red eyes on the sides of the face.
  part('ball', 0, 0.6, 0.38, 0.7, 0.5, 0.52, C.bulbasaur);
  part('box', 0, 0.5, 0.625, 0.3, 0.025, 0.04, C.bulbaMouth);
  part('ball', 0.08, 0.84, 0.4, 0.13, 0.03, 0.11, C.spot);
  part('ball', -0.14, 0.81, 0.33, 0.1, 0.03, 0.09, C.spot);
  eyes(part, 0.17, 0.67, 0.58, 0.15, 0.13, C.eyeRed, 0.45);
  // The bulb: two leaf halves wrapped around a lighter heart, a pointed top.
  part('ball', 0, 0.8, -0.12, 0.5, 0.48, 0.52, C.bulbLight);
  part('ball', 0.08, 0.78, -0.12, 0.42, 0.46, 0.58, C.bulb, { z: -0.25 });
  part('ball', -0.08, 0.78, -0.12, 0.42, 0.46, 0.58, C.bulbDark, { z: 0.25 });
  part('cone', 0, 0.96, -0.12, 0.24, 0.3, 0.24, C.bulb);
}

/** A strip of tilled soil with four berry trees, a small white fence behind. Faces +Z. */
function berryPatch(kit: Kit, rand: () => number): void {
  kit.part('box', 0, 0, 0, 7.6, 0.28, 2.3, C.soilEdge).part('box', 0, 0, 0, 7.2, 0.32, 1.9, C.soil);
  for (let i = 0; i < 4; i++) {
    const x = -2.7 + i * 1.8;
    const berry = BERRIES[Math.floor(rand() * BERRIES.length)]!;
    kit
      .part('cylinder', x, 0.3, 0, 0.22, 0.6, 0.22, C.trunk)
      .part('ball', x, 1.05, 0, 1.15, 0.95, 1.1, C.leaves)
      .part('ball', x - 0.25, 1.42, 0.05, 0.75, 0.7, 0.75, C.leavesLight)
      .part('ball', x + 0.28, 1.36, -0.05, 0.7, 0.66, 0.7, C.leavesDark);
    for (let j = 0; j < 6; j++) {
      const a = (j / 6) * Math.PI * 1.4 - Math.PI * 0.2;
      const y = 0.85 + rand() * 0.75;
      kit.part(
        'ball',
        x + Math.cos(a) * 0.5,
        y,
        Math.sin(a) * 0.45 + 0.05,
        0.22,
        0.24,
        0.22,
        berry,
      );
    }
  }
  // Fence: posts and two rails.
  for (let i = 0; i <= 6; i++) kit.part('box', -3.9 + i * 1.3, 0, -1.55, 0.14, 1.0, 0.14, C.fence);
  kit
    .part('box', 0, 0.45, -1.55, 7.9, 0.1, 0.08, C.fence)
    .part('box', 0, 0.82, -1.55, 7.9, 0.1, 0.08, C.fence);
}

/** A round tree like the ones lining the routes. */
function roundTree(kit: Kit, s: number, rand: () => number): void {
  const leaves = rand() < 0.5 ? C.leaves : C.leavesDark;
  kit
    .part('cylinder', 0, 0, 0, 0.55 * s, 2.2 * s, 0.55 * s, C.trunk)
    .part('ball', 0, 3.3 * s, 0, 3.2 * s, 2.8 * s, 3.2 * s, leaves)
    .part('ball', 0, 4.6 * s, 0, 2.2 * s, 2 * s, 2.2 * s, leaves);
}

/** Walls, door, windows and signs of the Pokémon Center (its roof is the landmark). Faces +Z. */
function pokemonCenter(kit: Kit, quads: Quads): void {
  kit
    .part('box', 0, 0, 0, 18, 6.6, 10, C.wall)
    .part('box', 0, 0, 0, 18.2, 0.9, 10.2, C.wallBase)
    .part('box', 0, 5.6, 0, 18.15, 0.45, 10.15, C.stripe)
    // Sliding door, its frame and canopy.
    .part('box', 0, 0, 5.0, 5, 3.8, 0.2, C.frame)
    .part('box', 0, 0, 5.08, 4.3, 3.3, 0.1, C.glass)
    .part('box', 0, 0, 5.12, 0.1, 3.3, 0.08, C.frame);
  // Windows, two storeys.
  for (const x of [-7.2, -4.6, 4.6, 7.2]) {
    for (const y of [1.4, 3.9]) {
      kit.part('box', x, y, 5.0, 1.9, 1.5, 0.12, C.frame);
      kit.part('box', x, y + 0.1, 5.05, 1.7, 1.3, 0.1, C.glass);
    }
  }
  // A Poké Ball board standing on the eave, and the Center's name above the door.
  kit.part('box', 0, 6.95, 4.3, 4.2, 4.2, 0.4, C.wall);
  quads.add(kit.matrix, POKE_BALL, 0, 9.05, 4.52, 3.8, 3.8);
  quads.add(kit.matrix, NAME, 0, 4.85, 5.08, 8.4, 1.05);
}

/** The landmark: the Center's red hip roof and door canopy, in the accent colour. */
function centerRoof(ctx: DecorContext, [x, y, z]: V3, rotY: number): Mesh {
  const m = (px: number, py: number, pz: number, sx: number, sy: number, sz: number) =>
    new Matrix4().compose(new Vector3(px, py, pz), new Quaternion(), new Vector3(sx, sy, sz));
  const geometry = mergeParts([
    { primitive: 'box', matrix: m(0, 6.55, 0, 19.4, 0.45, 11.4) },
    { primitive: 'pyramid', matrix: m(0, 7.0, 0, 19, 3.2, 10.8) },
    { primitive: 'box', matrix: m(0, 3.8, 5.6, 6, 0.35, 1.6) },
  ]);
  const mesh = new Mesh(geometry, accentMaterial(ctx, 0.35));
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotY;
  return mesh;
}

// ---------------------------------------------------------------------------------------------
// Sign atlas: a Poké Ball, the Center's name and the game's slot-machine logo.

const ATLAS_W = 512;
const ATLAS_H = 512;
const cell = (x: number, y: number, w: number, h: number): AtlasCell => ({
  u0: x / ATLAS_W,
  u1: (x + w) / ATLAS_W,
  v0: 1 - (y + h) / ATLAS_H,
  v1: 1 - y / ATLAS_H,
});
const POKE_BALL = cell(0, 0, 256, 256);
const NAME = cell(0, 256, 512, 64);
const SIGN = cell(0, 320, 512, 192);

let atlas: CanvasTexture | null = null;

function signAtlas(): CanvasTexture {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const g = canvas.getContext('2d')!;
  const font = (px: number) =>
    `900 ${px}px "Arial Black", "Helvetica Neue", Helvetica, Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  // Poké Ball on a white board.
  g.fillStyle = C.wall;
  g.fillRect(0, 0, 256, 256);
  g.lineWidth = 14;
  g.strokeStyle = C.black;
  g.fillStyle = C.cap;
  g.beginPath();
  g.arc(128, 128, 104, Math.PI, 0);
  g.fill();
  g.fillStyle = C.white;
  g.beginPath();
  g.arc(128, 128, 104, 0, Math.PI);
  g.fill();
  g.beginPath();
  g.arc(128, 128, 104, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = C.black;
  g.fillRect(24, 120, 208, 16);
  g.beginPath();
  g.arc(128, 128, 34, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = C.white;
  g.beginPath();
  g.arc(128, 128, 20, 0, Math.PI * 2);
  g.fill();

  // The Center's name, white on red.
  g.fillStyle = C.stripe;
  g.fillRect(0, 256, 512, 64);
  g.fillStyle = C.white;
  g.font = font(40);
  g.fillText('POKéMON CENTER', 256, 290);

  // The Pokésino logo: yellow letters on red tiles, in a dark frame lit by marquee bulbs.
  g.fillStyle = '#1c1430';
  g.fillRect(0, 320, 512, 192);
  g.strokeStyle = '#ffb230';
  g.lineWidth = 8;
  g.strokeRect(10, 330, 492, 172);
  g.fillStyle = '#ffd84a';
  for (let x = 24; x < 500; x += 22) {
    g.fillRect(x, 340, 8, 8);
    g.fillRect(x, 484, 8, 8);
  }
  const letters = [...'POKéSINO'];
  const tile = 54;
  const gap = 4;
  const left = 256 - (letters.length * (tile + gap) - gap) / 2;
  g.font = font(40);
  letters.forEach((letter, i) => {
    const x = left + i * (tile + gap);
    g.fillStyle = '#e23b45';
    g.fillRect(x, 380, tile, 72);
    g.fillStyle = '#ffd84a';
    g.fillText(letter === 'é' ? 'É' : letter, x + tile / 2, 418);
  });

  atlas = new CanvasTexture(canvas);
  atlas.colorSpace = SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}
