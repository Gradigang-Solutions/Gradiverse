import type { Project } from '../data/schema.ts';

const listEl = document.querySelector<HTMLUListElement>('#project-list')!;
const panelEl = document.querySelector<HTMLElement>('#project-panel')!;

export function renderProjectList(projects: Project[], onSelect: (id: string) => void): void {
  listEl.replaceChildren(
    ...projects.map((project) => {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.id = project.id;
      button.textContent = project.name;
      button.title = project.tagline;
      button.style.setProperty('--dot', project.scene.accent);
      button.addEventListener('click', () => onSelect(project.id));
      li.append(button);
      return li;
    }),
  );
}

export function showProjectPanel(project: Project | undefined, onClose: () => void): void {
  for (const button of listEl.querySelectorAll<HTMLButtonElement>('button')) {
    button.setAttribute('aria-current', String(button.dataset.id === project?.id));
  }
  if (!project) {
    panelEl.hidden = true;
    return;
  }

  panelEl.style.setProperty('--panel-accent', project.scene.accent);
  panelEl.replaceChildren();

  const close = el('button', { className: 'close', textContent: '×', ariaLabel: 'Close' });
  close.addEventListener('click', onClose);

  const chips = el('ul', { className: 'chips' });
  chips.append(...[...project.stack, ...project.tags].map((t) => el('li', { textContent: t })));

  const links = el('div', { className: 'links' });
  links.append(link(project.url, 'Open project ↗'));
  if (project.repo) links.append(link(project.repo, 'Source'));

  panelEl.append(
    close,
    el('h2', { textContent: project.name }),
    el('p', {
      className: 'meta',
      textContent: `${project.kind} · ${project.year} · ${project.status}`,
    }),
    el('p', { textContent: project.description }),
    chips,
    links,
  );
  panelEl.hidden = false;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
): HTMLElementTagNameMap[K] {
  return Object.assign(document.createElement(tag), props);
}

function link(href: string, text: string): HTMLAnchorElement {
  return el('a', { href, textContent: text, target: '_blank', rel: 'noopener noreferrer' });
}
