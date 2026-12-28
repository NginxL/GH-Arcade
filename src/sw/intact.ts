/** The integrity value of some bytes, as the browser's `integrity` attributes write it. */
export async function integrityOf(bytes: ArrayBuffer): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return `sha256-${btoa(String.fromCharCode(...hash))}`;
}

/** The address a saved copy is kept under, without the version Workbox adds to it. */
export function builtUrl(savedAs: string): string {
  const url = new URL(savedAs);
  url.searchParams.delete('__WB_REVISION__');
  return url.href;
}

/**
 * A saved copy if it still holds the bytes that were built, or null if it does not, which makes
 * Workbox load the file again. `expected` holds the integrity value of every file by its address.
 */
export async function intactCopy(copy: Response | undefined, savedAs: string, expected: ReadonlyMap<string, string>): Promise<Response | null> {
  if (!copy) return null;
  const integrity = expected.get(builtUrl(savedAs));
  return integrity !== undefined && (await integrityOf(await copy.clone().arrayBuffer())) === integrity ? copy : null;
}
