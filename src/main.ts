import './style.css';
import { projects } from './data/projects.ts';
import { renderProjectList, setCurrentProject } from './ui/projectUi.ts';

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
  const experience = new Experience(canvas, projects, {
    onOpen: (id) => {
      const project = projects.find((p) => p.id === id);
      if (project) window.open(project.url, '_blank', 'noopener,noreferrer');
    },
    onFocus: setCurrentProject,
    onInteract: () => hint.classList.add('is-gone'),
  });
  renderProjectList(projects, (id) => experience.select(id));
} else {
  canvas.remove();
  document.body.classList.add('no-webgl');
  renderProjectList(projects);
}
