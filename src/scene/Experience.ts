import {
  ACESFilmicToneMapping,
  AmbientLight,
  Clock,
  Color,
  FogExp2,
  PerspectiveCamera,
  PointLight,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Project } from '../data/schema.ts';
import { ProjectNodes } from './ProjectNodes.ts';
import { createStarfield } from './Starfield.ts';

const MAX_PIXEL_RATIO = 2;

export interface ExperienceEvents {
  onSelect: (id: string | null) => void;
}

export class Experience {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(50, 1, 0.1, 400);
  private readonly controls: OrbitControls;
  private readonly clock = new Clock();
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2(Number.POSITIVE_INFINITY, 0);
  private readonly nodes: ProjectNodes;
  private readonly resizeObserver: ResizeObserver;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private pointerDirty = false;
  private debug?: { update(): void };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    projects: Project[],
    private readonly events: ExperienceEvents,
  ) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.setClearColor(0x05060a);

    this.scene.fog = new FogExp2(0x05060a, 0.012);
    this.camera.position.set(0, 6, 18);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 40;

    this.scene.add(new AmbientLight(0xffffff, 0.3));
    const core = new PointLight(new Color(0x8f9bff), 60, 0, 2);
    this.scene.add(core);

    this.nodes = new ProjectNodes(projects);
    this.scene.add(this.nodes.group, createStarfield());

    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('click', this.handleClick);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();

    if (import.meta.env.DEV) {
      import('./debug.ts').then(async ({ setupDebug }) => {
        this.debug = await setupDebug(this.renderer);
      });
    }

    // setAnimationLoop uses rAF, so rendering pauses automatically in background tabs.
    this.renderer.setAnimationLoop(this.tick);
  }

  select(id: string | null): void {
    this.nodes.setSelected(id);
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('click', this.handleClick);
    this.controls.dispose();
    this.nodes.dispose();
    this.renderer.dispose();
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (w === 0 || h === 0) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private readonly handlePointerMove = (event: PointerEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    // Raycast once per frame at most, not once per pointer event.
    this.pointerDirty = true;
  };

  private readonly handleClick = (): void => {
    this.events.onSelect(this.pick());
  };

  private pick(): string | null {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.nodes.pickables, false)[0];
    return (hit?.object.userData.projectId as string | undefined) ?? null;
  }

  private readonly tick = (): void => {
    const delta = Math.min(this.clock.getDelta(), 0.1);
    const elapsed = this.clock.elapsedTime;

    if (this.pointerDirty) {
      this.pointerDirty = false;
      const id = this.pick();
      this.nodes.setHovered(id);
      this.canvas.style.cursor = id ? 'pointer' : '';
    }

    this.controls.update(delta);
    this.nodes.update(elapsed, delta, !this.reducedMotion.matches);
    this.renderer.render(this.scene, this.camera);
    this.debug?.update();
  };
}
