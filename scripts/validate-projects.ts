/**
 * Validates every src/data/projects/*.json against the schema.
 * Runs before each build so a broken entry never reaches production.
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { projectSchema } from '../src/data/schema.ts';

const root = join(import.meta.dirname, '..');
const dir = join(root, 'src/data/projects');
const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
const errors: string[] = [];
const ids = new Set<string>();

for (const file of files) {
  const raw: unknown = JSON.parse(readFileSync(join(dir, file), 'utf8'));
  const result = projectSchema.safeParse(raw);
  if (!result.success) {
    errors.push(`${file}:\n${result.error.message}`);
    continue;
  }
  const project = result.data;
  if (project.id !== basename(file, '.json')) {
    errors.push(`${file}: id "${project.id}" must match the file name`);
  }
  if (ids.has(project.id)) errors.push(`${file}: duplicate id "${project.id}"`);
  ids.add(project.id);

  for (const asset of Object.values(project.media)) {
    if (asset && !existsSync(join(root, 'public', asset))) {
      errors.push(`${file}: missing asset public/${asset}`);
    }
  }
}

if (errors.length > 0) {
  console.error(`✗ ${errors.length} problem(s) in project data:\n\n${errors.join('\n\n')}`);
  process.exit(1);
}
console.log(`✓ ${files.length} project file(s) valid`);
