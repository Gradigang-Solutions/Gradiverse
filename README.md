# Gradiverse

The 3D portfolio of Gradigang Solutions: every publicly deployed project of the org, in one three.js universe.

## Stack

- [Vite](https://vite.dev) + TypeScript, fully static output
- [three.js](https://threejs.org) used directly (no framework on top), loaded as its own chunk
- Project data in local JSON (`src/data/projects/*.json`), validated with [Zod](https://zod.dev) at build time
- Deployed to GitHub Pages by GitHub Actions on every push to `main`

## Getting started

Requires Node ≥ 22.18 and pnpm.

```bash
pnpm install
pnpm dev
```

In dev, a stats panel and a lil-gui debug panel (`renderer.info`, exposure…) are shown; they are not shipped in production.

| Script                      | What it does                                      |
| --------------------------- | ------------------------------------------------- |
| `pnpm dev`                  | Dev server                                        |
| `pnpm validate`             | Validate project JSON files (schema, ids, assets) |
| `pnpm build`                | Validate, typecheck and build to `dist/`          |
| `pnpm preview`              | Serve the production build                        |
| `pnpm lint` / `pnpm format` | ESLint / Prettier                                 |

## Project structure

```
src/
  data/
    schema.ts          # Project schema (source of truth for the JSON format)
    projects/*.json    # One file per portfolio entry
  scene/               # three.js: Experience, card carousel, world disc + decors, sky, dev debug
  ui/                  # DOM overlay: project links (also the no-WebGL fallback)
public/projects/<id>/  # Per-project assets (cover screenshot, compressed GLB)
scripts/               # Build-time scripts (data validation)
```

## Adding a project

Use the `add-portfolio-item` Claude Code skill (`.claude/skills/add-portfolio-item/SKILL.md`): it lists the information to provide, the art direction and the three.js performance budget.
