import type { Project } from './schema.ts';

const files = import.meta.glob<{ default: Project }>('./projects/*.json', { eager: true });

// Data is validated by `pnpm validate` before every build, so production ships
// without zod. In dev we also validate at runtime for instant feedback.
if (import.meta.env.DEV) {
  const { projectSchema } = await import('./schema.ts');
  for (const [path, mod] of Object.entries(files)) {
    const result = projectSchema.safeParse(mod.default);
    if (!result.success) throw new Error(`Invalid project file ${path}:\n${result.error.message}`);
  }
}

const isPlaceholder = (p: Project): boolean => p.tags.includes('placeholder');

/** All portfolio entries: featured first, real projects before placeholders, then by name. */
export const projects: Project[] = Object.values(files)
  .map((mod) => mod.default)
  .sort(
    (a, b) =>
      Number(b.featured) - Number(a.featured) ||
      Number(isPlaceholder(a)) - Number(isPlaceholder(b)) ||
      a.name.localeCompare(b.name),
  );
