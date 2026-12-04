import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Path,
  Quaternion,
  RepeatWrapping,
  Shape,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  accentMaterial,
  animate,
  arc,
  type AtlasCell,
  bump,
  type DecorContext,
  Kit,
  limb,
  polar,
  facing,
  frame,
  Quads,
  scaled,
  type Scaled,
  SLICE_INNER,
  SLICE_OUTER,
  Swarm,
} from './kit.ts';

/**
 * ScanMyNote — a money pool: a vault sunk into a riveted steel deck and filled to the brim
 * with gold coins and banknotes, for the banknote collectors' site.
 *
 * The whole slice is a deck raised above the stone disc, so the pool can be a real hollow:
 * its riveted walls drop to a surface of coins that heaps into dunes towards the back. There a
 * green vault wall closes the pool; its round door, in the accent colour, stands open on a
 * diving board, and a swimmer in an old striped bathing suit walks out of the vault, bounces
 * and dives head first into the coins, which splash up. Banknotes flutter down from the sky
 * and coins rain into the pool; glints pop on the gold.
 *
 * In the foreground, right under the front card: the pool's near edge with its ladder, money
 * bags marked with the world's currency signs on the left, and on the right the site itself —
 * a big phone on a tripod scanning a banknote laid on a table, its screen showing the match.
 */

const C = {
  deck: '#a3ad8e',
  floor: '#7f8a6c',
  poolWall: '#6d8436',
  coping: '#e7dfc8',
  wall: '#7f9a3a',
  wallSeam: '#5f7629',
  wallTop: '#9bb24e',
  opening: '#151a10',
  steel: '#b9c0c4',
  steelDark: '#7d868c',
  chrome: '#dfe6ea',
  wood: '#a5733f',
  woodDark: '#7a5230',
  gold: '#f2c33c',
  goldLight: '#fbdc6a',
  goldDeep: '#d9a223',
  goldDark: '#b88418',
  bag: '#c9ad7c',
  bagDark: '#a98d5e',
  rope: '#7a5a34',
  paper: '#efe8d2',
  band: '#c8483b',
  black: '#1c1c20',
  phone: '#2a2c31',
  white: '#f4f4f0',
  skin: '#f1c49a',
  hair: '#6b4a32',
  suitRed: '#d23a36',
  suitWhite: '#f6f1e6',
  ring: '#e8463c',
  pole: '#f4f1ea',
} as const;

/** Banknote colours: greens, blues, oranges, purples, reds and an old beige. */
const NOTES = ['#7fbf8a', '#5ea86e', '#6aa6d8', '#e9a05a', '#c98fd0', '#e57b6e', '#d9cf8a'];
const COINS = [C.gold, C.goldLight, C.goldDeep, '#c9ccd0'];

/** The deck stands above the stone disc so the pool can be a hollow. */
const DECK = 3;
/** The pool: a trapezoid along the view axis, narrow at the front, wide at the back. */
const POOL_FRONT = 21;
const POOL_BACK = 55;
const HALF_FRONT = 9.5;
const HALF_BACK = 19;
/** The vault wall behind the pool. */
const WALL_HALF = 21;
const WALL_HEIGHT = 10;
const WALL_DEPTH = 1.6;
/**
 * The deck stops just behind the wall: past it, it would stand above the disc's stone rim.
 * Beyond, the ground drops to the disc and heaps of giant gold bars close the view.
 */
const DECK_BACK = 62;
/** The round door in the wall, and the diving board coming out of it. */
const DOOR_Y = DECK + 6.5;
const DOOR_R = 3.2;
const BOARD_Y = DOOR_Y - DOOR_R + 0.3;
const BOARD_LENGTH = 6.5;
/** The board turns to the left so it reads in 3D rather than end-on. */
const BOARD_YAW = -0.55;
/** Size of the swimmer, larger than life so it reads from the viewpoint. */
const DIVER_S = 1.4;

export function moneyPool(ctx: DecorContext): Group {
  const { rand, density } = ctx;
  const half = ctx.halfAngle;
  const A = (t: number) => t * half;
  const between = (min: number, max: number) => min + rand() * (max - min);
  const count = (n: number) => Math.max(1, Math.round(n * density));

  const group = new Group();
  const kit = new Kit();
  const atlas = signAtlas();
  const quads = new Quads(atlas);
  const screens = new Quads(atlas);

  // ---- The coin surface: a height field filling the pool ------------------------------------

  /** Half-width of the pool at distance `d` along the axis (z = -d). */
  const halfAt = (d: number) =>
    HALF_FRONT + ((HALF_BACK - HALF_FRONT) * (d - POOL_FRONT)) / (POOL_BACK - POOL_FRONT);
  // Dunes: a big heap under the diving board, against the wall, and a few smaller ones.
  const mounds: { x: number; z: number; r2: number; h: number }[] = [
    { x: -2, z: -POOL_BACK + 1, r2: 8 ** 2, h: 3.0 },
    { x: -12, z: -POOL_BACK + 2, r2: 6 ** 2, h: 2.2 },
    { x: 11, z: -POOL_BACK + 1.5, r2: 7 ** 2, h: 2.6 },
  ];
  for (let i = 0; i < 5; i++) {
    const d = between(POOL_FRONT + 6, POOL_BACK - 8);
    const w = halfAt(d) - 3;
    mounds.push({ x: between(-w, w), z: -d, r2: between(3, 5.5) ** 2, h: between(0.7, 1.6) });
  }
  /** Height of the coins at (x, z), inside the pool. */
  const coinsAt = (x: number, z: number): number => {
    const d = -z;
    const v = (d - POOL_FRONT) / (POOL_BACK - POOL_FRONT);
    let h = 0.3 + 0.9 * v;
    for (const m of mounds) {
      const q = ((x - m.x) ** 2 + (z - m.z) ** 2) / m.r2;
      if (q < 4) h += m.h * Math.exp(-q * 1.4);
    }
    // Below the rim near the side and front walls, so the coins never spill over the deck.
    const side = halfAt(d) - Math.abs(x);
    const front = d - POOL_FRONT;
    return Math.min(h, DECK - 0.35 + 1.2 * Math.max(0, Math.min(side, front) - 1.5));
  };
  const inPool = (x: number, z: number, margin = 0) =>
    -z > POOL_FRONT + margin && -z < POOL_BACK - margin && Math.abs(x) < halfAt(-z) - margin;
  /** Top of whatever is at (x, z): the coins in the pool, the deck elsewhere. */
  const groundAt = (x: number, z: number) => (inPool(x, z) ? coinsAt(x, z) : DECK);

  group.add(
    deck(half),
    coinSurface(coinsAt, halfAt, rand),
    arc(DECK_BACK - 0.5, SLICE_OUTER, -half, half, C.floor, 0.02, plateTexture(48)),
  );

  // ---- Coping around the pool ---------------------------------------------------------------

  // Front, left and right edges (the wall stands on the back one).
  const edges: [number, number, number, number][] = [
    [-HALF_FRONT, -POOL_FRONT, HALF_FRONT, -POOL_FRONT],
    [-HALF_FRONT, -POOL_FRONT, -HALF_BACK, -POOL_BACK],
    [HALF_FRONT, -POOL_FRONT, HALF_BACK, -POOL_BACK],
  ];
  const middle = -(POOL_FRONT + POOL_BACK) / 2;
  for (const [ax, az, bx, bz] of edges) {
    const length = Math.hypot(bx - ax, bz - az);
    // Pushed outwards by half its width so it frames the hole without covering it.
    let nx = (bz - az) / length;
    let nz = -(bx - ax) / length;
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    if (nx * mx + nz * (mz - middle) < 0) [nx, nz] = [-nx, -nz];
    kit.at(mx + nx * 0.45, DECK, mz + nz * 0.45, Math.atan2(bx - ax, bz - az));
    kit.part('box', 0, 0, 0, 0.9, 0.16, length + 0.9, C.coping);
  }

  // ---- The vault wall, its round door (the landmark) and the diving board -------------------

  const wallZ = -POOL_BACK - WALL_DEPTH / 2;
  group.add(vaultWall(wallZ));
  kit.at(0, DECK, wallZ, 0);
  // Seams between the steel sheets and a cornice on top.
  for (let x = -WALL_HALF + 4.2; x < WALL_HALF - 1; x += 4.2) {
    if (Math.abs(x) < DOOR_R + 1.2) continue;
    kit.part('box', x, 0, WALL_DEPTH / 2, 0.28, WALL_HEIGHT, 0.12, C.wallSeam);
  }
  kit.part('box', 0, WALL_HEIGHT - 0.1, 0, WALL_HALF * 2 + 0.8, 0.6, WALL_DEPTH + 0.6, C.wallTop);
  kit.part('box', 0, 0, 0, WALL_HALF * 2 + 0.4, 0.5, WALL_DEPTH + 0.3, C.wallSeam);
  // The dark vault behind the open door, and the bolts around the frame.
  const front = -POOL_BACK + 0.02;
  kit.at(0, DOOR_Y, front, 0);
  kit.part('cylinder', 0, 0, 0, DOOR_R * 2 + 0.4, 0.04, DOOR_R * 2 + 0.4, C.opening, {
    x: Math.PI / 2,
  });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const r = DOOR_R + 0.55;
    kit.part('ball', Math.cos(a) * r, Math.sin(a) * r, 0.62, 0.3, 0.3, 0.3, C.steel);
  }
  group.add(vaultDoor(ctx, front));
  // The door's studs and its wheel, on the inner face now turned towards us.
  {
    const hinge = new Vector3(DOOR_R + 0.55, DOOR_Y, front + 0.3);
    const door = new Matrix4()
      .makeTranslation(hinge.x, hinge.y, hinge.z)
      .multiply(new Matrix4().makeRotationY(DOOR_OPEN))
      .multiply(new Matrix4().makeTranslation(-(DOOR_R + 0.55), 0, 0.45));
    const p = new Vector3();
    const at = (x: number, y: number, z: number) => p.set(x, y, z).applyMatrix4(door);
    // A cylinder's axis along the door's normal; a box lying in the door's plane.
    const normal = { y: DOOR_OPEN - Math.PI / 2, z: Math.PI / 2 };
    kit.at(0, 0, 0, 0);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const q = at(Math.cos(a) * 2.4, Math.sin(a) * 2.4, -0.45);
      kit.part('cylinder', q.x, q.y, q.z, 0.4, 0.3, 0.4, C.steel, normal);
    }
    const hub = at(0, 0, -0.45);
    kit.part('cylinder', hub.x, hub.y, hub.z, 0.8, 0.5, 0.8, C.steelDark, normal);
    const wheel = at(0, 0, -0.85);
    for (let i = 0; i < 3; i++) {
      kit.part('box', wheel.x, wheel.y, wheel.z, 2.8, 0.2, 0.2, C.steel, {
        y: DOOR_OPEN,
        z: (i / 3) * Math.PI,
      });
    }
    // Two hinges holding it to the frame.
    kit.at(hinge.x, 0, hinge.z, 0);
    for (const dy of [-1.6, 1.6])
      kit.part('box', 0, DOOR_Y + dy - 0.35, 0, 0.7, 0.7, 0.7, C.steelDark);
  }

  // Diving board: a plank on the door sill, held by two brackets, its tip flexing.
  kit.at(0, BOARD_Y, front, BOARD_YAW);
  const board = kit.rig(0, 0, 0);
  kit.into(board, () => {
    kit.part('box', 0, -0.16, BOARD_LENGTH / 2 - 0.3, 1.05, 0.16, BOARD_LENGTH + 0.6, C.wood);
    kit.part('box', 0, -0.2, BOARD_LENGTH - 0.05, 1.05, 0.06, 0.08, C.woodDark);
  });
  for (const x of [-0.4, 0.4]) {
    limb(kit, [x, -2.2, 0], [x, -0.18, 2.4], 0.16, C.steelDark);
  }
  // A ladder from the coins up to the sill, along the wall.
  {
    const x0 = 1.6;
    const foot = coinsAt(x0, front - 0.4) - 0.3;
    kit.at(x0, 0, front + 0.35, 0);
    for (const dx of [-0.35, 0.35]) {
      kit.part('box', dx, foot, 0, 0.1, BOARD_Y - foot, 0.1, C.steelDark);
    }
    for (let y = foot + 0.4; y < BOARD_Y - 0.1; y += 0.45) {
      kit.part('box', 0, y, 0, 0.7, 0.07, 0.07, C.steel);
    }
  }

  // ---- The swimmer: walks out of the vault, bounces and dives --------------------------------

  const tipX = Math.sin(BOARD_YAW) * (BOARD_LENGTH - 0.6);
  const tipZ = front + Math.cos(BOARD_YAW) * (BOARD_LENGTH - 0.6);
  kit.at(tipX, BOARD_Y, tipZ, BOARD_YAW);
  const walker = kit.rig(0, 1.0 * DIVER_S, 0);
  kit.into(walker, () => swimmer(scaled(kit), DIVER_S, false));
  // The diving pose is built out of sight under the stone disc; the tick brings it up.
  const HIDE = 12;
  kit.at(tipX, BOARD_Y - HIDE, tipZ, BOARD_YAW);
  const diver = kit.rig(0, 1.0 * DIVER_S, 0);
  kit.into(diver, () => swimmer(scaled(kit), DIVER_S, true));

  // ---- In the pool: gold bars, a swim ring, a depth gauge, coins and notes lying around -----

  // Gold bars stacked at the foot of the wall, left of the board.
  {
    const x0 = -7;
    const z0 = -POOL_BACK + 2.4;
    const y0 = coinsAt(x0, z0) - 0.15;
    kit.at(x0, y0, z0, 0.15);
    goldBars(kit, 4);
  }
  // A swim ring floating on the coins.
  {
    const [x, z] = [5.5, -33];
    kit.at(x, coinsAt(x, z) + 0.05, z, 0.4);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      kit.part(
        'cylinder',
        Math.cos(a) * 1.0,
        0.25,
        Math.sin(a) * 1.0,
        0.55,
        0.62,
        0.55,
        i % 3 ? C.ring : C.white,
        {
          x: Math.PI / 2,
          z: -a + Math.PI / 2,
        },
      );
    }
  }
  // The depth gauge: a striped pole standing in the coins, its sign on top.
  {
    const [x, z] = [-10.5, -31];
    const foot = coinsAt(x, z) - 0.4;
    kit.at(x, 0, z, facing(Math.atan2(x, -z)));
    for (let i = 0; i < 9; i++) {
      kit.part('cylinder', 0, foot + i * 0.8, 0, 0.32, 0.8, 0.32, i % 2 ? C.band : C.pole);
    }
    const top = foot + 9 * 0.8;
    kit.part('box', 0, top - 0.2, 0, 2.7, 1.0, 0.12, C.woodDark);
    quads.add(kit.matrix, DEPTH, 0, top + 0.3, 0.07, 2.5, 0.85);
  }
  // Loose coins and notes on the surface.
  const loose = (n: number, place: (x: number, z: number, y: number) => void) => {
    for (let i = 0; i < n; i++) {
      const d = between(POOL_FRONT + 1.5, POOL_BACK - 1);
      const w = halfAt(d) - 1;
      const x = between(-w, w);
      place(x, -d, coinsAt(x, -d));
    }
  };
  loose(count(70), (x, z, y) => {
    kit.at(x, y, z, rand() * Math.PI);
    kit.part('cylinder', 0, 0, 0, 0.75, 0.08, 0.75, COINS[Math.floor(rand() * 3)]!, {
      x: between(-0.5, 0.5),
      z: between(-0.5, 0.5),
    });
  });
  loose(count(34), (x, z, y) => {
    kit.at(x, y + 0.02, z, rand() * Math.PI);
    kit.part('box', 0, 0, 0, 1.5, 0.04, 0.75, NOTES[Math.floor(rand() * NOTES.length)]!, {
      x: between(-0.25, 0.25),
      z: between(-0.25, 0.25),
    });
  });
  loose(count(5), (x, z, y) => {
    kit.at(x, y - 0.1, z, rand() * Math.PI);
    bundle(kit, NOTES[Math.floor(rand() * NOTES.length)]!, between(-0.3, 0.3));
  });

  // ---- The pool's near edge: a ladder into the coins -----------------------------------------

  for (const x of [3.2, 4.6]) {
    const edge = -POOL_FRONT;
    const into = coinsAt(x, edge - 1.2);
    kit.at(x, 0, 0, 0);
    limb(kit, [0, DECK, edge + 0.9], [0, DECK + 1.0, edge + 0.5], 0.13, C.chrome);
    limb(kit, [0, DECK + 1.0, edge + 0.5], [0, DECK + 1.0, edge - 0.3], 0.13, C.chrome);
    limb(kit, [0, DECK + 1.0, edge - 0.3], [0, into - 0.2, edge - 0.5], 0.13, C.chrome);
  }
  kit.at(3.9, 0, -POOL_FRONT, 0);
  for (let y = DECK - 0.6; y > coinsAt(3.9, -POOL_FRONT - 1) - 0.1; y -= 0.6) {
    kit.part('box', 0, y, -0.25, 1.4, 0.08, 0.35, C.chrome);
  }

  // ---- Foreground, left: money bags marked with currency signs -------------------------------

  {
    const angle = A(-0.55);
    const [x0, z0] = polar(18.6, angle);
    const bags: [number, number, number, number][] = [
      [-1.4, 0.2, 1.15, 0],
      [0.1, -0.5, 1.35, 1],
      [1.6, 0.3, 1.05, 2],
      [0.5, 1.2, 0.85, 3],
    ];
    const pile = frame(x0, z0, facing(angle));
    for (const [dx, dz, s, sign] of bags) {
      kit.at(...pile.xyz(dx, dz, DECK), pile.rot + (dx > 0 ? -0.25 : 0.25));
      moneyBag(scaled(kit)(s));
      quads.add(kit.matrix, CURRENCY[sign]!, 0, 0.6 * s, 0.53 * s, 0.55 * s, 0.55 * s);
    }
    // A few coins spilt from the bags.
    for (let i = 0; i < 7; i++) {
      kit.at(...pile.xyz(between(-2.4, 2.4), between(1.2, 2.2), DECK + 0.02), rand() * 3);
      kit.part('cylinder', 0, 0, 0, 0.45, 0.07, 0.45, COINS[i % 3]!);
    }
  }

  // ---- Foreground, right: a phone on a tripod scanning a banknote ----------------------------

  {
    const angle = A(0.52);
    const [x0, z0] = polar(19, angle);
    kit.at(x0, DECK, z0, facing(angle) - 0.35);
    scanDesk(kit, quads, screens);
  }

  // ---- Middle ground: a stack of gold bars and a pallet of note bundles ----------------------

  {
    const [x, z] = [19.4, -44];
    kit.at(x, DECK, z, -0.4);
    kit.part('box', 0, 0, 0, 3.4, 0.25, 2.2, C.woodDark);
    goldBars(kit, 5, 0.25);
  }
  {
    const [x, z] = [-19.2, -43];
    kit.at(x, DECK, z, 0.35);
    kit.part('box', 0, 0, 0, 3.6, 0.3, 2.6, C.wood);
    // Bundles of notes, four layers, the top one half taken.
    for (let layer = 0; layer < 4; layer++) {
      for (let i = 0; i < 6; i++) {
        if (layer === 3 && i % 3 === 2) continue;
        const bx = -1.2 + (i % 3) * 1.2;
        const bz = i < 3 ? -0.6 : 0.6;
        const y = 0.3 + layer * 0.5;
        kit.part('box', bx, y, bz, 1.1, 0.48, 1.1, layer % 2 ? NOTES[0]! : NOTES[2]!);
        kit.part('box', bx, y + 0.03, bz, 0.3, 0.42, 1.12, C.paper);
      }
    }
  }

  // ---- Back: heaps of giant gold bars closing the view behind the wall ----------------------

  // The side heaps reach the slice edges, the middle one stands behind the wall.
  for (const [t, r, layers, halfW, halfD] of [
    [-0.68, 69.5, 12, 9.5, 7.5],
    [0.68, 69.5, 12, 9.5, 7.5],
    [0, 70, 9, 8, 6.5],
  ] as const) {
    const angle = A(t);
    const heap = frame(...polar(r, angle), facing(angle));
    kit.at(...heap.xyz(0, 0, 0), heap.rot);
    ingotHeap(kit, layers, halfW, halfD, rand);
  }

  // ---- Falling notes and coins, glints, and the dive's splash --------------------------------

  const noteGeometry = NOTE_GEOMETRY;
  const notes = new Swarm(noteGeometry, count(26), false);
  const rain = new Swarm(COIN_GEOMETRY, count(24), false);
  const SPLASH = 16;
  const splash = new Swarm(COIN_GEOMETRY, SPLASH, false);
  const glints = new Swarm(GLINT_GEOMETRY, count(12), true);
  const tmp = new Color();
  for (let i = 0; i < notes.mesh.count; i++) notes.color(i, tmp.set(NOTES[i % NOTES.length]!));
  for (let i = 0; i < rain.mesh.count; i++) rain.color(i, tmp.set(COINS[i % COINS.length]!));
  for (let i = 0; i < SPLASH; i++) splash.color(i, tmp.set(COINS[i % 3]!));
  for (let i = 0; i < glints.mesh.count; i++) glints.color(i, tmp.set('#fffbe0'));
  group.add(notes.mesh, rain.mesh, splash.mesh, glints.mesh);

  group.add(...kit.build());
  const signs = quads.build();
  if (signs) group.add(signs);
  const lit = screens.build(true);
  if (lit) group.add(lit);

  // Where things fall: over the pool and just around it.
  const spot = (seed: number, out: { x: number; z: number }) => {
    const d = POOL_FRONT - 1 + hash(seed) * (POOL_BACK - POOL_FRONT - 1);
    const w = halfAt(d) + 1;
    out.x = (hash(seed + 0.37) * 2 - 1) * w;
    out.z = -d;
    return out;
  };
  const at = { x: 0, z: 0 };
  const entry = { x: 0, y: 0, z: 0 };

  animate(group, (time) => {
    // Banknotes flutter down, rocking and turning, rest a moment where they land, then fade.
    for (let i = 0; i < notes.mesh.count; i++) {
      const life = 11 + hash(i * 3.1) * 5;
      const t = time + hash(i * 7.7) * life;
      const round = Math.floor(t / life);
      const c = t - round * life;
      spot(i * 13.1 + round * 1.7, at);
      const ground = groundAt(at.x, at.z) + 0.05;
      const fall = 1.9 + hash(i * 2.3) * 0.8;
      const sway = Math.sin(c * 1.6 + i) * 1.4;
      const y = 30 - c * fall;
      if (y > ground) {
        notes.set(
          i,
          at.x + sway,
          y,
          at.z + Math.cos(c * 1.3 + i) * 0.6,
          1,
          c * 0.9 + i,
          Math.sin(c * 3.2 + i * 1.3) * 0.7,
        );
      } else {
        const rest = (ground - y) / fall; // seconds since landing
        const s = rest < 2.5 ? 1 : 1 - Math.min(1, (rest - 2.5) / 0.6);
        notes.set(i, at.x + sway, ground, at.z + Math.cos(c * 1.3 + i) * 0.6, s, i, 0);
      }
    }
    notes.commit();

    // Coins drop faster, spinning, and sink into the gold.
    for (let i = 0; i < rain.mesh.count; i++) {
      const life = 6 + hash(i * 5.3) * 4;
      const t = time + hash(i * 1.9) * life;
      const round = Math.floor(t / life);
      const c = t - round * life;
      spot(i * 29.3 + round * 3.1 + 100, at);
      const ground = groundAt(at.x, at.z);
      const y = 32 - c * 7.5;
      const s = y > ground ? 1 : Math.max(0, 1 - (ground - y) / 1.2);
      rain.set(i, at.x, Math.max(y, ground - 0.3), at.z, s, c * 2 + i, c * 9 + i);
    }
    rain.commit();

    // Glints popping on the coins.
    for (let i = 0; i < glints.mesh.count; i++) {
      const period = 2.5 + hash(i * 4.1) * 2;
      const t = time + hash(i * 8.3) * period;
      const round = Math.floor(t / period);
      const u = (t - round * period) / 0.7;
      if (u >= 1) {
        glints.hide(i);
        continue;
      }
      const d = POOL_FRONT + 2 + hash(i * 3.7 + round) * (POOL_BACK - POOL_FRONT - 4);
      const w = halfAt(d) - 1.5;
      const x = (hash(i * 6.1 + round * 2.3) * 2 - 1) * w;
      glints.set(i, x, coinsAt(x, -d) + 0.35, -d, bump(u) * 0.9, u * 1.5, Math.PI / 4);
    }
    glints.commit();

    // The swimmer: out of the vault, along the board, two bounces, a dive into the coins.
    const cycle = 12;
    const c = time % cycle;
    const walkEnd = 2.8;
    const bounceEnd = 4.4;
    const flight = 1.5;
    let flex = 0;
    if (c < bounceEnd) {
      diver.scale.setScalar(1e-4);
      diver.update();
      walker.scale.setScalar(1);
      walker.rotation.set(0, 0, 0);
      if (c < walkEnd) {
        const u = c / walkEnd;
        const step = Math.abs(Math.sin(u * Math.PI * 5));
        walker.position.set(0, step * 0.08, -(BOARD_LENGTH + 1.6) * (1 - u));
        walker.rotation.z = Math.sin(u * Math.PI * 5) * 0.06;
      } else {
        // Two hops; the board dips while the feet are on it.
        const u = (c - walkEnd) / (bounceEnd - walkEnd);
        const k = (u * 2) % 1;
        const hop = bump(k) * (u < 0.5 ? 0.4 : 0.7);
        flex = 0.05 * (1 - bump(k)) ** 2 * Math.min(1, u * 8);
        walker.position.set(0, hop - flex * (BOARD_LENGTH - 0.6), 0);
        walker.scale.set(1, 1 - 0.1 * (1 - bump(k)) ** 4 * Math.min(1, u * 8), 1);
      }
      walker.update();
    } else {
      walker.scale.setScalar(1e-4);
      walker.update();
      const t = c - bounceEnd;
      // The board springs back after the jump.
      flex = 0.05 * Math.exp(-t * 5) * Math.cos(t * 22);
      if (t < flight + 0.6) {
        const vy = 4.2;
        const g = 9.8;
        diver.scale.setScalar(1);
        diver.position.set(0, HIDE + vy * t - 0.5 * g * t * t, t * 2.4);
        diver.rotation.set(Math.min(2.9, (t / flight) * 2.9), 0, 0);
      } else {
        diver.scale.setScalar(1e-4);
      }
      diver.update();
    }
    board.rotation.x = flex;
    board.update();

    // The splash where the diver went in.
    const ts = c - bounceEnd - flight;
    if (ts > 0 && ts < 1.6) {
      entry.x = tipX + Math.sin(BOARD_YAW) * flight * 2.4;
      entry.z = tipZ + Math.cos(BOARD_YAW) * flight * 2.4;
      entry.y = coinsAt(entry.x, entry.z);
      for (let i = 0; i < SPLASH; i++) {
        const a = (i / SPLASH) * Math.PI * 2 + hash(i) * 0.4;
        const speed = 1.6 + hash(i * 2.9) * 1.8;
        const up = 4 + hash(i * 1.3) * 3.5;
        const y = entry.y + up * ts - 4.9 * ts * ts;
        if (y < entry.y - 0.2) splash.hide(i);
        else {
          splash.set(
            i,
            entry.x + Math.cos(a) * speed * ts,
            y,
            entry.z + Math.sin(a) * speed * ts,
            0.8,
            a,
            ts * 12 + i,
          );
        }
      }
    } else {
      for (let i = 0; i < SPLASH; i++) splash.hide(i);
    }
    splash.commit();
  });

  return group;
}

// ---------------------------------------------------------------------------------------------
// Ground: the raised deck with the pool as a hole, and the coins

/** The deck: the slice outline extruded to `DECK`, with the pool cut out (its walls). */
function deck(half: number): Mesh {
  const edge = half - 0.012;
  const shape = new Shape();
  const steps = 24;
  // Shape space is (x, -z): after the rotation below it maps back to world (x, z).
  const point = (r: number, a: number) => {
    const [x, z] = polar(r, a);
    return new Vector2(x, -z);
  };
  shape.moveTo(...point(SLICE_INNER, -edge).toArray());
  for (let i = 1; i <= steps; i++) {
    shape.lineTo(...point(SLICE_INNER, -edge + (2 * edge * i) / steps).toArray());
  }
  for (let i = 0; i <= steps; i++) {
    shape.lineTo(...point(DECK_BACK, edge - (2 * edge * i) / steps).toArray());
  }
  shape.closePath();
  const hole = new Path();
  hole.moveTo(-HALF_FRONT, POOL_FRONT);
  hole.lineTo(-HALF_BACK, POOL_BACK);
  hole.lineTo(HALF_BACK, POOL_BACK);
  hole.lineTo(HALF_FRONT, POOL_FRONT);
  hole.closePath();
  shape.holes.push(hole);
  const geometry = new ExtrudeGeometry(shape, {
    depth: DECK,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geometry.rotateX(-Math.PI / 2);
  const plates = plateTexture();
  // Group 0: the deck (top and bottom caps), group 1: the walls, the pool's included.
  return new Mesh(geometry, [
    new MeshLambertMaterial({ color: C.deck, map: plates }),
    new MeshLambertMaterial({ color: C.poolWall, map: plates }),
  ]);
}

/** The coins: a faceted height field over the pool, each facet a shade of gold. */
function coinSurface(
  heightAt: (x: number, z: number) => number,
  halfAt: (d: number) => number,
  rand: () => number,
): Mesh {
  const nu = 26;
  const nv = 34;
  const grid: Vector3[] = [];
  for (let j = 0; j <= nv; j++) {
    const d = POOL_FRONT + ((POOL_BACK - POOL_FRONT) * j) / nv;
    const w = halfAt(d);
    for (let i = 0; i <= nu; i++) {
      const x = -w + (2 * w * i) / nu;
      // A little jitter inside, for the facets; the border stays on the walls.
      const inner = i > 0 && i < nu && j > 0 && j < nv;
      const jx = inner ? (rand() - 0.5) * 0.5 : 0;
      const jz = inner ? (rand() - 0.5) * 0.5 : 0;
      const y = heightAt(x + jx, -d + jz) + (inner ? (rand() - 0.5) * 0.22 : 0);
      grid.push(new Vector3(x + jx, y, -d + jz));
    }
  }
  const positions: number[] = [];
  const colors: number[] = [];
  const shades = [C.gold, C.goldLight, C.goldDeep, C.gold, C.goldLight].map((c) => new Color(c));
  const push = (a: Vector3, b: Vector3, c: Vector3) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    const shade = shades[Math.floor(rand() * shades.length)]!;
    for (let k = 0; k < 3; k++) colors.push(shade.r, shade.g, shade.b);
  };
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = grid[j * (nu + 1) + i]!;
      const b = grid[j * (nu + 1) + i + 1]!;
      const c = grid[(j + 1) * (nu + 1) + i]!;
      const d = grid[(j + 1) * (nu + 1) + i + 1]!;
      // Rows run away from the viewer (z decreasing): wind so the faces point up.
      push(a, b, c);
      push(b, d, c);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return new Mesh(
    geometry,
    new MeshLambertMaterial({
      vertexColors: true,
      flatShading: true,
      emissive: new Color('#3a2a04'),
    }),
  );
}

/** The green vault wall behind the pool, riveted sheets. */
function vaultWall(z: number): Mesh {
  const width = WALL_HALF * 2;
  const geometry = new BoxGeometry(width, WALL_HEIGHT, WALL_DEPTH).translate(
    0,
    WALL_HEIGHT / 2 + DECK,
    z,
  );
  return new Mesh(
    geometry,
    new MeshLambertMaterial({ color: C.wall, map: plateTexture(width / 4.2, WALL_HEIGHT / 3.4) }),
  );
}

/** How far the vault door is swung open (radians, around its hinge on the right). */
const DOOR_OPEN = 2.35;

/** The landmark: the door's thick round frame and the open door itself, in the accent colour. */
function vaultDoor(ctx: DecorContext, front: number): Mesh {
  const frameRing = new TorusGeometry(DOOR_R + 0.35, 0.5, 6, 24).translate(0, DOOR_Y, front + 0.2);
  const hinge = new Vector3(DOOR_R + 0.55, DOOR_Y, front + 0.3);
  const door = new CylinderGeometry(DOOR_R, DOOR_R, 0.9, 24)
    .rotateX(Math.PI / 2)
    .translate(-(DOOR_R + 0.55), 0, 0.45)
    .rotateY(DOOR_OPEN)
    .translate(hinge.x, hinge.y, hinge.z);
  const rim = new TorusGeometry(DOOR_R - 0.15, 0.25, 4, 24)
    .translate(-(DOOR_R + 0.55), 0, 0)
    .rotateY(DOOR_OPEN)
    .translate(hinge.x, hinge.y, hinge.z);
  const geometry = mergeGeometries([frameRing, door, rim]);
  for (const g of [frameRing, door, rim]) g.dispose();
  return new Mesh(geometry, accentMaterial(ctx, 0.3));
}

// ---------------------------------------------------------------------------------------------
// Props

/** The swimmer, facing +Z, in an old striped bathing suit; `diving`: arms over the head. */
function swimmer(at: Scaled, s: number, diving: boolean): void {
  const { part, bone, seg } = at(s);
  for (const side of [-1, 1]) {
    seg([0.1 * side, 0.05, 0.02], [0.1 * side, 0.62, 0], 0.15, C.skin);
    part('box', 0.1 * side, 0, 0.04, 0.13, 0.06, 0.24, C.skin);
  }
  // Suit: shorts and a top in red and white stripes.
  const stripes = 6;
  for (let i = 0; i < stripes; i++) {
    const y = 0.55 + i * 0.13;
    part('box', 0, y, 0, i === 0 ? 0.38 : 0.36, 0.13, 0.24, i % 2 ? C.suitWhite : C.suitRed);
  }
  // Head with a little hair and a moustache, looking ahead.
  part('cylinder', 0, 1.33, 0, 0.1, 0.08, 0.1, C.skin);
  part('ball', 0, 1.5, 0.01, 0.3, 0.32, 0.29, C.skin);
  part('ball', 0, 1.6, -0.03, 0.31, 0.18, 0.28, C.hair);
  part('box', 0, 1.44, 0.14, 0.14, 0.04, 0.03, C.hair);
  part('ball', 0, 1.5, 0.15, 0.06, 0.06, 0.06, C.skin);
  if (diving) {
    // Arms straight above the head, hands together.
    for (const side of [-1, 1]) {
      bone([0.2 * side, 1.28, 0], [0.07 * side, 2.0, 0.02], 0.1, C.skin);
    }
    part('ball', 0, 2.05, 0.02, 0.12, 0.14, 0.1, C.skin);
  } else {
    for (const side of [-1, 1]) {
      bone([0.21 * side, 1.28, 0], [0.26 * side, 0.85, 0.04], 0.1, C.skin);
    }
  }
}

/** A plump money bag tied with a rope, facing +Z (its sign is a quad on the front). */
function moneyBag(at: ReturnType<Scaled>): void {
  const { part } = at;
  part('ball', 0, 0.55, 0, 1.1, 1.1, 1.0, C.bag);
  part('ball', 0, 0.22, 0, 1.0, 0.5, 0.92, C.bagDark);
  part('cylinder', 0, 1.0, 0, 0.32, 0.16, 0.32, C.rope);
  part('cone', 0, 1.08, 0, 0.42, 0.34, 0.42, C.bag);
  part('cone', 0, 1.42, 0, 0.36, 0.22, 0.36, C.bagDark, { x: Math.PI });
}

/**
 * A stepped heap of giant gold bars, `layers` high, on the current frame: each layer a smaller
 * rectangle of bars (only its rim, the inside is never seen), slightly jostled.
 */
function ingotHeap(
  kit: Kit,
  layers: number,
  halfWidth: number,
  halfDepth: number,
  rand: () => number,
): void {
  const jitter = (n: number) => (rand() - 0.5) * n;
  for (let layer = 0; layer < layers; layer++) {
    const top = layer === layers - 1;
    const halfW = halfWidth * (1 - (0.85 * layer) / layers);
    const halfD = halfDepth * (1 - (0.8 * layer) / layers);
    const cols = Math.max(1, Math.round((halfW * 2) / 2.5));
    const rows = Math.max(1, Math.round((halfD * 2) / 1.3));
    const y = layer * 0.9;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const rim = top || row === 0 || row === rows - 1 || col === 0 || col === cols - 1;
        if (!rim) continue;
        const x = -halfW + ((col + 0.5) * halfW * 2) / cols + jitter(0.3);
        const z = -halfD + ((row + 0.5) * halfD * 2) / rows + jitter(0.15);
        const rotation = { y: jitter(0.12) };
        const shade = rand();
        kit.part('box', x, y, z, 2.3, 0.9, 1.15, shade < 0.3 ? C.goldDeep : C.gold, rotation);
        // A narrower top: the bar's bevelled shape.
        kit.part(
          'box',
          x,
          y + 0.75,
          z,
          1.95,
          0.2,
          0.85,
          shade < 0.6 ? C.goldLight : C.gold,
          rotation,
        );
      }
    }
  }
}

/** A bundle of notes with its paper band. */
function bundle(kit: Kit, color: string, tilt: number): void {
  kit.part('box', 0, 0, 0, 1.5, 0.35, 0.75, color, { z: tilt });
  kit.part('box', 0, 0.01, 0, 0.32, 0.36, 0.77, C.paper, { z: tilt });
}

/** A pyramid of gold bars, `rows` high, on the current frame (`y0`: height of its base). */
function goldBars(kit: Kit, rows: number, y0 = 0): void {
  for (let row = 0; row < rows; row++) {
    const n = rows - row;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 0.62;
      for (const z of [-0.45, 0.45]) {
        kit.part('box', x, y0 + row * 0.3, z, 0.56, 0.3, 0.85, row % 2 ? C.goldLight : C.gold);
      }
    }
  }
}

/**
 * The site itself: a banknote on a small table and a big phone held above it by a copy stand,
 * its camera on the note and its screen, turned up towards us, showing the match. Faces +Z.
 */
function scanDesk(kit: Kit, quads: Quads, screens: Quads): void {
  // Table.
  kit.part('box', 0, 1.05, 0, 2.6, 0.14, 1.5, C.wood);
  for (const x of [-1.15, 1.15]) {
    for (const z of [-0.6, 0.6]) kit.part('box', x, 0, z, 0.14, 1.05, 0.14, C.woodDark);
  }
  // The banknote on it.
  quads.add(kit.matrix, NOTE, 0, 1.2, 0.15, 1.7, 0.85, { x: -Math.PI / 2 });
  // The phone above the note, lying back so its screen faces up and towards us.
  const tilt = -1.15;
  const center = new Vector3(0, 2.75, 0.05);
  const phone = new Matrix4().compose(
    center,
    new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), tilt),
    new Vector3(1, 1, 1),
  );
  const base = new Vector3(0, -1.15, -0.07).applyMatrix4(phone);
  kit.part('box', base.x, base.y, base.z, 1.25, 2.3, 0.14, C.phone, { x: tilt });
  screens.add(kit.matrix.clone().multiply(phone), SCREEN, 0, 0, 0.01, 1.1, 2.05);
  // The copy stand: a post at the back of the table and an arm to the back of the phone.
  const back = new Vector3(0, 0, -0.1).applyMatrix4(phone);
  kit.part('box', -1.0, 1.12, -0.55, 0.12, 2.1, 0.12, C.black);
  limb(kit, [-1.0, 3.1, -0.55], [back.x, back.y, back.z], 0.1, C.black);
}

// ---------------------------------------------------------------------------------------------
// Shared geometries for the swarms

const NOTE_GEOMETRY = new BoxGeometry(1.6, 0.03, 0.8);
const COIN_GEOMETRY = new CylinderGeometry(0.42, 0.42, 0.08, 10);
const GLINT_GEOMETRY = mergeGeometries([
  new BoxGeometry(1, 0.12, 0.12),
  new BoxGeometry(0.12, 1, 0.12),
  new BoxGeometry(0.12, 0.12, 1),
]);

/** Deterministic pseudo-random in [0, 1) from a number (no per-frame Math.random). */
function hash(n: number): number {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

// ---------------------------------------------------------------------------------------------
// Textures: riveted steel plates, and the sign atlas

const plateCache = new Map<string, CanvasTexture>();
let plateBase: CanvasTexture | null = null;

/** One riveted steel plate per tile, meant to multiply a material colour. */
function plateTexture(repeatX = 1 / 4.2, repeatY = repeatX): CanvasTexture {
  const key = `${repeatX}:${repeatY}`;
  const cached = plateCache.get(key);
  if (cached) return cached;
  if (!plateBase) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, size, size);
    let seed = 11;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(90, 100, 80, ${0.03 + rand() * 0.04})`;
      g.beginPath();
      g.arc(rand() * size, rand() * size, 6 + rand() * 18, 0, Math.PI * 2);
      g.fill();
    }
    // Seams on two edges (the tile repeats), rivets along them.
    g.fillStyle = 'rgba(40, 50, 30, 0.45)';
    g.fillRect(0, 0, size, 3);
    g.fillRect(0, 0, 3, size);
    for (let i = 8; i < size; i += 16) {
      for (const [x, y] of [
        [i, 9],
        [9, i],
      ] as const) {
        g.fillStyle = 'rgba(40, 50, 30, 0.5)';
        g.beginPath();
        g.arc(x + 1, y + 1, 2.6, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(255, 255, 255, 0.9)';
        g.beginPath();
        g.arc(x - 0.5, y - 0.5, 1.6, 0, Math.PI * 2);
        g.fill();
      }
    }
    plateBase = new CanvasTexture(canvas);
    plateBase.colorSpace = SRGBColorSpace;
    plateBase.wrapS = plateBase.wrapT = RepeatWrapping;
    plateBase.anisotropy = 4;
  }
  const texture = plateBase.clone();
  texture.repeat.set(repeatX, repeatY);
  plateCache.set(key, texture);
  return texture;
}

const ATLAS_W = 512;
const ATLAS_H = 512;
const cell = (x: number, y: number, w: number, h: number): AtlasCell => ({
  u0: x / ATLAS_W,
  u1: (x + w) / ATLAS_W,
  v0: 1 - (y + h) / ATLAS_H,
  v1: 1 - y / ATLAS_H,
});
const CURRENCY = [0, 1, 2, 3].map((i) => cell(i * 128, 0, 128, 128));
const DEPTH = cell(0, 128, 512, 96);
const SCREEN = cell(0, 224, 160, 288);
const NOTE = cell(176, 224, 336, 168);

let atlas: CanvasTexture | null = null;

function signAtlas(): CanvasTexture {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const g = canvas.getContext('2d')!;
  const font = (px: number, weight = 800) =>
    `${weight} ${px}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  // Currency signs printed on the bags: a round stamp of darker canvas.
  ['€', '$', '¥', '£'].forEach((sign, i) => {
    const x = i * 128;
    g.fillStyle = C.bag;
    g.fillRect(x, 0, 128, 128);
    g.fillStyle = '#5a4326';
    g.font = font(92, 900);
    g.fillText(sign, x + 64, 70);
  });

  // The depth gauge's sign.
  g.fillStyle = C.paper;
  g.fillRect(0, 128, 512, 96);
  g.strokeStyle = C.woodDark;
  g.lineWidth = 8;
  g.strokeRect(6, 134, 500, 84);
  g.fillStyle = '#3a2a1a';
  g.font = font(58, 900);
  g.fillText('DEPTH ▾ 30 m', 256, 178);

  // The phone's screen: black, scan brackets around a note, the match below.
  g.fillStyle = '#050506';
  g.fillRect(0, 224, 160, 288);
  g.strokeStyle = C.white;
  g.lineWidth = 5;
  const bracket = (x: number, y: number, dx: number, dy: number) => {
    g.beginPath();
    g.moveTo(x, y + dy * 18);
    g.lineTo(x, y);
    g.lineTo(x + dx * 18, y);
    g.stroke();
  };
  bracket(16, 270, 1, 1);
  bracket(144, 270, -1, 1);
  bracket(16, 372, 1, -1);
  bracket(144, 372, -1, -1);
  banknote(g, 26, 290, 108, 62);
  g.fillStyle = '#5fe3a1';
  g.font = font(22, 800);
  g.fillText('✓ MATCH', 80, 408);
  g.fillStyle = '#b8bcc4';
  g.font = font(18, 600);
  g.fillText('Pick #128b', 80, 440);
  g.fillStyle = C.white;
  g.fillRect(30, 466, 100, 26);
  g.fillStyle = '#050506';
  g.font = font(14, 800);
  g.fillText('SCAN', 80, 480);

  // A banknote, for the one on the table.
  banknote(g, 176, 224, 336, 168);

  atlas = new CanvasTexture(canvas);
  atlas.colorSpace = SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}

/** A generic green banknote: frame, guilloche oval, a portrait and the value. */
function banknote(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  g.fillStyle = '#9fceaa';
  g.fillRect(x, y, w, h);
  g.strokeStyle = '#3f7a52';
  g.lineWidth = Math.max(2, w / 60);
  g.strokeRect(x + w * 0.04, y + h * 0.08, w * 0.92, h * 0.84);
  g.fillStyle = '#cfe6d2';
  g.beginPath();
  g.ellipse(x + w * 0.68, y + h / 2, w * 0.16, h * 0.32, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  // Portrait.
  g.fillStyle = '#3f7a52';
  g.beginPath();
  g.arc(x + w * 0.68, y + h * 0.44, h * 0.12, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(x + w * 0.68, y + h * 0.72, h * 0.2, h * 0.12, 0, Math.PI, 0);
  g.fill();
  g.font = `900 ${Math.round(h * 0.42)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('100', x + w * 0.26, y + h * 0.52);
}
