import {
  BackSide,
  Color,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';

export const SKY = {
  zenith: new Color('#2667d6'),
  horizon: new Color('#a9d3fa'),
  /** Fog matches the bottom of the sky so the far ground melts into it. */
  fog: new Color('#b9d6f2'),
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
        // The camera only sees ~10° above the horizon: the blue must deepen quickly.
        vec3 sky = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.3, h), 0.6));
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

/**
 * A few low-poly white clouds: one InstancedMesh of puffs (one draw call), on a ring far
 * around the camera, low enough to peek above the cards. Not fogged, like the sky.
 */
export function createClouds(
  radius = 300,
): InstancedMesh<IcosahedronGeometry, MeshLambertMaterial> {
  // Each cloud: [azimuth (rad, 0 = ahead), height above the camera, scale].
  const clouds: [number, number, number][] = [
    [-0.4, 20, 1],
    [0.5, 24, 0.8],
    [1.9, 21, 1.1],
    [3.3, 26, 0.9],
    [4.6, 19, 1],
  ];
  // Puffs of one cloud, in its own frame: [x, y, size]. A flat base, a rounded top.
  const puffs: [number, number, number][] = [
    [0, 0, 1.3],
    [-1.6, -0.35, 0.95],
    [1.7, -0.3, 1],
    [-0.7, 0.75, 0.9],
    [0.8, 0.6, 0.85],
    [-2.8, -0.6, 0.6],
    [2.9, -0.55, 0.65],
  ];
  const mesh = new InstancedMesh(
    new IcosahedronGeometry(1, 1),
    new MeshLambertMaterial({
      color: '#ffffff',
      emissive: '#dfe9f7',
      emissiveIntensity: 0.55,
      flatShading: true,
      fog: false,
    }),
    clouds.length * puffs.length,
  );
  const matrix = new Matrix4();
  const quaternion = new Quaternion();
  const position = new Vector3();
  const scale = new Vector3();
  const up = new Vector3(0, 1, 0);
  let i = 0;
  for (const [azimuth, height, size] of clouds) {
    const unit = 13 * size;
    const center = new Vector3(Math.sin(azimuth) * radius, height, -Math.cos(azimuth) * radius);
    // Lay the cloud's x axis across the line of sight so it shows its long side.
    const across = new Vector3(Math.cos(azimuth), 0, Math.sin(azimuth));
    quaternion.setFromAxisAngle(up, -azimuth);
    for (const [x, y, s] of puffs) {
      position
        .copy(center)
        .addScaledVector(across, x * unit)
        .addScaledVector(up, y * unit);
      scale.set(s * unit, s * unit * 0.72, s * unit);
      mesh.setMatrixAt(i++, matrix.compose(position, quaternion, scale));
    }
  }
  mesh.frustumCulled = false;
  return mesh;
}
