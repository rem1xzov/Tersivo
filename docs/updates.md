# Desktop updates (0.0.6+)

**Settings → Updates** checks for releases manually and displays download/install status. Settings is the gear on the main toolbar (or Edit → Preferences, Ctrl+,). Interface language lives in the same editor settings window, not in the agent's model connection dialog. No provider or API key is required.


Installed builds check GitHub for a **stable** release after startup and then every six hours while open. Use **Settings → Check for updates** to check immediately. Development builds do not check. No Tersivo account, custom update server or project upload is involved.

- **Windows x64 (NSIS):** A new release appears in the editor. Click **Update and restart** once on a clean, stopped project. Watch the download progress; Tersivo installs and relaunches automatically after it verifies the package. Choose **Install later** during download to defer. Editing the project or starting playback during download also defers installation. When already editing or playing, **Download update** stages the package only. Save and stop before using **Restart and install**. Windows may show its own permission prompt. An ordinary quit does not start installation. If the check or download fails, the current installation remains usable. Older 0.0.5 clients retain their original updater until upgraded.
- **Linux x86‑64 (AppImage or tar.gz):** The same control checks the GitHub stable release. **Open release** opens that official tag in your browser. Choose the matching package, close the editor, and replace the old copy yourself. There is no in-place installer or automatic Linux restart.

A maintainer must publish the Windows executable, matching blockmap, and `latest.yml` **from the same build** on a normal GitHub release. A draft or prerelease is not the stable update channel. Windows installers are currently unsigned; checksum checking is not a publisher signature.

Verification: `node --test tests/updates.test.cjs` and `node tools/update-feed-smoke.cjs` cover controller behavior and a loopback NsisUpdater feed. With a built Windows installer, run `electron tools/update-feed-smoke.cjs <path-to-setup.exe>` to verify actual Electron networking/download/cache without installing. `CHROME_EXECUTABLE=/path/to/chrome node tools/update-ui-smoke.cjs` checks controls in the real editor markup with simulated IPC.
