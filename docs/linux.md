# Linux x86-64 editor

The desktop editor runs natively on Linux x86-64 with Electron, the same Estella
C++/WASM scene registry as Windows, TypeScript game scripts, HTML5 export and Android game project export. Building an Android APK additionally requires JDK 17+ and Android SDK 35.
Windows EXE game export requires the Windows editor. This release has no native
Linux **game** exporter; play the exported HTML5 build in a browser.

1. Download `Tersivo-<version>-linux-x86_64.AppImage` and `SHA256SUMS` from the exact same GitHub release. Compare `sha256sum Tersivo-*.AppImage` with its entry.
2. Run `chmod +x Tersivo-*.AppImage`, then launch it from a normal desktop user account.
3. No FUSE installed? Use the `.tar.gz` instead, extract all files and launch `tersivo` inside the extracted folder. Keep the executable beside its libraries.
4. MCP additionally requires Node.js 24 on PATH in the editor and external client. Launch both under the same desktop account with the same XDG config directory. A desktop-launched editor may not inherit a shell version manager's PATH. The editor can check for updates, but Linux packages are replaced manually using the official Releases page.
5. Saving a cloud API key requires an unlocked desktop Secret Service keyring and the `secret-tool` binary (package `libsecret-tools` on Debian/Ubuntu). In headless sessions use a keyless local model. Tersivo **never** writes a plaintext fallback key. Windows continues using Credential Manager.

The downloads target Linux desktops, not headless servers. Some distros restrict
Chromium user namespaces; use your distribution's documented Chromium sandbox
setup. Do not run the editor as root or turn off the sandbox to resolve that.

## Rebuild on Linux

Use Node 24, pnpm 12.30.1, Python, CMake, Ninja, Git and a native C/C++ toolchain.
From the root: `bash tools/build-core-linux.sh`, `npm ci`, `npm run build`,
`npm run test:platform`, then `npm run pack:linux`. AppImage packaging may
require host build tools (such as libfuse2). Binaries are generated in `dist/`.
The packaged build pulls no editor, cloud server or private engine submodule.

Run `TERSIVO_EXE=/absolute/path/to/tersivo node tools/linux-smoke.cjs` on a
desktop (or under Xvfb) to test the packaged editor, real WASM scene, MCP bridge,
Play/Stop and HTML5 export without touching a normal profile.
