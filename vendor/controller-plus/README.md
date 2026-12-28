# Controller+ SDK (pinned copy)

The part of the [Controller+ SDK](https://github.com/controller-plus/sdk) that opens a room for a phone: `src/relay-host.mjs` and the modules it imports, unchanged. `build/phone-page.ts` bundles it into `phone.html` when `shared/phone-host.ts` names a pairing service. With no service named, none of it is built or published.

- Version: 0.41.0, commit `aa98e0969feb7233ed4de19da284c544532e240b`
- License: [Controller+ SDK Integration License 0.1](LICENSE.md), not the MIT License that covers the rest of this repository. Keep the license file with the copy.

To update, replace the files in `src/` with the ones from a newer commit, read what changed, and update the version and commit above.
