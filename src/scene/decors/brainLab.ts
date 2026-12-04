import {
  type BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  animate,
  arc,
  type AtlasCell,
  type DecorContext,
  facing,
  frame,
  Kit,
  limb,
  type Point,
  polar,
  Quads,
  Rig,
  scaled,
  type Scaled,
  SLICE_INNER,
  SLICE_OUTER,
  Swarm,
  unitBall,
  type V3,
} from './kit.ts';

/**
 * Keiko — a cozy study room open to the sky, where a few scientists look after a giant brain.
 *
 * The mood is a quiet, friendly library, not a creepy lab: a soft carpet with two rugs, warm
 * paper-white furniture, reading corners, tea. The landmark is a giant pink brain resting in a
 * white cradle on a round dais. Cables run from electrodes on the brain to two consoles and to a
 * screen in the foreground, and small lights travel along them into the brain: what is reviewed
 * gets learned. Giant books close the view, some standing, some lying in stacks.
 *
 * Right under the front card, a review session: a rolling screen shows a Keiko card (稽), a
 * scientist points at it and a colleague sips tea on a stool, a small tea table between them.
 * Around the brain, flashcards from different decks float and now and then flip to their answer.
 */

/** Keiko's "Quiet Instrument" palette (packages/tokens, Keiko Light), plus the room. */
const C = {
  // App tokens
  paper: '#fafaf8',
  sidebar: '#f3f3f0',
  surface: '#ffffff',
  line: '#e6e5e1',
  ink: '#1a1a1f',
  ink2: '#3d3d46',
  ink4: '#6b6b75',
  muted: '#a3a3ab',
  fuji: '#5847c2',
  amber: '#c2620a',
  green: '#2f7d4f',
  // The room
  carpet: '#93ada6',
  rugLilac: '#b9aee0',
  rugLilacDark: '#8f82c8',
  rugTerracotta: '#dca58a',
  rugTerracottaDark: '#b8765a',
  rugBorder: '#f1e8d6',
  wood: '#f3efe6',
  walnut: '#8a5f3e',
  fabric: '#c97a5a',
  fabricDark: '#a95f44',
  lampShade: '#f6ead0',
  lampLight: '#fff1c8',
  leaves: '#86b86c',
  leavesDark: '#5f9a58',
  pot: '#c9774f',
  // Giant books
  pages: '#f4ecd8',
  pagesShade: '#e3d7bd',
  gilt: '#d9b45a',
  // The brain's stand and wiring
  stand: '#f6f4ee',
  standShade: '#e4e0d6',
  electrode: '#f4f4f0',
  pulse: '#fff6dc',
  // People
  coat: '#f7f7f4',
  coatShade: '#dedcd6',
  shirt: '#cfe0f0',
  shoe: '#3d3d46',
  lens: '#e4eef5',
  tea: '#b5672e',
} as const;

const SKIN = ['#f1c9a5', '#d9a47c', '#a8714f'] as const;
const HAIR = ['#2b2522', '#6b4a32', '#c9c6c0', '#8a3f2a'] as const;
const TROUSERS = ['#3d4a66', '#55555f', '#6b5a48'] as const;
/** Keiko's deck colours (tint, ink): terracotta, blue, violet, green, amber. */
const DECKS = [
  ['#fbe9df', '#9a3a12'],
  ['#e6eaf8', '#2e3f73'],
  ['#ece8f8', '#4a3a9e'],
  ['#e2f1e8', '#1f5e3a'],
  ['#f5ecd9', '#7a4a07'],
] as const;
/** Cloth covers of the giant books: Keiko's deck colours, a little deeper. */
const COVERS = [
  '#b8552c',
  '#3f5aa0',
  '#5847c2',
  '#2f7d4f',
  '#c9902e',
  '#8a2e45',
  '#1e6f6a',
] as const;

/** The brain: centre of its dais, and how it turns (frontal lobe to the left, towards us). */
const BRAIN_R = 53;
const BRAIN_YAW = -Math.PI + 0.45;
const DAIS = 8;
const RUG = 15;
/** The review session under the front card. */
const SESSION_R = 19.2;

interface Cable {
  curve: CatmullRomCurve3;
  /** Dense points along the curve, from the station (start) to the electrode (end). */
  points: Float32Array;
  color: string;
}

export function brainLab(ctx: DecorContext): Group {
  const half = ctx.halfAngle;
  const A = (t: number) => t * half;

  const group = new Group();
  const kit = new Kit();
  const quads = new Quads(labAtlas());
  const titles = new Quads(labAtlas());

  // ---- Ground: a cozy carpet, a round rug under the brain, a square one under the session ---

  const [brainX, brainZ] = polar(BRAIN_R, 0);
  const brain = new Matrix4().compose(
    new Vector3(brainX, 0, brainZ),
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), BRAIN_YAW),
    new Vector3(1, 1, 1),
  );
  const inBrain = (x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(brain);
  const session = frame(...polar(SESSION_R, A(0.03)), facing(A(0.03)));

  group.add(arc(SLICE_INNER, SLICE_OUTER, -half, half, C.carpet, 0.02, carpetTexture()));
  const roundRug = new Mesh(
    new CircleGeometry(RUG, 48).rotateX(-Math.PI / 2),
    new MeshLambertMaterial({ map: rugTexture('round') }),
  );
  roundRug.position.set(brainX, 0.05, brainZ);
  const squareRug = new Mesh(
    new PlaneGeometry(9.5, 6.2).rotateX(-Math.PI / 2),
    new MeshLambertMaterial({ map: rugTexture('square') }),
  );
  squareRug.position.set(...session.xyz(0.2, -0.4, 0.05));
  squareRug.rotation.y = session.rot;
  group.add(roundRug, squareRug);

  // ---- Landmark: the giant brain in its cradle ----------------------------------------------

  const brainMaterial = new MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
    emissive: ctx.accent,
    emissiveIntensity: 0.06,
  });
  const brainMesh = new Mesh(brainGeometry(ctx.accent), brainMaterial);
  brainMesh.applyMatrix4(brain);
  group.add(brainMesh);

  kit.at(brainX, 0, brainZ, BRAIN_YAW);
  // Round dais, a white cradle holding the brain and the brainstem resting in it.
  const stem = new Color(ctx.accent).multiplyScalar(0.82);
  kit
    .part('cylinder', 0, 0, 0, DAIS * 2, 0.6, DAIS * 2, C.standShade)
    .part('cylinder', 0, 0.6, 0, DAIS * 2 - 0.7, 0.5, DAIS * 2 - 0.7, C.stand)
    .part('cylinder', -0.6, 1.1, 0, 2.6, 1.4, 2.6, C.stand)
    .part('cone', -0.6, 5.0, 0, 11, 2.6, 8.4, C.stand, { x: Math.PI })
    .part('cylinder', -0.6, 4.75, 0, 10.6, 0.35, 8.0, C.standShade)
    .part('cylinder', -3.2, 3.6, 0, 1.9, 3.2, 1.9, stem, { z: 0.3 });
  // Keiko's logo on a plaque at the foot of the dais, facing the viewer.
  const [plaqueX, plaqueZ] = polar(BRAIN_R - DAIS - 0.3, 0);
  kit.at(plaqueX, 0, plaqueZ, 0);
  kit.part('box', 0, 0, 0, 1.7, 1.1, 0.3, C.stand);
  quads.add(kit.matrix, LOGO, 0, 0.6, 0.16, 0.9, 0.9);

  // Electrodes on the brain: a white cup and a short stem where each cable plugs in.
  const electrodes = ELECTRODES.map(([x, y, z]) => {
    const at = new Vector3();
    const normal = new Vector3();
    brainShape(x, y, z, -1, at, normal);
    return { at, out: at.clone().addScaledVector(normal, 1.6) };
  });
  kit.at(0, 0, 0);
  for (const { at, out } of electrodes) {
    const w = at.clone().applyMatrix4(brain);
    const o = out.clone().applyMatrix4(brain);
    limb(kit, [w.x, w.y, w.z], [o.x, o.y, o.z], 0.5, C.electrode);
    kit.part('ball', w.x, w.y, w.z, 1.0, 1.0, 1.0, C.electrode);
  }

  // ---- The review session, under the front card ---------------------------------------------

  // A rolling screen showing a Keiko card, half turned towards the colleague on the stool.
  const screenAt = session.local(-0.4, -0.6);
  kit.at(screenAt[0], 0.05, screenAt[1], session.rot + 0.3);
  rollingScreen(kit, quads);
  const screenFrame = kit.matrix.clone();

  const people = scaled(kit);
  /** Sets the frame of the next person and returns their scaled parts. */
  const standAt = (x: number, y: number, z: number, rotY: number) => {
    kit.at(x, y, z, rotY);
    return people;
  };
  const place = (x: number, z: number, turn: number) =>
    standAt(...session.xyz(x, z, 0.05), session.rot + turn);
  const teacher = scientist(place(-2.1, 0.1, 0.55), 1.35, {
    skin: SKIN[0],
    hair: HAIR[2],
    trousers: TROUSERS[0],
    hairStyle: 'side',
    pose: 'point',
  });
  // Tea table and the colleague on a stool, turned towards the screen.
  kit.at(...session.xyz(1.3, 0.4, 0.05), session.rot);
  teaTable(kit);
  kit.at(...session.xyz(2.5, 0.0, 0.05), session.rot - 0.95);
  stool(kit);
  const sipper = scientist(place(2.5, 0.0, -0.95), 1.35, {
    skin: SKIN[1],
    hair: HAIR[0],
    trousers: TROUSERS[2],
    hairStyle: 'bun',
    pose: 'sitTea',
  });
  kit.at(...session.xyz(-3.6, -1.2, 0.05), session.rot);
  pottedPlant(kit, 1.2);

  // ---- Two consoles, linked to the brain ----------------------------------------------------

  const left = frame(...polar(33, A(-0.52)), facing(A(-0.52)) + 0.75);
  kit.at(...left.xyz(0, 0, 0), left.rot);
  console_(kit, quads, CHART);
  const leftPort = left.local(0, -0.5);
  kit.at(...left.xyz(0, 1.5, 0), left.rot + Math.PI);
  rollingChair(kit);
  scientist(standAt(...left.xyz(0, 1.5, 0), left.rot + Math.PI), 1.35, {
    skin: SKIN[2],
    hair: HAIR[0],
    trousers: TROUSERS[1],
    hairStyle: 'short',
    pose: 'sitType',
  });
  kit.at(...left.xyz(-2.1, 0.3, 0), left.rot);
  pottedPlant(kit, 1.0);

  const right = frame(...polar(37, A(0.56)), facing(A(0.56)) - 0.7);
  kit.at(...right.xyz(0, 0, 0), right.rot);
  console_(kit, quads, BARS);
  const rightPort = right.local(0, -0.5);
  const clipboardReader = scientist(standAt(...right.xyz(1.8, 1.1, 0), right.rot - 0.6), 1.35, {
    skin: SKIN[0],
    hair: HAIR[3],
    trousers: TROUSERS[0],
    hairStyle: 'short',
    pose: 'clipboard',
  });

  // ---- The rolling stairs by the brain, a scientist checking it up close --------------------

  const STAIRS_TOP = 6.2;
  const foot = inBrain(0.8, 0.05, -9.4);
  kit.at(foot.x, foot.y, foot.z, BRAIN_YAW);
  rollingStairs(kit, STAIRS_TOP);
  const onTop = inBrain(0.8, 0.05 + STAIRS_TOP + 0.05, -8.9);
  const climber = scientist(standAt(onTop.x, onTop.y, onTop.z, BRAIN_YAW), 1.35, {
    skin: SKIN[1],
    hair: HAIR[1],
    trousers: TROUSERS[1],
    hairStyle: 'side',
    pose: 'clipboard',
  });

  // ---- Cables: from the screen and the consoles to the electrodes ---------------------------

  const ground = 0.2;
  const dais = (angle: number, inset = 0.5) => {
    const r = DAIS - inset;
    return inBrain(Math.cos(angle) * r, 1.15, Math.sin(angle) * r);
  };
  const floor = ([x, z]: Point) => new Vector3(x, ground, z);
  const screenBase = new Vector3(0, 0.12, -0.35).applyMatrix4(screenFrame);
  const plugs: { start: Vector3[]; electrode: number; color: string }[] = [
    {
      start: [
        screenBase,
        floor(session.local(0.2, -1.6)),
        floor(polar(27, A(0.06))),
        floor(polar(37, A(0.04))),
        dais(-1.75),
      ],
      electrode: 0,
      color: C.ink2,
    },
    {
      start: [floor(leftPort), floor(polar(39, A(-0.4))), floor(polar(45, A(-0.25))), dais(-1.3)],
      electrode: 1,
      color: C.fuji,
    },
    {
      start: [floor(leftPort), floor(polar(40, A(-0.34))), dais(-0.9)],
      electrode: 2,
      color: '#e0913f',
    },
    {
      start: [floor(rightPort), floor(polar(42, A(0.4))), floor(polar(47, A(0.26))), dais(-2.2)],
      electrode: 3,
      color: '#5fb383',
    },
    {
      start: [floor(rightPort), floor(polar(46, A(0.34))), dais(-2.7)],
      electrode: 4,
      color: C.ink2,
    },
  ];
  const cables: Cable[] = plugs.map(({ start, electrode, color }) => {
    const out = electrodes[electrode]!.out.clone().applyMatrix4(brain);
    const last = start[start.length - 1]!;
    // From the dais the cable rises in a soft curve to the electrode.
    const rise = new Vector3().lerpVectors(last, out, 0.5);
    rise.y = Math.max(last.y, out.y) * 0.8;
    const curve = new CatmullRomCurve3([...start, rise, out], false, 'centripetal', 0.5);
    const points = new Float32Array(curve.getSpacedPoints(90).flatMap((p) => [p.x, p.y, p.z]));
    return { curve, points, color };
  });
  group.add(cableMesh(cables));

  // Lights travelling along the cables into the brain.
  const pulses = new Swarm(unitBall, cables.length * 2, true);
  for (let i = 0; i < pulses.mesh.count; i++) pulses.color(i, new Color(C.pulse));
  group.add(pulses.mesh);

  // ---- Floating flashcards around the brain -------------------------------------------------

  const cards = FLOATING.map(([t, r, y, size], i) => {
    const angle = A(t);
    const [x, z] = polar(r, angle);
    const rotY = facing(angle) + t * 0.5;
    const pivot = new Matrix4().compose(
      new Vector3(x, y, z),
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rotY),
      new Vector3(1, 1, 1),
    );
    const rig = Rig.at(x, y, z, rotY);
    const w = size;
    const h = size * (CARD_H / CARD_W);
    rig.attach(quads, quads.size);
    quads.add(pivot, CARD_FRONT[i]!, 0, 0, 0.03, w, h);
    rig.attach(quads, quads.size);
    quads.add(pivot, CARD_BACK[i]!, 0, 0, -0.03, w, h, { y: Math.PI });
    return rig;
  });

  // ---- Reading corners framing the view -----------------------------------------------------

  {
    const angle = A(-0.74);
    const corner = frame(...polar(23.5, angle), facing(angle) + 0.45);
    kit.at(...corner.xyz(0, 0, 0), corner.rot);
    readingCorner(kit);
  }
  {
    const angle = A(0.76);
    const corner = frame(...polar(25, angle), facing(angle) - 0.5);
    kit.at(...corner.xyz(0, 0, 0), corner.rot);
    lowBookcase(kit);
  }

  // ---- Giant books closing the view: rows standing upright, stacks lying down ---------------

  let title = 0;
  const book = (b: Omit<GiantBook, 'title'>) => giantBook(kit, titles, { ...b, title: title++ });
  /** A row of upright books, spines to the viewer, the last one leaning left on its neighbour. */
  const row = (t: number, r: number, books: [w: number, h: number][], lean: number) => {
    const angle = A(t);
    const f = frame(...polar(r, angle), facing(angle));
    const total = books.reduce((sum, [w]) => sum + w + 0.25, 0);
    let x = -total / 2;
    books.forEach(([w, h], i) => {
      const leaning = i === books.length - 1 && lean !== 0;
      // A leaning book rests its top corner on its neighbour's side.
      const at = leaning ? x - 0.25 + (w / 2) * Math.cos(lean) + h * Math.sin(lean) : x + w / 2;
      kit.at(...f.xyz(at, 0, 0), f.rot);
      book({ w, h, d: 11, cover: COVERS[(title * 3) % COVERS.length]!, tilt: leaning ? lean : 0 });
      x += w + 0.25;
    });
  };
  /** A stack of books lying flat, each a little turned. */
  const stack = (t: number, r: number, books: [w: number, h: number, turn: number][]) => {
    const angle = A(t);
    let y = 0;
    for (const [w, h, turn] of books) {
      const [x, z] = polar(r, angle);
      kit.at(x, y, z, facing(angle) + turn);
      book({ w, h, d: h * 0.72, cover: COVERS[(title * 3) % COVERS.length]!, tilt: Math.PI / 2 });
      y += w;
    }
  };

  row(
    -0.5,
    77,
    [
      [3.2, 16],
      [2.6, 13.5],
      [3.8, 17.5],
      [2.8, 14.5],
    ],
    0.28,
  );
  stack(-0.8, 66, [
    [2.6, 13, 0.1],
    [2.2, 11.5, -0.12],
    [2.8, 10, 0.25],
  ]);
  stack(0.4, 75, [
    [3.0, 15, -0.08],
    [2.4, 13.5, 0.14],
    [2.7, 12.5, -0.1],
    [2.2, 10.5, 0.3],
  ]);
  row(
    0.66,
    84,
    [
      [3.4, 15],
      [2.7, 12.5],
    ],
    0.3,
  );
  stack(-0.15, 86, [
    [2.4, 12, 0.05],
    [2.0, 10, -0.2],
  ]);

  // ---- Bake ---------------------------------------------------------------------------------

  // Rigs of the people: the head nods, the tea goes to the mouth.
  const nods = [teacher.head, clipboardReader.head, climber.head].filter((r): r is Rig => !!r);
  const writers = [clipboardReader.hand, climber.hand].filter((r): r is Rig => !!r);
  const cup = sipper.hand;

  group.add(...kit.build());
  const screens = quads.build(true);
  if (screens) group.add(screens);
  const spines = titles.build();
  if (spines) group.add(spines);

  animate(group, (time) => {
    // The brain breathes slowly and glows a little more when a light reaches it.
    let glow = 0;
    const n = cables.length;
    for (let i = 0; i < n * 2; i++) {
      const cable = cables[i % n]!;
      const period = 7 + (i % n) * 0.9;
      const u = ((time + (i * period) / 2 + i * 1.3) % period) / period;
      const points = cable.points;
      const last = points.length / 3 - 1;
      const f = u * last;
      const k = Math.min(last - 1, Math.floor(f));
      const t = f - k;
      const x = points[k * 3]! + (points[k * 3 + 3]! - points[k * 3]!) * t;
      const y = points[k * 3 + 1]! + (points[k * 3 + 4]! - points[k * 3 + 1]!) * t;
      const z = points[k * 3 + 2]! + (points[k * 3 + 5]! - points[k * 3 + 2]!) * t;
      const s = 0.5 * Math.min(1, u * 12) * Math.min(1, (1 - u) * 20);
      pulses.set(i, x, y, z, s);
      if (u > 0.9) glow += (u - 0.9) * 10 * (1 - u) * 10;
    }
    pulses.commit();
    brainMaterial.emissiveIntensity = 0.06 + Math.min(0.2, glow * 0.1);
    const breath = 1 + 0.01 * Math.sin(time * 0.9);
    brainMesh.scale.set(breath, breath, breath);

    // Flashcards float, sway, and now and then flip over to show their answer, then back.
    cards.forEach((card, i) => {
      card.position.y = 0.35 * Math.sin(time * 0.7 + i * 1.7);
      card.rotation.z = 0.05 * Math.sin(time * 0.5 + i * 2.3);
      const cycle = 18;
      const c = (time + i * 3.6) % cycle;
      const flip = c < 1.2 ? c / 1.2 : c < 7 ? 1 : c < 8.2 ? 1 - (c - 7) / 1.2 : 0;
      card.rotation.y = Math.PI * smooth(flip) + 0.12 * Math.sin(time * 0.4 + i);
      card.update();
    });

    // The teacher and the readers nod now and then; pencils write on the clipboards.
    nods.forEach((head, i) => {
      head.rotation.x = 0.22 * bumpCycle(time + i * 2.9, 5.5, 1.4);
      head.update();
    });
    writers.forEach((hand, i) => {
      hand.position.x = 0.025 * Math.sin(time * 6 + i);
      hand.position.y = 0.015 * Math.sin(time * 3.1 + i);
      hand.update();
    });
    // A sip of tea every few seconds.
    if (cup) {
      cup.rotation.x = -1.05 * bumpCycle(time, 7, 2.6);
      cup.update();
    }
  });
  return group;
}

/** 0 → 1 → 0 over `length` seconds, once every `period` seconds. */
function bumpCycle(time: number, period: number, length: number): number {
  const t = (time % period) / length;
  return t >= 1 ? 0 : Math.sin(Math.PI * t) ** 2;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** 0 → 1 between 0 and 1, smoothly (0 below, 1 above). */
function step(t: number): number {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------------------------------
// The brain
//
// Low-poly like the rest of the world: each hemisphere is a coarse sphere pushed into the brain's
// profile (flat medial face, flatter base, a temporal lobe hanging low at the front), its
// vertices sunk where the folds' grooves run so the facets catch the light, and each face
// painted in one of three pinks by how deep in a groove it sits. A striped cerebellum sits under
// the back. Brain space: front (+X), up (+Y), sides (±Z), the ground of the dais at y = 0.

/** Half-length, half-height (top / base), half-width, height of the centre, side offset. */
const B = { a: 9, top: 5.4, base: 3.3, c: 5.2, y: 9.6, off: 0.95, medial: 0.15 };

/** Directions (brain space) where the electrodes sit, on the near hemisphere (side -1). */
const ELECTRODES: V3[] = [
  [0.35, 0.8, -0.5],
  [0.72, 0.4, -0.6],
  [0.88, 0.15, -0.35],
  [-0.3, 0.65, -0.7],
  [-0.72, 0.5, -0.45],
];

const SHAPE_N = new Vector3();

/**
 * The surface of hemisphere `side` in direction (dx, dy, dz): writes the point (and its rough
 * normal) and returns how deep in a groove it is (0 on a fold, 1 at the bottom of a groove).
 */
function brainShape(
  dx: number,
  dy: number,
  dz: number,
  side: number,
  out: Vector3,
  normal?: Vector3,
): number {
  const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
  dx /= l;
  dy /= l;
  dz /= l;
  const lateral = dz * side;
  const x = B.a * dx * (dy < 0 ? 1 - 0.12 * -dy : 1);
  let y = dy > 0 ? B.top * dy * (1 + 0.07 * dx) : B.base * dy;
  let z = lateral > 0 ? B.c * dz : B.c * dz * B.medial;
  // The temporal lobe: low, to the front, on the outer side.
  const temporal =
    step((0.7 - Math.abs(dx - 0.2)) / 0.45) *
    step((-dy - 0.05) / 0.45) *
    step((lateral + 0.2) / 0.5);
  y -= 2.2 * temporal;
  z += side * 0.5 * temporal;
  // The back narrows a little into the occipital lobe.
  if (dx < 0) z *= 1 - 0.18 * dx * dx;

  // Grooves: contour lines of a smooth, warped field make long winding folds.
  const f =
    Math.sin(0.62 * x + 1.6 * Math.sin(0.45 * y + 0.25 * z)) +
    Math.sin(0.7 * y + 1.5 * Math.sin(0.5 * z - 0.35 * x)) +
    Math.sin(0.66 * z + 1.4 * Math.sin(0.42 * x + 0.3 * y + side));
  let groove = 1 - step(Math.abs(Math.sin(f * 0.9)) / 0.55);
  // The lateral sulcus: a long groove above the temporal lobe, rising towards the back.
  const sylvian =
    Math.exp(-((y - (-1.3 + 0.22 * x)) ** 2) / 0.35) *
    step((x + 3) / 2) *
    step((7 - x) / 2) *
    step(lateral / 0.3);
  groove = Math.max(groove * step((lateral + 0.3) / 0.4), sylvian);

  const n = SHAPE_N.set(x / (B.a * B.a), y / (B.top * B.top), z / (B.c * B.c)).normalize();
  const depth = -0.55 * groove - 0.5 * sylvian;
  out.set(x + n.x * depth, B.y + y + n.y * depth, side * B.off + z + n.z * depth);
  if (normal) normal.copy(n);
  return groove;
}

/**
 * The whole brain as one flat-shaded mesh, one pink per face: light on the folds, deeper in the
 * grooves. Owned by the slice.
 */
function brainGeometry(accent: Color): BufferGeometry {
  const tones = [
    new Color(accent),
    new Color(accent).multiplyScalar(0.78),
    new Color(accent).multiplyScalar(0.56),
  ];
  const p = new Vector3();
  const geometries: BufferGeometry[] = [];

  /** Moves the sphere's vertices with `shape` (which returns their groove), then paints faces. */
  const sculpt = (
    sphere: BufferGeometry,
    shape: (x: number, y: number, z: number, out: Vector3) => number,
    jitter: number,
  ) => {
    sphere.deleteAttribute('uv');
    sphere.deleteAttribute('normal');
    const indexed = sphere.getAttribute('position');
    const grooves = new Float32Array(indexed.count);
    for (let i = 0; i < indexed.count; i++) {
      grooves[i] = shape(indexed.getX(i), indexed.getY(i), indexed.getZ(i), p);
      indexed.setXYZ(i, p.x, p.y, p.z);
    }
    const index = sphere.getIndex()!.array;
    const flat = sphere.toNonIndexed();
    sphere.dispose();
    const colors = new Float32Array(flat.getAttribute('position').count * 3);
    for (let f = 0; f < index.length / 3; f++) {
      const groove =
        (grooves[index[f * 3]!]! + grooves[index[f * 3 + 1]!]! + grooves[index[f * 3 + 2]!]!) / 3;
      // A little per-face variation, like a hand-painted low-poly model.
      const tone = groove > 0.4 ? 2 : groove > 0.15 ? 1 : 0;
      const shade = 1 + jitter * (((f * 2654435761) % 1000) / 1000 - 0.5);
      for (let v = 0; v < 3; v++) {
        tones[tone]!.toArray(colors, (f * 3 + v) * 3);
        for (let k = 0; k < 3; k++) colors[(f * 3 + v) * 3 + k]! *= shade;
      }
    }
    flat.setAttribute('color', new Float32BufferAttribute(colors, 3));
    flat.computeVertexNormals();
    geometries.push(flat);
  };

  for (const side of [-1, 1]) {
    // The sphere's seam goes in the middle of the medial face, where it never shows.
    sculpt(
      new SphereGeometry(1, 30, 18, side > 0 ? Math.PI * 1.5 : Math.PI / 2),
      (x, y, z, out) => brainShape(x, y, z, side, out),
      0.08,
    );
  }
  // Cerebellum: two striped lobes tucked under the back.
  for (const side of [-1, 1]) {
    sculpt(
      new SphereGeometry(1, 14, 9),
      (x, y, z, out) => {
        const groove = 1 - step(Math.abs(Math.sin(y * 4.5)) / 0.6);
        const s = 1 - 0.08 * groove;
        out.set(-6.4 + x * 3.3 * s, B.y - 3.3 + y * 2.1 * s, side * 2.6 + z * 2.8 * s);
        return groove * 0.8;
      },
      0.06,
    );
  }

  const merged = mergeGeometries(geometries)!;
  for (const g of geometries) g.dispose();
  return merged;
}

/** Cables as one mesh: a tube per cable, coloured per vertex. Owned by the slice. */
function cableMesh(cables: Cable[]): Mesh {
  const color = new Color();
  const geometries = cables.map(({ curve, color: hex }) => {
    const tube = new TubeGeometry(curve, 64, 0.17, 5, false);
    tube.deleteAttribute('uv');
    color.set(hex);
    const n = tube.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) color.toArray(colors, i * 3);
    tube.setAttribute('color', new Float32BufferAttribute(colors, 3));
    return tube;
  });
  const merged = mergeGeometries(geometries)!;
  for (const g of geometries) g.dispose();
  return new Mesh(merged, new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
}

// ---------------------------------------------------------------------------------------------
// Giant books

interface GiantBook {
  /** Thickness, height and depth (spine to fore-edge), standing upright. */
  w: number;
  h: number;
  d: number;
  cover: string;
  /** Rotation about the spine axis (Z): 0 upright, ±0.3 leaning, π/2 lying on its side. */
  tilt: number;
  /** Index of the title on the spine label. */
  title: number;
}

/**
 * A giant hardback, spine facing +Z: cloth covers, a block of pages, gilt bands and a label on
 * the spine. Built upright in the current frame, then turned by `tilt` and set on the ground.
 */
function giantBook(kit: Kit, titles: Quads, b: GiantBook): void {
  const { w, h, d, cover, tilt } = b;
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  // Lowest corner once turned, so the book stands on the floor.
  const lift = -Math.min(...[-w / 2, w / 2].flatMap((x) => [0, h].map((y) => x * sin + y * cos)));
  const shiftX = tilt > 1 ? h / 2 : 0;
  const turn = (x: number, y: number): [number, number] => [
    x * cos - y * sin + shiftX,
    x * sin + y * cos + lift,
  ];
  /** A box centred at (x, y, z) of the upright book. */
  const box = (
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    color: string,
  ) => {
    const [cx, cy] = turn(x, y);
    // Primitives stand on their base: move the origin down by half the height, turned.
    kit.part('box', cx + (sy / 2) * sin, cy - (sy / 2) * cos, z, sx, sy, sz, color, { z: tilt });
  };
  const cov = Math.min(0.35, w * 0.12);
  box(0, h / 2 + 0.25, -0.15, w - cov * 2 + 0.05, h - 0.5, d - 0.5, C.pages);
  box(0, h / 2 + 0.25, -d / 2 + 0.3, w - cov * 2 + 0.1, h - 0.6, 0.12, C.pagesShade);
  for (const side of [-1, 1]) box(side * (w / 2 - cov / 2), h / 2, 0, cov, h, d, cover);
  box(0, h / 2, d / 2 - 0.15, w, h, 0.3, cover);
  for (const y of [h * 0.08, h * 0.13, h * 0.87, h * 0.92]) {
    box(0, y, d / 2 + 0.02, w * 0.96, 0.12, 0.08, C.gilt);
  }
  // The label: vertical text upright, readable once the book lies down.
  const [lx, ly] = turn(0, h * 0.5);
  const lw = Math.min(h * 0.62, 9);
  const lh = Math.min(w * 0.62, lw * 0.19);
  titles.add(kit.matrix, BOOK_TITLES[b.title % BOOK_TITLES.length]!, lx, ly, d / 2 + 0.07, lw, lh, {
    z: tilt - Math.PI / 2,
  });
}

// ---------------------------------------------------------------------------------------------
// Ground textures (shared, built lazily once)

let carpet: CanvasTexture | null = null;

/** Low-pile wool: soft mottling and short tufts on white, multiplied by the carpet colour. */
function carpetTexture(): CanvasTexture {
  if (carpet) return carpet;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, size, size);
  let seed = 11;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 180; i++) {
    g.fillStyle = `rgba(110, 90, 70, ${0.02 + rand() * 0.035})`;
    g.beginPath();
    g.arc(rand() * size, rand() * size, 6 + rand() * 22, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 2600; i++) {
    const light = rand() < 0.5;
    g.fillStyle = light ? 'rgba(255, 252, 245, 0.35)' : `rgba(90, 70, 55, ${0.06 + rand() * 0.08})`;
    g.fillRect(rand() * size, rand() * size, 1 + rand() * 1.5, 1 + rand() * 1.5);
  }
  carpet = new CanvasTexture(canvas);
  carpet.colorSpace = SRGBColorSpace;
  carpet.wrapS = carpet.wrapT = RepeatWrapping;
  carpet.repeat.set(26, 26);
  carpet.anisotropy = 4;
  return carpet;
}

const rugs = new Map<'round' | 'square', CanvasTexture>();

/** A wool rug with a cream border: lilac and round under the brain, terracotta and square elsewhere. */
function rugTexture(kind: 'round' | 'square'): CanvasTexture {
  const cached = rugs.get(kind);
  if (cached) return cached;
  const w = 512;
  const h = kind === 'round' ? 512 : 334;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  const [field, dark] =
    kind === 'round' ? [C.rugLilac, C.rugLilacDark] : [C.rugTerracotta, C.rugTerracottaDark];
  if (kind === 'round') {
    const ring = (r: number, color: string) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc(w / 2, h / 2, r, 0, Math.PI * 2);
      g.fill();
    };
    ring(256, dark);
    ring(244, C.rugBorder);
    ring(226, dark);
    ring(214, field);
    ring(120, dark);
    ring(112, C.rugBorder);
    ring(100, field);
  } else {
    const rect = (inset: number, color: string) => {
      g.fillStyle = color;
      g.fillRect(inset, inset, w - inset * 2, h - inset * 2);
    };
    rect(0, dark);
    rect(12, C.rugBorder);
    rect(28, dark);
    rect(38, field);
    // A row of small diamonds down the middle.
    g.fillStyle = C.rugBorder;
    for (let x = 90; x < w - 60; x += 56) {
      g.beginPath();
      g.moveTo(x, h / 2 - 16);
      g.lineTo(x + 16, h / 2);
      g.lineTo(x, h / 2 + 16);
      g.lineTo(x - 16, h / 2);
      g.fill();
    }
  }
  // Pile: fine speckle over everything.
  let seed = 5;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = rand() < 0.5 ? 'rgba(255, 255, 255, 0.12)' : 'rgba(40, 30, 50, 0.08)';
    g.fillRect(rand() * w, rand() * h, 1.5, 1.5);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  rugs.set(kind, texture);
  return texture;
}

// ---------------------------------------------------------------------------------------------
// Props

interface Look {
  skin: string;
  hair: string;
  trousers: string;
  hairStyle: 'short' | 'side' | 'bun';
  pose: 'point' | 'sitTea' | 'sitType' | 'clipboard';
}

/**
 * A scientist in a white lab coat and round glasses, facing +Z. Returns the rigs of the head
 * (pivot at the neck) and of the moving hand (the cup, the pencil), when the pose has one.
 */
function scientist(at: Scaled, s: number, look: Look): { head?: Rig; hand?: Rig } {
  const { part, bone, kit } = at(s);
  const sitting = look.pose === 'sitTea' || look.pose === 'sitType';
  const dy = sitting ? -0.36 : 0;

  // Legs and shoes.
  for (const side of [-1, 1]) {
    const x = 0.11 * side;
    if (sitting) {
      bone([x, 0.5, 0], [x, 0.5, 0.42], 0.17, look.trousers);
      bone([x, 0.5, 0.42], [x, 0.08, 0.46], 0.16, look.trousers);
      part('box', x, 0, 0.52, 0.15, 0.1, 0.28, C.shoe);
    } else {
      part('cylinder', x, 0.08, 0, 0.17, 0.78, 0.17, look.trousers);
      part('box', x, 0, 0.04, 0.15, 0.1, 0.28, C.shoe);
    }
  }
  // The coat: its skirt (draped on the lap when sitting), the body, lapels and a pocket of pens.
  if (sitting) {
    part('box', 0, 0.46, 0.14, 0.48, 0.12, 0.56, C.coat);
    part('box', 0, 0.5, 0, 0.47, 0.6, 0.3, C.coat);
  } else {
    part('box', 0, 0.42, 0, 0.5, 0.5, 0.31, C.coat);
  }
  part('box', 0, 0.86 + dy, 0, 0.47, 0.56, 0.29, C.coat);
  part('box', 0, 1.22 + dy, 0.148, 0.13, 0.18, 0.01, C.shirt);
  part('box', 0.06, 1.12 + dy, 0.15, 0.02, 0.28, 0.01, C.coatShade, { z: 0.35 });
  part('box', -0.06, 1.12 + dy, 0.15, 0.02, 0.28, 0.01, C.coatShade, { z: -0.35 });
  part('box', -0.12, 1.02 + dy, 0.152, 0.1, 0.11, 0.01, C.coatShade);
  part('box', -0.14, 1.09 + dy, 0.155, 0.012, 0.07, 0.012, C.fuji);
  part('box', -0.11, 1.09 + dy, 0.155, 0.012, 0.07, 0.012, C.amber);
  for (const side of [-1, 1]) part('ball', 0.25 * side, 1.34 + dy, 0, 0.17, 0.17, 0.17, C.coat);

  // Arms, by pose. Points are shoulder → elbow → hand.
  const shoulder = (side: number): V3 => [0.27 * side, 1.33 + dy, 0];
  const arm = (side: number, elbow: V3, hand: V3) => {
    bone(shoulder(side), elbow, 0.13, C.coat);
    bone(elbow, hand, 0.11, C.coat);
    part('ball', hand[0], hand[1], hand[2], 0.1, 0.1, 0.1, look.skin);
  };
  const rest = (side: number) =>
    arm(side, [0.3 * side, 1.05 + dy, 0], [0.3 * side, 0.8 + dy, 0.04]);
  let hand: Rig | undefined;
  switch (look.pose) {
    case 'point': {
      rest(-1);
      // Right arm raised towards the screen, a thin pointer in hand.
      arm(1, [0.42, 1.36, 0.16], [0.56, 1.58, 0.34]);
      bone([0.56, 1.58, 0.34], [0.78, 2.0, 0.7], 0.025, C.ink2);
      break;
    }
    case 'sitTea': {
      rest(-1);
      // The cup rises to the mouth around the elbow.
      const elbow: V3 = [0.3, 1.05 + dy, 0.1];
      bone(shoulder(1), elbow, 0.13, C.coat);
      hand = kit.rig(elbow[0] * s, elbow[1] * s, elbow[2] * s);
      kit.into(hand, () => {
        bone(elbow, [0.22, 1.0 + dy, 0.36], 0.11, C.coat);
        part('ball', 0.2, 1.0 + dy, 0.38, 0.1, 0.1, 0.1, look.skin);
        part('cylinder', 0.17, 1.02 + dy, 0.44, 0.1, 0.12, 0.1, C.surface);
      });
      break;
    }
    case 'sitType': {
      for (const side of [-1, 1])
        arm(side, [0.3 * side, 1.0 + dy, 0.2], [0.16 * side, 1.08 + dy, 0.48]);
      break;
    }
    case 'clipboard': {
      // Left hand holds the clipboard, the right one writes on it.
      arm(-1, [-0.3, 1.02, 0.12], [-0.12, 1.05, 0.38]);
      part('box', -0.04, 0.94, 0.42, 0.3, 0.4, 0.02, '#c9a77a', { x: -0.6 });
      part('box', -0.04, 0.95, 0.43, 0.25, 0.32, 0.01, C.paper, { x: -0.6 });
      bone(shoulder(1), [0.3, 1.02, 0.12], 0.13, C.coat);
      hand = kit.rig(0.3 * s, 1.02 * s, 0.12 * s);
      kit.into(hand, () => {
        bone([0.3, 1.02, 0.12], [0.06, 1.06, 0.4], 0.11, C.coat);
        part('ball', 0.05, 1.07, 0.42, 0.1, 0.1, 0.1, look.skin);
        bone([0.05, 1.07, 0.42], [0.0, 1.18, 0.4], 0.018, C.amber);
      });
      break;
    }
  }

  // Head: face, hair, round glasses, a small smile. Nods around the neck.
  part('cylinder', 0, 1.38 + dy, 0, 0.11, 0.1, 0.11, look.skin);
  const head = look.pose === 'sitTea' ? undefined : kit.rig(0, (1.44 + dy) * s, 0);
  const face = () => {
    const y = 1.6 + dy;
    part('ball', 0, y, 0, 0.3, 0.34, 0.3, look.skin);
    part('ball', 0, y + 0.07, -0.025, 0.32, 0.24, 0.31, look.hair);
    if (look.hairStyle === 'side') {
      part('ball', 0.1, y + 0.13, 0.03, 0.18, 0.1, 0.24, look.hair, { z: -0.4 });
    } else if (look.hairStyle === 'bun') {
      part('ball', 0, y + 0.18, -0.12, 0.16, 0.16, 0.16, look.hair);
    }
    for (const side of [-1, 1]) {
      // Round glasses: a thin dark rim around a pale lens.
      part('cylinder', 0.068 * side, y - 0.01, 0.15, 0.11, 0.012, 0.11, C.ink, { x: Math.PI / 2 });
      part('cylinder', 0.068 * side, y - 0.01, 0.158, 0.085, 0.012, 0.085, C.lens, {
        x: Math.PI / 2,
      });
      part('ball', 0.15 * side, y, 0, 0.05, 0.08, 0.06, look.skin);
    }
    part('box', 0, y, 0.152, 0.04, 0.012, 0.01, C.ink);
    part('box', 0, y - 0.1, 0.145, 0.07, 0.014, 0.01, '#9a5a48');
  };
  if (head) kit.into(head, face);
  else face();
  return { head, hand };
}

/** A whiteboard-style screen on a rolling stand, showing Keiko's review card. Faces +Z. */
function rollingScreen(kit: Kit, quads: Quads): void {
  for (const side of [-1, 1]) {
    kit
      .part('box', 0.95 * side, 0.06, 0, 0.12, 0.06, 0.9, C.ink2)
      .part('box', 0.95 * side, 0.12, 0, 0.08, 2.1, 0.08, C.line);
    for (const z of [-0.4, 0.4]) kit.part('ball', 0.95 * side, 0.06, z, 0.12, 0.12, 0.12, C.ink2);
  }
  kit
    .part('box', 0, 1.15, -0.02, 2.5, 1.62, 0.1, C.ink2)
    .part('box', 0, 0.62, -0.02, 1.9, 0.06, 0.06, C.line);
  quads.add(kit.matrix, MONITOR, 0, 1.96, 0.04, 2.36, 1.48);
}

/** A small round table with a teapot and two cups. */
function teaTable(kit: Kit): void {
  kit
    .part('cylinder', 0, 0, 0, 0.5, 0.04, 0.5, C.ink2)
    .part('cylinder', 0, 0, 0, 0.08, 0.72, 0.08, C.ink2)
    .part('cylinder', 0, 0.72, 0, 0.95, 0.05, 0.95, C.wood)
    .part('ball', 0.05, 0.86, 0, 0.3, 0.24, 0.3, C.surface)
    .part('cylinder', 0.05, 0.96, 0, 0.12, 0.06, 0.12, C.surface)
    .part('box', 0.22, 0.82, 0, 0.18, 0.05, 0.05, C.surface, { z: 0.6 })
    .part('cylinder', -0.22, 0.77, 0.18, 0.11, 0.1, 0.11, C.surface)
    .part('cylinder', -0.22, 0.86, 0.18, 0.08, 0.01, 0.08, C.tea)
    // A small stack of flashcards in the deck colours.
    .part('box', -0.15, 0.77, -0.22, 0.28, 0.03, 0.2, DECKS[0][0])
    .part('box', -0.15, 0.8, -0.22, 0.28, 0.03, 0.2, DECKS[2][0], { y: 0.2 })
    .part('box', -0.15, 0.83, -0.22, 0.28, 0.03, 0.2, DECKS[3][0], { y: -0.1 });
}

function stool(kit: Kit): void {
  kit
    .part('cylinder', 0, 0, 0, 0.42, 0.04, 0.42, C.ink2)
    .part('cylinder', 0, 0, 0, 0.07, 0.6, 0.07, C.ink2)
    .part('cylinder', 0, 0.56, 0, 0.56, 0.1, 0.56, C.wood);
}

function rollingChair(kit: Kit): void {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    kit.part('box', Math.cos(a) * 0.2, 0.04, Math.sin(a) * 0.2, 0.42, 0.05, 0.07, C.ink2, {
      y: -a,
    });
  }
  kit
    .part('cylinder', 0, 0, 0, 0.08, 0.6, 0.08, C.ink2)
    .part('box', 0, 0.58, 0, 0.62, 0.1, 0.6, C.ink2)
    .part('box', 0, 0.62, -0.32, 0.56, 0.75, 0.08, C.ink2);
}

function pottedPlant(kit: Kit, s: number): void {
  kit
    .part('cylinder', 0, 0, 0, 0.6 * s, 0.6 * s, 0.6 * s, C.pot)
    .part('ball', 0, 0.85 * s, 0, 0.75 * s, 0.7 * s, 0.75 * s, C.leaves)
    .part('ball', 0.18 * s, 1.15 * s, 0.05 * s, 0.5 * s, 0.5 * s, 0.5 * s, C.leavesDark)
    .part('ball', -0.2 * s, 1.08 * s, -0.08 * s, 0.45 * s, 0.45 * s, 0.45 * s, C.leaves);
}

/** A white console with a screen and knobs; its cables leave from the back. Faces +Z. */
function console_(kit: Kit, quads: Quads, screen: AtlasCell): void {
  kit
    .part('box', 0, 0, 0, 2.4, 1.0, 1.0, C.stand)
    .part('box', 0, 0.98, 0.15, 2.4, 0.08, 0.75, C.standShade, { x: 0.25 })
    .part('box', 0, 1.0, -0.38, 2.2, 1.35, 0.1, C.ink2, { x: -0.12 });
  quads.add(kit.matrix, screen, 0, 1.67, -0.3, 2.05, 1.2, { x: -0.12 });
  const knobs = [C.fuji, '#e0913f', '#5fb383', C.fuji, C.ink4];
  knobs.forEach((color, i) => {
    kit.part('cylinder', -0.8 + i * 0.4, 1.06, 0.2, 0.13, 0.08, 0.13, color, { x: 0.25 });
  });
}

/** Rolling stairs up to a small platform with a rail, `top` metres high. The platform faces +Z. */
function rollingStairs(kit: Kit, top: number): void {
  const run = top * 0.8;
  for (const x of [-0.8, 0.8]) {
    for (const z of [-0.8, 0.8]) kit.part('cylinder', x, 0, z, 0.1, top, 0.1, C.line);
    // Stringers of the steps and the hand rails, going down away from the brain.
    limb(kit, [x, top, -0.8], [x, 0, -0.8 - run], 0.12, C.line);
    limb(kit, [x, top + 1.0, -0.8], [x, 1.0, -0.8 - run], 0.06, C.ink4);
    kit.part('cylinder', x, top, 0.8, 0.06, 1.0, 0.06, C.ink4);
  }
  kit.part('box', 0, top, 0, 1.8, 0.1, 1.8, C.stand);
  kit.part('box', 0, top + 1.0, 0.8, 1.6, 0.06, 0.06, C.ink4);
  const steps = Math.round(top / 0.8);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    kit.part('box', 0, top * (1 - t), -0.8 - t * run, 1.6, 0.08, 0.5, C.stand);
  }
}

/** An armchair, a floor lamp, a side table and a pile of books. Faces +Z. */
function readingCorner(kit: Kit): void {
  // Armchair: seat, back, rolled arms, a cushion.
  kit
    .part('box', 0, 0, 0, 1.9, 0.5, 1.6, C.fabricDark)
    .part('box', 0, 0.5, 0.1, 1.5, 0.22, 1.35, C.fabric)
    .part('box', 0, 0.5, -0.65, 1.9, 1.35, 0.4, C.fabric, { x: -0.12 })
    .part('box', -0.4, 0.72, -0.25, 0.6, 0.5, 0.25, C.rugLilac, { x: -0.3, z: 0.15 });
  for (const side of [-1, 1]) {
    kit
      .part('box', 0.85 * side, 0.5, 0, 0.3, 0.45, 1.6, C.fabric)
      .part('cylinder', 0.85 * side, 0.95, -0.8, 0.36, 1.6, 0.36, C.fabric, { x: Math.PI / 2 });
  }
  for (const [x, z] of [
    [-0.8, 0.7],
    [0.8, 0.7],
    [-0.8, -0.7],
    [0.8, -0.7],
  ] as const) {
    kit.part('cylinder', x, 0, z, 0.1, 0.12, 0.1, C.walnut);
  }
  // Floor lamp behind the chair, its warm bulb under the shade.
  kit
    .part('cylinder', 1.5, 0, -0.7, 0.5, 0.05, 0.5, C.ink2)
    .part('cylinder', 1.5, 0, -0.7, 0.06, 2.6, 0.06, C.ink2)
    .part('cylinder', 1.5, 2.45, -0.7, 0.75, 0.55, 0.75, C.lampShade)
    .part('glow', 1.5, 2.45, -0.7, 0.35, 0.35, 0.35, C.lampLight);
  // A side table with a mug, and books piled on the floor.
  kit
    .part('cylinder', -1.6, 0, 0.1, 0.7, 0.6, 0.7, C.walnut)
    .part('cylinder', -1.6, 0.6, 0.15, 0.14, 0.16, 0.14, C.surface);
  [COVERS[1], COVERS[4], COVERS[0], COVERS[3]].forEach((color, i) => {
    kit.part('box', -1.2, i * 0.14, 1.2, 0.75, 0.13, 0.55, color, { y: 0.3 * Math.sin(i * 2.1) });
  });
}

/** A low walnut bookcase full of books. Faces +Z. */
function lowBookcase(kit: Kit): void {
  const w = 3.4;
  kit
    .part('box', 0, 0, -0.05, w, 1.6, 0.1, C.walnut)
    .part('box', -w / 2, 0, 0.2, 0.1, 1.6, 0.6, C.walnut)
    .part('box', w / 2, 0, 0.2, 0.1, 1.6, 0.6, C.walnut);
  for (const y of [0, 0.78, 1.55]) kit.part('box', 0, y, 0.2, w, 0.07, 0.6, C.walnut);
  // Books on both shelves, a few lying, the rest upright, in the covers' colours.
  for (const shelf of [0.07, 0.85]) {
    let x = -w / 2 + 0.12;
    for (let i = 0; x < w / 2 - 0.25; i++) {
      const t = 0.1 + ((i * 37) % 7) * 0.02;
      const h = 0.48 + ((i * 53) % 5) * 0.05;
      kit.part(
        'box',
        x + t / 2,
        shelf,
        0.22,
        t,
        h,
        0.42,
        COVERS[(i * 3 + (shelf > 0.5 ? 2 : 0)) % COVERS.length]!,
      );
      x += t + 0.015;
      if (i % 9 === 8) x += 0.25;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Atlas: the floating flashcards (front and back), the screens, Keiko's logo, book labels.

/** Floating cards: angle (in half slices), distance, height, width. */
const FLOATING: [t: number, r: number, y: number, w: number][] = [
  [-0.52, 50, 11.5, 3.4],
  [-0.3, 46, 17.2, 3.0],
  [0.02, 49, 20.4, 2.8],
  [0.31, 46.5, 17.6, 3.1],
  [0.53, 50.5, 11.0, 3.4],
];

/** Question and answer of each card, from different decks. */
const CARD_TEXT: [front: string, back: string, hint: string][] = [
  ['稽', 'けいこ', 'practice'],
  ['H₂O', 'water', 'chemistry'],
  ['π', '3.14159…', 'maths'],
  ['Fe', 'iron', 'elements'],
  ['Lima', 'Peru', 'capital of…'],
];

const ATLAS = 1024;
const CARD_W = 200;
const CARD_H = 136;
const cell = (x: number, y: number, w: number, h: number): AtlasCell => ({
  u0: x / ATLAS,
  u1: (x + w) / ATLAS,
  v0: 1 - (y + h) / ATLAS,
  v1: 1 - y / ATLAS,
});
const CARD_FRONT = CARD_TEXT.map((_, i) => cell(i * 204, 0, CARD_W, CARD_H));
const CARD_BACK = CARD_TEXT.map((_, i) => cell(i * 204, 140, CARD_W, CARD_H));
const MONITOR = cell(0, 280, 320, 200);
const CHART = cell(330, 280, 320, 200);
const BARS = cell(660, 280, 320, 200);
const LOGO = cell(0, 490, 128, 128);
/** Spine labels of the giant books. */
const TITLES = [
  'ANATOMY',
  '漢字',
  'CHEMISTRY',
  'HISTORY',
  'ATLAS',
  'MATHS',
  'BIOLOGY',
  'MUSIC',
  'PHYSICS',
  'ASTRONOMY',
  'POETRY',
  'GRAMMAR',
];
const BOOK_TITLES = TITLES.map((_, i) =>
  cell((i % 4) * 256, 640 + Math.floor(i / 4) * 52, 256, 48),
);

const SERIF = '"Newsreader", "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", Georgia, serif';
const SANS = '"Geist", "Helvetica Neue", Helvetica, Arial, sans-serif';

let atlas: CanvasTexture | null = null;

function labAtlas(): CanvasTexture {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS;
  const g = canvas.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
  };

  // Cards: paper, a deck-coloured band on top, the question (front) or the answer (back).
  CARD_TEXT.forEach(([front, back, hint], i) => {
    const [tint, ink] = DECKS[i]!;
    for (const [y, text, isBack] of [
      [0, front, false],
      [140, back, true],
    ] as const) {
      const x = i * 204;
      g.fillStyle = C.surface;
      g.fillRect(x, y, CARD_W, CARD_H);
      g.fillStyle = tint;
      g.fillRect(x, y, CARD_W, 22);
      g.fillStyle = ink;
      g.font = `600 13px ${SANS}`;
      g.fillText(hint.toUpperCase(), x + CARD_W / 2, y + 12);
      g.fillStyle = isBack ? C.fuji : C.ink;
      const size = text.length > 4 ? 40 : 60;
      g.font = `500 ${isBack ? size - 6 : size}px ${SERIF}`;
      g.fillText(text, x + CARD_W / 2, y + 78);
      if (isBack) {
        // Again · Hard · Good · Easy.
        ['#b4471a', '#8a5a0b', C.fuji, '#2f7d4f'].forEach((color, k) => {
          g.fillStyle = color;
          g.fillRect(x + 36 + k * 34, y + 116, 26, 8);
        });
      }
      g.strokeStyle = C.line;
      g.lineWidth = 3;
      g.strokeRect(x + 1.5, y + 1.5, CARD_W - 3, CARD_H - 3);
    }
  });

  // The review screen: sidebar, the card with 稽, a "Show answer" button.
  {
    const [x, y] = [0, 280];
    g.fillStyle = C.paper;
    g.fillRect(x, y, 320, 200);
    g.fillStyle = C.sidebar;
    g.fillRect(x, y, 64, 200);
    g.fillStyle = C.fuji;
    roundRect(x + 14, y + 14, 36, 36, 9);
    g.fill();
    g.fillStyle = C.paper;
    g.font = `600 24px ${SERIF}`;
    g.fillText('稽', x + 32, y + 33);
    for (let k = 0; k < 4; k++) {
      g.fillStyle = k === 0 ? C.surface : C.line;
      g.fillRect(x + 12, y + 66 + k * 22, 40, 12);
    }
    g.fillStyle = C.surface;
    roundRect(x + 86, y + 18, 214, 124, 10);
    g.fill();
    g.strokeStyle = C.line;
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = C.ink;
    g.font = `500 64px ${SERIF}`;
    g.fillText('稽', x + 193, y + 82);
    g.fillStyle = C.fuji;
    roundRect(x + 128, y + 154, 130, 30, 8);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = `600 15px ${SANS}`;
    g.fillText('Show answer', x + 193, y + 170);
  }

  // Console A: retention over 30 days, a calm green line.
  {
    const [x, y] = [330, 280];
    g.fillStyle = C.surface;
    g.fillRect(x, y, 320, 200);
    g.textAlign = 'left';
    g.fillStyle = C.ink4;
    g.font = `500 16px ${SANS}`;
    g.fillText('Retention · 30d', x + 20, y + 26);
    g.fillStyle = C.ink;
    g.font = `600 44px ${SANS}`;
    g.fillText('86.9%', x + 20, y + 70);
    g.fillStyle = C.green;
    g.font = `500 16px ${SANS}`;
    g.fillText('+1.9', x + 160, y + 78);
    g.textAlign = 'center';
    g.strokeStyle = C.green;
    g.lineWidth = 4;
    g.lineJoin = 'round';
    g.beginPath();
    const values = [0.5, 0.45, 0.6, 0.72, 0.68, 0.8, 0.62, 0.7, 0.58, 0.74, 0.66, 0.78, 0.7, 0.84];
    values.forEach((v, k) => {
      const px = x + 20 + (k / (values.length - 1)) * 280;
      const py = y + 182 - v * 80;
      if (k === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    });
    g.stroke();
  }

  // Console B: the next seven days, grey bars and today's in Fuji.
  {
    const [x, y] = [660, 280];
    g.fillStyle = C.surface;
    g.fillRect(x, y, 320, 200);
    g.textAlign = 'left';
    g.fillStyle = C.ink4;
    g.font = `500 16px ${SANS}`;
    g.fillText('Next 7 days', x + 20, y + 26);
    g.textAlign = 'center';
    [5, 6, 5, 2, 5, 4, 3].forEach((v, k) => {
      const h = v * 20;
      g.fillStyle = k === 0 ? C.fuji : C.muted;
      g.fillRect(x + 24 + k * 40, y + 180 - h, 30, h);
    });
  }

  // Keiko's logo: 稽 on Fuji.
  {
    const [x, y] = [0, 490];
    g.fillStyle = C.stand;
    g.fillRect(x, y, 128, 128);
    g.fillStyle = C.fuji;
    roundRect(x + 8, y + 8, 112, 112, 28);
    g.fill();
    g.fillStyle = C.paper;
    g.font = `600 70px ${SERIF}`;
    g.fillText('稽', x + 64, y + 68);
  }

  // Book labels: parchment, a thin ink frame, the title in serif capitals.
  TITLES.forEach((text, i) => {
    const x = (i % 4) * 256;
    const y = 640 + Math.floor(i / 4) * 52;
    g.fillStyle = C.pages;
    g.fillRect(x, y, 256, 48);
    g.strokeStyle = C.ink2;
    g.lineWidth = 2;
    g.strokeRect(x + 5, y + 5, 246, 38);
    g.fillStyle = C.ink;
    g.font = `600 26px ${SERIF}`;
    g.fillText(text, x + 128, y + 25);
  });

  atlas = new CanvasTexture(canvas);
  atlas.colorSpace = SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}
