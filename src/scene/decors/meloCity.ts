import {
  CanvasTexture,
  Color,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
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
  polar,
  Quads,
  SLICE_INNER,
  SLICE_OUTER,
  type Rig,
  unitBox,
} from './kit.ts';

/**
 * MeloMatch — a neon night city in the colours of the blind test's "Versus" design system
 * (ink, violet, lemon, signal red, cyan), after Tron, the Black City and Edgerunners' opening.
 *
 * A dark avenue with cyan edges, lit by a violet Tron grid, runs from the viewer to the
 * landmark: a giant lemon equalizer on a dais, skewed like the site's sound bars, with a beam of
 * light rising behind it. Two light-cycles race down the avenue towards us, trailing violet and
 * lemon light. Dark towers outlined in neon line the avenue (one carries an Edgerunners-style
 * billboard, another a vertical "BLIND TEST" sign); a tapered spire and the hero's red and violet
 * slabs stand further out. In the foreground: Kask, the mascot, mixing behind a MeloRadio DJ
 * booth on the right, and a live game on a big screen on the left, watched by its players.
 */

const C = {
  ink: '#0d0b12',
  night: '#1a1524',
  floor: '#141020',
  asphalt: '#0b0912',
  tower: '#2b2342',
  towerDark: '#211a33',
  towerLight: '#2e2547',
  line: '#2e2640',
  violet: '#8b5cff',
  lemon: '#c8f542',
  red: '#ff4a3d',
  cyan: '#5ce1ff',
  cream: '#f4f1fa',
  muted: '#a39cb7',
  beam: '#eef7ff',
  skin: '#e2b48c',
  skinDark: '#8d5a3b',
  hair: '#1d1622',
} as const;

const NEONS = [C.cyan, C.violet, C.red] as const;

/** Half-width of the avenue, and the side of the street where the corridor towers start. */
const AVENUE = 4;
const SIDEWALK = 6;
/** Distance of the landmark's dais along the axis. */
const DAIS_Z = 55.5;

type Style = 'bands' | 'columns' | 'frame';

/**
 * Low blocks along the avenue: [side, distance, w, h, d, neon, style]. They stay low so the
 * landmark and the sky read through the front card; the tall towers stand further out.
 */
const CORRIDOR: [side: -1 | 1, z: number, w: number, h: number, d: number, neon: string, Style][] =
  [
    [-1, 30, 6, 6, 6, C.cyan, 'frame'],
    [-1, 38.5, 7, 9, 6, C.violet, 'bands'],
    [-1, 46.5, 6, 7, 6, C.cyan, 'columns'],
    [1, 30.5, 6, 8, 6, C.violet, 'bands'],
    [1, 39, 6, 11, 7, C.cyan, 'columns'],
    [1, 47, 5, 6, 5, C.red, 'frame'],
  ];

export function meloCity(ctx: DecorContext): Group {
  const { rand, density } = ctx;
  const half = ctx.halfAngle;
  /** Angle from a fraction of the half-slice (-1 = left edge, 1 = right edge). */
  const A = (t: number) => t * half;
  const between = (min: number, max: number) => min + rand() * (max - min);
  const count = (n: number) => Math.max(1, Math.round(n * density));

  const group = new Group();
  const kit = new Kit();
  const signs = new Quads(signAtlas());
  /** Neon trims of every tower, pulsing in the tick. */
  const neons: Rig[] = [];

  group.add(ground(ctx), rim(ctx));

  // Simple occupancy map, so objects never overlap each other.
  const taken: { x: number; z: number; r: number }[] = [];
  const isFree = (x: number, z: number, r: number) =>
    taken.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.r + r) ** 2);
  const take = (x: number, z: number, r: number) => taken.push({ x, z, r });

  // ---- The avenue, from the viewer to the dais --------------------------------------------

  const avenueFrom = 10;
  const avenueTo = DAIS_Z - 4;
  const avenueLength = avenueTo - avenueFrom;
  const avenueMid = -(avenueFrom + avenueTo) / 2;
  kit.at(0, 0, 0);
  kit.part('box', 0, 0.02, avenueMid, AVENUE * 2, 0.05, avenueLength, C.asphalt);
  for (const x of [-AVENUE, AVENUE]) {
    kit.part('glowBox', x, 0.02, avenueMid, 0.18, 0.07, avenueLength, C.cyan);
  }
  // Two pairs of bollards where the avenue leaves the plaza.
  for (const z of [-17, -23]) {
    for (const x of [-AVENUE - 0.8, AVENUE + 0.8]) {
      kit
        .part('box', x, 0, z, 0.4, 0.9, 0.4, C.towerLight)
        .part('glowBox', x, 0.9, z, 0.42, 0.18, 0.42, C.cyan);
    }
  }
  take(0, avenueMid, 0); // the avenue itself is checked by `onAvenue`
  const onAvenue = (x: number, z: number, r: number) =>
    Math.abs(x) < AVENUE + 1 + r && -z > avenueFrom - r && -z < DAIS_Z + 5 + r;

  // Two light-cycles racing towards the viewer, their trails fading behind them.
  for (const [x, z, color] of [
    [1.8, 21, C.lemon],
    [-1.8, 24.5, C.violet],
  ] as const) {
    kit.at(x, 0, -z);
    lightCycle(kit, color);
    let from = z + 1.9;
    for (const [length, height] of [
      [8, 0.8],
      [6, 0.6],
      [5, 0.4],
      [4, 0.2],
    ] as const) {
      kit.part('glowBox', 0, 0.05, -(from - z) - length / 2, 0.1, height, length, color);
      from += length;
    }
  }

  // ---- Landmark: the lemon equalizer on its dais, a beam of light behind it ---------------

  kit.at(0, 0, -DAIS_Z);
  kit
    .part('box', 0, 0, 0, 23, 0.9, 8, C.towerDark)
    .part('glowBox', 0, 0.8, 4, 23, 0.12, 0.12, C.cyan)
    .part('box', 0, 0, 4.6, 10, 0.45, 1.2, C.towerDark);
  const beam = kit.rig();
  kit.into(beam, () => kit.part('glowCylinder', 0, 0.9, -2.2, 0.7, 160, 0.7, C.beam));
  const eq = equalizer(ctx, -2, 0.9, -DAIS_Z);
  group.add(eq.mesh);
  take(0, -DAIS_Z, 12);

  // ---- Towers lining the avenue -------------------------------------------------------------

  CORRIDOR.forEach(([side, z, w, h, d, neon, style], i) => {
    const x = side * (SIDEWALK + w / 2);
    kit.at(x, 0, -z);
    neons.push(tower(kit, w, h, d, neon, style, rand));
    take(x, -z, Math.max(w, d) * 0.62);
    // The tallest block on the right carries a vertical sign, hung from its avenue-side corner.
    if (i === 4) {
      const sh = 6.2;
      const sy = h - 1.2 - sh;
      kit.part('box', -w / 2 - 0.5, sy + 0.6, d / 2 - 0.6, 1, 0.14, 0.14, C.line);
      kit.part('box', -w / 2 - 0.5, sy + sh - 0.6, d / 2 - 0.6, 1, 0.14, 0.14, C.line);
      kit.at(x - w / 2 - 1.1, 0, -z + d / 2 - 0.6, 0.35);
      kit.part('box', 0, sy - 0.15, -0.12, 1.6, sh + 0.3, 0.18, C.ink);
      signs.add(kit.matrix, VSIGN, 0, sy + sh / 2, 0.01, 1.4, sh);
    }
  });

  // ---- Towers facing the viewer, further out ------------------------------------------------

  // [t, r, w, h, d, neon, style, turn]
  const outer: [number, number, number, number, number, string, Style, number][] = [
    [-0.6, 40, 9, 14, 7, C.cyan, 'bands', 0.35], // the billboard tower
    [-0.74, 80, 7, 20, 7, C.cyan, 'bands', 0.1],
    [-0.86, 50, 6, 8, 6, C.red, 'frame', 0.2],
    [0.82, 40, 6, 8, 6, C.violet, 'frame', -0.25],
    [0.5, 84, 8, 28, 8, C.cyan, 'bands', -0.1],
    [0.8, 68, 7, 14, 7, C.cyan, 'columns', -0.15],
  ];
  outer.forEach(([t, r, w, h, d, neon, style, turn], i) => {
    const [x, z] = polar(r, A(t));
    kit.at(x, 0, z, facing(A(t)) + turn);
    neons.push(tower(kit, w, h, d, neon, style, rand));
    take(x, z, Math.max(w, d) * 0.62);
    if (i === 0) {
      // Edgerunners-style billboard, framed, with a violet shadow offset like the site's cards.
      const bw = w - 0.8;
      const bh = (bw * 9) / 16;
      const by = h * 0.7;
      kit
        .part('glowBox', 0.25, by - bh / 2 - 0.45, d / 2 + 0.05, bw + 0.4, bh + 0.4, 0.1, C.violet)
        .part('box', 0, by - bh / 2 - 0.2, d / 2 + 0.1, bw + 0.4, bh + 0.4, 0.2, C.ink);
      signs.add(kit.matrix, BILLBOARD, 0, by, d / 2 + 0.22, bw, bh);
    }
  });

  // Low "Black City" blocks with lemon frames, framing the plaza on both sides.
  for (const t of [-0.84, 0.86]) {
    const [x, z] = polar(29, A(t));
    kit.at(x, 0, z, facing(A(t)) - 0.3 * Math.sign(t));
    neons.push(tower(kit, 5, 4.5, 5, C.lemon, 'frame', rand));
    take(x, z, 3.4);
  }

  // A tapered spire with red rings, left of the landmark.
  {
    const [x, z] = polar(70, A(-0.5));
    kit.at(x, 0, z, 0);
    spire(kit);
    take(x, z, 4.5);
  }

  // The hero's red and violet slabs, leaning out of the ground on the right.
  {
    const angle = A(0.6);
    const [x, z] = polar(58, angle);
    kit.at(x, 0, z, facing(angle));
    kit
      .part('glowBox', 0, -1.5, 0, 2.6, 20, 0.5, C.red, { z: -0.3 })
      .part('glowBox', 3.4, -1.5, -0.6, 3.6, 18, 0.5, C.violet, { z: -0.3 });
    take(x + 2, z, 5);
  }

  // ---- Foreground: Kask at the MeloRadio booth, a live game on a big screen ----------------
  // The card ring is tilted (its right side rides higher), so the booth goes on the right,
  // where Kask stays in view under the front card.

  let mascot: ReturnType<typeof djBooth>;
  {
    const angle = A(0.52);
    const booth = frame(...polar(19, angle), facing(angle) - 0.5);
    kit.at(...booth.xyz(0, 0, 0), booth.rot);
    mascot = djBooth(kit, signs);
    take(...booth.local(0, -0.3), 4.6);
    for (const [x, z, hoodie, skin] of [
      [-1.2, 3.4, C.cyan, C.skin],
      [1.1, 3.9, C.red, C.skinDark],
    ] as const) {
      kit.at(...booth.xyz(x, z, 0), booth.rot + Math.PI + between(-0.3, 0.3));
      person(kit, hoodie, skin);
    }
  }
  {
    const angle = A(-0.55);
    const screen = frame(...polar(20.5, angle), facing(angle) + 0.5);
    kit.at(...screen.xyz(0, 0, 0), screen.rot);
    gameScreen(kit, signs);
    take(...screen.local(0, 0), 3.8);
    for (const [x, z, hoodie, skin] of [
      [-1.7, 3.1, C.violet, C.skin],
      [0.3, 3.7, C.cream, C.skinDark],
      [2, 2.9, C.cyan, C.skin],
    ] as const) {
      kit.at(...screen.xyz(x, z, 0), screen.rot + Math.PI + between(-0.25, 0.25));
      person(kit, hoodie, skin);
    }
  }

  // ---- Far skyline: low blocks on the sides, the centre left open behind the landmark -------

  for (let placed = 0, tries = 0, n = count(12); placed < n && tries < 120; tries++) {
    const t = (rand() < 0.5 ? -1 : 1) * between(0.45, 0.9);
    const r = between(74, SLICE_OUTER - 5);
    const [x, z] = polar(r, A(t));
    const w = between(4.5, 7);
    if (onAvenue(x, z, w) || !isFree(x, z, w * 0.65)) continue;
    // Shorter towards the slice edges, so nothing spills into the neighbours' view.
    const h = between(5, 6 + 12 * (1 - (Math.abs(t) - 0.45) / 0.45));
    const style: Style = rand() < 0.5 ? 'bands' : 'columns';
    kit.at(x, 0, z, facing(A(t)) + between(-0.2, 0.2));
    const neon = NEONS[Math.floor(rand() * NEONS.length)]!;
    neons.push(tower(kit, w, h, between(4.5, 7), neon, style, rand));
    take(x, z, w * 0.65);
    placed++;
  }

  group.add(...kit.build());
  const lit = signs.build(true);
  if (lit) group.add(lit);

  // Each tower breathes on its own slow beat; one in four is a faulty tube that stutters now
  // and then. The beam pulses on the kick (≈ 120 bpm), as does the equalizer.
  const beats = neons.map(() => ({ speed: between(0.6, 1.4), phase: between(0, 6.3) }));
  animate(group, (time, dt) => {
    neons.forEach((rig, i) => {
      const { speed, phase } = beats[i]!;
      let level = 0.85 + 0.25 * Math.sin(time * speed + phase);
      if (i % 4 === 1) level *= flicker(time + phase * 3, i);
      rig.setBrightness(level);
    });
    const kick = (1 - ((time * 2) % 1)) ** 3;
    beam.setBrightness(0.75 + 0.45 * kick);
    eq.update(time, dt, kick);
    // Kask nods on the beat, scratches with its right hand and throws its left one up now and
    // then.
    mascot.head.rotation.x = 0.12 * Math.sin(time * Math.PI * 2) ** 2;
    mascot.head.rotation.z = 0.06 * Math.sin(time * Math.PI);
    mascot.head.update();
    const [left, right] = mascot.arms;
    right!.rotation.y = 0.22 * Math.sin(time * 16) * Math.max(0, Math.sin(time * 1.3));
    right!.update();
    left!.rotation.x = -1.1 * bump(((time + 2) % 8) / 1.8);
    left!.update();
  });
  return group;
}

/** A neon tube on the blink: off in short random bursts, about once every 7 seconds. */
function flicker(time: number, seed: number): number {
  const t = time % 7;
  if (t > 0.9) return 1;
  const slot = Math.floor(time * 14) + seed * 101;
  const noise = Math.sin(slot * 12.9898) * 43758.5453;
  return noise - Math.floor(noise) < 0.5 ? 0.2 : 1;
}

// ---------------------------------------------------------------------------------------------
// Ground

/** Dark floor with a glowing violet grid (emissive map, so it shines whatever the light). */
function ground(ctx: DecorContext): Mesh {
  const mesh = arc(SLICE_INNER, SLICE_OUTER, -ctx.halfAngle, ctx.halfAngle, C.floor, 0.02);
  (mesh.material as Material).dispose();
  mesh.material = new MeshLambertMaterial({
    color: C.floor,
    emissive: '#ffffff',
    emissiveMap: gridTexture(),
  });
  return mesh;
}

/** The slice's clean cut: a thin violet neon line along its outer edge. */
function rim(ctx: DecorContext): Mesh {
  const mesh = arc(SLICE_OUTER - 0.45, SLICE_OUTER, -ctx.halfAngle, ctx.halfAngle, C.violet, 0.04);
  (mesh.material as Material).dispose();
  mesh.material = new MeshBasicMaterial({ color: C.violet });
  return mesh;
}

let grid: CanvasTexture | null = null;

/**
 * Tron grid tile: four 4 m cells, a brighter major line every 16 m. Ring UVs are planar over
 * the whole disc (2 × SLICE_OUTER wide), hence the repeat.
 */
function gridTexture(): CanvasTexture {
  if (grid) return grid;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000000';
  g.fillRect(0, 0, size, size);
  const line = (p: number, width: number, color: string) => {
    g.fillStyle = color;
    g.fillRect(p - width / 2, 0, width, size);
    g.fillRect(0, p - width / 2, size, width);
  };
  for (let i = 1; i < 4; i++) line(i * 64, 4, 'rgba(120, 80, 240, 0.8)');
  line(0, 14, 'rgba(139, 92, 255, 0.3)'); // soft halo around the major line…
  line(size, 14, 'rgba(139, 92, 255, 0.3)');
  line(0, 6, 'rgba(180, 150, 255, 1)'); // …and its bright core
  line(size, 6, 'rgba(180, 150, 255, 1)');
  grid = new CanvasTexture(canvas);
  grid.colorSpace = SRGBColorSpace;
  grid.wrapS = grid.wrapT = RepeatWrapping;
  grid.repeat.set((SLICE_OUTER * 2) / 16, (SLICE_OUTER * 2) / 16);
  grid.anisotropy = 8;
  return grid;
}

// ---------------------------------------------------------------------------------------------
// Objects. Each one is drawn in the current kit frame: origin on the ground, facing +Z.

/** How far neon trims stand proud of the surface they outline, so the two never z-fight. */
const NEON_LIP = 0.04;

const dimmed = new Map<string, Color>();

/** A neon colour sunk into the night, for lit windows. */
function dim(neon: string): Color {
  let color = dimmed.get(neon);
  if (!color) dimmed.set(neon, (color = new Color(neon).lerp(new Color(C.tower), 0.45)));
  return color;
}

/**
 * A dark tower outlined in neon: corner strips facing the viewer, a lit roof edge, and lit
 * windows as horizontal bands, vertical columns or a single frame (the Black City's blocks).
 * Tall ones get a setback and an antenna with a red light. Returns the rig of its neon trims.
 */
function tower(
  kit: Kit,
  w: number,
  h: number,
  d: number,
  neon: string,
  style: Style,
  rand: () => number,
): Rig {
  const body = rand() < 0.5 ? C.tower : C.towerDark;
  const windows = dim(neon);
  const trims = kit.rig();
  kit.part('box', 0, 0, 0, w, h, d, body);
  // The neon edges rise a lip above the roof: flush with it, they would z-fight with it.
  const top = h + NEON_LIP;
  kit.into(trims, () => {
    for (const x of [-w / 2, w / 2]) kit.part('glowBox', x, 0, d / 2, 0.16, top, 0.16, neon);
    kit.part('glowBox', 0, h - 0.2, d / 2, w + 0.02, 0.2 + NEON_LIP, 0.14, neon);
    for (const x of [-w / 2, w / 2])
      kit.part('glowBox', x, h - 0.2, 0, 0.14, 0.2 + NEON_LIP, d + 0.02, neon);
  });

  if (style === 'bands') {
    for (let y = 2.2; y < h - 1.6; y += 2.6) {
      kit.part('glowBox', 0, y, d / 2, w * 0.78, 0.32, 0.06, windows);
      for (const x of [-w / 2, w / 2]) kit.part('glowBox', x, y, 0, 0.06, 0.32, d * 0.78, windows);
    }
  } else if (style === 'columns') {
    for (const x of [-w / 4, 0, w / 4]) {
      kit.part('glowBox', x, 1.6, d / 2, 0.3, h - 3.4, 0.06, windows);
    }
    for (const x of [-w / 2, w / 2]) {
      for (const z of [-d / 5, d / 5]) {
        kit.part('glowBox', x, 1.6, z, 0.06, h - 3.4, 0.3, windows);
      }
    }
  } else {
    // A neon rectangle on the front, inset from the edges, with a lit door under it.
    const fw = w * 0.72;
    const y0 = Math.min(1.6, h * 0.3);
    const y1 = h - Math.min(1.2, h * 0.2);
    kit.into(trims, () =>
      kit
        .part('glowBox', 0, y0, d / 2, fw, 0.16, 0.06, neon)
        .part('glowBox', 0, y1 - 0.16, d / 2, fw, 0.16, 0.06, neon)
        .part('glowBox', -fw / 2, y0, d / 2, 0.16, y1 - y0, 0.06, neon)
        .part('glowBox', fw / 2, y0, d / 2, 0.16, y1 - y0, 0.06, neon),
    );
    kit.part('glowBox', 0, 0, d / 2, 1, Math.min(1.4, y0 - 0.1), 0.06, windows);
  }

  if (h > 16) {
    kit
      .part('box', 0, h, 0, w * 0.6, 2.6, d * 0.6, body)
      .part('glowBox', 0, h + 2.4, d * 0.3, w * 0.6, 0.16, 0.12, neon)
      .part('cylinder', w * 0.12, h + 2.6, 0, 0.16, 5, 0.16, C.line)
      .part('glow', w * 0.12, h + 7.7, 0, 0.45, 0.45, 0.45, C.red);
  }
  return trims;
}

/** A tapered 80s spire on a drum, ringed with red neon, a red light at the tip. */
function spire(kit: Kit): void {
  const base = 4.5;
  const height = 24;
  const radius = 3.2;
  kit
    .part('cylinder', 0, 0, 0, 8, base, 8, C.towerDark)
    // Just under the drum's top, so the two discs do not z-fight.
    .part('glowCylinder', 0, base - 0.32, 0, 8.1, 0.3, 8.1, C.violet)
    .part('cone', 0, base, 0, radius * 2, height, radius * 2, C.tower)
    .part('cylinder', 0, base + height - 2, 0, 0.3, 11, 0.3, C.line)
    .part('glow', 0, base + height + 9, 0, 0.6, 0.6, 0.6, C.red);
  // Rings hugging the cone: its radius shrinks linearly with height.
  for (const y of [3, 8, 13.5]) {
    const r = radius * (1 - y / height);
    kit.part('glowCylinder', 0, base + y, 0, r * 2 + 0.25, 0.35, r * 2 + 0.25, C.red);
  }
}

/**
 * A light-cycle facing +Z, 1.5× life size so it reads from the viewpoint: a low dark pod with
 * neon flanks and glowing wheel hubs.
 */
function lightCycle(kit: Kit, neon: string): void {
  const s = 1.5;
  kit
    .part('box', 0, 0.35 * s, 0, 0.7 * s, 0.6 * s, 2.3 * s, C.ink)
    .part('box', 0, 0.9 * s, -0.3 * s, 0.6 * s, 0.25 * s, 1.2 * s, C.ink, { x: -0.15 });
  for (const x of [-0.36, 0.36]) {
    kit.part('glowBox', x * s, 0.6 * s, 0, 0.05, 0.1 * s, 2.2 * s, neon);
  }
  for (const z of [-1, 1]) {
    // Wheels: axis along X; the hub's faces stick out of the tyre and glow.
    kit
      .part('cylinder', 0.2 * s, 0.55 * s, z * s, 1.1 * s, 0.4 * s, 1.1 * s, C.ink, {
        z: Math.PI / 2,
      })
      .part('glowCylinder', 0.21 * s, 0.55 * s, z * s, 0.75 * s, 0.42 * s, 0.75 * s, neon, {
        z: Math.PI / 2,
      });
  }
}

/** A stylised figure in a hoodie, 1.15× life size so it reads from 12 m up. */
function person(kit: Kit, hoodie: string, skin: string): void {
  const s = 1.15;
  kit
    .part('cone', 0, 0, 0, 0.75 * s, 1.45 * s, 0.75 * s, hoodie)
    .part('ball', 0, 1.6 * s, 0, 0.42 * s, 0.42 * s, 0.42 * s, skin)
    .part('ball', 0, 1.68 * s, -0.04, 0.45 * s, 0.3 * s, 0.45 * s, C.hair);
}

/**
 * The MeloRadio booth: a dark desk with two decks and a mixer, its "on air" sign in front,
 * a speaker stack on each side, and Kask the mascot mixing behind it.
 */
/** Returns Kask's rigs. */
function djBooth(kit: Kit, signs: Quads): { head: Rig; arms: Rig[] } {
  const top = 1.15;
  kit
    .part('box', 0, 0, 0, 4.4, top, 1.6, C.towerLight)
    .part('glowBox', 0, top - 0.16, 0.8, 4.42, 0.1, 0.04, C.lemon)
    .part('glowBox', 0.15, -0.02, 0.85, 4.4, 0.12, 0.04, C.violet);
  signs.add(kit.matrix, RADIO, 0, 0.55, 0.82, 3.4, 0.68);
  for (const x of [-1.35, 1.35]) {
    kit
      .part('cylinder', x, top, 0.05, 1.05, 0.08, 1.05, C.ink)
      .part('glowCylinder', x, top + 0.02, 0.05, 0.28, 0.08, 0.28, C.cyan);
  }
  kit.part('box', 0, top, 0.05, 0.9, 0.12, 0.75, C.ink);
  for (const [x, color] of [
    [-0.25, C.red],
    [0, C.lemon],
    [0.25, C.violet],
  ] as const) {
    kit.part('glowBox', x, top + 0.12, 0.05, 0.08, 0.04, 0.45, color);
  }

  for (const side of [-1, 1]) {
    const x = side * 3.3;
    kit
      .part('box', x, 0, -0.1, 1.5, 2.8, 1.3, C.towerDark)
      .part('glowBox', x, 2.8, -0.1, 1.52, 0.1, 1.32, C.violet);
    for (const [y, size] of [
      [0.9, 1.05],
      [2.1, 0.55],
    ] as const) {
      // A violet ring around each driver: a slightly larger glowing disc just behind it.
      kit
        .part('glowCylinder', x, y, 0.55, size + 0.14, 0.06, size + 0.14, C.violet, {
          x: Math.PI / 2,
        })
        .part('cylinder', x, y, 0.56, size, 0.08, size, C.ink, { x: Math.PI / 2 });
    }
  }

  return kask(kit, 0, 1.45, -0.95, 2.1);
}

/**
 * Kask, MeloMatch's mascot, after its SVG (a 120-unit grid): a cream head with a violet
 * headband, lemon ear cups and an ink face. `size` is the head's width; `y0` its bottom.
 * A violet hoodie holds it up, its arms reaching the decks.
 */
function kask(
  kit: Kit,
  x: number,
  y0: number,
  z: number,
  size: number,
): { head: Rig; arms: Rig[] } {
  const u = size / 60;
  /** Height above the head's bottom of an SVG y coordinate (the head spans y 34–100). */
  const Y = (svg: number) => y0 + (100 - svg) * u;
  const depth = 44 * u;
  const front = z + depth / 2 + 0.01;

  // Body and arms.
  kit.part('box', x, 0, z, 34 * u, y0 + 0.1, 26 * u, C.violet);
  // Each arm pivots at its shoulder.
  const arms = [-1, 1].map((side) => {
    const shoulder: [number, number, number] = [x + side * 15 * u, y0 - 0.25, z + 0.1];
    const arm = kit.rig(...shoulder);
    kit.into(arm, () => limb(kit, shoulder, [x + side * 1.3, 1.2, 0.2], 0.16, C.violet));
    return arm;
  });

  // The head pivots on the body.
  const head = kit.rig(x, y0, z);
  kit.into(head, () => {
    kit
      .part('box', x, Y(100), z, 60 * u, 66 * u, depth, C.cream)
      // Headband: two uprights and the arch, in the brand violet.
      .part('box', x - 39 * u, Y(48), z, 10 * u, 34 * u, 12 * u, C.violet)
      .part('box', x + 39 * u, Y(48), z, 10 * u, 34 * u, 12 * u, C.violet);
    // The arch sits on top of the uprights (SVG y 14–24).
    kit.part('box', x, Y(24), z, 88 * u, 10 * u, 12 * u, C.violet);
    for (const side of [-1, 1]) {
      kit
        .part('box', x + side * 39 * u, Y(86), z, 18 * u, 38 * u, 30 * u, C.lemon)
        // The ink ring is a touch shorter than the cup, so their tops are not coplanar.
        .part('box', x + side * 32 * u, Y(85), z, 4 * u, 36 * u, 31 * u, C.ink);
      // Slanted eyes.
      kit.part('box', x + side * 11 * u, Y(68), front, 8 * u, 10 * u, 0.04, C.ink, { z: -0.2 });
    }
    kit.part('box', x, Y(80), front, 16 * u, 8 * u, 0.04, C.ink);
  });
  return { head, arms };
}

/**
 * The game on a big screen (the site's "TV mode"): a live round drawn on the atlas, in a dark
 * frame on two legs, with the violet offset shadow of the site's cards.
 */
function gameScreen(kit: Kit, signs: Quads): void {
  const w = 6.4;
  const h = 3.6;
  const cy = 3.4;
  for (const x of [-2.4, 2.4]) {
    kit
      .part('box', x, 0, -0.3, 0.25, cy, 0.25, C.towerLight)
      .part('box', x, 0, -0.3, 1.1, 0.14, 1.1, C.towerLight);
  }
  kit
    .part('glowBox', 0.25, cy - h / 2 - 0.3, -0.32, w + 0.3, h + 0.3, 0.08, C.violet)
    .part('box', 0, cy - h / 2 - 0.15, -0.15, w + 0.3, h + 0.3, 0.28, C.ink);
  signs.add(kit.matrix, SCREEN, 0, cy, 0.0, w, h);
}

/**
 * The landmark: a giant equalizer in the accent colour, ten bars of LED segments sheared to
 * the right like the site's sound bars. One InstancedMesh: each frame, a bar lights as many
 * segments as its level (the ones above are scaled to nothing), at rest the site's profile.
 */
function equalizer(ctx: DecorContext, x: number, y: number, z: number) {
  const heights = [4, 7, 11, 15, 19, 14, 10, 12, 6, 3];
  const bar = 1.5;
  const gap = 0.45;
  const step = 1.5;
  const max = 15;
  const total = heights.length * bar + (heights.length - 1) * gap;
  const shear = new Matrix4().makeShear(0, 0, Math.tan(0.18), 0, 0, 0);
  const rotation = new Quaternion();
  const mesh = new InstancedMesh(unitBox, accentMaterial(ctx, 0.3), heights.length * max);
  mesh.userData.ownMaterial = true;
  const matrix = new Matrix4();
  heights.forEach((_, i) => {
    const bx = -total / 2 + bar / 2 + i * (bar + gap);
    for (let k = 0; k < max; k++) {
      matrix
        .compose(new Vector3(bx, k * step, 0), rotation, new Vector3(bar, step - 0.3, 1.8))
        .premultiply(shear);
      mesh.setMatrixAt(i * max + k, matrix);
    }
  });
  mesh.computeBoundingSphere();
  const base = (mesh.instanceMatrix.array as Float32Array).slice();
  const zero = new Matrix4().makeScale(0, 0, 0);
  /** Segments lit per bar, and the smoothed level they follow. */
  const lit = heights.map(() => max);
  const levels = heights.map((h) => h / step);
  const show = (i: number, n: number) => {
    if (n === lit[i]) return;
    const array = mesh.instanceMatrix.array as Float32Array;
    for (let k = 0; k < max; k++) {
      const at = (i * max + k) * 16;
      if (k < n) array.set(base.subarray(at, at + 16), at);
      else zero.toArray(array, at);
    }
    lit[i] = n;
    mesh.instanceMatrix.needsUpdate = true;
  };
  heights.forEach((h, i) => show(i, Math.round(h / step)));
  mesh.position.set(x, y, z);

  return {
    mesh,
    /** Bars jump on the music (fast rise, slower fall), around the site's profile. */
    update(time: number, dt: number, kick: number): void {
      heights.forEach((h, i) => {
        const wave =
          0.5 +
          0.3 * Math.sin(time * (3.1 + i * 0.7) + i * 1.9) +
          0.2 * Math.sin(time * (5.3 - i * 0.3) + i * 0.4);
        const target = (h / step) * (0.35 + 0.55 * wave + 0.25 * kick);
        const level = Math.max(target, levels[i]! - dt * 14);
        levels[i] = level;
        show(i, Math.max(1, Math.min(max, Math.round(level))));
      });
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Sign atlas: the billboard, the game screen, the vertical sign and the booth's sign.

const ATLAS_W = 1024;
const ATLAS_H = 512;

function cell(x: number, y: number, w: number, h: number): AtlasCell {
  return { u0: x / ATLAS_W, u1: (x + w) / ATLAS_W, v0: 1 - (y + h) / ATLAS_H, v1: 1 - y / ATLAS_H };
}

const BILLBOARD = cell(0, 0, 512, 288);
const SCREEN = cell(512, 0, 512, 288);
const VSIGN = cell(0, 288, 80, 224);
const RADIO = cell(96, 288, 320, 64);

const DISPLAY = (px: number) =>
  `900 ${px}px "Big Shoulders Display", Impact, "Arial Narrow Bold", "Arial Black", sans-serif`;
const MONO = (px: number) => `600 ${px}px "JetBrains Mono", Menlo, Consolas, monospace`;

let atlas: CanvasTexture | null = null;

function signAtlas(): CanvasTexture {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const g = canvas.getContext('2d')!;
  g.fillStyle = C.ink;
  g.fillRect(0, 0, ATLAS_W, ATLAS_H);
  drawBillboard(g, 0, 0, 512, 288);
  drawScreen(g, 512, 0, 512, 288);
  drawVerticalSign(g, 0, 288, 80, 224);
  drawRadioSign(g, 96, 288, 320, 64);
  atlas = new CanvasTexture(canvas);
  atlas.colorSpace = SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}

/** Writes `text` with its width capped at `max` (squeezed horizontally if needed). */
function fitText(g: CanvasRenderingContext2D, text: string, x: number, y: number, max: number) {
  const width = g.measureText(text).width;
  if (width <= max) return g.fillText(text, x, y);
  g.save();
  g.translate(x, y);
  g.scale(max / width, 1);
  g.fillText(text, 0, 0);
  g.restore();
}

/** Edgerunners-like title card: lemon rays bursting over a cyan halftone, the wordmark on one. */
function drawBillboard(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = '#06222c';
  g.fillRect(x, y, w, h);
  // Halftone dots, growing towards the top right.
  g.fillStyle = C.cyan;
  g.globalAlpha = 0.45;
  for (let py = 4, row = 0; py < h; py += 8, row++) {
    for (let px = 4 + (row % 2) * 4; px < w; px += 8) {
      const t = (px / w + (h - py) / h) / 2;
      g.beginPath();
      g.arc(x + px, y + py, 0.5 + 2.6 * t, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.globalAlpha = 1;

  // Rays from below the bottom-left corner: [angle, half-width]; the widest carries the name.
  const ox = x + 40;
  const oy = y + h + 30;
  const titleAngle = -0.6;
  g.fillStyle = C.lemon;
  for (const [a, hw] of [
    [-0.18, 0.05],
    [-0.32, 0.03],
    [titleAngle, 0.17],
    [-0.9, 0.05],
    [-1.06, 0.025],
    [-1.25, 0.07],
    [-1.45, 0.02],
  ] as const) {
    g.beginPath();
    g.moveTo(ox, oy);
    g.lineTo(ox + Math.cos(a - hw) * 900, oy + Math.sin(a - hw) * 900);
    g.lineTo(ox + Math.cos(a + hw) * 900, oy + Math.sin(a + hw) * 900);
    g.fill();
  }
  // Shards breaking off the rays.
  for (const [d, a, len] of [
    [210, -0.42, 26],
    [330, -0.78, 40],
    [420, -0.25, 30],
    [170, -1.15, 22],
  ] as const) {
    g.save();
    g.translate(ox + Math.cos(a) * d, oy + Math.sin(a) * d);
    g.rotate(a);
    g.fillRect(0, -4, len, 8);
    g.restore();
  }

  g.translate(ox + Math.cos(titleAngle) * 330, oy + Math.sin(titleAngle) * 330);
  g.rotate(titleAngle);
  g.transform(1, 0, -0.25, 1, 0, 0);
  g.fillStyle = C.ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = DISPLAY(78);
  fitText(g, 'MELOMATCH', 0, 4, 360);
  g.font = MONO(15);
  g.fillText('BLIND TEST · LIVE', 40, 52);
  g.restore();
}

/** A live round, as on the site's home page. */
function drawScreen(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.save();
  g.translate(x, y);
  g.fillStyle = C.night;
  g.fillRect(0, 0, w, h);
  // Cream outline with the cut bottom-right corner.
  g.strokeStyle = C.cream;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(4, 4);
  g.lineTo(w - 4, 4);
  g.lineTo(w - 4, h - 26);
  g.lineTo(w - 26, h - 4);
  g.lineTo(4, h - 4);
  g.closePath();
  g.stroke();

  g.textBaseline = 'alphabetic';
  g.font = MONO(13);
  g.fillStyle = C.red;
  g.beginPath();
  g.arc(26, 27, 4, 0, Math.PI * 2);
  g.fill();
  g.fillText('PARTIE EN DIRECT', 38, 32);
  g.fillStyle = C.muted;
  g.textAlign = 'right';
  g.fillText('MANCHE 4/10', w - 24, 32);
  g.fillStyle = C.cream;
  g.font = MONO(24);
  g.fillText('14,7 s', w - 24, 70);
  g.textAlign = 'left';
  g.font = DISPLAY(38);
  fitText(g, "GÉNÉRIQUES D'ANIME", 22, 72, 330);

  // Timer bar.
  g.fillStyle = C.line;
  g.fillRect(22, 84, w - 44, 10);
  g.fillStyle = C.lemon;
  g.beginPath();
  g.moveTo(190, 84);
  g.lineTo(w - 20, 84);
  g.lineTo(w - 24, 94);
  g.lineTo(186, 94);
  g.fill();

  // Answer tiles.
  const tiles = [
    { label: 'ANIME', value: 'NARUTO', found: true },
    { label: 'TITRE', value: 'BLUE BIRD', found: true },
    { label: 'ARTISTE', value: '— — —', found: false },
  ];
  const tw = (w - 44 - 16) / 3;
  tiles.forEach(({ label, value, found }, i) => {
    const tx = 22 + i * (tw + 8);
    g.fillStyle = found ? C.lemon : C.ink;
    g.fillRect(tx, 106, tw, 54);
    g.fillStyle = found ? C.ink : C.muted;
    g.font = MONO(11);
    g.fillText(label, tx + 10, 124);
    g.fillStyle = found ? C.ink : C.cream;
    g.font = DISPLAY(24);
    fitText(g, value, tx + 10, 151, tw - 18);
  });

  // Scores.
  const rows = [
    ['1', 'Lou_Bzh', '544'],
    ['2', 'Nina', '525'],
    ['3', 'MaxDJ', '362'],
  ];
  rows.forEach(([rank, name, score], i) => {
    const ry = 170 + i * 34;
    g.fillStyle = i === 0 ? C.violet : C.tower;
    g.fillRect(22, ry, w - 44, 28);
    g.fillStyle = i === 0 ? C.ink : C.cream;
    g.font = MONO(14);
    g.fillText(`${rank}   ${name}`, 34, ry + 19);
    g.textAlign = 'right';
    g.fillText(score!, w - 34, ry + 19);
    g.textAlign = 'left';
  });

  // "JUSTE !" toast, tilted, with its red offset shadow.
  g.save();
  g.translate(12, 206);
  g.rotate(-0.05);
  g.transform(1, 0, -0.18, 1, 0, 0);
  g.fillStyle = C.red;
  g.fillRect(5, 5, 290, 36);
  g.fillStyle = C.cream;
  g.fillRect(0, 0, 290, 36);
  g.fillStyle = C.lemon;
  g.fillRect(0, 0, 5, 36);
  g.fillStyle = C.ink;
  g.font = DISPLAY(22);
  g.fillText('JUSTE !', 14, 27);
  g.font = `italic 600 13px Barlow, "Helvetica Neue", Arial, sans-serif`;
  g.fillText('Lou_Bzh trouve le titre · +94 pts', 98, 24);
  g.restore();
  g.restore();
}

/** Violet strip with a lemon border, "BLIND TEST" running down it. */
function drawVerticalSign(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.save();
  g.fillStyle = C.violet;
  g.fillRect(x, y, w, h);
  g.strokeStyle = C.lemon;
  g.lineWidth = 4;
  g.strokeRect(x + 6, y + 6, w - 12, h - 12);
  g.translate(x + w / 2, y + h / 2);
  g.rotate(Math.PI / 2);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = DISPLAY(52);
  g.fillStyle = C.ink;
  fitText(g, 'BLIND TEST', 3, 5, h - 34);
  g.fillStyle = C.lemon;
  fitText(g, 'BLIND TEST', 0, 2, h - 34);
  g.restore();
}

/** The hero's live tag: red frame, red dot, monospaced capitals. */
function drawRadioSign(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.save();
  g.fillStyle = C.ink;
  g.fillRect(x, y, w, h);
  g.strokeStyle = C.red;
  g.lineWidth = 4;
  g.strokeRect(x + 4, y + 4, w - 8, h - 8);
  g.fillStyle = C.red;
  g.beginPath();
  g.arc(x + 26, y + h / 2, 6, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = C.cream;
  g.font = MONO(22);
  g.textBaseline = 'middle';
  fitText(g, 'MELORADIO EN DIRECT 24/7', x + 42, y + h / 2 + 1, w - 58);
  g.restore();
}
