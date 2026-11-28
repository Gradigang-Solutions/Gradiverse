import {
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Path,
  Quaternion,
  SRGBColorSpace,
  Shape,
  Vector2,
  Vector3,
} from 'three';
import {
  accentMaterial,
  animate,
  arc,
  type AtlasCell,
  type DecorContext,
  facing,
  Kit,
  limb,
  polar,
  popCycle,
  Quads,
  type Rig,
  SLICE_INNER,
  SLICE_OUTER,
  washiTexture,
} from './kit.ts';

/**
 * MetaMap (GeoGuessr Map Helper) — a pastel world map laid flat on the slice, with photo pins.
 *
 * The slice is the whole world: longitude runs across it, latitude away from the viewer (the
 * south at our feet, the Arctic on the horizon). The continents are soft beige slabs on a
 * pastel-blue paper ocean crossed by a faint graticule, with very gentle relief where the
 * mountains are (snow on the highest ranges). Pins carrying round photos of GeoGuessr clues
 * stand on the map, like on the site: a roof, a pole, a bollard, a soil… On Indonesia, three
 * pins side by side show three roofs from three islands, the kind of clues the site helps tell
 * apart. The landmark is a big map pin in the accent colour, a compass rose lies in the South
 * Atlantic.
 */

const C = {
  ocean: '#94c9ec',
  grid: '#bfe0f5',
  land: '#f3e4c6',
  shore: '#dcc7a2',
  relief: '#ead7b2',
  ice: '#fbf8f1',
  ink: '#2a3d4f',
  white: '#ffffff',
  paper: '#faf6ef',
  trail: '#e8a87c',
  compass: '#e8a4b8',
  needle: '#d9576a',
} as const;

// ---------------------------------------------------------------------------------------------
// Projection

/** Longitude at the centre of the slice: Africa and Europe ahead, the Americas on the left. */
const LON_CENTER = 30;
const LAT_SOUTH = -58;
const LAT_NORTH = 84;
/** Camera height (Experience's tunables): latitudes are spread evenly on screen, not on the ground. */
const EYE = 12;
const DIP_SOUTH = Math.atan(EYE / 15.7);
const DIP_NORTH = Math.atan(EYE / 91);
const EDGE = 0.014;

type Point = [x: number, z: number];
type LonLat = [lon: number, lat: number];

/** Distance from the viewer of a latitude. */
function radiusAt(lat: number): number {
  const t = (lat - LAT_SOUTH) / (LAT_NORTH - LAT_SOUTH);
  return EYE / Math.tan(DIP_SOUTH + (DIP_NORTH - DIP_SOUTH) * t);
}

/** Slice angle of a longitude. */
function angleAt(lon: number, half: number): number {
  const l = Math.max(-180, Math.min(180, lon - LON_CENTER));
  return (l / 180) * (half - EDGE);
}

function project([lon, lat]: LonLat, half: number): Point {
  return polar(radiusAt(lat), angleAt(lon, half));
}

// ---------------------------------------------------------------------------------------------
// Geography: coarse coastlines (smoothed at build time), relief chains, pins.

// prettier-ignore
const LANDS: { outline: LonLat[]; holes?: LonLat[][]; ice?: boolean }[] = [
  { // North America
    outline: [[-150,70.6],[-140,69.6],[-128,70],[-115,68.5],[-100,68],[-94,71.8],[-87,68],[-82,69.6],[-82,66],[-86,63.5],[-92,62],[-94,59],[-92,57],[-87,55.5],[-82.3,52.5],[-79,51.5],[-77,55.5],[-78,59],[-77.5,62.4],[-73,61.8],[-69.5,59],[-65,60.3],[-61.5,56.5],[-56,52],[-59.5,47.6],[-61,45.5],[-66,44.5],[-70,41.7],[-74,40.3],[-76,35.5],[-81,31.5],[-80,25.5],[-82,27],[-84,30],[-89,30.2],[-94,29.5],[-97,26],[-97.5,22],[-95.5,18.8],[-91,19],[-90,21.2],[-87,21.5],[-88,16],[-83.5,15],[-83.5,10.5],[-79,9.2],[-77.3,8.2],[-80,7.4],[-85,10],[-87.5,13.2],[-92,14.5],[-96,15.8],[-105,19.8],[-106,23],[-109,25.5],[-113,31.3],[-114.8,30],[-114,28],[-110,23.2],[-112,25],[-115,28.5],[-117,32.5],[-120.5,34.5],[-124,40],[-124.2,46],[-124.8,49],[-130,54.5],[-136,58],[-141,60],[-146,61],[-150,59.8]],
  },
  { // Baffin Island
    outline: [[-80,63.5],[-73,62.3],[-64,65],[-62,66.8],[-68,70.5],[-78,72.6],[-89,73.4],[-84,70],[-78,68]],
  },
  { // Greenland
    ice: true,
    outline: [[-73,78],[-60,82],[-30,83.5],[-20,80.5],[-18,75],[-22,70],[-32,68],[-40,64.5],[-44,60],[-50,62],[-53,66.5],[-55,71],[-58,75.5],[-68,76.5]],
  },
  { // Iceland
    outline: [[-22.5,64],[-24,65.4],[-22,66.4],[-16,66.5],[-13.6,65.2],[-15,64.3],[-18.7,63.4]],
  },
  { // Cuba
    outline: [[-85,21.8],[-81,23.2],[-77,22],[-74.2,20.2],[-77.5,19.9],[-80,21.6]],
  },
  { // Hispaniola
    outline: [[-74.4,18.5],[-71.5,19.9],[-68.4,18.6],[-71.5,17.6]],
  },
  { // South America
    outline: [[-77,8],[-72,12],[-63,10.6],[-60,8],[-52,5],[-50,0],[-44,-2.5],[-35,-5.2],[-35,-9],[-39,-15],[-41,-22],[-48,-26],[-53,-34],[-58,-38],[-62,-39],[-65,-42],[-67,-46],[-69,-51],[-68,-55],[-72,-53.5],[-75,-48],[-74,-42],[-73,-36],[-71.5,-30],[-70,-18],[-76,-14],[-81,-6],[-80.5,-2],[-78.5,2],[-78.5,7]],
  },
  { // Africa
    outline: [[-17,21],[-16,24],[-13,28],[-9.5,32],[-6,35.8],[-2,35.2],[3,36.8],[10,37.2],[11,33.5],[15,32],[20,31],[20.5,32.8],[25,32],[32,31.2],[34,27.5],[37,22],[38.5,18],[43,12.5],[51,11.8],[51,10],[48,5],[41,-2],[40,-10],[40.5,-15],[35,-20],[35.5,-24],[32.5,-29],[27,-33.8],[20,-34.8],[18,-33],[15,-27],[12,-18],[13,-12],[12,-6],[9,-1],[9.5,3.5],[5,4.3],[1,6],[-4,5],[-8,4.5],[-12,7.5],[-15,11],[-17,14.7]],
  },
  { // Madagascar
    outline: [[43.3,-22],[44.4,-25.2],[47,-25],[50.4,-15.5],[49.3,-12],[44.2,-16.2]],
  },
  { // Eurasia, from Portugal round the Mediterranean, Arabia, India, China and Siberia
    outline: [[-9,43],[-9.3,39],[-8.8,37],[-6,36.2],[-2,36.7],[0.5,38.8],[3,41.8],[3,43.3],[6,43.1],[8.8,44.3],[10.5,43],[12,41.7],[15.6,40],[15.7,38],[16.6,38.5],[17,39.4],[18.5,40.2],[16,41.5],[13.5,43.6],[12.3,45],[13.7,45.7],[15,45],[19.4,42],[19.5,40.5],[21,38.5],[22.5,36.5],[23,38],[24,40.5],[26.5,40.7],[26.2,39.5],[27.5,37],[30,36.3],[36,36.6],[35.8,34.5],[35,32.5],[34.3,31.3],[34.9,29.5],[37,25],[39,21.5],[42.7,15.5],[43.4,12.7],[45,12.8],[52,15.8],[55,17.5],[57.8,19],[59.8,22.5],[56.4,26.2],[56,24.5],[54,24],[51.5,24.5],[51,26],[50,26.5],[48,29.5],[50.5,30],[54,26.8],[57,25.7],[61.5,25.2],[66.5,25.4],[68,23.7],[70,21],[72.8,19],[73.5,15.5],[76.4,9],[77.5,8],[80,10.3],[80.3,13.5],[82.3,17],[86.5,20],[88,22],[91,22.5],[92.3,20.7],[94.5,16],[97.6,16.5],[98.5,12],[98.3,8],[100.3,6],[103.5,1.4],[104,1.5],[102.5,6],[100,13.5],[103,11],[105,8.6],[109,11.5],[108.5,15],[106.5,18],[107.5,21.5],[110,20.3],[111,21.5],[114,22.3],[117,23.5],[120,26.5],[122,30],[121,32],[119.5,35],[120.5,37],[122.5,37.3],[118,38.5],[118,40],[121.5,41],[121.5,39],[125,39.6],[126.5,37.5],[126.3,34.5],[129.4,35.3],[129,38],[127.5,40],[130,42.5],[133,43],[135.5,43.8],[140,48.5],[140.5,52],[135,54.7],[137.5,56.5],[143,59.3],[151,59.2],[155,59.5],[156,57],[156.5,51],[160,53],[163,56],[163,60],[170,60],[180,65],[190,65.8],[190,67],[180,69],[170,70],[160,70],[150,71.5],[140,72.5],[130,71],[128,73],[113,74],[110,77],[104,77.7],[100,76],[90,75.5],[80,73.5],[72,72.5],[68,68.5],[60,69],[54,68.5],[44,68.5],[40,66],[34,66],[32,69.5],[28,71],[22,70.5],[16,69],[13,67],[10,63.5],[5,62],[5,59],[7,58],[10.5,59.2],[11.5,58],[12.5,56.3],[13,55.4],[16,56],[17,58],[19,60],[17.5,62.5],[21,64.5],[25,65.7],[22,63],[21.3,61],[22,60],[29,60.2],[24,59.4],[23.5,57.5],[21,56.8],[21.2,55.2],[19,54.4],[14,54],[10.8,54],[10,55.5],[10.5,57.7],[8.2,56.8],[8.5,55],[8.7,53.8],[7,53.5],[4.5,52.5],[3.5,51.4],[1.6,50.9],[-1.5,49.7],[-1.8,48.6],[-4.6,48.4],[-2.2,47],[-1.2,46],[-1.5,43.4],[-8,43.7]],
    holes: [
      // Black Sea
      [[28,41.3],[28.5,43.5],[30.5,46.5],[32,46],[33.5,44.5],[36.5,45.2],[38,47],[39.5,47],[38,44.8],[41.5,41.5],[36,41.6],[33,42],[29.5,41.2]],
      // Caspian Sea
      [[47,44.5],[49.5,46.5],[52.5,46.8],[53.5,45],[51,44],[52.5,41.5],[53,39],[54,37.3],[51,36.7],[49,37.5],[49.5,40.5],[48,42.5]],
    ],
  },
  { // Great Britain
    outline: [[-5.7,50.1],[-3,50.6],[1.3,51.1],[1.7,52.7],[0,53.5],[-1.5,55],[-2,56],[-1.8,57.6],[-3.5,58.6],[-5,58.6],[-6.2,57.5],[-5.6,56],[-4.8,54.9],[-3.2,54.5],[-3,53.4],[-4.6,53.2],[-4.2,52.3],[-5.2,51.7],[-3,51.5],[-5.2,50.9]],
  },
  { // Ireland
    outline: [[-6,52.1],[-6,53.8],[-5.5,54.5],[-7.3,55.3],[-8.5,54.4],[-10,53.5],[-10,51.7],[-8.2,51.7]],
  },
  { // Sri Lanka
    outline: [[79.9,6.4],[80.6,5.9],[81.9,7.5],[80.2,9.8]],
  },
  { // Taiwan
    outline: [[120.1,23],[121,21.9],[121.9,24.6],[121.5,25.3],[120.6,24.5]],
  },
  { // Honshu, Shikoku and Kyushu
    outline: [[130.2,31.3],[131.4,31.5],[132,33.8],[135,33.6],[136.8,34.3],[139.8,35],[140.9,36.5],[141,38.3],[142,39.5],[141.4,41.4],[140,40.5],[139.8,38.2],[138.5,37.4],[136.7,37],[135.5,35.6],[132.5,35.5],[130.8,34],[129.7,33.2]],
  },
  { // Hokkaido
    outline: [[140,41.5],[141.5,42.6],[143.3,42],[145.8,43.3],[145,44.2],[141.8,45.4],[141.2,43.2]],
  },
  { // Luzon
    outline: [[120,16],[120.6,18.5],[122.2,18.5],[122,16],[124,13.2],[121.5,13.8]],
  },
  { // Mindanao
    outline: [[122,7],[124,6],[126.4,6.3],[126.2,9.3],[125,9],[123.5,8.5]],
  },
  { // Sumatra
    outline: [[95.3,5.6],[97.5,5.2],[100.4,2.2],[104,-1],[106,-3.2],[105.8,-5.8],[104.5,-5.8],[102.3,-4],[100,-0.8],[98.6,1.7]],
  },
  { // Java
    outline: [[105.2,-6.8],[106,-5.9],[108.3,-6.2],[111,-6.4],[112.6,-6.9],[114.5,-7.7],[114.4,-8.7],[111,-8.2],[108,-7.8],[106.4,-7.4]],
  },
  { // Lesser Sunda Islands
    outline: [[115,-8.1],[118.8,-8.3],[123,-8.2],[125.2,-8.4],[125,-9.2],[123,-8.9],[119,-8.9],[115.2,-8.8]],
  },
  { // Borneo
    outline: [[109,1.5],[110,1.7],[111.2,2.6],[113,3.2],[115.5,5.2],[117,7],[119.2,5.4],[118,4.4],[117.7,1.2],[118.9,1],[117.5,0],[116.5,-2.5],[116,-4],[114.5,-3.5],[111.7,-3],[110.2,-2.9],[109.6,-1],[108.9,0.4]],
  },
  { // Sulawesi
    outline: [[119.4,-5.5],[120.4,-5.6],[120.6,-2.9],[121.3,-4.8],[122.8,-4.8],[121.4,-2],[123.3,-1],[121.2,-1.1],[120.4,0.7],[124.9,1.5],[124.5,0.5],[121.5,0.3],[120,-0.5],[119.5,-3.5]],
  },
  { // New Guinea
    outline: [[131,-1.3],[134,-0.8],[136,-2.2],[138,-1.6],[141,-2.6],[145.8,-4.8],[147.5,-6],[150.5,-10.5],[147,-10],[146,-8],[143.5,-9],[141,-9.1],[138.8,-8.2],[137.7,-5.3],[135.2,-4.4],[133,-4],[132,-2.8]],
  },
  { // Australia
    outline: [[113.5,-22],[114,-26],[115,-34],[118,-35],[123.5,-33.9],[129,-31.6],[131.5,-31.5],[135,-34.5],[137.8,-35.6],[138.5,-34.5],[140,-37.8],[143.5,-38.8],[146.5,-39],[150,-37.5],[151.2,-34],[153.6,-28.5],[153,-25],[150.8,-22.5],[146.2,-19],[145.3,-15],[143.5,-14],[142.5,-10.8],[141.5,-13],[141.5,-17],[139.5,-17.5],[136.8,-15.5],[135.8,-12],[132.6,-11.3],[130,-13],[129.5,-15],[126.5,-14],[123,-16.5],[121.5,-19],[117,-20.6]],
  },
  { // Tasmania
    outline: [[144.6,-40.7],[148.3,-40.9],[148,-43.2],[146,-43.6]],
  },
  { // New Zealand, North Island
    outline: [[172.7,-34.5],[174.5,-36],[178.5,-37.7],[176.8,-40],[175.3,-41.6],[174.6,-39.8],[173.8,-39.2]],
  },
  { // New Zealand, South Island
    outline: [[172.6,-40.5],[174.3,-41.7],[172.7,-43.7],[170.5,-46],[168.3,-46.6],[166.5,-45.8],[168.3,-44],[171,-42]],
  },
];

/** Mountain ranges: a chain of soft bumps along the points. Width and height in metres at r = 30. */
// prettier-ignore
const RELIEF: { chain: LonLat[]; width: number; height: number; snow?: boolean; ice?: boolean }[] = [
  { chain: [[-128,58],[-121,53],[-115,48],[-110,43],[-107,39],[-106,34]], width: 2.2, height: 0.42, snow: true },
  { chain: [[-108,29],[-104,24],[-100,20]], width: 1.6, height: 0.28 },
  { chain: [[-85,34],[-81,37],[-77,40.5],[-73,43]], width: 1.4, height: 0.18 },
  { chain: [[-76,6],[-78,0],[-77,-7],[-73,-13],[-69,-18],[-68,-24],[-70,-30],[-71,-37],[-72,-44],[-73,-50]], width: 1.1, height: 0.5, snow: true },
  { chain: [[-47,-16],[-43,-20]], width: 2, height: 0.16 },
  { chain: [[6,44.5],[8,46],[11,46.8],[14,47]], width: 1.3, height: 0.38, snow: true },
  { chain: [[-1.5,43],[2,42.6]], width: 1, height: 0.24 },
  { chain: [[6,59.5],[9,62],[13,65],[17,68],[21,69.5]], width: 1.3, height: 0.28 },
  { chain: [[18,49.5],[22,48.5],[25,46],[23,45.3]], width: 1.1, height: 0.2 },
  { chain: [[40,43.5],[44,42.7],[48,41.5]], width: 1.1, height: 0.34, snow: true },
  { chain: [[59,51],[59.5,56],[60,61],[62,65],[64,67.5]], width: 1, height: 0.2 },
  { chain: [[-8,31],[-4,32.5],[0,34],[4,35.5],[8,35.5]], width: 1.2, height: 0.26 },
  { chain: [[37,8],[39,11],[39.5,13.5]], width: 1.6, height: 0.3 },
  { chain: [[36.5,-1],[35,-6],[34,-10]], width: 1.2, height: 0.28 },
  { chain: [[28,-31],[30,-28.5]], width: 1.2, height: 0.24 },
  { chain: [[45,35],[49,32],[53,29],[57,27]], width: 1.2, height: 0.26 },
  { chain: [[80,34],[86,33.5],[92,33]], width: 3, height: 0.36 },
  { chain: [[72,36],[77,34],[81,30.5],[85,28.3],[89,27.8],[93,28.5],[96,28.5]], width: 1.4, height: 0.7, snow: true },
  { chain: [[70,39],[75,40.5],[80,42],[85,43],[89,43]], width: 1.2, height: 0.38, snow: true },
  { chain: [[86,50],[90,49],[96,48]], width: 1.2, height: 0.26 },
  { chain: [[136.5,35.5],[138,36.3],[140,39]], width: 0.7, height: 0.24 },
  { chain: [[145,-16],[147,-21],[150,-27],[151,-32],[148.5,-36],[146,-37.5]], width: 1.1, height: 0.2 },
  { chain: [[168.5,-45],[171,-43]], width: 0.7, height: 0.26, snow: true },
  { chain: [[137,-4],[141,-5],[145,-6]], width: 0.8, height: 0.28 },
  { chain: [[115,4],[116.5,5.5]], width: 0.7, height: 0.2 },
  { chain: [[96,4],[99,1],[102,-2.5],[104,-4.5]], width: 0.6, height: 0.18 },
  { chain: [[47,-14],[47,-19],[46.5,-23]], width: 0.7, height: 0.16 },
  { chain: [[-42,64],[-40,70],[-38,76],[-40,80]], width: 4, height: 0.3, ice: true },
];

/** Pins: a photo of a clue at a place. `lean` fans out pins standing close together (metres). */
// prettier-ignore
const PINS: { at: LonLat; photo: Photo; lean?: number; tall?: number; pops?: boolean }[] = [
  // Indonesia: three islands, three roofs.
  { at: [100.4, -0.9], photo: 'minang', lean: -0.75, tall: 1.25 },
  { at: [110.4, -7.6], photo: 'joglo', tall: 0.9 },
  { at: [119.9, -3], photo: 'toraja', lean: 0.75, tall: 1.2 },
  { at: [-100, 38], photo: 'road', pops: true },
  { at: [139.5, 36], photo: 'pole' },
  { at: [2.3, 46.8], photo: 'bollard' },
  { at: [-50, -12], photo: 'soil' },
  { at: [37.5, 0.5], photo: 'savanna', pops: true },
  { at: [38, 56], photo: 'birch' },
  { at: [133, -24], photo: 'outback', pops: true },
  { at: [-1.5, 7.5], photo: 'car' },
  { at: [9, 61.5], photo: 'fjord', pops: true },
];

/** The landmark pin, planted in the Kazakh steppe; the compass rose, in the South Atlantic. */
const LANDMARK: LonLat = [70, 47];
const COMPASS: LonLat = [-26, -37];

/** Relief stays very light: the table's sizes are scaled down here. */
const RELIEF_WIDTH = 1;
const RELIEF_HEIGHT = 0.9;

const LAND_DEPTH = 0.2;
/** Top of the continents. */
const LAND_TOP = 0.02 + LAND_DEPTH;

export function metaMap(ctx: DecorContext): Group {
  const { rand, density } = ctx;
  const half = ctx.halfAngle;
  const between = (min: number, max: number) => min + rand() * (max - min);

  const lands = projectLands(half);
  const group = new Group();
  const kit = new Kit();
  const photos = new Quads(photoAtlas());
  const flat = new Quads(photoAtlas());

  // ---- The ocean, its graticule and the continents --------------------------------------------

  group.add(
    arc(SLICE_INNER, SLICE_OUTER, -half, half, C.ocean, 0.02, washiTexture()),
    graticule(half),
    continents(lands),
  );

  // ---- Relief ---------------------------------------------------------------------------------

  for (const { chain, width, height, snow, ice } of RELIEF) {
    const points = chain.map((p) => project(p, half));
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1]!;
      const [bx, bz] = points[Math.min(i, points.length - 1)]!;
      const length = Math.sqrt((bx - ax) ** 2 + (bz - az) ** 2);
      const r0 = Math.sqrt(ax * ax + az * az);
      const step = Math.max(0.4, width * RELIEF_WIDTH * (r0 / 30) * 0.5);
      const n = Math.max(1, Math.round(length / step));
      for (let k = 0; k < n; k++) {
        if (rand() > density + 0.4) continue;
        const t = (k + rand() * 0.6) / n;
        const x = ax + (bx - ax) * t + between(-0.15, 0.15) * step;
        const z = az + (bz - az) * t + between(-0.15, 0.15) * step;
        const s = Math.sqrt(x * x + z * z) / 30;
        let w = width * RELIEF_WIDTH * s * between(0.85, 1.15);
        let h = height * RELIEF_HEIGHT * s * between(0.75, 1.1);
        // Near a coast, the peak shrinks to keep its foot on the land (or is left out).
        const fit = (coastDistance(lands, x, z) * 2 * 0.9) / w;
        if (fit < 0.35) continue;
        if (fit < 1) {
          w *= fit;
          h *= fit;
        }
        kit.at(x, LAND_TOP - 0.03, z, rand() * Math.PI);
        if (ice) {
          // The ice cap: a low dome.
          kit.part('ball', 0, 0, 0, w, h * 2, w, C.ice);
          continue;
        }
        // A low peak, capped with snow on the highest ranges.
        kit.part('cone', 0, 0, 0, w, h, w, C.relief);
        if (snow && height >= 0.38) {
          kit.part('cone', 0, h * 0.6, 0, w * 0.42, h * 0.41, w * 0.42, C.ice);
        }
      }
    }
  }

  // ---- Photo pins -----------------------------------------------------------------------------

  const frameMatrix = new Matrix4();
  const position = new Vector3();
  const quaternion = new Quaternion();
  const ONE = new Vector3(1, 1, 1);
  /** Pins that come and go, as guesses being placed and taken back. */
  const popping: Rig[] = [];
  for (const { at, photo, lean = 0, tall = 1, pops } of PINS) {
    const [x, z] = project(at, half);
    const r = Math.sqrt(x * x + z * z);
    const angle = Math.atan2(x, -z);
    const s = Math.max(1, r / 26);
    const radius = 0.6 * s;
    const top = (1.05 + radius) * tall * s;
    // The head, nudged sideways (`lean`) along the view's horizontal.
    const hx = x + Math.cos(angle) * lean * s;
    const hz = z + Math.sin(angle) * lean * s;
    const ground: [number, number, number] = [x, LAND_TOP, z];
    kit.at(x, LAND_TOP, z);
    const rig = kit.rig();
    kit.into(rig, () => {
      kit.at(0, 0, 0);
      limb(kit, ground, [hx, top - radius * 0.6, hz], 0.06 * s, C.ink);
      kit.at(x, LAND_TOP, z);
      kit.part('ball', 0, 0, 0, 0.2 * s, 0.1 * s, 0.2 * s, C.trail);
    });
    if (pops) popping.push(rig.attach(photos, photos.size));
    // The photo faces the viewer, tilted back towards the camera above.
    const tilt = -Math.atan2(EYE - top, r) * 0.8;
    position.set(hx, top, hz);
    quaternion.setFromAxisAngle(UP, facing(angle));
    frameMatrix.compose(position, quaternion, ONE);
    photos.add(frameMatrix, PHOTOS[photo], 0, 0, 0, radius * 2, radius * 2, { x: tilt });
  }

  // ---- The landmark: a big map pin ------------------------------------------------------------

  {
    const [x, z] = project(LANDMARK, half);
    const angle = Math.atan2(x, -z);
    const head = 2.2;
    const height = 7.4;
    const pin = new Mesh(pinGeometry(head, height), accentMaterial(ctx, 0.3));
    pin.position.set(x, LAND_TOP - 0.05, z);
    pin.rotation.y = facing(angle);
    group.add(pin);
    // The white dot on its face, and a soft shadow on the map.
    kit.at(x, LAND_TOP, z, facing(angle));
    kit.part('cylinder', 0, height, head * 0.9, head * 0.85, 0.2, head * 0.85, C.white, {
      x: Math.PI / 2,
    });
    kit.part('cylinder', 0.7, -0.02, 0.5, 3, 0.04, 1.5, C.shore);
  }

  // ---- A compass rose lying on the ocean ------------------------------------------------------

  {
    const [x, z] = project(COMPASS, half);
    position.set(x, 0.06, z);
    // North is straight away from the viewer: meridians are the slice's radii.
    quaternion.setFromAxisAngle(UP, facing(Math.atan2(x, -z)));
    frameMatrix.compose(position, quaternion, ONE);
    flat.add(frameMatrix, COMPASS_CELL, 0, 0, 0, 4.4, 4.4, { x: -Math.PI / 2 });
  }
  const needle = compassNeedle(kit, project(COMPASS, half));

  group.add(...kit.build());
  for (const [quads, unlit] of [
    [photos, true],
    [flat, false],
  ] as const) {
    const mesh = quads.build(unlit);
    if (!mesh) continue;
    const material = mesh.material as MeshLambertMaterial;
    material.alphaTest = 0.5;
    group.add(mesh);
  }

  const timings = popping.map(() => ({
    shown: between(5, 9),
    hidden: between(1.5, 3.5),
    phase: between(0, 9),
  }));
  animate(group, (time) => {
    // The needle looks for the north: now and then it is knocked off, swings and settles.
    const period = 9;
    const k = Math.floor(time / period);
    const tau = time - k * period;
    const noise = Math.sin(k * 78.233) * 43758.5453;
    const amplitude = (0.8 + 0.8 * (noise - Math.floor(noise))) * (k % 2 ? 1 : -1);
    needle.rotation.y =
      amplitude * Math.exp(-0.55 * tau) * Math.sin(2.4 * tau) + 0.025 * Math.sin(time * 9.1);
    needle.update();
    // Popping pins drop in (slight bounce), stay a while, then shrink back into the map.
    popping.forEach((pin, i) => {
      const { shown, hidden, phase } = timings[i]!;
      const scale = popCycle(time, shown, hidden, phase);
      pin.scale.setScalar(Math.max(scale, 1e-3));
      pin.position.y = (1 - Math.min(scale, 1)) * 1.5;
      pin.update();
    });
  });
  return group;
}

/** A compass needle on a post above the rose: red half north (away from the viewer). */
function compassNeedle(kit: Kit, [x, z]: Point): Rig {
  const angle = Math.atan2(x, -z);
  kit.at(x, 0.06, z, facing(angle));
  kit
    .part('cylinder', 0, 0, 0, 0.16, 0.34, 0.16, C.ink)
    .part('cylinder', 0, 0, 0, 0.7, 0.04, 0.7, C.white);
  const needle = kit.rig();
  kit.into(needle, () =>
    kit
      .part('cone', 0, 0.38, 0, 0.42, 1.6, 0.1, C.needle, { x: -Math.PI / 2 })
      .part('cone', 0, 0.38, 0, 0.42, 1.6, 0.1, C.paper, { x: Math.PI / 2 })
      .part('ball', 0, 0.38, 0, 0.18, 0.16, 0.18, C.ink),
  );
  return needle;
}

const UP = new Vector3(0, 1, 0);

/**
 * A map-pin teardrop: a sphere of radius `head` centred at `height`, and a cone tangent to it
 * down to the tip on the ground. Owned by the slice.
 */
function pinGeometry(head: number, height: number): LatheGeometry {
  const alpha = Math.asin(head / height);
  const profile = [new Vector2(0, 0)];
  for (let i = 0; i <= 8; i++) {
    const phi = -alpha + ((Math.PI / 2 + alpha) * i) / 8;
    profile.push(new Vector2(Math.cos(phi) * head + 1e-4, height + Math.sin(phi) * head));
  }
  return new LatheGeometry(profile, 14);
}

// ---------------------------------------------------------------------------------------------
// Ground

/** Closed smoothed outline through coarse coastline points, projected on the slice. */
function outline(points: LonLat[], half: number): Vector2[] {
  const curve = new CatmullRomCurve3(
    points.map(([lon, lat]) => new Vector3(lon, lat, 0)),
    true,
    'centripetal',
  );
  return curve.getPoints(points.length * 2).map((p) => {
    const [x, z] = project([p.x, p.y], half);
    // Shape space is (x, -z): after the rotation below it maps back to world (x, z).
    return new Vector2(x, -z);
  });
}

/** A land mass projected on the slice: outline and holes in shape space, plus a bounding box. */
interface ProjectedLand {
  outline: Vector2[];
  holes: Vector2[][];
  ice: boolean;
  box: [minX: number, minY: number, maxX: number, maxY: number];
}

function projectLands(half: number): ProjectedLand[] {
  return LANDS.map((land) => {
    const points = outline(land.outline, half);
    const box: ProjectedLand['box'] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { x, y } of points) {
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x);
      box[3] = Math.max(box[3], y);
    }
    const holes = (land.holes ?? []).map((hole) => outline(hole, half));
    return { outline: points, holes, ice: !!land.ice, box };
  });
}

/** Distance from (x, z) to the nearest coast when it is on land, 0 at sea. */
function coastDistance(lands: ProjectedLand[], x: number, z: number): number {
  const y = -z;
  for (const { outline, holes, box } of lands) {
    if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) continue;
    if (!inside(outline, x, y) || holes.some((hole) => inside(hole, x, y))) continue;
    let best = edgeDistance2(outline, x, y);
    for (const hole of holes) best = Math.min(best, edgeDistance2(hole, x, y));
    return Math.sqrt(best);
  }
  return 0;
}

function inside(polygon: Vector2[], x: number, y: number): boolean {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) result = !result;
  }
  return result;
}

/** Squared distance to the polygon's edges (no sqrt in the loop). */
function edgeDistance2(polygon: Vector2[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[j]!;
    const dx = polygon[i]!.x - a.x;
    const dy = polygon[i]!.y - a.y;
    const t = Math.max(
      0,
      Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)),
    );
    const ex = x - a.x - t * dx;
    const ey = y - a.y - t * dy;
    best = Math.min(best, ex * ex + ey * ey);
  }
  return best;
}

/** Every land mass in one extruded geometry: beige paper top, darker shore. */
function continents(lands: ProjectedLand[]): Group {
  const group = new Group();
  for (const ice of [false, true]) {
    const shapes = lands
      .filter((land) => land.ice === ice)
      .map((land) => {
        const shape = new Shape(land.outline);
        for (const hole of land.holes) shape.holes.push(new Path(hole));
        return shape;
      });
    const geometry = new ExtrudeGeometry(shapes, {
      depth: LAND_DEPTH,
      bevelEnabled: false,
      curveSegments: 1,
    });
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, 0.02, 0);
    const mesh = new Mesh(geometry, [
      new MeshLambertMaterial({ color: ice ? C.ice : C.land, map: washiTexture(1 / 16) }),
      new MeshLambertMaterial({ color: C.shore }),
    ]);
    group.add(mesh);
  }
  return group;
}

/** Faint parallels and meridians on the ocean, one mesh. */
function graticule(half: number): Mesh {
  const positions: number[] = [];
  const y = 0.03;
  const line = (points: Point[], width: (r: number) => number) => {
    for (let i = 0; i < points.length - 1; i++) {
      const [ax, az] = points[i]!;
      const [bx, bz] = points[i + 1]!;
      const length = Math.sqrt((bx - ax) ** 2 + (bz - az) ** 2) || 1;
      const w = width(Math.sqrt(ax * ax + az * az)) / 2;
      const nx = ((az - bz) / length) * w;
      const nz = ((bx - ax) / length) * w;
      // prettier-ignore
      positions.push(
        ax - nx, y, az - nz,  bx - nx, y, bz - nz,  bx + nx, y, bz + nz,
        ax - nx, y, az - nz,  bx + nx, y, bz + nz,  ax + nx, y, az + nz,
      );
    }
  };
  for (const lat of [-30, 0, 30, 60]) {
    const points: Point[] = [];
    for (let lon = LON_CENTER - 180; lon <= LON_CENTER + 180; lon += 6) {
      points.push(project([lon, lat], half));
    }
    line(points, (r) => (lat === 0 ? 0.1 : 0.06) + r * 0.0025);
  }
  for (let lon = LON_CENTER - 150; lon < LON_CENTER + 180; lon += 30) {
    const points: Point[] = [];
    for (let lat = LAT_SOUTH - 20; lat <= LAT_NORTH; lat += 4)
      points.push(project([lon, lat], half));
    line(points, (r) => 0.06 + r * 0.0025);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return new Mesh(geometry, new MeshLambertMaterial({ color: C.grid }));
}

// ---------------------------------------------------------------------------------------------
// Photo atlas: round photos of clues (white rim, like the site's pins) and the compass rose.

type Photo =
  | 'minang'
  | 'joglo'
  | 'toraja'
  | 'road'
  | 'pole'
  | 'bollard'
  | 'soil'
  | 'savanna'
  | 'birch'
  | 'outback'
  | 'car'
  | 'fjord';

const ATLAS_W = 1024;
const ATLAS_H = 512;
const PHOTO = 128;
const cell = (x: number, y: number, w: number, h: number): AtlasCell => ({
  u0: x / ATLAS_W,
  u1: (x + w) / ATLAS_W,
  v0: 1 - (y + h) / ATLAS_H,
  v1: 1 - y / ATLAS_H,
});

const PHOTO_ORDER: Photo[] = [
  'minang',
  'joglo',
  'toraja',
  'road',
  'pole',
  'bollard',
  'soil',
  'savanna',
  'birch',
  'outback',
  'car',
  'fjord',
];
const PHOTOS = Object.fromEntries(
  PHOTO_ORDER.map((photo, i) => [
    photo,
    cell((i % 4) * PHOTO, Math.floor(i / 4) * PHOTO, PHOTO, PHOTO),
  ]),
) as Record<Photo, AtlasCell>;
const COMPASS_CELL = cell(512, 0, 512, 512);

type Ctx2D = CanvasRenderingContext2D;

/** Each photo is drawn in a 128 × 128 square centred on (0, 0), clipped to a circle. */
const DRAW: Record<Photo, (g: Ctx2D) => void> = {
  minang(g) {
    sky(g, '#9fd0f0', '#e4f3fb');
    ground(g, 26, '#8cc47a');
    // Rumah gadang: a wooden body under a dark roof whose ridge sweeps up into horns.
    g.fillStyle = '#9a5a36';
    g.fillRect(-36, -2, 72, 26);
    g.fillStyle = '#e0b44a';
    for (let x = -32; x < 34; x += 12) g.fillRect(x, 4, 7, 10);
    g.fillStyle = '#3a3a40';
    g.beginPath();
    g.moveTo(-50, -38);
    g.quadraticCurveTo(-40, -6, -24, -6);
    g.quadraticCurveTo(-18, -26, -12, -40);
    g.quadraticCurveTo(-4, -8, 0, -8);
    g.quadraticCurveTo(4, -8, 12, -40);
    g.quadraticCurveTo(18, -26, 24, -6);
    g.quadraticCurveTo(40, -6, 50, -38);
    g.lineTo(44, 0);
    g.lineTo(-44, 0);
    g.closePath();
    g.fill();
  },
  joglo(g) {
    sky(g, '#a9d6f2', '#eef7fc');
    ground(g, 26, '#d8c49a');
    // Joglo: white walls under a two-tier terracotta roof, the upper tier steep.
    g.fillStyle = '#f4efe6';
    g.fillRect(-34, 0, 68, 26);
    g.fillStyle = '#7a4a2c';
    g.fillRect(-8, 8, 16, 18);
    g.fillStyle = '#c4643c';
    trapezoid(g, -52, 4, 52, 4, 30, -12, -30, -12);
    g.fillStyle = '#b0532f';
    trapezoid(g, -24, -12, 24, -12, 8, -40, -8, -40);
  },
  toraja(g) {
    sky(g, '#9ccdee', '#e2f1fa');
    ground(g, 30, '#7fb56a');
    // Tongkonan: a carved house on stilts under a huge saddle roof with upswept ends.
    g.fillStyle = '#5a3420';
    for (const x of [-22, -8, 8, 22]) g.fillRect(x - 2, 10, 4, 22);
    g.fillStyle = '#b8402e';
    g.fillRect(-26, -6, 52, 18);
    g.fillStyle = '#f0d06a';
    for (let x = -22; x < 24; x += 8) g.fillRect(x, -2, 4, 10);
    g.fillStyle = '#2e2a28';
    g.beginPath();
    g.moveTo(-56, -46);
    g.quadraticCurveTo(-30, -6, 0, -14);
    g.quadraticCurveTo(30, -6, 56, -46);
    g.quadraticCurveTo(36, -20, 30, -4);
    g.lineTo(-30, -4);
    g.quadraticCurveTo(-36, -20, -56, -46);
    g.fill();
  },
  road(g) {
    sky(g, '#9fd0f2', '#e8f4fb');
    ground(g, -4, '#d8c48a');
    // A straight road to the horizon, double yellow centre line.
    g.fillStyle = '#7d8088';
    trapezoid(g, -70, 64, 70, 64, 3, -4, -3, -4);
    g.fillStyle = '#f2c230';
    trapezoid(g, -5, 64, -1, 64, -0.3, -4, -0.6, -4);
    trapezoid(g, 1, 64, 5, 64, 0.6, -4, 0.3, -4);
    g.fillStyle = '#f4f4f0';
    trapezoid(g, -62, 64, -58, 64, -2.6, -4, -2.8, -4);
    trapezoid(g, 58, 64, 62, 64, 2.8, -4, 2.6, -4);
  },
  pole(g) {
    sky(g, '#b5dbf3', '#eef7fc');
    ground(g, 34, '#9a9a96');
    // Japanese utility pole: concrete, crossbars, transformer and a mess of wires.
    g.fillStyle = '#e8e2d6';
    g.fillRect(-60, 6, 34, 28);
    g.fillStyle = '#8a8a90';
    g.fillRect(-60, 0, 34, 8);
    g.fillStyle = '#b8b4aa';
    trapezoid(g, 2, 64, 12, 64, 10, -64, 4, -64);
    g.fillStyle = '#4a4a50';
    g.fillRect(-14, -40, 40, 3);
    g.fillRect(-10, -26, 32, 3);
    g.fillStyle = '#9aa0a6';
    g.fillRect(12, -12, 14, 18);
    g.strokeStyle = '#2a2a30';
    g.lineWidth = 1.5;
    for (const [y0, y1] of [
      [-40, -30],
      [-38, -20],
      [-26, -12],
      [-24, 0],
      [-36, -46],
    ] as const) {
      g.beginPath();
      g.moveTo(-64, y0 + 8);
      g.quadraticCurveTo(-20, y0 + 16, 8, y0);
      g.quadraticCurveTo(36, y1 + 10, 64, y1);
      g.stroke();
    }
  },
  bollard(g) {
    sky(g, '#a8d4f0', '#eaf5fb');
    ground(g, 14, '#8fc47e');
    g.fillStyle = '#80838a';
    trapezoid(g, -70, 64, 30, 64, 4, 14, -70, 14);
    // French bollard: white post, red band, black reflector.
    g.fillStyle = '#f6f6f2';
    g.fillRect(14, -26, 20, 64);
    g.beginPath();
    g.ellipse(24, -26, 10, 5, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#d23a36';
    g.fillRect(14, -22, 20, 9);
    g.fillStyle = '#e8a040';
    g.fillRect(20, -8, 8, 6);
  },
  soil(g) {
    sky(g, '#a6d4f2', '#eef7fc');
    ground(g, 0, '#7fb86a');
    // Brazil's red soil: a dirt road through green fields.
    g.fillStyle = '#c0583a';
    trapezoid(g, -64, 64, 50, 64, 6, 0, -4, 0);
    g.fillStyle = '#a84a30';
    trapezoid(g, -30, 64, -10, 64, 1, 0, -1, 0);
    g.fillStyle = '#5fa04e';
    g.beginPath();
    g.ellipse(-40, -2, 20, 8, 0, 0, Math.PI * 2);
    g.ellipse(44, -3, 24, 9, 0, 0, Math.PI * 2);
    g.fill();
  },
  savanna(g) {
    sky(g, '#9fcfee', '#f3efe0');
    ground(g, 14, '#d9b968');
    // An acacia: thin trunk, flat crown.
    g.fillStyle = '#5a4030';
    g.fillRect(-4, -14, 6, 30);
    g.save();
    g.translate(-1, -12);
    g.rotate(-0.5);
    g.fillRect(-2, -14, 4, 14);
    g.restore();
    g.fillStyle = '#5f8a3e';
    g.beginPath();
    g.ellipse(-2, -24, 40, 9, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#c9a85a';
    for (let x = -60; x < 64; x += 9) g.fillRect(x, 14 + ((x * 7) % 5), 2, 6);
  },
  birch(g) {
    sky(g, '#b8dcf2', '#eff6fa');
    ground(g, 30, '#7aa860');
    g.fillStyle = '#5f9150';
    g.beginPath();
    g.ellipse(0, -6, 70, 34, 0, 0, Math.PI * 2);
    g.fill();
    // White birch trunks with black marks.
    for (const [x, w] of [
      [-40, 7],
      [-18, 9],
      [6, 7],
      [30, 9],
      [50, 6],
    ] as const) {
      g.fillStyle = '#f4f2ec';
      g.fillRect(x, -40, w, 104);
      g.fillStyle = '#2a2a2a';
      for (let y = -36; y < 60; y += 14) g.fillRect(x + (y % 3), y, w * 0.6, 2.5);
    }
  },
  outback(g) {
    sky(g, '#a9d8f4', '#f2f6f6');
    ground(g, 16, '#c8643a');
    // Red dirt, spinifex tufts and a eucalyptus.
    g.fillStyle = '#e2dccf';
    g.fillRect(14, -26, 5, 44);
    g.fillStyle = '#8aa07a';
    g.beginPath();
    g.ellipse(10, -32, 22, 12, 0, 0, Math.PI * 2);
    g.ellipse(26, -24, 14, 9, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#b0a052';
    for (const [x, y] of [
      [-40, 24],
      [-18, 36],
      [-50, 46],
      [40, 30],
      [8, 48],
    ] as const) {
      g.beginPath();
      g.ellipse(x, y, 8, 4, 0, 0, Math.PI * 2);
      g.fill();
    }
  },
  car(g) {
    sky(g, '#a8d4f0', '#eef6f8');
    ground(g, 0, '#6fa85a');
    g.fillStyle = '#b8724a';
    trapezoid(g, -44, 64, 44, 64, 4, 0, -4, 0);
    // The bonnet of the coverage car at the bottom of the frame, its antenna on the side.
    g.fillStyle = '#26282e';
    g.beginPath();
    g.moveTo(-70, 64);
    g.lineTo(-70, 36);
    g.quadraticCurveTo(0, 22, 70, 36);
    g.lineTo(70, 64);
    g.fill();
    g.strokeStyle = '#26282e';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(44, 30);
    g.lineTo(54, -10);
    g.stroke();
  },
  fjord(g) {
    sky(g, '#a8d2ee', '#eef6fb');
    // Snowy mountains over the water of a fjord.
    g.fillStyle = '#7f95a8';
    g.beginPath();
    g.moveTo(-64, 20);
    g.lineTo(-30, -30);
    g.lineTo(-6, 4);
    g.lineTo(24, -38);
    g.lineTo(64, 14);
    g.lineTo(64, 20);
    g.fill();
    g.fillStyle = '#fbfbf8';
    trapezoid(g, -38, -18, -22, -18, -26, -30, -34, -30);
    trapezoid(g, 14, -24, 34, -24, 28, -38, 20, -38);
    g.fillStyle = '#5f9150';
    g.fillRect(-64, 16, 128, 10);
    g.fillStyle = '#7ab3d6';
    g.fillRect(-64, 26, 128, 40);
    g.fillStyle = '#c84a3a';
    g.fillRect(-46, 8, 12, 9);
    g.fillStyle = '#7a2a24';
    trapezoid(g, -48, 8, -32, 8, -36, 3, -44, 3);
  },
};

function sky(g: Ctx2D, top: string, bottom: string): void {
  const gradient = g.createLinearGradient(0, -64, 0, 30);
  gradient.addColorStop(0, top);
  gradient.addColorStop(1, bottom);
  g.fillStyle = gradient;
  g.fillRect(-64, -64, 128, 128);
}

function ground(g: Ctx2D, y: number, color: string): void {
  g.fillStyle = color;
  g.fillRect(-64, y, 128, 64 - y);
}

function trapezoid(g: Ctx2D, ...xy: number[]): void {
  g.beginPath();
  g.moveTo(xy[0]!, xy[1]!);
  for (let i = 2; i < xy.length; i += 2) g.lineTo(xy[i]!, xy[i + 1]!);
  g.closePath();
  g.fill();
}

let atlas: CanvasTexture | null = null;

function photoAtlas(): CanvasTexture {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const g = canvas.getContext('2d')!;

  PHOTO_ORDER.forEach((photo, i) => {
    const cx = (i % 4) * PHOTO + PHOTO / 2;
    const cy = Math.floor(i / 4) * PHOTO + PHOTO / 2;
    g.save();
    g.translate(cx, cy);
    // White rim, like the site's pins.
    g.fillStyle = C.white;
    g.beginPath();
    g.arc(0, 0, 62, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(0, 0, 54, 0, Math.PI * 2);
    g.clip();
    DRAW[photo](g);
    g.restore();
  });

  drawCompass(g, 768, 256, 240);

  atlas = new CanvasTexture(canvas);
  atlas.colorSpace = SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}

/** A pastel compass rose: rings, a pink eight-point star and an N. */
function drawCompass(g: Ctx2D, cx: number, cy: number, radius: number): void {
  g.save();
  g.translate(cx, cy);
  g.strokeStyle = C.ink;
  g.globalAlpha = 0.55;
  g.lineWidth = 5;
  g.beginPath();
  g.arc(0, 0, radius * 0.78, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(0, 0, radius * 0.7, 0, Math.PI * 2);
  g.stroke();
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const inner = radius * (i % 4 === 0 ? 0.62 : 0.66);
    g.beginPath();
    g.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
    g.lineTo(Math.cos(a) * radius * 0.7, Math.sin(a) * radius * 0.7);
    g.stroke();
  }
  g.globalAlpha = 1;
  const star = (length: number, width: number, offset: number, light: string, dark: string) => {
    for (let i = 0; i < 4; i++) {
      const a = offset + (i * Math.PI) / 2;
      const tip = [Math.cos(a) * length, Math.sin(a) * length];
      const left = [Math.cos(a - Math.PI / 2) * width, Math.sin(a - Math.PI / 2) * width];
      const right = [Math.cos(a + Math.PI / 2) * width, Math.sin(a + Math.PI / 2) * width];
      g.fillStyle = light;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(tip[0]!, tip[1]!);
      g.lineTo(left[0]!, left[1]!);
      g.fill();
      g.fillStyle = dark;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(tip[0]!, tip[1]!);
      g.lineTo(right[0]!, right[1]!);
      g.fill();
    }
  };
  star(radius * 0.6, radius * 0.1, Math.PI / 4, C.paper, '#d9cdb8');
  star(radius * 0.84, radius * 0.15, -Math.PI / 2, C.compass, '#c97f98');
  g.fillStyle = C.trail;
  g.beginPath();
  g.arc(0, 0, radius * 0.07, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = C.ink;
  g.font = `800 ${Math.round(radius * 0.2)}px "Fredoka", "Nunito", "Arial Rounded MT Bold", system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('N', 0, -radius * 0.93);
  g.restore();
}
