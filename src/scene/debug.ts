import type { WebGLRenderer } from 'three';

/** Dev-only tooling. Imported dynamically behind import.meta.env.DEV, so it never ships. */
export async function setupDebug(renderer: WebGLRenderer) {
  const [{ default: Stats }, { default: GUI }] = await Promise.all([
    import('stats-gl'),
    import('lil-gui'),
  ]);
  const stats = new Stats({ trackGPU: true, horizontal: false });
  stats.init(renderer);
  // Top-center, out of the way of the brand (top-left) and lil-gui (top-right).
  Object.assign(stats.dom.style, { left: '50%', transform: 'translateX(-50%)' });
  document.body.append(stats.dom);

  const gui = new GUI({ title: 'Debug' });
  gui.close();
  gui.add(renderer, 'toneMappingExposure', 0, 3, 0.01).name('exposure');
  const info = gui.addFolder('renderer.info');
  const counters = { calls: 0, triangles: 0, geometries: 0, textures: 0 };
  for (const key of Object.keys(counters) as (keyof typeof counters)[])
    info.add(counters, key).disable().listen();

  return {
    gui,
    update() {
      stats.update();
      counters.calls = renderer.info.render.calls;
      counters.triangles = renderer.info.render.triangles;
      counters.geometries = renderer.info.memory.geometries;
      counters.textures = renderer.info.memory.textures;
    },
  };
}
