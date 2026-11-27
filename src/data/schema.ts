import { z } from 'zod';

/**
 * One portfolio entry = one JSON file in src/data/projects/<id>.json.
 * Keep this schema and the add-portfolio-item skill in sync.
 */
export const projectSchema = z.strictObject({
  /** kebab-case, must match the file name. */
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'id must be kebab-case'),
  name: z.string().min(1).max(40),
  /** One line, shown on hover / in lists. */
  tagline: z.string().min(1).max(90),
  /** A few sentences, shown in the project panel. */
  description: z.string().min(1).max(600),
  /** Public deployment. Only deployed projects belong in the portfolio. */
  url: z.url({ protocol: /^https$/ }),
  /** Only set it when the repository is public. */
  repo: z.url({ protocol: /^https$/ }).optional(),
  year: z.number().int().min(2015).max(2100),
  status: z.enum(['live', 'beta', 'archived']),
  kind: z.enum(['web', 'game', 'mobile', 'tool', 'bot', 'audio']),
  stack: z.array(z.string().min(1)).min(1).max(8),
  tags: z.array(z.string().min(1)).max(6),
  /** Featured projects are bigger and listed first. */
  featured: z.boolean(),
  /** Paths relative to public/, e.g. "projects/<id>/cover.webp". */
  media: z
    .object({
      cover: z
        .string()
        .regex(/^projects\/[a-z0-9-]+\/.+\.(webp|avif)$/)
        .optional(),
      model: z
        .string()
        .regex(/^projects\/[a-z0-9-]+\/.+\.glb$/)
        .optional(),
    })
    .strict(),
  /** Visual identity of the project inside the scene. */
  scene: z.strictObject({
    /** Hex color used for the object's emissive accent and UI highlights. */
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    /** Decor of the project's slice of the world disc (see src/scene/decors.ts). */
    decor: z.enum(['city', 'port', 'forest', 'peaks', 'meadow', 'kanji-harbor', 'melo-city']),
  }),
});

/** Every field is explicit in the JSON (no defaults), so input === output. */
export type Project = z.infer<typeof projectSchema>;
