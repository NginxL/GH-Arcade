import { WIDTH } from './config';

/**
 * Which finger steers which cannon. Solo, any finger does. In co-op a finger belongs to the player
 * on whose half of the screen it went down and stays theirs until it lifts, so both cannons can
 * still go anywhere. The newest finger of a player counts. No Phaser here.
 */
export class CannonFingers {
  private readonly fingers = new Map<number, { player: 1 | 2; x: number }>();

  constructor(private readonly coop: boolean) {}

  down(finger: number, x: number): void {
    // Taken out first, so that it goes in as the newest.
    this.fingers.delete(finger);
    this.fingers.set(finger, { player: this.coop && x >= WIDTH / 2 ? 2 : 1, x });
  }

  move(finger: number, x: number): void {
    const held = this.fingers.get(finger);
    if (held) held.x = x;
  }

  up(finger: number): void {
    this.fingers.delete(finger);
  }

  /** Where this player's finger is asking the cannon to go, or null with no finger down. */
  at(player: 1 | 2): number | null {
    return [...this.fingers.values()].filter((held) => held.player === player).at(-1)?.x ?? null;
  }
}
