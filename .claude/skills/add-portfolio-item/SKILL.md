---
name: add-portfolio-item
description: Add a new project to the Gradiverse 3D portfolio (or update an existing one). Use when the user wants to add, register, showcase or edit a Gradigang Solutions project in the portfolio. Covers the information to collect, the JSON entry, art direction for its 3D representation, and the three.js performance budget.
---

# Add a portfolio item

Gradiverse showcases every **publicly deployed** Gradigang Solutions project in a three.js scene.
One project = one JSON file in `src/data/projects/<id>.json`, validated by `src/data/schema.ts`.

> Keep this skill up to date: whenever the schema, the art direction or the perf conventions change,
> update the matching section below in the same PR.

## 1. Check eligibility

- The project has a **public deployment URL** (https). No deployment → not in the portfolio.
- Look it up in the org: `gh repo view Gradigang-Solutions/<repo> --json description,homepageUrl,visibility,languages`.
- `repo` is only filled when the repository is **public**. Never link a private repo.

## 2. Collect the information

Ask the user for anything you can't find in the repo (README, package.json, homepage):

| Field          | Rule                                                            |
| -------------- | --------------------------------------------------------------- |
| `id`           | kebab-case, **equals the file name**                            |
| `name`         | ≤ 40 chars, the product's display name                          |
| `tagline`      | one line, ≤ 90 chars, what it does for the user (not the tech)  |
| `description`  | 1–4 sentences, ≤ 600 chars, English                             |
| `url`          | public https deployment                                         |
| `repo`         | optional, public repos only                                     |
| `year`         | year of first public release                                    |
| `status`       | `live` · `beta` · `archived`                                    |
| `kind`         | `web` · `game` · `mobile` · `tool` · `bot` · `audio`            |
| `stack`        | 1–8 main technologies, display names (`"Three.js"`, `"NestJS"`) |
| `tags`         | 0–6 lowercase topic tags                                        |
| `featured`     | `true` only for the few flagship projects                       |
| `media.cover`  | optional, `projects/<id>/cover.webp` or `.avif` in `public/`    |
| `media.model`  | optional, `projects/<id>/model.glb` in `public/`                |
| `scene.accent` | `#rrggbb`, the project's signature color (see art direction)    |

Template:

```json
{
  "id": "my-project",
  "name": "My Project",
  "tagline": "What it does, in one line.",
  "description": "A few sentences about the project.",
  "url": "https://my-project.example.com",
  "year": 2026,
  "status": "live",
  "kind": "web",
  "stack": ["TypeScript"],
  "tags": [],
  "featured": false,
  "media": {},
  "scene": { "accent": "#4fd1c5" }
}
```

All fields are required except `repo` and the keys inside `media` — there are no defaults, the JSON
is the single source of truth.

## 3. Art direction

_Status: initial direction, to be refined as the scene evolves._

- **Universe metaphor**: the portfolio is a small universe. Each project is a celestial object
  orbiting a central light; the scene is dark (`#05060a`), with fog and a starfield.
- **Accent color**: one saturated color per project, readable on the dark background
  (lightness ~60–75 %). Avoid reusing an accent already taken by another project — check
  `grep -h accent src/data/projects/*.json`. It drives the emissive glow and the UI highlight.
- **Shapes**: low-poly, flat-shaded, slightly emissive. Silhouette first: the object should be
  recognizable as "this project" at small size. Default is the shared icosahedron orb.
- **Custom model** (`media.model`): stylized, not realistic; fits in a ~2-unit bounding sphere,
  centered at the origin, Y up. No baked lighting that fights the scene lights.
- **Typography / UI**: UI stays in the DOM (`src/ui/`), dark glass panels, accent used sparingly.
- **Motion**: slow and calm. Everything must respect `prefers-reduced-motion`.

## 4. Performance budget (three.js)

Check each item before adding 3D assets:

- **Models**: GLB only, compressed with gltf-transform:
  `npx @gltf-transform/cli optimize in.glb public/projects/<id>/model.glb --compress meshopt --texture-compress webp`
  (KTX2/`--texture-compress ktx2` once the KTX2 loader is wired in).
  Budget: **≤ 300 KB per model, ≤ 20k triangles**, ≤ 2 materials, 1 mesh when possible.
- **Textures**: power-of-two sizes, **≤ 1024 px** (512 px is usually enough at portfolio scale), WebP/KTX2.
- **Covers**: WebP/AVIF, ≤ 1200 px wide, ≤ 150 KB.
- **Draw calls**: share geometries and materials between projects; prefer `InstancedMesh` for
  repeated objects; merge static meshes. Watch `renderer.info` in the dev debug panel.
- **Loading**: models load lazily (on focus/approach), never block the first paint. The DOM list
  must work without WebGL.
- **No per-frame allocations** in `update()` (reuse vectors/colors); no raycast per pointer event.
- **Dispose** geometries, materials and textures when removing an object.
- **Pixel ratio** stays capped at 2; no post-processing pass without measuring its cost on mobile.

## 5. Validate and ship

1. `pnpm validate` — schema, id/file-name match, duplicate ids, missing assets.
2. `pnpm dev` and check: the project appears in the list and in the scene, hover/click opens
   the panel, the links work, the stats panel shows no big jump in draw calls / triangles.
3. `pnpm build && pnpm lint && pnpm format:check`.
4. Branch `feat/add-<id>`, commit in English (e.g. `Add <name> to the portfolio`), push and open
   the PR right away.
