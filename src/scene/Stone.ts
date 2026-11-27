import {
  CanvasTexture,
  CircleGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshLambertMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
} from 'three';
import { SLICE_OUTER } from './decors/index.ts';

/** Ancient beige stone: the disc's body, its rim and the seams between the slices. */
const STONE = '#d8c49e';
/** Width of the rim around the slices, and how far it stands above the ground. */
const RIM_WIDTH = 5;
const RIM_HEIGHT = 1.6;
/** Visible thickness of the slab under the rim, fading into the fog. */
const SLAB_DEPTH = 9;
const BEVEL = 0.5;

/**
 * The stone disc the slices sit on: a flat beige slab (it shows through the seams between the
 * slices) closed by a raised, bevelled rim, so the world reads as one ancient stone disc.
 * Two draw calls, always visible; it turns with the slices so its grain follows the disc.
 */
export function createStoneDisc(): { group: Group; dispose(): void } {
  const group = new Group();
  const outer = SLICE_OUTER + RIM_WIDTH;
  const texture = stoneTexture();

  const floorMap = texture.clone();
  floorMap.repeat.set(10, 10);
  const floor = new Mesh(
    new CircleGeometry(outer, 96).rotateX(-Math.PI / 2),
    new MeshLambertMaterial({ color: STONE, map: floorMap }),
  );

  // Rim profile (radius, height), from the inner foot up over the bevelled top and down the
  // outer face of the slab. Lathe UVs run around the disc (u) and along the profile (v).
  const profile = [
    [SLICE_OUTER, 0],
    [SLICE_OUTER, RIM_HEIGHT - BEVEL],
    [SLICE_OUTER + BEVEL, RIM_HEIGHT],
    [outer - BEVEL, RIM_HEIGHT],
    [outer, RIM_HEIGHT - BEVEL],
    [outer, -SLAB_DEPTH],
  ].map(([r, y]) => new Vector2(r, y));
  const rimMap = texture.clone();
  rimMap.repeat.set(90, 1);
  // The rim ignores the fog: at ~100 m it would melt into the haze, and it is the disc's outline.
  const rim = new Mesh(
    new LatheGeometry(profile, 160),
    new MeshLambertMaterial({ color: STONE, map: rimMap, fog: false }),
  );

  group.add(floor, rim);
  return {
    group,
    dispose() {
      for (const mesh of [floor, rim]) {
        mesh.geometry.dispose();
        mesh.material.map?.dispose();
        mesh.material.dispose();
      }
      texture.dispose();
    },
  };
}

/** Grey-scale grain multiplied over the stone colour: soft blotches, speckles, a few cracks. */
function stoneTexture(): CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ececec';
  g.fillRect(0, 0, size, size);
  // Deterministic pseudo-random so the grain is the same on every load.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  // Draw each mark on the 3×3 neighbourhood so the tile wraps without seams.
  const tiled = (draw: (x: number, y: number) => void) => {
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) draw(dx, dy);
  };
  for (let i = 0; i < 40; i++) {
    const [x, y, r] = [rand() * size, rand() * size, 10 + rand() * 40];
    const shade = 200 + rand() * 55;
    g.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.35)`;
    tiled((dx, dy) => {
      g.beginPath();
      g.arc(x + dx, y + dy, r, 0, Math.PI * 2);
      g.fill();
    });
  }
  for (let i = 0; i < 900; i++) {
    const shade = rand() < 0.5 ? 170 + rand() * 40 : 245;
    g.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.6)`;
    g.fillRect(rand() * size, rand() * size, 1 + rand() * 2, 1 + rand() * 2);
  }
  g.strokeStyle = 'rgba(150, 150, 150, 0.5)';
  g.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    let [x, y] = [rand() * size, rand() * size];
    const points: [number, number][] = [[x, y]];
    for (let s = 0; s < 6; s++)
      points.push([(x += (rand() - 0.5) * 40), (y += (rand() - 0.5) * 40)]);
    tiled((dx, dy) => {
      g.beginPath();
      for (const [px, py] of points) g.lineTo(px + dx, py + dy);
      g.stroke();
    });
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}
