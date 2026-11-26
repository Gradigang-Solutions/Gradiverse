import {
  Color,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
} from 'three';
import type { Project } from '../data/schema.ts';

/**
 * Placeholder representation: one glowing orb per project, orbiting the center.
 * Geometry is shared by every node; only the (cheap) material differs.
 * Replace per-project with a compressed GLB once `media.model` is set.
 */
export class ProjectNodes {
  readonly group = new Group();
  private readonly geometry = new IcosahedronGeometry(1, 3);
  private readonly nodes = new Map<string, Mesh<IcosahedronGeometry, MeshStandardMaterial>>();
  private hoveredId: string | null = null;
  private selectedId: string | null = null;

  constructor(projects: Project[]) {
    const ringRadius = Math.max(6, projects.length * 1.6);
    projects.forEach((project, i) => {
      const angle = (i / projects.length) * Math.PI * 2;
      const accent = new Color(project.scene.accent);
      const mesh = new Mesh(
        this.geometry,
        new MeshStandardMaterial({
          color: accent.clone().multiplyScalar(0.25),
          emissive: accent,
          emissiveIntensity: 0.35,
          roughness: 0.35,
          metalness: 0.1,
          flatShading: true,
        }),
      );
      mesh.position.set(
        Math.cos(angle) * ringRadius,
        Math.sin(i * 1.7) * 1.2,
        Math.sin(angle) * ringRadius,
      );
      mesh.scale.setScalar(project.featured ? 1.3 : 1);
      mesh.userData.projectId = project.id;
      mesh.userData.baseScale = mesh.scale.x;
      this.nodes.set(project.id, mesh);
      this.group.add(mesh);
    });
  }

  get pickables(): Object3D[] {
    return this.group.children;
  }

  setHovered(id: string | null): void {
    this.hoveredId = id;
  }

  setSelected(id: string | null): void {
    this.selectedId = id;
  }

  update(elapsed: number, delta: number, animate: boolean): void {
    if (animate) this.group.rotation.y = elapsed * 0.03;
    for (const [id, mesh] of this.nodes) {
      const active = id === this.hoveredId || id === this.selectedId;
      const target = mesh.userData.baseScale * (active ? 1.25 : 1);
      // Frame-rate independent easing.
      const k = 1 - Math.exp(-delta * 10);
      mesh.scale.setScalar(mesh.scale.x + (target - mesh.scale.x) * k);
      mesh.material.emissiveIntensity +=
        ((active ? 0.9 : 0.35) - mesh.material.emissiveIntensity) * k;
      if (animate) mesh.rotation.y += delta * 0.4;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    for (const mesh of this.nodes.values()) mesh.material.dispose();
  }
}
