import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'vite';

/**
 * phone.html, the one page that may reach the phone pairing service (shared/phone-host.ts). A game opens
 * it in a sandboxed frame when a player asks for it (shared/phone-link.ts), so the pairing code runs in
 * an origin of its own, away from the game, the page and everything the arcade has saved. All other
 * pages keep the policy in build/game-pages.ts, which lets none of this in.
 */

/** The page's name, in the root of the site. */
export const PHONE_PAGE = 'phone.html';

const SDK = fileURLToPath(new URL('../vendor/controller-plus/src/relay-host.mjs', import.meta.url));

/** The pinned SDK (vendor/controller-plus) as one plain script that defines `ControllerPlus`. */
async function bundleSdk(): Promise<string> {
  const built = await build({
    configFile: false,
    logLevel: 'warn',
    publicDir: false,
    build: { write: false, lib: { entry: SDK, formats: ['iife'], name: 'ControllerPlus' } },
  });
  const [{ output }] = built as { output: { type: string; code?: string }[] }[];
  const code = output.find((file) => file.type === 'chunk')?.code ?? '';
  // Either of these would end or change the script element that the code is written into.
  if (!code || /<\/script|<!--/i.test(code)) throw new Error('The Controller+ SDK cannot be written into phone.html');
  return code;
}

/**
 * The page: two scripts, the pinned SDK and the arcade's own, and a policy that allows those two by
 * their hashes and a connection to the service. No code comes from the service itself.
 */
export async function phoneHtml(host: string): Promise<string> {
  // A checkout with Windows line endings would not match the hash, as the browser reads them as plain ones.
  const lines = (text: string) => `\n${text.replace(/\r\n/g, '\n')}`;
  const sdk = lines(await bundleSdk());
  const script = lines(readFileSync(new URL('./phone-frame.js', import.meta.url), 'utf8'));
  const hash = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
  const { origin, host: domain } = new URL(host);
  const policy = [
    "default-src 'none'",
    `script-src ${hash(sdk)} ${hash(script)}`,
    `connect-src ${origin} wss://${domain}`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  return `<!doctype html>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
<title>Phone controller</title>
<script>${sdk}</script>
<script data-host="${origin}">${script}</script>
`;
}

/** Vite plugin: adds phone.html to the build and the dev server, or nothing at all without a host. */
export function phonePage(host: string | null): Plugin {
  return {
    name: 'gh-arcade:phone-page',
    configureServer({ config, middlewares }) {
      if (!host) return;
      middlewares.use(config.base + PHONE_PAGE, (_req, res, next) => {
        phoneHtml(host).then((html) => {
          res.setHeader('Content-Type', 'text/html');
          res.end(html);
        }, next);
      });
    },
    async generateBundle() {
      if (host) this.emitFile({ type: 'asset', fileName: PHONE_PAGE, source: await phoneHtml(host) });
    },
  };
}
