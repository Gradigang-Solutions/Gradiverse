import {
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from 'three';
import {
  accentMaterial,
  animate,
  arc,
  type AtlasCell,
  type DecorContext,
  facing,
  frame,
  Kit,
  limb,
  mergeParts,
  type PartRotation,
  polar,
  popCycle,
  type Primitive,
  Quads,
  Rig,
  SLICE_INNER,
  SLICE_OUTER,
  washiTexture,
} from './kit.ts';

/**
 * Twitch Party — an open-air cinema where a whole audience plays the game on the big screen.
 *
 * The ground rolls in lavender waves like the site's home page. The landmark is a giant screen
 * on a stage, its frame in the accent purple lined with yellow marquee bulbs; it shows a quiz
 * round in progress with the Twitch chat answering next to it. Rows of small characters sit on
 * bean bags facing it (we see their hoods), the back rows stand and cheer with glow sticks, and
 * a few chat bubbles pop above their heads. Under the front card, a group picnics on a
 * yellow-and-purple blanket (one of them turns to wave at us); a popcorn cart on the left and
 * the "Twitch Party" sign with its balloons on the right frame the view, and two strings of
 * guinguette lights run along the sides of the audience. Behind the screen, rolling purple hills
 * dotted with lollipop trees close the view.
 */

const C = {
  // Ground: the site's waves, light in front, darker towards the screen and beyond.
  lawn: '#c7aef3',
  wave: '#ad8bea',
  waveDeep: '#8f69d4',
  hillFoot: '#7e57c2',
  hillTop: '#a987ea',
  // Site palette
  purple: '#7e57c2',
  lightPurple: '#b085f5',
  darkPurple: '#4d2c91',
  deepPurple: '#2a1d45',
  yellow: '#ffed26',
  gold: '#ffd84a',
  white: '#f7f4ff',
  // Stage
  stage: '#4d2c91',
  speaker: '#2a1d45',
  driver: '#141022',
  bulb: '#ffe45c',
  bulbWarm: '#fff4c8',
  // Props
  pole: '#3a2a5a',
  cord: '#2a1d45',
  wheel: '#2a2236',
  popcorn: '#fff3b0',
  bucket: '#f4f1ea',
  bucketStripe: '#e84a5f',
  cup: '#5ad1c8',
  trunk: '#6a4a3a',
} as const;

const HOODIES = [
  '#ffd84a',
  '#f4f1ff',
  '#4d2c91',
  '#ff7eb6',
  '#5ad1c8',
  '#7e57c2',
  '#ffa94d',
] as const;
const SKINS = ['#f1c49a', '#d9a074', '#a8704a', '#6f4a32', '#f6d3b0'] as const;
const HAIRS = ['#2b2030', '#6b4a32', '#e8c070', '#c2502e', '#1a1a22', '#b9a0ff'] as const;
const PANTS = ['#3c4f8a', '#2a2a3a', '#5a6aa0'] as const;
const POUFS = ['#ffd84a', '#7e57c2', '#b085f5', '#ff7eb6'] as const;
/** The party popper's confetti, from the site's logo. */
const CONFETTI = ['#e84a5f', '#5ad17a', '#4aa3e8', '#ffd84a', '#b085f5'] as const;
const FOLIAGE = ['#6a44b8', '#8a64d6', '#5a3aa0'] as const;

/** The screen: its distance, size (16:9) and the height of its bottom edge. */
const SCREEN_R = 62;
const SCREEN_W = 26;
const SCREEN_H = (SCREEN_W * 9) / 16;
const SCREEN_Y = 3.4;
/** The picnic under the front card. */
const PICNIC_R = 19.8;
/** The hills behind the screen: their foot, the mean radius of their crest, their peak height. */
const HILL_START = 67;
const HILL_CREST = 82;
const HILL_END = SLICE_OUTER - 1.5;
const HILL_PEAK = 11;
/** People are stylised ~1.3× life size. */
const S = 1.3;

type V3 = [number, number, number];
type Pose = 'pouf' | 'ground' | 'stand' | 'cheer' | 'wave';

interface Look {
  hoodie: string;
  skin: string;
  hair: string;
  pants: string;
  pouf: string;
  hat: 'none' | 'cap' | 'beanie' | 'ears';
  hatColor: string;
}

export function partyScreen(ctx: DecorContext): Group {
  const { rand, density } = ctx;
  const half = ctx.halfAngle;
  const A = (t: number) => t * half;
  const between = (min: number, max: number) => min + rand() * (max - min);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;
  const count = (n: number) => Math.max(1, Math.round(n * density));

  const group = new Group();
  const kit = new Kit();
  const quads = new Quads(partyAtlas());
  /** Moving people: cheerers hop, a few standing ones sway, the picnic waver waves. */
  const hoppers: Rig[] = [];
  const swayers: Rig[] = [];
  const wavers: Rig[] = [];
  const bubbleRigs: Rig[] = [];

  const taken: { x: number; z: number; r: number }[] = [];
  const isFree = (x: number, z: number, r: number) =>
    taken.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.r + r) ** 2);
  const take = (x: number, z: number, r: number) => taken.push({ x, z, r });
  const inSlice = (x: number, z: number, margin: number) => {
    const r = Math.sqrt(x * x + z * z);
    return Math.abs(Math.atan2(x, -z)) < half - margin / r && r < SLICE_OUTER - margin;
  };

  const look = (): Look => ({
    hoodie: pick(HOODIES),
    skin: pick(SKINS),
    hair: pick(HAIRS),
    pants: pick(PANTS),
    pouf: pick(POUFS),
    hat: rand() < 0.55 ? 'none' : pick(['cap', 'beanie', 'ears'] as const),
    hatColor: pick(HOODIES),
  });

  // ---- Ground: lavender waves -----------------------------------------------------------------

  group.add(
    arc(SLICE_INNER, SLICE_OUTER, -half, half, C.lawn, 0.02, washiTexture()),
    waveBand(half, (a) => 50 + 2.2 * Math.sin(a * 9 + 0.6) + 1.1 * Math.sin(a * 17), C.wave, 0.04),
    waveBand(half, (a) => 70 + 3 * Math.sin(a * 7 + 2) + 1.2 * Math.sin(a * 13), C.waveDeep, 0.06),
  );
  const hillHeight = (a: number, r: number) => hillProfile(half, a, r);
  group.add(hills(half));

  // ---- Landmark: the giant screen on its stage ------------------------------------------------

  const screen = frame(...polar(SCREEN_R, 0), facing(0));
  group.add(screenFrame(ctx, screen.xyz(0, 0, 0)));
  kit.at(...screen.xyz(0, 0, 0), screen.rot);
  stage(kit);
  quads.add(kit.matrix, SCREEN, 0, SCREEN_Y + SCREEN_H / 2, 0.03, SCREEN_W, SCREEN_H);
  for (let x = -18; x <= 18; x += 6) take(...screen.local(x, 1.5), 4.5);

  // ---- The picnic under the front card ------------------------------------------------------

  const [picnicX, picnicZ] = polar(PICNIC_R, 0);
  // Its local +Z faces the screen.
  const picnic = frame(picnicX, picnicZ, Math.PI);
  kit.at(...picnic.xyz(0, 0, 0.03), picnic.rot);
  blanket(kit);
  popcornBucket(kit, -0.15, -0.35);
  kit.part('cylinder', 0.55, 0.05, -0.75, 0.22, 0.42, 0.22, C.cup);
  kit.part('cylinder', 0.55, 0.47, -0.75, 0.24, 0.04, 0.24, C.white);
  for (const [x, z, pose, rot] of [
    [-1.2, 0.25, 'ground', 0.15],
    [0.35, 0.55, 'ground', -0.1],
    [1.35, -0.55, 'wave', Math.PI + 0.35],
  ] as const) {
    kit.at(...picnic.xyz(x, z, 0.05), picnic.rot + rot);
    const { top, arm } = person(kit, look(), pose);
    if (arm) wavers.push(arm);
    // The waver says hi in the chat.
    if (pose === 'wave') bubble(...picnic.local(x, z), top, BUBBLES[0]!);
  }
  take(picnicX, picnicZ, 3.2);

  // ---- The audience: rows facing the screen, an aisle in the middle -------------------------

  const [screenX, screenZ] = screen.local(0, 0);
  const rows = [26, 30.5, 35, 39.5, 44];
  const keep = 0.8 * Math.min(1, density);
  let bubbles = 1;
  rows.forEach((r, row) => {
    const maxX = r * Math.sin(A(0.6));
    for (const side of [-1, 1]) {
      for (let x = between(2.2, 2.8); x < maxX; x += between(2.2, 2.8)) {
        if (rand() > keep) continue;
        const px = side * x + between(-0.3, 0.3);
        const pz = -Math.sqrt(r * r - px * px) + between(-0.4, 0.4);
        if (!isFree(px, pz, 0.9)) continue;
        const standing = row >= 3 ? rand() < 0.75 : rand() < 0.12;
        const pose: Pose = standing ? (rand() < 0.4 ? 'cheer' : 'stand') : 'pouf';
        kit.at(px, 0, pz, Math.atan2(screenX - px, screenZ - pz));
        const body = kit.rig();
        const { top } = kit.into(body, () => person(kit, look(), pose));
        if (pose === 'cheer') hoppers.push(body);
        else if (pose === 'stand' && rand() < 0.5) swayers.push(body);
        take(px, pz, 0.8);
        // Not on cheerers: their raised arms would poke through the bubble.
        if (pose !== 'cheer' && bubbles < BUBBLES.length && rand() < 0.2)
          bubble(px, pz, top, BUBBLES[bubbles++]!);
      }
    }
  });

  /** A chat bubble facing the viewer, its tail tip just above the speaker's head. */
  function bubble(x: number, z: number, top: number, cell: AtlasCell): void {
    const tilt = -0.06;
    // Tail tip relative to the quad's centre, then turned by the tilt.
    const dx = (BUBBLE_TIP_U - 0.5) * BUBBLE_W;
    const dy = (0.5 - BUBBLE_TIP_V) * BUBBLE_H;
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const cx = -(dx * cos - dy * sin);
    const cy = top + 0.2 - (dx * sin + dy * cos);
    const rotY = facing(Math.atan2(x, -z));
    kit.at(x, 0, z, rotY);
    // It pops out of its tail tip.
    bubbleRigs.push(Rig.at(x, top + 0.2, z, rotY).attach(quads, quads.size));
    quads.add(kit.matrix, cell, cx, cy, 0, BUBBLE_W, BUBBLE_H, { z: tilt });
  }

  // ---- Popcorn cart on the left -------------------------------------------------------------

  {
    const angle = A(-0.6);
    const cart = frame(...polar(23, angle), facing(angle) + 0.35);
    kit.at(...cart.xyz(0, 0, 0), cart.rot);
    popcornCart(kit, quads);
    kit.at(...cart.xyz(0.4, 2.1, 0), cart.rot + Math.PI);
    person(kit, look(), 'stand');
    take(...cart.local(0, 0.3), 2.6);
  }

  // ---- The Twitch Party sign and its balloons on the right ----------------------------------

  {
    const angle = A(0.58);
    const sign = frame(...polar(24.5, angle), facing(angle) - 0.3);
    kit.at(...sign.xyz(0, 0, 0), sign.rot);
    partySign(kit, quads);
    take(...sign.local(0, 0), 2.8);
  }

  // ---- Guinguette lights along both sides of the audience -----------------------------------

  for (const side of [-1, 1]) {
    const poles = [21.5, 33, 44.5].map((r) => polar(r, side * A(0.74)));
    for (const [x, z] of poles) {
      kit.at(x, 0, z, 0);
      kit.part('cylinder', 0, 0, 0, 0.16, 5, 0.16, C.pole);
      take(x, z, 0.6);
    }
    for (let i = 1; i < poles.length; i++) {
      const [ax, az] = poles[i - 1]!;
      const [bx, bz] = poles[i]!;
      kit.at(0, 0, 0, 0);
      const n = 9;
      let prev: V3 = [ax, 4.9, az];
      for (let j = 1; j <= n; j++) {
        const t = j / n;
        const point: V3 = [
          ax + (bx - ax) * t,
          4.9 - 0.9 * Math.sin(Math.PI * t),
          az + (bz - az) * t,
        ];
        limb(kit, prev, point, 0.05, C.cord);
        if (j < n) {
          const y = point[1] - 0.2;
          kit.part('glow', point[0], y, point[2], 0.3, 0.36, 0.3, j % 2 ? C.bulb : C.bulbWarm);
        }
        prev = point;
      }
    }
  }

  // ---- Confetti on the lawn -----------------------------------------------------------------

  for (let i = 0, n = count(160); i < n; i++) {
    const [x, z] = polar(between(17, 54), between(-0.85, 0.85) * half);
    kit.at(x, 0.03, z, rand() * Math.PI);
    kit.part('box', 0, 0, 0, 0.32, 0.02, 0.14, CONFETTI[i % CONFETTI.length]!);
  }

  // ---- Lollipop trees: on the hills' front slopes, a few bushes along the edges -------------

  for (let placed = 0, tries = 0, n = count(18); placed < n && tries < 200; tries++) {
    const r = between(60, HILL_CREST - 4);
    const angle = (rand() < 0.5 ? -1 : 1) * between(A(0.4), A(0.92));
    const [x, z] = polar(r, angle);
    if (!inSlice(x, z, 3) || !isFree(x, z, 2.6)) continue;
    // Sunk a little so the trunk never floats over the slope.
    kit.at(x, Math.max(0, hillHeight(angle, r) - 0.4), z, rand() * Math.PI);
    lollipopTree(kit, between(0.85, 1.3), pick(FOLIAGE));
    take(x, z, 2.4);
    placed++;
  }
  for (let placed = 0, tries = 0, n = count(8); placed < n && tries < 120; tries++) {
    const r = between(26, 54);
    const angle = (rand() < 0.5 ? -1 : 1) * between(A(0.84), half);
    const [x, z] = polar(r, angle);
    if (!inSlice(x, z, 1.5) || !isFree(x, z, 1.4)) continue;
    const s = between(0.8, 1.2);
    kit.at(x, 0, z, rand() * Math.PI);
    kit.part('ball', 0, 0.6 * s, 0, 2.2 * s, 1.6 * s, 2.2 * s, pick(FOLIAGE));
    take(x, z, 1.3);
    placed++;
  }

  group.add(...kit.build());
  const flat = quads.build(true);
  if (flat) {
    // Chat bubbles and signs have transparent corners.
    (flat.material as MeshBasicMaterial).alphaTest = 0.5;
    group.add(flat);
  }

  const offsets = [...hoppers, ...swayers].map(() => ({
    speed: between(0.85, 1.15),
    phase: between(0, 6.3),
  }));
  const timings = bubbleRigs.map(() => ({
    shown: between(2.5, 5),
    hidden: between(1.5, 4.5),
    phase: between(0, 8),
  }));
  animate(group, (time) => {
    hoppers.forEach((body, i) => {
      const { speed, phase } = offsets[i]!;
      // Hops on the beat, with a short pause between bursts of excitement.
      const burst = Math.max(0, Math.sin(time * 0.6 * speed + phase));
      body.position.y = 0.5 * burst * Math.abs(Math.sin(time * 5.5 * speed + phase));
      body.update();
    });
    swayers.forEach((body, i) => {
      const { speed, phase } = offsets[hoppers.length + i]!;
      body.rotation.z = 0.07 * Math.sin(time * 1.8 * speed + phase);
      body.update();
    });
    for (const arm of wavers) {
      arm.rotation.z = 0.4 * Math.sin(time * 7);
      arm.update();
    }
    // Chat bubbles come and go, like messages scrolling in the chat.
    bubbleRigs.forEach((bubble, i) => {
      const { shown, hidden, phase } = timings[i]!;
      bubble.scale.setScalar(Math.max(1e-3, popCycle(time, shown, hidden, phase)));
      bubble.update();
    });
  });
  return group;
}

// ---------------------------------------------------------------------------------------------
// Ground

/** Band of the slice from a wavy inner edge `inner(angle)` to the slice's outer edge. */
function waveBand(half: number, inner: (a: number) => number, color: string, y: number): Mesh {
  const n = 48;
  const gap = 0.012;
  const positions: number[] = [];
  const point = (a: number, r: number): V3 => [Math.sin(a) * r, y, -Math.cos(a) * r];
  for (let i = 0; i < n; i++) {
    const a0 = -half + gap + ((2 * (half - gap)) / n) * i;
    const a1 = -half + gap + ((2 * (half - gap)) / n) * (i + 1);
    const p0 = point(a0, inner(a0));
    const p1 = point(a1, inner(a1));
    const q0 = point(a0, SLICE_OUTER);
    const q1 = point(a1, SLICE_OUTER);
    positions.push(...p0, ...q1, ...q0, ...p0, ...p1, ...q1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return new Mesh(geometry, new MeshLambertMaterial({ color, side: DoubleSide }));
}

/**
 * Height of the hills at angle `a`, radius `r`: a ridge whose crest wobbles in and out, with
 * a few humps along it, higher on the sides (they peek out on each side of the screen) and
 * sinking to the ground at the slice edges so they never spill into the neighbours.
 */
function hillProfile(half: number, a: number, r: number): number {
  if (r <= HILL_START || r >= HILL_END) return 0;
  const t = Math.abs(a) / half;
  const edge = 1 - t ** 4;
  const humps = 0.5 + 0.5 * Math.cos(a * 13 + 0.7);
  const sides = 0.55 + 0.45 * Math.sin(Math.min(1, t / 0.7) * (Math.PI / 2));
  const peak = (2.5 + (HILL_PEAK - 2.5) * humps * sides) * edge;
  const crest = HILL_CREST + 3 * Math.sin(a * 6 + 1);
  const rise =
    r < crest
      ? Math.sin(((r - HILL_START) / (crest - HILL_START)) * (Math.PI / 2)) ** 2
      : Math.cos(((r - crest) / (HILL_END - crest)) * (Math.PI / 2));
  return peak * rise;
}

/** The rolling purple hills behind the screen: one flat-shaded mesh, shaded by height. */
function hills(half: number): Mesh {
  const na = 44;
  const nr = 14;
  const gap = 0.012;
  const low = new Color(C.hillFoot);
  const high = new Color(C.hillTop);
  const color = new Color();
  const positions: number[] = [];
  const colors: number[] = [];
  for (let i = 0; i <= na; i++) {
    const a = -half + gap + ((2 * (half - gap)) / na) * i;
    for (let j = 0; j <= nr; j++) {
      const r = HILL_START + ((HILL_END - HILL_START) / nr) * j;
      const h = hillProfile(half, a, r);
      positions.push(Math.sin(a) * r, 0.07 + h, -Math.cos(a) * r);
      color.lerpColors(low, high, Math.min(1, h / HILL_PEAK));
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
// The screen

const UP = new Vector3(0, 1, 0);

/** A box from `a` to `b` (its base at `a`), as a matrix for `mergeParts`. */
function beam(a: V3, b: V3, thickness: number): Matrix4 {
  const direction = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const length = direction.length();
  return new Matrix4().compose(
    new Vector3(...a),
    new Quaternion().setFromUnitVectors(UP, direction.normalize()),
    new Vector3(thickness, length, thickness),
  );
}

/** The landmark: the screen's frame, legs and back braces, in the accent colour. */
function screenFrame(ctx: DecorContext, [x, y, z]: V3): Mesh {
  const m = (px: number, py: number, pz: number, sx: number, sy: number, sz: number) =>
    new Matrix4().compose(new Vector3(px, py, pz), new Quaternion(), new Vector3(sx, sy, sz));
  const parts: { primitive: Primitive; matrix: Matrix4 }[] = [
    { primitive: 'box', matrix: m(0, SCREEN_Y - 0.8, -0.45, SCREEN_W + 1.6, SCREEN_H + 1.6, 0.8) },
  ];
  for (const side of [-1, 1]) {
    const lx = side * SCREEN_W * 0.36;
    parts.push(
      { primitive: 'box', matrix: m(lx, 0, -0.6, 1.4, SCREEN_Y - 0.7, 1.4) },
      { primitive: 'box', matrix: beam([lx, 0, -7], [lx, SCREEN_Y + SCREEN_H * 0.7, -0.9], 0.8) },
      { primitive: 'box', matrix: m(lx, 0, -7.4, 1.6, 0.5, 1.6) },
    );
  }
  const mesh = new Mesh(mergeParts(parts), accentMaterial(ctx, 0.35));
  mesh.position.set(x, y, z);
  return mesh;
}

/** The stage in front of the screen, the marquee bulbs and the speaker stacks. Faces +Z. */
function stage(kit: Kit): void {
  kit
    .part('box', 0, 0, 2.4, SCREEN_W + 6, 1.0, 5, C.stage)
    .part('glowBox', 0, 0.86, 4.92, SCREEN_W + 6, 0.12, 0.2, C.yellow);
  // Marquee bulbs all around the screen.
  const top = SCREEN_Y + SCREEN_H + 0.4;
  const bottom = SCREEN_Y - 0.4;
  const left = -SCREEN_W / 2 - 0.4;
  for (let x = left; x <= -left + 0.01; x += 1.55) {
    kit.part('glow', x, top, 0, 0.32, 0.32, 0.22, C.bulb);
    kit.part('glow', x, bottom, 0, 0.32, 0.32, 0.22, C.bulb);
  }
  for (let y = bottom + 1.55; y < top - 0.5; y += 1.55) {
    kit.part('glow', left, y, 0, 0.32, 0.32, 0.22, C.bulb);
    kit.part('glow', -left, y, 0, 0.32, 0.32, 0.22, C.bulb);
  }
  // Speaker stacks on each side of the stage.
  for (const side of [-1, 1]) {
    const x = side * (SCREEN_W / 2 + 4.2);
    for (let level = 0; level < 3; level++) {
      const y = level * 2.45;
      kit.part('box', x, y, 1.6, 3.0, 2.4, 2.2, C.speaker);
      kit.part('cylinder', x, y + 1.2, 2.72, 1.6, 0.06, 1.6, C.driver, { x: Math.PI / 2 });
      // Its face stands proud of the driver's (2.78), so the two do not z-fight.
      kit.part('glowCylinder', x, y + 1.2, 2.74, 0.5, 0.06, 0.5, C.lightPurple, { x: Math.PI / 2 });
    }
  }
}

// ---------------------------------------------------------------------------------------------
// People

/**
 * A chunky character facing +Z, ~1.3× life size. Returns the height of the top of its head,
 * and for the waver the rig of its raised arm (pivoting at the shoulder).
 */
function person(kit: Kit, look: Look, pose: Pose): { top: number; arm: Rig | null } {
  const P = (
    primitive: Primitive,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    color: string,
    rotation?: PartRotation,
  ) => kit.part(primitive, x * S, y * S, z * S, sx * S, sy * S, sz * S, color, rotation);
  const L = (a: V3, b: V3, thickness: number, color: string) =>
    limb(kit, [a[0] * S, a[1] * S, a[2] * S], [b[0] * S, b[1] * S, b[2] * S], thickness * S, color);

  const seated = pose === 'pouf' || pose === 'ground';
  let head: number;
  let arm: Rig | null = null;
  if (seated) {
    const h = pose === 'pouf' ? 0.68 : 0.12;
    if (pose === 'pouf') P('ball', 0, 0.36, 0, 1.25, 0.78, 1.25, look.pouf);
    for (const side of [-1, 1]) {
      if (pose === 'pouf') {
        L([0.15 * side, h + 0.1, 0], [0.15 * side, h + 0.12, 0.5], 0.22, look.pants);
        L([0.15 * side, h + 0.12, 0.5], [0.15 * side, 0.08, 0.62], 0.2, look.pants);
      } else {
        L([0.15 * side, h + 0.1, 0], [0.18 * side, 0.12, 0.95], 0.22, look.pants);
      }
      L([0.3 * side, h + 0.7, 0], [0.22 * side, h + 0.28, 0.34], 0.17, look.hoodie);
      P('ball', 0.22 * side, h + 0.26, 0.38, 0.14, 0.14, 0.14, look.skin);
    }
    P('ball', 0, h + 0.45, -0.02, 0.64, 0.86, 0.5, look.hoodie);
    P('ball', 0, h + 0.78, -0.22, 0.38, 0.3, 0.26, look.hoodie);
    head = h + 1.08;
  } else {
    for (const side of [-1, 1]) {
      P('box', 0.13 * side, 0, 0.03, 0.2, 0.12, 0.32, C.driver);
      P('box', 0.13 * side, 0.08, 0, 0.21, 0.82, 0.24, look.pants);
    }
    P('ball', 0, 1.3, -0.01, 0.64, 0.9, 0.5, look.hoodie);
    P('ball', 0, 1.62, -0.22, 0.38, 0.3, 0.26, look.hoodie);
    head = 1.95;
    for (const side of [-1, 1]) {
      // The waver raises the arm away from its chat bubble (which opens to our right).
      const up = pose === 'cheer' || (pose === 'wave' && side === -1);
      const hand: V3 = up ? [0.55 * side, 2.45, 0.08] : [0.36 * side, 1.0, 0.06];
      const waving = pose === 'wave' && up;
      if (waving) arm = kit.rig(0.31 * side * S, 1.6 * S, 0);
      const draw = () => {
        L([0.31 * side, 1.6, 0], hand, 0.17, look.hoodie);
        P('ball', hand[0], hand[1], hand[2], 0.15, 0.15, 0.15, look.skin);
      };
      if (arm && waving) kit.into(arm, draw);
      else draw();
      if (up && pose === 'cheer') {
        P('glowCylinder', hand[0], hand[1] - 0.05, hand[2], 0.08, 0.62, 0.08, C.yellow, {
          z: -0.25 * side,
        });
      }
    }
  }
  P('ball', 0, head, 0, 0.5, 0.52, 0.5, look.skin);
  P('ball', 0, head + 0.07, -0.05, 0.54, 0.46, 0.52, look.hair);
  if (pose === 'wave') {
    // Facing us: two eyes and a smile.
    for (const side of [-1, 1])
      P('box', 0.09 * side, head + 0.02, 0.24, 0.06, 0.08, 0.02, C.driver);
    P('box', 0, head - 0.12, 0.24, 0.14, 0.03, 0.02, C.driver);
  }
  if (look.hat === 'cap') {
    P('box', 0, head + 0.12, 0, 0.54, 0.16, 0.54, look.hatColor);
    P('box', 0, head + 0.14, 0.3, 0.42, 0.04, 0.24, look.hatColor);
  } else if (look.hat === 'beanie') {
    P('ball', 0, head + 0.14, 0, 0.56, 0.4, 0.56, look.hatColor);
    P('ball', 0, head + 0.36, 0, 0.16, 0.16, 0.16, C.white);
  } else if (look.hat === 'ears') {
    // A cat-ear headset, streamer style.
    P('box', 0, head + 0.25, 0, 0.5, 0.06, 0.1, look.hatColor);
    for (const side of [-1, 1]) {
      P('cone', 0.16 * side, head + 0.24, 0, 0.18, 0.26, 0.1, look.hatColor, { z: -0.3 * side });
      P('box', 0.26 * side, head - 0.06, 0, 0.08, 0.2, 0.18, look.hatColor);
    }
  }
  const hat = { none: 0.3, cap: 0.2, beanie: 0.44, ears: 0.37 }[look.hat];
  return { top: (head + hat) * S, arm };
}

// ---------------------------------------------------------------------------------------------
// Props

/** A checked picnic blanket, centred on the frame. */
function blanket(kit: Kit): void {
  const w = 4.4;
  const d = 3.2;
  const n = 8;
  const m = 6;
  kit.part('box', 0, 0, 0, w, 0.04, d, C.gold);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      if ((i + j) % 2) continue;
      const x = -w / 2 + (i + 0.5) * (w / n);
      const z = -d / 2 + (j + 0.5) * (d / m);
      // 1.5 cm proud of the gold base and a hair narrower, so no face is flush with it.
      kit.part('box', x, 0.015, z, w / n - 0.004, 0.04, d / m - 0.004, C.purple);
    }
  }
}

/** A striped popcorn bucket. */
function popcornBucket(kit: Kit, x: number, z: number): void {
  kit.part('cylinder', x, 0.04, z, 0.62, 0.8, 0.62, C.bucket);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    kit.part(
      'box',
      x + Math.cos(a) * 0.3,
      0.04,
      z + Math.sin(a) * 0.3,
      0.1,
      0.8,
      0.04,
      C.bucketStripe,
      { y: -a + Math.PI / 2 },
    );
  }
  for (const [dx, dz, dy] of [
    [0, 0, 0.92],
    [0.14, 0.1, 0.86],
    [-0.15, 0.06, 0.87],
    [0.04, -0.16, 0.88],
    [-0.06, 0.16, 0.9],
  ] as const) {
    kit.part('ball', x + dx, dy, z + dz, 0.24, 0.2, 0.24, C.popcorn);
  }
}

/** The popcorn cart: wheels, a purple body, a lit machine and a striped awning. Faces +Z. */
function popcornCart(kit: Kit, quads: Quads): void {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      kit.part('cylinder', 1.1 * sx, 0.35, 0.86 * sz, 0.7, 0.12, 0.7, C.wheel, {
        x: Math.PI / 2,
      });
    }
  }
  kit
    .part('box', 0, 0.45, 0, 3.2, 1.2, 1.6, C.purple)
    .part('box', 0, 1.65, 0, 3.4, 0.08, 1.8, C.gold)
    .part('glowBox', 0.7, 1.73, -0.1, 1.0, 1.0, 0.8, C.popcorn)
    .part('box', 0.7, 2.73, -0.1, 1.1, 0.12, 0.9, C.bucketStripe);
  // Awning on four posts.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1])
      kit.part('cylinder', 1.55 * sx, 1.73, 0.8 * sz, 0.08, 1.5, 0.08, C.white);
  }
  for (let i = 0; i < 6; i++) {
    kit.part('box', -1.65 + (i + 0.5) * 0.55, 3.23, 0, 0.55, 0.1, 2.0, i % 2 ? C.white : C.gold);
  }
  quads.add(kit.matrix, POPCORN, 0, 1.05, 0.81, 2.8, 0.61);
}

/** The "Twitch Party" board on two posts, balloons tied to its right post. Faces +Z. */
function partySign(kit: Kit, quads: Quads): void {
  kit
    .part('cylinder', -2.1, 0, 0, 0.18, 2.9, 0.18, C.darkPurple)
    .part('cylinder', 2.1, 0, 0, 0.18, 2.9, 0.18, C.darkPurple)
    .part('box', 0, 1.6, -0.02, 4.8, 1.25, 0.1, C.darkPurple);
  quads.add(kit.matrix, SIGN, 0, 2.22, 0.05, 4.6, 1.0);
  const knot: V3 = [2.1, 2.9, 0];
  for (const [dx, dy, dz, color] of [
    [-0.2, 4.3, 0.1, C.gold],
    [0.45, 4.7, -0.15, C.lightPurple],
    [0.2, 5.25, 0.25, C.white],
    [0.85, 4.2, 0.2, C.purple],
  ] as const) {
    const balloon: V3 = [2.1 + dx, dy, dz];
    kit.part('ball', balloon[0], balloon[1], balloon[2], 0.7, 0.85, 0.7, color);
    limb(kit, knot, [balloon[0], balloon[1] - 0.42, balloon[2]], 0.025, C.white);
  }
}

function lollipopTree(kit: Kit, s: number, leaves: string): void {
  kit
    .part('cylinder', 0, 0, 0, 0.45 * s, 3 * s, 0.45 * s, C.trunk)
    .part('ball', 0, 4.2 * s, 0, 3.6 * s, 3.4 * s, 3.6 * s, leaves);
}

// ---------------------------------------------------------------------------------------------
// Atlas: the screen (a quiz round with the Twitch chat), chat bubbles and two signs.

const ATLAS_W = 1024;
const ATLAS_H = 1024;
const cell = (x: number, y: number, w: number, h: number): AtlasCell => ({
  u0: x / ATLAS_W,
  u1: (x + w) / ATLAS_W,
  v0: 1 - (y + h) / ATLAS_H,
  v1: 1 - y / ATLAS_H,
});
const SCREEN = cell(0, 0, 1024, 576);
const BUBBLE_TEXT = ['GG', 'B !', 'Canberra', '!b', '<3', 'Pog', 'ez', 'A ?'] as const;
const BUBBLES = BUBBLE_TEXT.map((_, i) =>
  cell((i % 4) * 256, 592 + Math.floor(i / 4) * 160, 240, 150),
);
/** Bubble quad size (m), and its tail tip in the cell (0..1 from the left / from the top). */
const BUBBLE_W = 2.2;
const BUBBLE_H = (BUBBLE_W * 150) / 240;
const BUBBLE_TIP_U = 36 / 240;
const BUBBLE_TIP_V = 144 / 150;
const SIGN = cell(0, 912, 512, 112);
const POPCORN = cell(512, 912, 512, 112);

let atlas: CanvasTexture | null = null;

function partyAtlas(): CanvasTexture {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const g = canvas.getContext('2d')!;
  const bold = (px: number) =>
    `900 ${px}px "Arial Black", "Helvetica Neue", Helvetica, Arial, sans-serif`;
  const plain = (px: number) => `700 ${px}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  const round = (x: number, y: number, w: number, h: number, r: number) => {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
  };
  g.textBaseline = 'middle';

  // ---- Screen: the game on the left, the chat on the right.
  const sky = g.createLinearGradient(0, 0, 0, 576);
  sky.addColorStop(0, '#9a74dc');
  sky.addColorStop(1, C.darkPurple);
  g.fillStyle = sky;
  g.fillRect(0, 0, 1024, 576);
  // The site's waves at the bottom of the game area.
  g.fillStyle = 'rgba(176, 133, 245, 0.35)';
  g.beginPath();
  g.moveTo(0, 576);
  for (let x = 0; x <= 700; x += 10) g.lineTo(x, 500 + Math.sin(x / 70) * 14);
  g.lineTo(700, 576);
  g.fill();

  g.textAlign = 'left';
  g.fillStyle = C.yellow;
  g.font = bold(34);
  g.fillText('SHOW YOUR IQ', 30, 40);
  g.textAlign = 'right';
  g.fillStyle = C.white;
  g.font = plain(26);
  g.fillText('Question 7 / 10', 670, 42);
  // Timer.
  round(30, 74, 640, 16, 8);
  g.fillStyle = 'rgba(255, 255, 255, 0.25)';
  g.fill();
  round(30, 74, 410, 16, 8);
  g.fillStyle = C.yellow;
  g.fill();
  // Question.
  round(30, 108, 640, 118, 18);
  g.fillStyle = C.white;
  g.fill();
  g.textAlign = 'center';
  g.fillStyle = C.darkPurple;
  g.font = bold(36);
  g.fillText('Quelle est la capitale', 350, 146);
  g.fillText("de l'Australie ?", 350, 190);
  // Answers: B is the one the chat goes for.
  const answers = [
    ['A', 'Sydney', '12 %'],
    ['B', 'Canberra', '71 %'],
    ['C', 'Melbourne', '9 %'],
    ['D', 'Perth', '8 %'],
  ] as const;
  answers.forEach(([letter, text, share], i) => {
    const x = 30 + (i % 2) * 330;
    const y = 246 + Math.floor(i / 2) * 120;
    const hot = letter === 'B';
    round(x, y, 310, 100, 18);
    g.fillStyle = hot ? C.yellow : C.lightPurple;
    g.fill();
    g.beginPath();
    g.arc(x + 46, y + 50, 28, 0, Math.PI * 2);
    g.fillStyle = hot ? C.darkPurple : C.yellow;
    g.fill();
    g.textAlign = 'center';
    g.fillStyle = hot ? C.yellow : C.darkPurple;
    g.font = bold(30);
    g.fillText(letter, x + 46, y + 52);
    g.textAlign = 'left';
    g.fillStyle = C.darkPurple;
    g.font = bold(28);
    g.fillText(text, x + 86, y + 52);
    g.textAlign = 'right';
    g.font = plain(22);
    g.fillText(share, x + 296, y + 80);
  });
  g.textAlign = 'center';
  g.fillStyle = C.white;
  g.font = plain(24);
  g.fillText('Répondez dans le chat : !a  !b  !c  !d', 350, 520);

  // Chat panel.
  g.fillStyle = '#18142a';
  g.fillRect(700, 0, 324, 576);
  g.fillStyle = C.darkPurple;
  g.fillRect(700, 0, 324, 60);
  g.textAlign = 'left';
  g.fillStyle = C.white;
  g.font = bold(24);
  g.fillText('CHAT', 724, 32);
  g.beginPath();
  g.arc(1000, 30, 8, 0, Math.PI * 2);
  g.fillStyle = '#ff4a5a';
  g.fill();
  const chat = [
    ['kiwi_42', '#ffd84a', '!b'],
    ['LunaPlays', '#ff7eb6', 'canberra ez'],
    ['MrPopcorn', '#5ad1c8', '!b'],
    ['zoe_tv', '#b085f5', 'sydney non ?'],
    ['xXnoobXx', '#ffa94d', '!a'],
    ['gg_wp', '#5ad17a', '!b !b !b'],
    ['Grenouille', '#4aa3e8', "c'est B"],
    ['PixelCat', '#ff7eb6', '!b'],
    ['tonton_g', '#ffd84a', 'GG le chat'],
  ] as const;
  chat.forEach(([name, color, text], i) => {
    const y = 92 + i * 54;
    g.font = bold(21);
    g.fillStyle = color;
    g.fillText(name, 720, y);
    const width = g.measureText(name).width;
    g.font = plain(21);
    g.fillStyle = C.white;
    g.fillText(`: ${text}`, 720 + width, y);
  });

  // ---- Chat bubbles: white, a purple outline and a tail pointing down at the speaker (its tip
  // is BUBBLE_TIP_U / BUBBLE_TIP_V).
  BUBBLE_TEXT.forEach((text, i) => {
    const x = (i % 4) * 256;
    const y = 592 + Math.floor(i / 4) * 160;
    // One outline: the rounded box with the tail cut into its bottom edge.
    const [l, t, r, b, k] = [x + 6, y + 6, x + 234, y + 110, 26];
    g.beginPath();
    g.moveTo(l + k, t);
    g.arcTo(r, t, r, b, k);
    g.arcTo(r, b, l, b, k);
    g.lineTo(x + 84, b);
    g.lineTo(x + 36, y + 144);
    g.lineTo(x + 44, b);
    g.arcTo(l, b, l, t, k);
    g.arcTo(l, t, r, t, k);
    g.closePath();
    g.fillStyle = C.white;
    g.fill();
    g.lineWidth = 7;
    g.lineJoin = 'round';
    g.strokeStyle = C.purple;
    g.stroke();
    g.textAlign = 'center';
    g.fillStyle = '#6238b4';
    g.font = bold(text.length > 4 ? 38 : 54);
    g.fillText(text, x + 120, y + 60);
  });

  // ---- The Twitch Party sign: yellow bubble letters on purple, and confetti.
  g.fillStyle = C.purple;
  g.fillRect(0, 912, 512, 112);
  g.strokeStyle = C.yellow;
  g.lineWidth = 6;
  g.strokeRect(5, 917, 502, 102);
  const confetti = [
    [30, 940],
    [60, 995],
    [470, 945],
    [445, 1000],
    [95, 935],
    [415, 932],
  ] as const;
  confetti.forEach(([x, y], i) => {
    g.fillStyle = CONFETTI[i % CONFETTI.length]!;
    g.fillRect(x, y, 14, 6);
  });
  g.textAlign = 'center';
  g.font = bold(54);
  g.lineJoin = 'round';
  g.lineWidth = 10;
  g.strokeStyle = C.darkPurple;
  g.strokeText('TWITCH PARTY', 256, 970);
  g.fillStyle = C.gold;
  g.fillText('TWITCH PARTY', 256, 970);

  // ---- The popcorn cart's board.
  g.fillStyle = C.bucketStripe;
  g.fillRect(512, 912, 512, 112);
  g.fillStyle = C.white;
  for (let x = 512; x < 1024; x += 64) g.fillRect(x, 912, 32, 112);
  round(560, 930, 416, 76, 16);
  g.fillStyle = C.white;
  g.fill();
  g.fillStyle = C.bucketStripe;
  g.font = bold(52);
  g.fillText('POPCORN', 768, 970);

  atlas = new CanvasTexture(canvas);
  atlas.colorSpace = SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}
