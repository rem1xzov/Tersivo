# Desktop hardening in 0.0.22

The baseline is 878aef1140fceea3e33d3b15388d913be1497271. The full npm lock audit reported 2 high and 8 moderate package entries. Production-only previously reported 2 moderate. With the revised lock both report zero at the time of testing. Run npm audit --package-lock-only and repeat with --omit=dev. Development dependencies include the runtime Electron binary. Counts are time-dependent registry information, not a security guarantee.

Electron moves from 41.10.7 to 43.10.1, within the maintained lines and past the reported affected ranges. The stable electron-updater 6.8.11 and builder 26.18.0 remain in place. The lock overrides their affected semver 7.7.x dependencies with 7.8.6, tar 7 with 8.2.1, and minimatch 9/10 with 11.0.27. The latter two are major transitions in packaging tools. Keep testing both native build jobs and revisit overrides on upstream updates. No forced downgrade or pre-release updater was used.

Registry examples: [Electron](https://github.com/advisories/GHSA-jr5w-w6x2-84p9), [tar](https://github.com/advisories/GHSA-9239-v992-p74f), [semver](https://github.com/advisories/GHSA-rfgr-cjwv-66j6), [minimatch](https://github.com/advisories/GHSA-c859-jr93-m5j4).

The editor bridge accepts only declared operations from the main frame at the loaded editor file. IPC arguments still undergo operation-specific validation. Native menus and the local MCP bridge keep separate entry points. The allowlist does not protect against all code already executing inside the trusted document. For new commands, review scope and permissions alongside src/editor-ipc.ts.

The desktop test checks live Electron preferences and exercises a synthetic credential against a loopback provider, clears it and reads status again. A separate Linux run used an isolated D-Bus session, GNOME Keyring and libsecret-tools with a temporary user directory. The prior missing helper failure did not reproduce with the service unlocked. No change to the storage format or fallback policy. Tests with unavailable storage remain in the platform and model profile suites.

Actions are pinned to full commits. The workflow checks the branch head, version, existing tags, exact NSIS feed shape, file size, SHA-512 and blockmap presence before publication. It rechecks SHA256SUMS and uploads only enumerated assets. The stable GitHub channel is unchanged. These checks do not authenticate a publisher independently of the repository or verify blockmap contents against the installer. No Authenticode or new signing identity is claimed.
