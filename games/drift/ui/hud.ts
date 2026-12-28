import { upgradeById } from '../content/upgrades';
import { Velocity, type GameWorld } from '../sim/world';
import { TUNING } from '../tuning';

const byId = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

/** The readouts along the bottom and the list of fitted upgrades. Call the result once per frame. */
export function createHud(): (ctx: GameWorld) => void {
  const root = byId('hud');
  const hull = byId('hull-value');
  const ore = byId('ore-value');
  const drill = byId('drill-value');
  const gauge = byId('speed-gauge').firstElementChild as HTMLElement;
  const build = byId('build');

  let lastBuild = '';

  return (ctx) => {
    const { run } = ctx;
    // Rounded up, so the readout only says 0 when the hull is gone.
    const h = Math.max(0, Math.ceil(run.hull));
    hull.textContent = String(h);
    root.classList.toggle('critical', h <= 30);
    ore.textContent = String(run.oreLifetime);

    const speed = Math.hypot(Velocity.x[ctx.player], Velocity.z[ctx.player]);
    gauge.style.transform = `scaleX(${Math.min(1, speed / TUNING.maxSpeed)})`;

    const efficiency = run.drillEfficiency;
    drill.textContent = String(Math.round(efficiency * 100));
    drill.classList.toggle('poor', efficiency > 0 && efficiency < 0.4);
    drill.classList.toggle('good', efficiency >= 0.4);

    const fitted = Object.entries(run.stacks).filter(([, count]) => count > 0);
    const signature = fitted.map(([id, count]) => `${id}:${count}`).join('|');
    if (signature === lastBuild) return;
    lastBuild = signature;
    build.replaceChildren(
      ...fitted.map(([id, count]) => {
        const row = document.createElement('div');
        const n = document.createElement('span');
        n.className = 'n';
        n.textContent = String(count);
        row.append(`${upgradeById(id)?.label ?? id} `, n);
        return row;
      }),
    );
  };
}
