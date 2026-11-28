import {
  CanvasTexture,
  Euler,
  type BufferGeometry,
  Color,
  Group,
  Matrix4,
  Mesh,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
} from 'three';
import {
  accentMaterial,
  animate,
  arc,
  bump,
  type AtlasCell,
  type DecorContext,
  facing,
  frame,
  Kit,
  limb,
  mergeParts,
  type PartRotation,
  polar,
  type Primitive,
  Quads,
  SLICE_INNER,
  SLICE_OUTER,
  Swarm,
  type Rig,
} from './kit.ts';

/**
 * Kringel — an analog music shop laid out on a worn parquet floor, in the warm, faded colours
 * of lo-fi covers (walnut, cream, mustard, terracotta, dusty teal), as opposed to MeloMatch's
 * neon night.
 *
 * Right under the front card, a listening corner on a kilim rug: an analog synth on an X stand,
 * patch cables hanging from its panel, a turntable on a record cabinet, two studio monitors, a
 * floor lamp, a potted plant and a cat asleep on the rug. A chalkboard by the corner writes the
 * Strudel code of a beat, a nod to the app's code panel. On the left, record bins on a trestle
 * table with a customer in headphones digging through them; on the right, a glowing jukebox
 * and a hi-fi rack with a tube amp. A carpet runner leads to the landmark: a giant upright
 * reel-to-reel tape recorder in the accent colour (tape loops, Kringel's loops), flanked by
 * speaker stacks, with an upright piano and a modular synth wall on the sides.
 *
 * Instead of a scatter of props on the far floor, two walls facing us close the horizon on
 * either side of the recorder, each running from the slice edge to just beside it: records on
 * display on the left (sleeves with their disc peeking out, more leaning on a ledge), gig
 * posters of made-up artists and album ads on the right.
 */

const C = {
  floor: '#b98a5e',
  walnut: '#6b4528',
  walnutDark: '#4a2f1c',
  walnutLight: '#8a5d38',
  cream: '#efe3c8',
  plaster: '#e8d9b8',
  sage: '#8fa894',
  vinyl: '#171515',
  oat: '#d9c9a6',
  tolex: '#2b2624',
  panel: '#1f1c1b',
  silver: '#c9c4b8',
  steel: '#8f8b83',
  cone: '#3a3532',
  mustard: '#d6a23a',
  teal: '#5f8f88',
  pink: '#d8988a',
  terracotta: '#b5533c',
  olive: '#7d8048',
  navy: '#3f4a6b',
  plum: '#8a5a7a',
  red: '#c9473a',
  tape: '#5a3a26',
  pot: '#b8654a',
  leaf: '#4f7a4a',
  leafLight: '#6b9a5a',
  skin: '#e6b58c',
  hair: '#3a2a22',
  sweater: '#5f8f88',
  trousers: '#6b4a34',
  shoe: '#2a2220',
  cat: '#8e8a86',
  catDark: '#6a6662',
  // Glows: warm bulbs, VU meters, valves.
  bulb: '#ffd89a',
  vu: '#f6dc9a',
  valve: '#ffa64a',
  led: '#ff6a4a',
} as const;

/** Record sleeves: faded lo-fi cover colours. */
const SLEEVES = [
  C.pink,
  C.teal,
  C.mustard,
  C.olive,
  C.navy,
  C.terracotta,
  C.cream,
  C.plum,
] as const;

/** Listening corner, right under the front card. */
const CORNER_R = 19.8;
/** The tape recorder. */
const LANDMARK_R = 60;

type Part = (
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

export function kringelShop(ctx: DecorContext): Group {
  const { rand } = ctx;
  const half = ctx.halfAngle;
  const A = (t: number) => t * half;
  const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)]!;

  const group = new Group();
  const kit = new Kit();
  const quads = new Quads(shopAtlas());

  /** `part()` in the current frame with every size and offset multiplied by `s`. */
  const scaled =
    (s: number): Part =>
    (primitive, x, y, z, sx, sy, sz, color, rotation) =>
      kit.part(primitive, x * s, y * s, z * s, sx * s, sy * s, sz * s, color, rotation);

  // ---- Ground: the parquet floor ------------------------------------------------------------

  group.add(arc(SLICE_INNER, SLICE_OUTER, -half, half, '#ffffff', 0.02, parquetTexture()));

  // ---- Landmark: the giant reel-to-reel ----------------------------------------------------

  const deck = frame(...polar(LANDMARK_R, 0), facing(0));
  group.add(tapeBody(ctx, deck.xyz(0, 0, 0), deck.rot));
  kit.at(...deck.xyz(0, 0, 0), deck.rot);
  const recorder = tapeDetails(kit, quads);

  // Speaker stacks on either side of it.
  for (const side of [-1, 1]) {
    const angle = A(0.44 * side);
    const [x, z] = polar(LANDMARK_R - 10, angle);
    kit.at(x, 0, z, facing(angle) - 0.2 * side);
    speakerStack(kit);
  }

  // A carpet runner from the listening corner to the recorder.
  {
    const from = CORNER_R + 3.4;
    const to = LANDMARK_R - 4;
    kit.at(0, 0.035, -(from + to) / 2, 0);
    quads.add(kit.matrix, RUNNER, 0, 0, 0, 2.4, to - from, { x: -Math.PI / 2 });
  }

  // ---- The listening corner ----------------------------------------------------------------

  const corner = frame(...polar(CORNER_R, 0), facing(0));
  kit.at(...corner.xyz(0, 0, 0.04), corner.rot);
  quads.add(kit.matrix, RUG, 0, 0, 0, 7.6, 5, { x: -Math.PI / 2 });

  const placeCorner = (x: number, z: number, rotY: number) =>
    kit.at(...corner.xyz(x, z, 0.04), corner.rot + rotY);

  placeCorner(0, -0.4, 0);
  synth(scaled(1.35));
  placeCorner(-2.7, -0.9, 0.3);
  turntableCabinet(scaled(1.3));
  // The studio monitors play: music notes fly out of their drivers, at the front of the scene
  // where the card does not hide them.
  const emitters: { at: Vector3; out: Vector3 }[] = [];
  for (const side of [-1, 1]) {
    placeCorner(4.35 * side, -1.1, -0.35 * side);
    monitor(scaled(1.35));
    const out = new Vector3(0, 0, 1).transformDirection(kit.matrix);
    for (const y of MONITOR_DRIVERS) {
      emitters.push({ at: new Vector3(0, y * 1.35, 0.4).applyMatrix4(kit.matrix), out });
    }
  }
  const notes = new Swarm(noteGeometry(), Math.max(5, Math.round(10 * ctx.density)), true);
  const inks = [C.cream, C.mustard, C.pink, C.bulb].map((c) => new Color(c));
  for (let i = 0; i < notes.mesh.count; i++) notes.color(i, inks[i % inks.length]!);
  group.add(notes.mesh);
  placeCorner(-5.6, -1.9, 0);
  floorLamp(scaled(1.3));
  placeCorner(5.7, -2.0, 0.6);
  pottedPlant(scaled(1.4));
  placeCorner(1.9, 1.5, -0.6);
  cat(scaled(1.5));
  // Its tail, pivoting where it leaves the body, swishes now and then.
  const tail = kit.rig(...(CAT_TAIL[0].map((v) => v * 1.5) as [number, number, number]));
  kit.into(tail, () => catTail(scaled(1.5)));
  // A cable on the rug, from the synth to the right monitor.
  // `limb()` works in the current frame: the corner's, with y up.
  placeCorner(0, 0, 0);
  limb(kit, [0.9, 0.03, -0.2], [3.9, 0.03, -0.9], 0.05, C.panel);

  // The chalkboard: the beat playing in the shop, in Strudel.
  {
    const angle = A(0.34);
    const [x, z] = polar(25.5, angle);
    kit.at(x, 0.02, z, facing(angle) - 0.4);
    chalkboard(kit, quads);
  }

  // ---- Record bins on the left, with a customer digging ------------------------------------

  {
    const angle = A(-0.62);
    const bins = frame(...polar(23.5, angle), facing(angle) + 0.3);
    kit.at(...bins.xyz(0, 0, 0.02), bins.rot);
    recordBins(scaled(1.3), rand, pick);
    kit.at(...bins.xyz(0.3, -1.75, 0.02), bins.rot);
    customer(scaled(1.3));
  }

  // ---- Jukebox and hi-fi rack on the right ---------------------------------------------------

  {
    const angle = A(0.64);
    const nook = frame(...polar(24, angle), facing(angle) - 0.25);
    kit.at(...nook.xyz(-1.3, 0, 0.02), nook.rot);
    jukebox(scaled(1.35));
    kit.at(...nook.xyz(1.4, -0.2, 0.02), nook.rot - 0.15);
    hifiRack(scaled(1.35));
  }

  // ---- Middle ground: an upright piano and a modular synth wall -----------------------------

  {
    const angle = A(-0.5);
    const [x, z] = polar(41, angle);
    kit.at(x, 0.02, z, facing(angle) + 0.35);
    uprightPiano(scaled(1.4));
    quads.add(kit.matrix, RUG, 0, 0.02, 0.6, 3.6, 2.4, { x: -Math.PI / 2 });
  }
  {
    const angle = A(0.52);
    const [x, z] = polar(42, angle);
    kit.at(x, 0.02, z, facing(angle) - 0.35);
    modularWall(scaled(1.4), pick);
    quads.add(kit.matrix, RUG, 0, 0.02, 0.8, 4, 2.6, { x: -Math.PI / 2 });
  }

  // Record shelves further out on both sides.
  for (const side of [-1, 1]) {
    const angle = A(0.74 * side);
    const [x, z] = polar(33, angle);
    kit.at(x, 0.02, z, facing(angle) - 0.45 * side);
    recordShelf(scaled(1.35), pick);
  }

  // ---- Two walls facing us on either side of the recorder: vinyls left, posters right -------

  for (const side of [-1, 1] as const) {
    const wall = wallFrame(side, half);
    const bay = wall.length / WALL_BAYS;
    kit.at(...wall.xyz(0, 0, 0), wall.rot);
    sideWall(kit, side, wall.length);
    for (let i = 0; i < WALL_BAYS; i++) {
      kit.at(...wall.xyz(-side * (i + 0.5) * bay, 0, 0), wall.rot);
      if (side < 0) vinylBay(kit, quads, rand, bay);
      else posterBay(kit, quads, i, rand);
    }
  }

  group.add(...kit.build());
  const flat = quads.build();
  if (flat) group.add(flat);

  animate(group, (time) => {
    // The tape runs: both reels turn clockwise, the emptier one faster.
    for (const { rig, speed } of recorder.reels) {
      rig.rotation.z = -time * speed;
      rig.update();
    }
    // VU needles dancing on the beat (≈ 90 bpm).
    recorder.needles.forEach((needle, i) => {
      const beat = (time * 1.5 + i * 0.13) % 1;
      needle.rotation.z = -0.5 * (1 - beat) ** 2 - 0.12 * Math.sin(time * 7.3 + i * 2) - 0.1;
      needle.update();
    });
    // Notes: each one leaves a cone, floats up and away swaying, then shrinks out.
    const n = notes.mesh.count;
    for (let i = 0; i < n; i++) {
      const life = NOTE_LIFE;
      const age = (time + (i * life) / n) % life;
      const u = age / life;
      const { at, out } = emitters[(i * 3) % emitters.length]!;
      const sway = Math.sin(u * Math.PI * 2.2 + i) * 0.35;
      const x = at.x + out.x * u * 1.4 + out.z * sway;
      const z = at.z + out.z * u * 1.4 - out.x * sway;
      // They stay low, under the front card.
      const y = at.y + u * 2.4;
      const size = (0.5 + (i % 3) * 0.1) * Math.min(1, u * 6) * (1 - u ** 3);
      notes.set(i, x, y, z, size, facing(Math.atan2(x, -z)), 0.35 * Math.sin(time * 2.6 + i));
    }
    notes.commit();
    // The cat, asleep, swishes its tail twice every few seconds.
    const swish = bump(((time + 1.3) % 6.5) / 1.6);
    tail.rotation.y = 0.55 * swish * Math.sin(time * 9);
    // Lifts the curled tip off the rug a little (+Z, the front, tips up).
    tail.rotation.x = -0.3 * swish;
    tail.update();
  });
  return group;
}

/** Heights of a monitor's woofer and tweeter (unscaled), where the notes come from. */
const MONITOR_DRIVERS = [0.85, 1.18] as const;
const NOTE_LIFE = 3;
/** The cat's tail, from the rump to the tip (unscaled cat frame, head on +X, front +Z). */
const CAT_TAIL = [
  [-0.22, 0.08, 0.03],
  [-0.3, 0.06, 0.16],
  [-0.16, 0.05, 0.27],
  [0.06, 0.045, 0.29],
] as const;

let note: BufferGeometry | null = null;

/** An eighth note, ~1 m tall, facing +Z: head, stem and flag merged. Shared by the slices. */
function noteGeometry(): BufferGeometry {
  if (note) return note;
  const m = (x: number, y: number, sx: number, sy: number, sz: number, rz = 0) =>
    new Matrix4().compose(
      new Vector3(x, y, 0),
      new Quaternion().setFromEuler(new Euler(0, 0, rz)),
      new Vector3(sx, sy, sz),
    );
  note = mergeParts([
    { primitive: 'ball', matrix: m(0, 0.12, 0.44, 0.32, 0.14, 0.35) },
    { primitive: 'box', matrix: m(0.19, 0.12, 0.08, 0.95, 0.08) },
    { primitive: 'box', matrix: m(0.21, 1.02, 0.08, 0.5, 0.08, 2.3) },
  ]);
  return note;
}

// ---------------------------------------------------------------------------------------------
// Landmark

/** The recorder's body, head cover and top trim in the accent colour. Faces +Z. */
function tapeBody(ctx: DecorContext, [x, y, z]: [number, number, number], rotY: number): Mesh {
  const m = (px: number, py: number, pz: number, sx: number, sy: number, sz: number) =>
    new Matrix4().compose(new Vector3(px, py, pz), new Quaternion(), new Vector3(sx, sy, sz));
  const geometry = mergeParts([
    { primitive: 'box', matrix: m(0, 1.4, 0, 15, 11, 2.6) },
    { primitive: 'box', matrix: m(0, 12.4, 0, 15.6, 0.35, 2.9) },
    { primitive: 'box', matrix: m(0, 3.3, 1.8, 4.4, 2.25, 1.0) },
  ]);
  const mesh = new Mesh(geometry, accentMaterial(ctx, 0.3));
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotY;
  return mesh;
}

/**
 * Reels, tape, VU meters, buttons, walnut cheeks and stand of the recorder. Returns the rigs
 * of the reels (turning on their hub) and of the VU needles.
 */
function tapeDetails(
  kit: Kit,
  quads: Quads,
): { reels: { rig: Rig; speed: number }[]; needles: Rig[] } {
  const reels: { rig: Rig; speed: number }[] = [];
  const needles: Rig[] = [];
  const front = 1.3;
  // Stand and walnut cheeks.
  for (const x of [-6.6, 6.6]) {
    for (const z of [-0.9, 0.9]) kit.part('box', x, 0, z, 0.5, 1.45, 0.5, C.walnutDark);
    // A bit deeper than the top trim (2.9), so their front faces are not coplanar.
    kit.part('box', x * 1.17, 1.2, 0, 0.55, 11.5, 3, C.walnut);
  }
  kit.part('box', 0, 0.7, 0, 13.4, 0.3, 0.4, C.walnutDark);

  // Reels: tape pack, a silver flange with three windows onto the tape, the hub.
  const axis = { x: Math.PI / 2 };
  for (const side of [-1, 1]) {
    const cx = 3.9 * side;
    const cy = 8.9;
    const pack = side < 0 ? 4.4 : 3.2;
    const reel = kit.rig(cx, cy, front);
    reels.push({ rig: reel, speed: 2.6 / pack });
    kit.into(reel, () => {
      kit
        .part('cylinder', cx, cy, front, 0.5, 0.2, 0.5, C.steel, axis)
        .part('cylinder', cx, cy, front + 0.05, pack, 0.3, pack, C.tape, axis)
        .part('cylinder', cx, cy, front + 0.36, 6, 0.1, 6, C.silver, axis);
      for (let i = 0; i < 3; i++) {
        const a = Math.PI / 2 + (i * Math.PI * 2) / 3 + (side < 0 ? 0.3 : 0);
        kit.part(
          'ball',
          cx + Math.cos(a) * 1.85,
          cy + Math.sin(a) * 1.85,
          front + 0.48,
          1.5,
          1.5,
          0.02,
          C.tape,
        );
      }
      kit
        .part('cylinder', cx, cy, front + 0.46, 1.1, 0.2, 1.1, C.silver, axis)
        .part('cylinder', cx, cy, front + 0.66, 0.4, 0.08, 0.4, C.panel, axis);
      // A notch in the hub cap, so the turning shows even where the windows do not.
      kit.part('box', cx, cy - 0.05, front + 0.72, 0.9, 0.1, 0.04, C.silver);
    });
    // Guide roller, and the tape from the pack down to it then across the heads.
    kit.part('cylinder', 5.6 * side, 5.5, front, 0.6, 0.55, 0.6, C.silver, axis);
    limb(
      kit,
      [cx + (pack / 2) * side, cy, front + 0.2],
      [5.9 * side, 5.5, front + 0.2],
      0.09,
      C.tape,
    );
  }
  limb(kit, [-5.6, 5.85, front + 0.2], [5.6, 5.85, front + 0.2], 0.09, C.tape);

  // VU meters on either side of the heads, a row of transport keys, the record key in red.
  for (const side of [-1, 1]) {
    kit
      .part('box', 4.6 * side, 3.0, front, 2.3, 1.7, 0.12, C.panel)
      .part('glowBox', 4.6 * side, 3.15, front + 0.05, 2.0, 1.35, 0.1, C.vu);
    const needle = kit.rig(4.6 * side + 0.2, 3.25, front + 0.12);
    kit.into(needle, () =>
      kit.part('box', 4.6 * side + 0.2, 3.25, front + 0.12, 0.06, 1.1, 0.02, C.panel, { z: 0.5 }),
    );
    needles.push(needle);
  }
  for (let i = 0; i < 6; i++) {
    kit.part('box', -2.5 + i, 1.9, front, 0.7, 0.5, 0.35, i === 5 ? C.red : C.cream);
  }
  kit.part('glow', 2.5, 2.75, front + 0.2, 0.22, 0.22, 0.1, C.led);
  // The name plate on the head cover.
  quads.add(kit.matrix, NAME, 0, 4.42, front + 1.02, 3.9, 0.98);
  return { reels, needles };
}

/** Two big cabinets, one on the other, with silver cones. Faces +Z. */
function speakerStack(kit: Kit): void {
  const axis = { x: Math.PI / 2 };
  for (const [y, h] of [
    [0, 2.6],
    [2.6, 2.2],
  ] as const) {
    kit.part('box', 0, y, 0, 2.6, h - 0.05, 1.6, C.tolex);
    kit.part('box', 0, y + 0.1, 0.8, 2.3, h - 0.25, 0.02, C.panel);
  }
  for (const x of [-0.6, 0.6]) {
    kit
      .part('cylinder', x, 1.3, 0.8, 1.0, 0.06, 1.0, C.cone, axis)
      .part('cylinder', x, 1.3, 0.85, 0.3, 0.06, 0.3, C.silver, axis);
  }
  kit
    .part('cylinder', 0, 3.75, 0.8, 1.4, 0.06, 1.4, C.cone, axis)
    .part('cylinder', 0, 3.75, 0.85, 0.45, 0.06, 0.45, C.silver, axis)
    .part('box', 0, 4.55, 0.82, 1.2, 0.15, 0.03, C.silver);
}

// ---------------------------------------------------------------------------------------------
// Listening corner

/** A Minimoog-style synth on an X stand, its panel tilted back, patch cables hanging. +Z. */
function synth(part: Part): void {
  // X stand.
  for (const x of [-0.55, 0.55]) {
    part('box', x, 0, 0, 0.06, 1.05, 0.06, C.panel, { x: 0.55 });
    part('box', x, 0, 0, 0.06, 1.05, 0.06, C.panel, { x: -0.55 });
  }
  part('box', 0, 0.82, 0, 1.4, 0.05, 0.06, C.panel);
  // Keybed: walnut case, white keys, black keys in groups of 2 and 3.
  const y = 0.86;
  part('box', 0, y, 0, 1.9, 0.14, 0.62, C.walnut);
  part('box', 0, y + 0.12, 0.14, 1.66, 0.05, 0.32, C.cream);
  for (let octave = 0; octave < 3; octave++) {
    for (const k of [0, 1, 3, 4, 5]) {
      const x = -0.83 + octave * 0.553 + (k + 0.75) * 0.079;
      part('box', x, y + 0.16, 0.07, 0.04, 0.04, 0.19, C.panel);
    }
  }
  for (const x of [-0.97, 0.97]) part('box', x, y, -0.05, 0.08, 0.3, 0.74, C.walnutDark);
  // Panel tilted back, with knobs and two LEDs.
  const tilt = 0.55;
  const py = y + 0.14;
  const pz = -0.22;
  const up: [number, number] = [Math.cos(tilt), -Math.sin(tilt)];
  const out: [number, number] = [Math.sin(tilt), Math.cos(tilt)];
  part('box', 0, py, pz, 1.86, 0.5, 0.06, C.panel, { x: -tilt });
  part('box', 0, py, pz - 0.04, 1.94, 0.54, 0.05, C.walnut, { x: -tilt });
  const onPanel = (u: number, v: number, lift: number): [number, number, number] => [
    u,
    py + v * up[0] + lift * out[0],
    pz + v * up[1] + lift * out[1],
  ];
  const knob = { x: Math.PI / 2 - tilt };
  const knobColors = [C.cream, C.cream, C.mustard, C.cream, C.teal] as const;
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 9; i++) {
      const [kx, ky, kz] = onPanel(-0.76 + i * 0.19, 0.15 + row * 0.2, 0.03);
      part(
        'cylinder',
        kx,
        ky,
        kz,
        0.08,
        0.05,
        0.08,
        knobColors[(i + row) % knobColors.length]!,
        knob,
      );
    }
  }
  for (const u of [0.62, 0.72]) {
    const [lx, ly, lz] = onPanel(u, 0.44, 0.03);
    part('glow', lx, ly, lz, 0.035, 0.035, 0.035, C.led);
  }
  // Patch cables sagging between jacks.
  const cable = (u0: number, u1: number, v: number, sag: number, color: string) => {
    const a = onPanel(u0, v, 0.05);
    const b = onPanel(u1, v, 0.05);
    const mid: [number, number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag, a[2] + 0.08];
    limbScaled(part, a, mid, 0.025, color);
    limbScaled(part, mid, b, 0.025, color);
  };
  cable(-0.66, -0.1, 0.06, 0.28, C.mustard);
  cable(-0.3, 0.44, 0.08, 0.36, C.pink);
  cable(0.2, 0.8, 0.05, 0.22, C.teal);
}

/** A record cabinet with a turntable on top. Faces +Z. */
function turntableCabinet(part: Part): void {
  part('box', 0, 0, 0, 1.2, 0.68, 0.62, C.walnut);
  part('box', 0, 0.06, 0.29, 1.08, 0.56, 0.06, C.walnutDark);
  // Record spines on the shelf.
  const spines = [C.pink, C.navy, C.mustard, C.cream, C.teal, C.terracotta, C.olive, C.plum];
  for (let i = 0; i < spines.length; i++) {
    // Standing a hair proud of the cabinet front (0.32), not flush with it.
    part('box', -0.46 + i * 0.12, 0.1, 0.31, 0.05, 0.48, 0.04, spines[i]!);
  }
  // Turntable: plinth, platter, record, label, tonearm.
  part('box', 0, 0.68, 0, 0.92, 0.12, 0.56, C.walnutLight);
  part('cylinder', -0.12, 0.8, 0, 0.46, 0.03, 0.46, C.silver);
  part('cylinder', -0.12, 0.83, 0, 0.44, 0.015, 0.44, C.panel);
  part('cylinder', -0.12, 0.845, 0, 0.13, 0.01, 0.13, C.mustard);
  part('cylinder', 0.32, 0.8, -0.18, 0.06, 0.06, 0.06, C.silver);
  part('box', 0.21, 0.85, -0.04, 0.02, 0.02, 0.32, C.silver, { y: 0.6 });
}

/** A studio monitor on a stand: tolex box, woofer and tweeter. Faces +Z. */
function monitor(part: Part): void {
  const axis = { x: Math.PI / 2 };
  part('box', 0, 0, 0, 0.36, 0.05, 0.36, C.panel);
  part('box', 0, 0, 0, 0.08, 0.62, 0.08, C.panel);
  part('box', 0, 0.62, 0, 0.48, 0.74, 0.44, C.walnut);
  part('box', 0, 0.66, 0.22, 0.42, 0.66, 0.01, C.oat);
  part('cylinder', 0, 0.85, 0.22, 0.34, 0.03, 0.34, C.cone, axis);
  part('cylinder', 0, 0.85, 0.24, 0.1, 0.02, 0.1, C.silver, axis);
  part('cylinder', 0, 1.18, 0.22, 0.12, 0.03, 0.12, C.cone, axis);
}

/** A floor lamp: base, pole, cream shade lit from inside. */
function floorLamp(part: Part): void {
  part('cylinder', 0, 0, 0, 0.36, 0.04, 0.36, C.walnutDark);
  part('cylinder', 0, 0, 0, 0.04, 1.55, 0.04, C.walnutDark);
  part('glow', 0, 1.5, 0, 0.16, 0.16, 0.16, C.bulb);
  part('cone', 0, 1.4, 0, 0.55, 0.42, 0.55, C.cream);
}

/** A terracotta pot with a few broad leaves. */
function pottedPlant(part: Part): void {
  part('cylinder', 0, 0, 0, 0.42, 0.42, 0.42, C.pot);
  part('cylinder', 0, 0.38, 0, 0.47, 0.06, 0.47, C.pot);
  part('cylinder', 0, 0.4, 0, 0.04, 0.5, 0.04, C.leaf);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const r = i % 2 ? 0.22 : 0.3;
    part(
      'ball',
      Math.cos(a) * r,
      0.75 + (i % 3) * 0.12,
      Math.sin(a) * r,
      0.42,
      0.08,
      0.26,
      i % 2 ? C.leaf : C.leafLight,
      { y: -a, z: 0.4 },
    );
  }
}

/** A grey cat curled up asleep. */
function cat(part: Part): void {
  part('ball', 0, 0.13, 0, 0.5, 0.26, 0.38, C.cat);
  part('ball', 0.22, 0.14, 0.12, 0.2, 0.17, 0.19, C.cat);
  part('cone', 0.26, 0.2, 0.08, 0.06, 0.09, 0.05, C.catDark, { z: -0.3 });
  part('cone', 0.2, 0.21, 0.16, 0.06, 0.09, 0.05, C.catDark, { x: 0.3 });
}

/**
 * The cat's tail: it leaves the rump (the head is on +X) and curls around the front of the
 * body towards the nose, as cats sleep. Rounded segments through `CAT_TAIL`.
 */
function catTail(part: Part): void {
  for (let i = 1; i < CAT_TAIL.length; i++) {
    const a = CAT_TAIL[i - 1]!;
    const b = CAT_TAIL[i]!;
    const direction = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const length = direction.length();
    const euler = EULER.setFromQuaternion(
      new Quaternion().setFromUnitVectors(UP, direction.normalize()),
    );
    const thickness = 0.085 - i * 0.008;
    part(
      'ball',
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2,
      thickness,
      length + thickness,
      thickness,
      C.catDark,
      { x: euler.x, y: euler.y, z: euler.z },
    );
  }
}

/** An A-frame chalkboard with the shop's beat written in Strudel. Faces +Z. */
function chalkboard(kit: Kit, quads: Quads): void {
  const lean = 0.2;
  const w = 1.5;
  const h = 2.0;
  const d = 0.06;
  kit.part('box', 0, 0, 0.2, w, h, d, C.walnut, { x: -lean });
  kit.part('box', 0, 0, -0.2, w, h, d, C.walnut, { x: lean });
  kit.part('box', 0, 0, 0.17, w - 0.1, h - 0.1, d + 0.02, C.walnutDark, { x: -lean });
  const cy = (h / 2) * Math.cos(lean);
  const cz = 0.2 - (h / 2) * Math.sin(lean) + (d / 2 + 0.03) * Math.cos(lean);
  quads.add(kit.matrix, CHALK, 0, cy + (d / 2 + 0.03) * Math.sin(lean), cz, w - 0.16, h - 0.16, {
    x: -lean,
  });
}

// ---------------------------------------------------------------------------------------------
// Record bins and their customer

function recordBins(part: Part, rand: () => number, pick: <T>(l: readonly T[]) => T) {
  // Trestle table.
  part('box', 0, 0.74, 0, 2.6, 0.06, 0.9, C.walnutLight);
  for (const x of [-1.15, 1.15]) {
    part('box', x, 0, 0.32, 0.07, 0.74, 0.07, C.walnutDark, { x: 0.15 });
    part('box', x, 0, -0.32, 0.07, 0.74, 0.07, C.walnutDark, { x: -0.15 });
  }
  // Three open crates, records standing in them.
  for (const cx of [-0.86, 0, 0.86]) {
    const y = 0.8;
    part('box', cx, y, 0, 0.74, 0.04, 0.8, C.walnut);
    part('box', cx, y, 0.38, 0.74, 0.22, 0.04, C.walnut);
    part('box', cx, y, -0.38, 0.74, 0.36, 0.04, C.walnut);
    for (const sx of [-0.35, 0.35]) part('box', cx + sx, y, 0, 0.04, 0.3, 0.8, C.walnut);
    for (let i = 0; i < 9; i++) {
      part('box', cx, y + 0.03, 0.3 - i * 0.075, 0.6, 0.6, 0.02, pick(SLEEVES), {
        x: -0.25 + rand() * 0.12,
      });
    }
  }
}

/** A customer in headphones, leaning over the bins. Faces +Z. */
function customer(part: Part): void {
  for (const side of [-1, 1]) {
    part('box', 0.11 * side, 0, 0.04, 0.15, 0.1, 0.28, C.shoe);
    part('cylinder', 0.11 * side, 0.08, 0, 0.18, 0.74, 0.18, C.trousers);
  }
  part('box', 0, 0.78, 0, 0.4, 0.12, 0.22, C.trousers);
  part('box', 0, 0.86, 0, 0.44, 0.56, 0.26, C.sweater, { x: 0.15 });
  part('cylinder', 0, 1.38, 0.08, 0.13, 0.08, 0.13, C.skin);
  // Arms reaching down into the middle crate.
  limbScaled(part, [-0.25, 1.34, 0.08], [-0.2, 1.0, 0.5], 0.12, C.sweater);
  limbScaled(part, [0.25, 1.34, 0.08], [0.18, 1.02, 0.52], 0.12, C.sweater);
  part('ball', -0.2, 1.0, 0.54, 0.1, 0.1, 0.1, C.skin);
  part('ball', 0.18, 1.02, 0.56, 0.1, 0.1, 0.1, C.skin);
  // Head looking down, hair, headphones.
  part('box', 0, 1.44, 0.12, 0.28, 0.3, 0.27, C.skin, { x: 0.3 });
  part('box', 0, 1.6, 0.04, 0.31, 0.16, 0.29, C.hair, { x: 0.3 });
  part('box', 0, 1.47, -0.02, 0.3, 0.22, 0.08, C.hair, { x: 0.3 });
  part('box', 0, 1.76, 0.06, 0.38, 0.05, 0.08, C.panel, { x: 0.3 });
  for (const side of [-1, 1]) {
    part('box', 0.18 * side, 1.52, 0.08, 0.04, 0.26, 0.06, C.panel, { x: 0.3 });
    part('cylinder', 0.15 * side, 1.52, 0.1, 0.16, 0.08, 0.16, C.mustard, {
      z: (-Math.PI / 2) * side,
    });
  }
}

// ---------------------------------------------------------------------------------------------
// The right nook: jukebox and hi-fi rack

function jukebox(part: Part): void {
  const axis = { x: Math.PI / 2 };
  part('box', 0, 0, 0, 1.2, 1.25, 0.7, C.walnut);
  // Arched top with a glowing rim.
  part('glowCylinder', 0, 1.25, -0.33, 1.3, 0.66, 1.3, C.bulb, axis);
  // Its face stays behind the display (0.35–0.38), so the two do not z-fight.
  part('cylinder', 0, 1.25, -0.36, 1.14, 0.7, 1.14, C.walnut, axis);
  part('box', 0, 1.05, 0.36, 0.86, 0.5, 0.02, C.navy);
  part('glowBox', 0, 1.1, 0.37, 0.7, 0.36, 0.02, C.vu);
  // Bubble tubes on the sides, a grille below.
  for (const side of [-1, 1]) {
    part('glowBox', 0.53 * side, 0.15, 0.32, 0.1, 1.05, 0.1, side < 0 ? C.pink : C.mustard);
  }
  part('box', 0, 0.15, 0.36, 0.8, 0.7, 0.02, C.oat);
  for (let i = 0; i < 4; i++) part('box', 0, 0.25 + i * 0.16, 0.38, 0.72, 0.03, 0.02, C.walnutDark);
}

function hifiRack(part: Part): void {
  // Open walnut shelf.
  part('box', 0, 0, 0, 1.3, 0.06, 0.5, C.walnutDark);
  part('box', 0, 1.1, 0, 1.3, 0.06, 0.5, C.walnut);
  part('box', 0, 0.55, 0, 1.3, 0.04, 0.5, C.walnut);
  for (const x of [-0.63, 0.63]) part('box', x, 0, 0, 0.05, 1.16, 0.5, C.walnut);
  // Receiver with two VU meters.
  part('box', 0, 0.62, 0, 1.12, 0.32, 0.42, C.silver);
  for (const x of [-0.32, -0.08]) part('glowBox', x, 0.69, 0.21, 0.18, 0.13, 0.01, C.vu);
  for (const x of [0.18, 0.32, 0.46]) {
    part('cylinder', x, 0.76, 0.21, 0.07, 0.04, 0.07, C.panel, { x: Math.PI / 2 });
  }
  // Cassette deck with its two windows.
  part('box', 0, 0.08, 0, 1.12, 0.3, 0.42, C.panel);
  for (const x of [-0.25, 0.25]) part('box', x, 0.14, 0.21, 0.34, 0.16, 0.01, C.tape);
  // Tube amp on top, its valves glowing.
  part('box', 0, 1.16, 0, 0.9, 0.18, 0.36, C.walnutLight);
  for (const x of [-0.27, -0.09, 0.09, 0.27]) {
    part('glowCylinder', x, 1.34, 0, 0.09, 0.2, 0.09, C.valve);
    part('cylinder', x, 1.53, 0, 0.1, 0.03, 0.1, C.steel);
  }
}

// ---------------------------------------------------------------------------------------------
// Middle ground

function uprightPiano(part: Part): void {
  part('box', 0, 0, 0, 1.6, 1.3, 0.62, C.walnutDark);
  part('box', 0, 0.68, 0.32, 1.46, 0.1, 0.3, C.walnut);
  part('box', 0, 0.78, 0.38, 1.36, 0.04, 0.18, C.cream);
  for (let i = 0; i < 12; i++) {
    if (i % 7 === 2 || i % 7 === 6) continue;
    part('box', -0.6 + i * 0.11, 0.82, 0.35, 0.05, 0.03, 0.1, C.panel);
  }
  part('box', 0, 1.3, 0.03, 1.66, 0.06, 0.66, C.walnut);
  // A metronome and a stack of sheet music on top, a stool in front.
  part('pyramid', -0.45, 1.36, 0, 0.16, 0.26, 0.12, C.walnut);
  part('box', 0.35, 1.36, 0, 0.36, 0.08, 0.26, C.cream);
  part('cylinder', 0, 0, 0.85, 0.08, 0.46, 0.08, C.panel);
  part('cylinder', 0, 0.46, 0.85, 0.42, 0.08, 0.42, C.terracotta);
}

function modularWall(part: Part, pick: <T>(l: readonly T[]) => T): void {
  part('box', 0, 0, 0, 2.4, 0.7, 0.6, C.walnutDark);
  part('box', 0, 0.7, -0.1, 2.4, 1.5, 0.35, C.walnut);
  const axis = { x: Math.PI / 2 };
  const rows = [0.95, 1.45, 1.92];
  for (const y of rows) {
    part('box', 0, y - 0.22, 0.08, 2.2, 0.44, 0.02, C.panel);
    for (let i = 0; i < 8; i++) {
      part('cylinder', -0.95 + i * 0.27, y, 0.09, 0.07, 0.04, 0.07, C.cream, axis);
    }
  }
  // Patch cables between rows.
  const cables = [
    [-0.95, rows[0]!, -0.4, rows[2]!],
    [-0.13, rows[1]!, 0.68, rows[0]!],
    [0.14, rows[2]!, 0.95, rows[1]!],
    [-0.68, rows[1]!, 0.41, rows[2]!],
  ] as const;
  for (const [x0, y0, x1, y1] of cables) {
    const mid: [number, number, number] = [(x0 + x1) / 2, Math.min(y0, y1) - 0.25, 0.2];
    const color = pick([C.mustard, C.pink, C.teal, C.red]);
    limbScaled(part, [x0, y0, 0.12], mid, 0.03, color);
    limbScaled(part, mid, [x1, y1, 0.12], 0.03, color);
  }
  part('glow', 1.0, 2.1, 0.1, 0.05, 0.05, 0.05, C.led);
}

/** A walnut bookcase packed with records, spines out. Faces +Z. */
function recordShelf(part: Part, pick: <T>(l: readonly T[]) => T): void {
  part('box', 0, 0, -0.02, 2.2, 1.9, 0.04, C.walnutDark);
  for (const x of [-1.08, 1.08]) part('box', x, 0, 0.18, 0.06, 1.9, 0.44, C.walnut);
  for (let row = 0; row < 3; row++) {
    const y = 0.06 + row * 0.62;
    part('box', 0, y - 0.06, 0.18, 2.2, 0.06, 0.44, C.walnut);
    for (let i = 0; i < 16; i++) {
      part('box', -0.96 + i * 0.128, y, 0.2, 0.08, 0.5, 0.36, pick(SLEEVES));
    }
  }
  part('box', 0, 1.86, 0.18, 2.24, 0.06, 0.46, C.walnut);
}

// ---------------------------------------------------------------------------------------------
// Side walls

/**
 * Each wall stands across the slice, perpendicular to its edge (tangent to the circle through
 * its ends), so it faces the viewer. It runs from the slice edge to its inner end, just beside
 * the recorder: `WALL_END_X` from the axis, `WALL_END_Z` away.
 */
const WALL_END_X = 10;
const WALL_END_Z = 60;
const WALL_T = 0.4;
const WALL_H = 5.5;
const WALL_BAYS = 4;

/** Local frame of a wall: origin at its outer end, +Z towards the viewer, inwards = -side·X. */
function wallFrame(side: -1 | 1, half: number) {
  const edge = half - 0.035;
  const r = WALL_END_X * Math.sin(edge) + WALL_END_Z * Math.cos(edge);
  const length = Math.sqrt(WALL_END_X ** 2 + WALL_END_Z ** 2 - r * r);
  return { ...frame(...polar(r, side * edge), facing(side * edge)), length };
}

/** Plaster wall, walnut wainscot, cornice and pilasters, and two lit sconces. Wall frame. */
function sideWall(kit: Kit, side: -1 | 1, length: number): void {
  const cx = (-side * length) / 2;
  kit
    .part('box', cx, 0, -WALL_T / 2, length, WALL_H, WALL_T, side < 0 ? C.sage : C.plaster)
    .part('box', cx, 0, 0.05, length, 1.1, 0.12, C.walnut)
    .part('box', cx, WALL_H - 0.25, -WALL_T / 2, length + 0.3, 0.3, WALL_T + 0.3, C.walnut);
  for (let k = 0; k <= WALL_BAYS; k++) {
    const x = (-side * k * length) / WALL_BAYS;
    kit.part('box', x, 0, 0.1, 0.5, WALL_H - 0.2, 0.24, C.walnutDark);
    if (k % 2 === 1) {
      kit
        .part('box', x, 4.2, 0.3, 0.08, 0.08, 0.5, C.walnutDark)
        .part('glow', x, 4.08, 0.6, 0.3, 0.3, 0.3, C.bulb)
        .part('cone', x, 4.14, 0.6, 0.5, 0.36, 0.5, C.cream);
    }
  }
}

/** One bay of the record wall: two rows of sleeves with their disc peeking out, a ledge. */
function vinylBay(kit: Kit, quads: Quads, rand: () => number, bay: number): void {
  const axis = { x: Math.PI / 2 };
  for (const y of [2.15, 3.55]) {
    for (const x of [-1.55, 0, 1.55]) {
      const cover = COVERS[Math.floor(rand() * COVERS.length)]!;
      const peek = rand() < 0.7;
      if (peek) kit.part('cylinder', x + 0.3, y + 0.28, 0.01, 0.94, 0.02, 0.94, C.vinyl, axis);
      quads.add(kit.matrix, cover, x, y, 0.05, 0.95, 0.95);
    }
  }
  // A ledge on the wainscot with records leaning against the wall.
  kit.part('box', 0, 1.1, 0.16, bay - 0.6, 0.06, 0.34, C.walnutLight);
  const lean = 0.2;
  for (let i = 0, n = 2 + Math.floor(rand() * 2); i < n; i++) {
    const x = -bay / 2 + 0.75 + i * 1.25 + rand() * 0.3;
    const size = 0.72;
    quads.add(
      kit.matrix,
      COVERS[Math.floor(rand() * COVERS.length)]!,
      x,
      1.16 + (size / 2) * Math.cos(lean),
      0.27 - (size / 2) * Math.sin(lean),
      size,
      size,
      { x: -lean },
    );
  }
}

/** The posters on the wall, one per bay: the most Strudel-flavoured ones. */
const WALL_POSTERS = [0, 1, 3, 5] as const;

/** One bay of the poster wall: a gig poster and two album ads, slightly askew. */
function posterBay(kit: Kit, quads: Quads, i: number, rand: () => number): void {
  const flip = i % 2 ? -1 : 1;
  const askew = () => ({ z: (rand() - 0.5) * 0.06 });
  quads.add(
    kit.matrix,
    POSTERS[WALL_POSTERS[i % WALL_POSTERS.length]!]!,
    1.1 * flip,
    2.75,
    0.03,
    1.9,
    2.85,
    askew(),
  );
  for (const y of [1.95, 3.45]) {
    const cover = COVERS[Math.floor(rand() * COVERS.length)]!;
    quads.add(kit.matrix, cover, -1.45 * flip, y, 0.03, 1.1, 1.1, askew());
  }
}

/** A box stretched from `a` to `b`, through a (scaled) `part`. */
function limbScaled(
  part: Part,
  a: [number, number, number],
  b: [number, number, number],
  thickness: number,
  color: string,
): void {
  const direction = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const length = direction.length();
  const rotation = new Quaternion().setFromUnitVectors(UP, direction.normalize());
  const euler = EULER.setFromQuaternion(rotation);
  part('box', a[0], a[1], a[2], thickness, length, thickness, color, {
    x: euler.x,
    y: euler.y,
    z: euler.z,
  });
}

const UP = new Vector3(0, 1, 0);
const EULER = new Euler();

// ---------------------------------------------------------------------------------------------
// Textures

let parquet: CanvasTexture | null = null;

/** Worn oak floorboards with staggered joints and a lo-fi grain. ~7 m per tile. */
function parquetTexture(): CanvasTexture {
  if (parquet) return parquet;
  const size = 256;
  const rows = 8;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  let seed = 11;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const tones = ['#c09264', '#b5885c', '#c89c6c', '#ae8257', '#bb8f60'];
  const h = size / rows;
  for (let row = 0; row < rows; row++) {
    let x = -rand() * 120;
    while (x < size) {
      const length = 90 + rand() * 90;
      g.fillStyle = tones[Math.floor(rand() * tones.length)]!;
      g.fillRect(x, row * h, length, h);
      // Grain streaks along the board.
      for (let i = 0; i < 5; i++) {
        g.fillStyle = `rgba(90, 55, 30, ${0.05 + rand() * 0.08})`;
        g.fillRect(x + rand() * length * 0.5, row * h + 2 + rand() * (h - 4), length * 0.5, 1);
      }
      g.fillStyle = 'rgba(60, 35, 20, 0.55)';
      g.fillRect(x, row * h, 1.5, h);
      x += length;
    }
    g.fillStyle = 'rgba(60, 35, 20, 0.5)';
    g.fillRect(0, row * h, size, 1.5);
  }
  // Lo-fi dust.
  for (let i = 0; i < 600; i++) {
    g.fillStyle = `rgba(255, 240, 210, ${rand() * 0.08})`;
    g.fillRect(rand() * size, rand() * size, 1, 1);
  }
  parquet = new CanvasTexture(canvas);
  parquet.colorSpace = SRGBColorSpace;
  parquet.wrapS = parquet.wrapT = RepeatWrapping;
  parquet.repeat.set(26, 26);
  parquet.anisotropy = 4;
  return parquet;
}

const ATLAS_W = 512;
const ATLAS_H = 1024;
const cell = (x: number, y: number, w: number, h: number): AtlasCell => ({
  u0: x / ATLAS_W,
  u1: (x + w) / ATLAS_W,
  v0: 1 - (y + h) / ATLAS_H,
  v1: 1 - y / ATLAS_H,
});
const RUG = cell(0, 0, 320, 210);
const CHALK = cell(320, 0, 192, 256);
const NAME = cell(0, 256, 384, 96);
const RUNNER = cell(448, 256, 64, 256);
/** Album covers: two rows of 64 px squares. */
const COVERS = Array.from({ length: 14 }, (_, i) =>
  cell((i % 7) * 64, 352 + Math.floor(i / 7) * 64, 64, 64),
);
/** Gig posters: two rows of 128 × 256. */
const POSTERS = Array.from({ length: 8 }, (_, i) =>
  cell((i % 4) * 128, 512 + Math.floor(i / 4) * 256, 128, 256),
);

let atlas: CanvasTexture | null = null;

/** Kilim rug, chalkboard, the recorder's name plate and the carpet runner. */
function shopAtlas(): CanvasTexture {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const g = canvas.getContext('2d')!;

  // Kilim: terracotta field, mustard and cream borders, a row of diamonds.
  g.fillStyle = C.mustard;
  g.fillRect(0, 0, 320, 210);
  g.fillStyle = C.terracotta;
  g.fillRect(12, 12, 296, 186);
  g.strokeStyle = C.cream;
  g.lineWidth = 4;
  g.strokeRect(22, 22, 276, 166);
  const diamond = (cx: number, cy: number, rx: number, ry: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(cx, cy - ry);
    g.lineTo(cx + rx, cy);
    g.lineTo(cx, cy + ry);
    g.lineTo(cx - rx, cy);
    g.closePath();
    g.fill();
  };
  for (let i = 0; i < 3; i++) {
    const cx = 80 + i * 80;
    diamond(cx, 105, 34, 52, C.cream);
    diamond(cx, 105, 24, 38, C.teal);
    diamond(cx, 105, 10, 16, C.mustard);
  }
  for (let x = 30; x < 296; x += 16) {
    diamond(x, 36, 5, 6, C.cream);
    diamond(x, 174, 5, 6, C.cream);
  }

  // Chalkboard: the shop's beat in Strudel, in chalk.
  g.fillStyle = '#2f3a34';
  g.fillRect(320, 0, 192, 256);
  g.fillStyle = 'rgba(255, 255, 255, 0.05)';
  for (let i = 0; i < 40; i++) g.fillRect(320 + ((i * 47) % 192), (i * 31) % 256, 30, 6);
  g.fillStyle = '#f3efe4';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 30px "Cooper Black", Rockwell, Georgia, serif';
  g.fillText('KRINGEL', 416, 34);
  g.font = 'italic 15px Georgia, serif';
  g.fillText('synths · tapes · loops', 416, 62);
  g.textAlign = 'left';
  g.font = '15px "Courier New", ui-monospace, monospace';
  const lines: [string, string][] = [
    ['s("bd*4")', '#f3efe4'],
    ['.bank("RolandTR909")', '#f6dc9a'],
    ['', ''],
    ['n("0 3 7 5")', '#f3efe4'],
    ['.scale("F:minor")', '#f6dc9a'],
    ['.s("sawtooth")', '#f6dc9a'],
    ['.lpf(900)', '#9fd0c8'],
  ];
  lines.forEach(([text, color], i) => {
    g.fillStyle = color;
    g.fillText(text, 334, 100 + i * 21);
  });

  // The recorder's name plate: cream enamel, a twisted ring like Kringel's logo, the name.
  g.fillStyle = C.cream;
  g.fillRect(0, 256, 384, 96);
  g.strokeStyle = C.walnutDark;
  g.lineWidth = 4;
  g.strokeRect(6, 262, 372, 84);
  g.fillStyle = '#e8892e';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.beginPath();
    g.ellipse(60 + Math.cos(a) * 20, 304 + Math.sin(a) * 20, 14, 7, a + 1, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = C.walnutDark;
  g.textAlign = 'center';
  g.font = 'bold 54px "Cooper Black", Rockwell, Georgia, serif';
  g.fillText('KRINGEL', 228, 306);

  // Runner: lengthwise stripes.
  const stripes = [C.terracotta, C.mustard, C.cream, C.teal, C.cream, C.mustard, C.terracotta];
  const widths = [14, 6, 4, 16, 4, 6, 14];
  let x = 448;
  stripes.forEach((color, i) => {
    g.fillStyle = color;
    g.fillRect(x, 256, widths[i]!, 256);
    x += widths[i]!;
  });

  COVERS.forEach((_, i) => drawCover(g, (i % 7) * 64, 352 + Math.floor(i / 7) * 64, i));
  POSTERS.forEach((_, i) => drawPoster(g, (i % 4) * 128, 512 + Math.floor(i / 4) * 256, i));

  atlas = new CanvasTexture(canvas);
  atlas.colorSpace = SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}

const INKS = [C.cream, C.mustard, C.pink, C.teal, C.terracotta, C.navy, C.olive, C.plum] as const;

/** A made-up album cover: one flat shape on a flat colour, like a lo-fi playlist thumbnail. */
function drawCover(g: CanvasRenderingContext2D, x: number, y: number, i: number): void {
  const bg = INKS[(i * 3) % INKS.length]!;
  let fg = INKS[(i * 5 + 2) % INKS.length]!;
  if (fg === bg) fg = C.cream;
  g.save();
  g.beginPath();
  g.rect(x, y, 64, 64);
  g.clip();
  g.fillStyle = bg;
  g.fillRect(x, y, 64, 64);
  g.fillStyle = fg;
  g.strokeStyle = fg;
  switch (i % 7) {
    case 0:
      g.beginPath();
      g.arc(x + 32, y + 32, 20, 0, Math.PI * 2);
      g.fill();
      break;
    case 1:
      for (let k = 0; k < 4; k++) g.fillRect(x, y + 8 + k * 14, 64, 6);
      break;
    case 2:
      g.beginPath();
      g.arc(x + 32, y + 46, 22, Math.PI, 0);
      g.fill();
      g.fillRect(x, y + 50, 64, 3);
      break;
    case 3:
      g.beginPath();
      g.moveTo(x + 32, y + 10);
      g.lineTo(x + 54, y + 52);
      g.lineTo(x + 10, y + 52);
      g.fill();
      break;
    case 4:
      for (let k = 0; k < 16; k++) {
        if ((k + Math.floor(k / 4)) % 2)
          g.fillRect(x + (k % 4) * 16, y + Math.floor(k / 4) * 16, 16, 16);
      }
      break;
    case 5:
      g.lineWidth = 3;
      for (const r of [8, 15, 22]) {
        g.beginPath();
        g.arc(x + 32, y + 32, r, 0, Math.PI * 2);
        g.stroke();
      }
      break;
    default:
      g.beginPath();
      g.moveTo(x, y + 44);
      g.lineTo(x + 44, y);
      g.lineTo(x + 64, y);
      g.lineTo(x + 64, y + 20);
      g.lineTo(x + 20, y + 64);
      g.lineTo(x, y + 64);
      g.fill();
  }
  g.restore();
}

/** Gig posters of made-up artists, with nods to Strudel's vocabulary. */
const POSTER_DESIGNS = [
  { bg: C.pink, ink: C.navy, title: ['SAWTOOTH', 'SISTERS'], sub: 'live at the Loop' },
  { bg: C.teal, ink: C.cream, title: ['THE', 'EUCLIDEANS'], sub: '(3,8) world tour' },
  { bg: C.mustard, ink: C.walnutDark, title: ['VELVET', 'LPF'], sub: 'new LP · out now' },
  { bg: C.terracotta, ink: C.cream, title: ['HAP & THE', 'PATTERNS'], sub: 'on cassette' },
  { bg: C.navy, ink: C.mustard, title: ['DJ', 'CYCLE'], sub: 'every friday' },
  { bg: C.cream, ink: C.terracotta, title: ['MINI', 'NOTATION'], sub: '"bd*4 ~ sd"' },
  { bg: C.olive, ink: C.cream, title: ['KRINGEL', 'SESSIONS'], sub: 'vol. 2' },
  { bg: C.plum, ink: C.pink, title: ['SLOW(4)'], sub: 'ambient night' },
] as const;

function drawPoster(g: CanvasRenderingContext2D, x: number, y: number, i: number): void {
  const { bg, ink, title, sub } = POSTER_DESIGNS[i]!;
  g.save();
  g.beginPath();
  g.rect(x, y, 128, 256);
  g.clip();
  g.fillStyle = bg;
  g.fillRect(x, y, 128, 256);
  // The motif, in the top half.
  g.fillStyle = ink;
  g.strokeStyle = ink;
  g.lineWidth = 5;
  const cx = x + 64;
  const cy = y + 78;
  switch (i) {
    case 0:
      g.beginPath();
      g.moveTo(x + 10, cy + 25);
      for (let k = 0; k < 4; k++) {
        g.lineTo(x + 10 + k * 27 + 27, cy - 25);
        g.lineTo(x + 10 + k * 27 + 27, cy + 25);
      }
      g.stroke();
      break;
    case 1:
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 - Math.PI / 2;
        g.beginPath();
        g.arc(cx + Math.cos(a) * 36, cy + Math.sin(a) * 36, 8, 0, Math.PI * 2);
        if (k === 0 || k === 3 || k === 6) g.fill();
        else g.stroke();
      }
      break;
    case 2:
      for (let row = 0; row < 3; row++) {
        g.globalAlpha = 1 - row * 0.3;
        g.beginPath();
        for (let k = 0; k <= 108; k += 3) {
          const py = cy - 24 + row * 24 + Math.sin(k / 10) * 9;
          if (k === 0) g.moveTo(x + 10 + k, py);
          else g.lineTo(x + 10 + k, py);
        }
        g.stroke();
      }
      g.globalAlpha = 1;
      break;
    case 3:
      g.strokeRect(x + 22, cy - 30, 84, 54);
      g.beginPath();
      g.arc(x + 46, cy - 4, 9, 0, Math.PI * 2);
      g.arc(x + 82, cy - 4, 9, 0, Math.PI * 2);
      g.fill();
      break;
    case 4:
      for (const r of [12, 24, 36, 48]) {
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.stroke();
      }
      break;
    case 5:
      for (let k = 0; k < 16; k++) {
        const on = [0, 4, 6, 8, 12, 14].includes(k);
        const px = x + 16 + (k % 4) * 25;
        const py = cy - 46 + Math.floor(k / 4) * 25;
        if (on) g.fillRect(px, py, 20, 20);
        else g.strokeRect(px + 2, py + 2, 16, 16);
      }
      break;
    case 6:
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        g.beginPath();
        g.ellipse(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30, 20, 9, a + 1, 0, Math.PI * 2);
        g.fill();
      }
      break;
    default:
      g.beginPath();
      g.arc(cx, cy + 20, 42, Math.PI, 0);
      g.fill();
      g.fillStyle = bg;
      for (let k = 0; k < 4; k++) g.fillRect(x, cy + 2 + k * 6, 128, 2);
  }
  // Title and tagline.
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  title.forEach((line, k) => {
    let size = 26;
    g.font = `bold ${size}px "Cooper Black", Rockwell, Georgia, serif`;
    while (g.measureText(line).width > 116 && size > 12) {
      size -= 1;
      g.font = `bold ${size}px "Cooper Black", Rockwell, Georgia, serif`;
    }
    g.fillText(line, cx, y + 160 + k * 30);
  });
  g.font = '13px "Courier New", ui-monospace, monospace';
  g.fillText(sub, cx, y + 230);
  g.restore();
}
