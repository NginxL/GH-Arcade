import registry from './registry.json';

/** A game as games/registry.json lists it: what the hub shows on its card. */
export interface GameEntry {
  slug: string;
  title: string;
  description: string;
  tags: string[];
  accent: string;
  controls?: string;
  /**
   * Optional 16:9 screenshot in public/, e.g. thumbs/snake.jpg. It is the hub card's image and the game page's
   * link preview. Without one the card shows the title's first letter and the preview uses public/social.jpg.
   */
  thumbnail?: string;
  /**
   * The day the game joined the arcade, yyyy-mm-dd (the scaffolder stamps it). The hub marks a game
   * as new for a while after this date, until it has been played.
   */
  added?: string;
}

/** Every game in games/registry.json, in the order the hub features them. Plain data, no Phaser. */
export const GAMES: GameEntry[] = registry as GameEntry[];

/**
 * The address the hub loads a thumbnail from: its path plus the version the build took from its bytes
 * (build/thumbnails.ts), which is the address the service worker precaches. A thumbnail the build has
 * no version for keeps its plain path.
 */
export function thumbnailUrl(thumbnail: string, versions: Record<string, string | undefined>): string {
  const version = versions[thumbnail];
  return version ? `${thumbnail}?v=${version}` : thumbnail;
}
