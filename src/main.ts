import './style.css';
import { projects } from './data/projects.ts';
import { renderProjectList, showProjectPanel } from './ui/projectUi.ts';

const byId = new Map(projects.map((p) => [p.id, p]));
let experience: { select(id: string | null): void } | null = null;

function select(id: string | null): void {
  experience?.select(id);
  showProjectPanel(id ? byId.get(id) : undefined, () => select(null));
}

renderProjectList(projects, select);

function hasWebGL2(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

// The DOM list works on its own; the 3D scene is a progressive enhancement
// loaded in its own chunk so the first paint doesn't wait for three.js.
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
if (hasWebGL2()) {
  const { Experience } = await import('./scene/Experience.ts');
  document.body.classList.add('has-webgl');
  const hint = document.querySelector<HTMLElement>('#hint')!;
  hint.hidden = false;
  experience = new Experience(canvas, projects, {
    onSelect: (id) => showProjectPanel(id ? byId.get(id) : undefined, () => select(null)),
    onInteract: () => hint.classList.add('is-gone'),
  });
} else {
  canvas.remove();
  document.body.classList.add('no-webgl');
}
