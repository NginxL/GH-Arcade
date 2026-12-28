import { addPlugins, cleanupOutdatedCaches, type PrecacheEntry, precacheAndRoute } from 'workbox-precaching';
import { intactCopy } from './intact';

/**
 * The service worker: it saves the hub, every game and the shared chunks when the arcade is first
 * opened, and answers from those copies, so everything works with no connection. The build puts the
 * list of files in place of `__WB_MANIFEST` (vite.config.ts). shared/pwa.ts registers it.
 */
// The arcade is type-checked for pages, where `self` is a window; these are the parts of a worker used here.
declare const self: {
  __WB_MANIFEST: PrecacheEntry[];
  location: Location;
  clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'activate', listener: (event: { waitUntil(done: Promise<unknown>): void }) => void): void;
};

// The plugin adds the web app manifest without a hash. Only installing the app reads that, which
// needs the network anyway, so it is not saved.
const files = self.__WB_MANIFEST.filter((file) => file.integrity);
const expected = new Map(files.map(({ url, integrity }) => [new URL(url, self.location.href).href, integrity!]));

// A new version takes over as soon as it is installed, so shared/pwa.ts can reload the hub into it.
void self.skipWaiting();
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// A saved copy is only used while it is exactly the file that was built; any other is loaded again.
addPlugins([{ cachedResponseWillBeUsed: ({ cachedResponse, request }) => intactCopy(cachedResponse, request.url, expected) }]);
cleanupOutdatedCaches();
precacheAndRoute(files, {
  // A game page opened on a mode or a daily challenge day (games/stack/?mode=daily&day=2026-11-13,
  // shared/modes.ts) is still the saved page.
  ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^mode$/, /^day$/],
});
