import { Color, Group } from 'three';
import type { Project } from '../data/schema.ts';
import { wrap, type Carousel } from './Carousel.ts';
import { decorBuilders, disposeDecor } from './decors/index.ts';
import type { DecorTick } from './decors/kit.ts';
import { seededRandom } from './random.ts';
import { createStoneDisc } from './Stone.ts';

/**
 * Fixed angular size of a slice. Adding projects never shrinks the others: slices are placed
 * relative to the current carousel position, so the "disc" is virtual and can hold any count.
 */
export const ZONE_ANGLE = Math.PI / 3;
const RISE_DURATION = 0.7;

interface Zone {
  project: Project;
  group: Group | null;
  age: number;
}

/** The world disc under the cards: one decor slice per project, only the visible ones drawn. */
export class World {
  readonly group = new Group();
  private readonly zones: Zone[];
  private readonly stone = createStoneDisc();
  /**
   * The disc's own position, trailing the carousel's. The lag between the cards and the ground
   * is what makes the scene feel like it turns around a still viewer.
   */
  private position: number;
  /** Clock of the decor animations: it only runs while they play. */
  private time = 0;

  constructor(
    projects: Project[],
    private readonly density: number,
    start: number,
  ) {
    this.position = start;
    this.zones = projects.map((project) => ({ project, group: null, age: 0 }));
    // Stone disc under the slices: fills the seams between them and closes the world with a rim.
    this.group.add(this.stone.group);
  }

  /**
   * @param visibleAngle half of the horizontal angle the camera can see on the ground.
   * @param follow how fast the disc catches up with the cards (1/s).
   * @param motion play the decors' own animations (sails, fire, notes…).
   */
  update(
    carousel: Carousel,
    dt: number,
    animate: boolean,
    visibleAngle: number,
    follow: number,
    motion: boolean,
  ): void {
    if (motion) this.time += dt;
    this.position = animate
      ? this.position + (carousel.current - this.position) * (1 - Math.exp(-dt * follow))
      : carousel.current;
    const count = this.zones.length;
    this.stone.group.rotation.y = this.position * ZONE_ANGLE;
    const limit = visibleAngle + ZONE_ANGLE / 2;
    let built = false;

    for (const [i, zone] of this.zones.entries()) {
      const angle = wrap(i - this.position, count) * ZONE_ANGLE;
      const distance = Math.abs(angle);

      // Progressive loading: build slices as they approach the view, one per frame at most.
      if (!zone.group && !built && distance < limit + ZONE_ANGLE) {
        zone.group = this.build(zone.project, i);
        zone.age = animate ? 0 : RISE_DURATION;
        this.group.add(zone.group);
        built = true;
      }
      if (!zone.group) continue;

      // Visibility culling: hidden slices cost no draw call.
      zone.group.visible = distance < limit;
      if (!zone.group.visible) continue;
      zone.group.rotation.y = -angle;

      if (zone.age < RISE_DURATION) {
        zone.age += dt;
        const t = Math.min(1, zone.age / RISE_DURATION);
        zone.group.scale.y = Math.max(0.001, 1 - (1 - t) ** 3);
      }
      // Only the visible slices animate.
      if (motion) (zone.group.userData.tick as DecorTick | undefined)?.(this.time, dt);
    }
  }

  private build(project: Project, index: number): Group {
    const group = decorBuilders[project.scene.decor]({
      rand: seededRandom(`${project.id}:${index}`),
      accent: new Color(project.scene.accent),
      halfAngle: ZONE_ANGLE / 2,
      density: this.density,
    });
    group.scale.y = 0.001;
    return group;
  }

  dispose(): void {
    for (const zone of this.zones) if (zone.group) disposeDecor(zone.group);
    this.stone.dispose();
  }
}
