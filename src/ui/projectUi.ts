import type { Project } from '../data/schema.ts';

const listEl = document.querySelector<HTMLUListElement>('#project-list')!;

/**
 * Accessible list of links to the projects: the navigation without WebGL, and for keyboard /
 * screen-reader users on top of the 3D scene (`onFocus` lets the carousel follow the focus).
 */
export function renderProjectList(projects: Project[], onFocus?: (id: string) => void): void {
  listEl.replaceChildren(
    ...projects.map((project) => {
      const li = document.createElement('li');
      const link = document.createElement('a');
      if (project.url) {
        link.href = project.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      } else {
        // Nothing to open yet: still focusable, so the carousel can follow the focus.
        link.tabIndex = 0;
        link.setAttribute('aria-disabled', 'true');
      }
      link.dataset.id = project.id;
      link.textContent = project.name;
      link.title = project.tagline;
      link.setAttribute('aria-description', project.description);
      link.style.setProperty('--dot', project.scene.accent);
      if (onFocus) link.addEventListener('focus', () => onFocus(project.id));
      li.append(link);
      return li;
    }),
  );
}

/** Mark the project whose card is in front. */
export function setCurrentProject(id: string): void {
  for (const link of listEl.querySelectorAll<HTMLAnchorElement>('a')) {
    link.setAttribute('aria-current', String(link.dataset.id === id));
  }
}
