import { Color } from 'three';
import {
  type DecorBuilder,
  type DecorContext,
  landmark,
  Props,
  sector,
  SLICE_OUTER,
  slice,
  unitBox,
  unitCone,
  unitCylinder,
  unitRock,
} from './kit.ts';

/**
 * Placeholder decors made of low-poly primitives, for projects without a bespoke decor yet.
 * Every builder returns a group in slice space: x/z around -Z, y up, ground at y = 0.
 */
export const placeholders = {
  city(ctx) {
    const group = slice(ctx, '#2c2a35');
    const props = new Props(ctx, unitBox, Math.round(170 * ctx.density));
    props.scatter(24, 85, (p, r) => {
      // Taller towards the back, so the skyline reads against the sky.
      const tall = (r - 24) / 61;
      p.add(3 + ctx.rand() * 2, 2 + ctx.rand() * (3 + 12 * tall), 3 + ctx.rand() * 2, greyish(ctx));
    });
    group.add(props.build(), landmark(ctx, unitBox, 3, 24, 3, 55));
    return group;
  },

  port(ctx) {
    const group = slice(ctx, '#3a3328');
    group.add(sector(ctx, 40, SLICE_OUTER, '#2f6f8f', 0.05));
    const houses = new Props(ctx, unitBox, Math.round(70 * ctx.density));
    houses.scatter(20, 38, (p) =>
      p.add(3 + ctx.rand() * 2, 2 + ctx.rand() * 3, 3 + ctx.rand() * 2, warmish(ctx)),
    );
    const boats = new Props(ctx, unitCone, Math.round(30 * ctx.density));
    boats.scatter(46, 85, (p) => p.add(2, 3 + ctx.rand() * 3, 2, new Color('#f3ede0')));
    group.add(houses.build(), boats.build(), landmark(ctx, unitCylinder, 3, 22, 3, 36));
    return group;
  },

  forest(ctx) {
    const group = slice(ctx, '#23402c');
    const trees = new Props(ctx, unitCone, Math.round(320 * ctx.density));
    trees.scatter(18, 85, (p) => {
      const s = 2 + ctx.rand() * 3;
      p.add(
        s,
        s * (2 + ctx.rand()),
        s,
        new Color().setHSL(0.3 + ctx.rand() * 0.08, 0.45, 0.22 + ctx.rand() * 0.12),
      );
    });
    group.add(trees.build(), landmark(ctx, unitCone, 10, 30, 10, 50));
    return group;
  },

  peaks(ctx) {
    const group = slice(ctx, '#4a4452');
    const mountains = new Props(ctx, unitCone, Math.round(26 * ctx.density));
    mountains.scatter(45, 92, (p) => {
      const s = 14 + ctx.rand() * 18;
      p.add(
        s,
        s * (0.8 + ctx.rand() * 0.6),
        s,
        new Color().setHSL(0.7, 0.08, 0.35 + ctx.rand() * 0.15),
      );
    });
    const rocks = new Props(ctx, unitRock, Math.round(60 * ctx.density));
    rocks.scatter(18, 45, (p) => {
      const s = 1 + ctx.rand() * 3;
      p.add(s, s, s, new Color().setHSL(0.7, 0.05, 0.4 + ctx.rand() * 0.2));
    });
    group.add(mountains.build(), rocks.build(), landmark(ctx, unitCone, 6, 26, 6, 40));
    return group;
  },

  meadow(ctx) {
    const group = slice(ctx, '#3f6b2f');
    const grass = new Props(ctx, unitCone, Math.round(260 * ctx.density));
    grass.scatter(14, 70, (p) => {
      const s = 0.8 + ctx.rand() * 1.2;
      p.add(
        s,
        s * 1.6,
        s,
        new Color().setHSL(0.25 + ctx.rand() * 0.06, 0.55, 0.3 + ctx.rand() * 0.1),
      );
    });
    const rocks = new Props(ctx, unitRock, Math.round(30 * ctx.density));
    rocks.scatter(18, 80, (p) => {
      const s = 1.5 + ctx.rand() * 4;
      p.add(s, s * 0.7, s, new Color('#8b8f86'));
    });
    group.add(grass.build(), rocks.build(), landmark(ctx, unitCylinder, 12, 1.5, 12, 40));
    return group;
  },
} satisfies Record<string, DecorBuilder>;

function greyish(ctx: DecorContext): Color {
  return new Color()
    .setHSL(0.65, 0.08, 0.3 + ctx.rand() * 0.25)
    .lerp(ctx.accent, ctx.rand() * 0.15);
}

function warmish(ctx: DecorContext): Color {
  return new Color().setHSL(0.07 + ctx.rand() * 0.05, 0.35, 0.45 + ctx.rand() * 0.2);
}
