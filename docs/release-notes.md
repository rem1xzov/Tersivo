# Tersivo 0.0.6

**Start here:** download the Windows installer, Linux AppImage or Linux tar.gz. Open [BatteryVault.tersivo](https://github.com/rem1xzov/Tersivo/releases/download/v0.0.6/BatteryVault.tersivo), press Play, pick up two energy cells and unlock the exit before time runs out. The sample and editor work offline without an AI account. [Linux installation](https://github.com/rem1xzov/Tersivo/blob/v0.0.6/docs/linux.md).

- The new three-pane workbench keeps the agent, viewport and inspector visible together. It works at 940 × 600 as well as a large desktop size.
- The editor supports English and Russian. Language changes affect editor controls, not user-authored names or scripts.
- Compose game rules with editable components for inventory, doors and a countdown. [Author components](https://github.com/rem1xzov/Tersivo/blob/v0.0.6/docs/components.md). Keygate and older collection games are still supported.
- **Connect MCP** distinguishes a stored registration from a real handshake and the client’s last tool request. A named external client is not marked connected just because the editor’s self-check passes. [Connect a client](https://github.com/rem1xzov/Tersivo/blob/v0.0.6/docs/connecting-clients.md).
- Desktop update checks use the stable GitHub release. On Windows, **Update and restart** downloads the verified update and relaunches in one click when your scene is saved and stopped. If you edit, start Play or type a draft during download, the restart is deferred; the editor asks before installing. Linux shows availability and opens the official release for a manual update. [Update behavior and recovery](https://github.com/rem1xzov/Tersivo/blob/v0.0.6/docs/updates.md).

Windows and Linux downloads are unsigned. Compare a downloaded file to `SHA256SUMS` from **this** release. Linux supports exporting playable HTML5 games, not native Linux games. Windows EXE game exports require Windows. External MCP agents still require Node 24 and a running editor.
