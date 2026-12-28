import * as THREE from 'three';
import { ARENA_RADIUS, TUNING } from '../tuning';
import { ASTEROID_TIERS } from '../content/asteroids';
import type { AsteroidTier, EnemyType } from '../content/schema';
import { getSettings, onSettingsChange } from '../../../shared/settings';
import { cssColor } from '../../../shared/palette';
import { COLORS } from './colors';

/** How much of the field must fit to each side of the rig, in world units. */
const MIN_HALF_WIDTH = 17;

export interface Renderable {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  rig: THREE.Group;
  pools: Map<EnemyType['mesh'], THREE.InstancedMesh>;
  rocks: Map<string, THREE.InstancedMesh>;
  ore: THREE.InstancedMesh;
  beam: THREE.Line;
  beamPos: Float32Array;
  shots: THREE.InstancedMesh;
  /** The play plane, for finding where in the world the pointer is. */
  playPlane: THREE.Plane;
  /** Camera height for the window's shape. */
  cameraHeight: number;
}

/** Each shape reaches no further than about 1 from its middle: it is drawn scaled by the radius it is hit at. */
export function enemyGeometry(kind: string): THREE.BufferGeometry {
  switch (kind) {
    case 'pod':
      return new THREE.OctahedronGeometry(1, 0);
    case 'hauler':
      return new THREE.BoxGeometry(1.45, 0.7, 2);
    default:
      return new THREE.TetrahedronGeometry(1.1, 0);
  }
}

function asteroidGeometry(kind: AsteroidTier['mesh']): THREE.BufferGeometry {
  switch (kind) {
    case 'boulder':
      return new THREE.DodecahedronGeometry(1, 0);
    case 'slab':
      return new THREE.BoxGeometry(1.9, 0.65, 1.25);
    case 'chunk':
      return new THREE.TetrahedronGeometry(1, 0);
    default: {
      const _never: never = kind;
      throw new Error(`unhandled asteroid mesh ${_never}`);
    }
  }
}

function buildRig(drillMaterial: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.9, 2.8, 6),
    new THREE.MeshStandardMaterial({ color: 0xd8d4cb, roughness: 0.55, metalness: 0.35 }),
  );
  hull.rotation.x = Math.PI / 2;
  g.add(hull);

  const drill = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.4, 6), drillMaterial);
  drill.rotation.x = Math.PI / 2;
  drill.position.z = 2;
  g.add(drill);

  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xe0725a }),
  );
  glow.position.z = -1.5;
  g.add(glow);
  return g;
}

export function createScene(canvas: HTMLCanvasElement): Renderable {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: window.devicePixelRatio < 2,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070b);
  const fog = new THREE.Fog(0x05070b, 60, 150);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(52, 1, 0.5, 400);
  camera.position.set(0, TUNING.cameraHeight, 0.001);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.AmbientLight(0x4a5a70, 1.4));
  const key = new THREE.DirectionalLight(0xfff2dc, 2.2);
  key.position.set(-30, 60, 20);
  scene.add(key);

  // Starfield. Points are effectively free and carry the sense of drift when
  // the rig is coasting with no other reference.
  const starCount = 5000;
  const stars = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    // Spread evenly under the whole arena and past its edge; the square root keeps the middle from crowding.
    const r = ARENA_RADIUS * 1.5 * Math.sqrt(Math.random());
    const a = Math.random() * Math.PI * 2;
    stars[i * 3] = Math.cos(a) * r;
    stars[i * 3 + 1] = -18 - Math.random() * 40;
    stars[i * 3 + 2] = Math.sin(a) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(stars, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x7d8da0, size: 0.6 })));

  const boundary = new THREE.Mesh(
    new THREE.RingGeometry(ARENA_RADIUS - 1.2, ARENA_RADIUS, 128),
    new THREE.MeshBasicMaterial({ color: 0x2b3a4a, side: THREE.DoubleSide }),
  );
  boundary.rotation.x = -Math.PI / 2;
  scene.add(boundary);

  const drill = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.6 });
  const rig = buildRig(drill);
  scene.add(rig);

  // One InstancedMesh per enemy silhouette. Three draw calls for the horde,
  // which is the entire reason the enemies are rigid rather than rigged.
  const pools: Renderable['pools'] = new Map();
  for (const kind of ['shard', 'pod', 'hauler'] as const) {
    const mesh = new THREE.InstancedMesh(
      enemyGeometry(kind),
      new THREE.MeshStandardMaterial({
        roughness: 0.7,
        metalness: 0.2,
      }),
      TUNING.maxEnemies,
    );
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    pools.set(kind, mesh);
    scene.add(mesh);
  }

  const shots = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.3, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd98a }),
    512,
  );
  shots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shots.frustumCulled = false;
  shots.count = 0;
  scene.add(shots);

  const rocks = new Map<string, THREE.InstancedMesh>();
  const rockKinds: AsteroidTier['mesh'][] = ['boulder', 'slab', 'chunk'];
  for (const kind of rockKinds) {
    const type = ASTEROID_TIERS.find((t) => t.mesh === kind);
    const mesh = new THREE.InstancedMesh(
      asteroidGeometry(kind),
      new THREE.MeshStandardMaterial({
        color: type?.color ?? 0x5c5854,
        roughness: 0.85,
        metalness: 0.08,
      }),
      1024,
    );
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    rocks.set(kind, mesh);
    scene.add(mesh);
  }

  const ore = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.45, 0),
    new THREE.MeshBasicMaterial(),
    2048,
  );
  ore.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  ore.frustumCulled = false;
  ore.count = 0;
  scene.add(ore);

  const beamPos = new Float32Array(6);
  const beamGeo = new THREE.BufferGeometry();
  beamGeo.setAttribute('position', new THREE.BufferAttribute(beamPos, 3));
  const beam = new THREE.Line(
    beamGeo,
    new THREE.LineBasicMaterial({ transparent: true, opacity: 0.85 }),
  );
  beam.visible = false;
  beam.frustumCulled = false;
  scene.add(beam);

  /** Colors everything that carries a meaning, readouts included, from the player's palette. */
  const paint = (): void => {
    const colors = COLORS[getSettings().palette];
    for (const [kind, mesh] of pools) (mesh.material as THREE.MeshStandardMaterial).color.set(colors.enemies[kind]);
    for (const { material } of [ore, beam]) (material as THREE.MeshBasicMaterial).color.set(colors.ore);
    drill.color.set(colors.ore);
    const css = document.documentElement.style;
    css.setProperty('--ore', cssColor(colors.ore));
    css.setProperty('--rust', cssColor(colors.warning));
  };
  paint();
  onSettingsChange(paint);

  const view: Renderable = {
    renderer,
    scene,
    camera,
    rig,
    pools,
    rocks,
    ore,
    beam,
    beamPos,
    shots,
    playPlane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
    cameraHeight: TUNING.cameraHeight,
  };

  const resize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // A phone held upright shows a narrow strip, so the camera climbs until enough of the field fits.
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    view.cameraHeight = Math.max(TUNING.cameraHeight, MIN_HALF_WIDTH / (halfHeight * camera.aspect));
    fog.near = view.cameraHeight + 18;
    fog.far = view.cameraHeight + 108;
  };
  resize();
  window.addEventListener('resize', resize);
  return view;
}
