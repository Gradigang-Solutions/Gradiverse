import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry } from 'three';

export const SKY = {
  zenith: new Color('#0f1838'),
  horizon: new Color('#e79a7c'),
  /** Fog matches the bottom of the sky so the far ground melts into it. */
  fog: new Color('#b07a7a'),
};

/** Gradient sky dome, one draw call, not affected by fog. Follows the camera. */
export function createSky(radius = 380): Mesh {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: SKY.zenith },
      uHorizon: { value: SKY.horizon },
      uGround: { value: SKY.fog },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 sky = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.55, h), 0.7));
        vec3 color = h > 0.0 ? sky : mix(uHorizon, uGround, smoothstep(0.0, -0.1, h));
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new Mesh(new SphereGeometry(radius, 32, 16), material);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return mesh;
}
