import { expect, it } from 'vitest';
import { ENEMY_TYPES } from '../content/enemies';
import { enemyGeometry } from './scene';

it.each(ENEMY_TYPES.map((type) => type.mesh))('the %s is drawn about as large as it is hit', (mesh) => {
  const geometry = enemyGeometry(mesh);
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const half = Math.max(max.x, max.z, -min.x, -min.z);
  expect(half).toBeGreaterThan(0.6);
  expect(half).toBeLessThan(1.15);
});
