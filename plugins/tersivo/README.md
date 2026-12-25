# Tersivo for Codex and Claude Code

The skill can author a new game with the editor closed. **Live MCP tools require a running local Tersivo 0.0.13+ editor** on Windows or Linux. Start the editor at least once after an update: it installs its own version-matched bridge in your OS profile. The Windows installer and Linux builds both refresh the bridge on startup. Install Node.js 24 and ensure the client can find `node`. The Codex launcher uses a fixed Node expression to load that file (some CLI versions do not expand plugin-root placeholders in MCP arguments). Claude launches the packaged server/bridge.cjs. Neither evaluates project content. There are no lifecycle hooks, API keys, analytics or plugin downloads at runtime. Games don't require this plugin to run.

### Install using the official client and the Tersivo repository

Choose **one** client. For v0.0.13, use the commands below in your terminal, or ask your local agent to run the commands for the desired client and reload the plugin. These add the Tersivo project's own catalog, **not an entry in OpenAI's or Anthropic's curated directory**.

**Codex CLI:**
```sh
codex plugin marketplace add rem1xzov/Tersivo --ref v0.0.13
codex plugin add tersivo@tersivo-tools
codex plugin list --marketplace tersivo-tools --json
```

**Claude Code:** with a clone of the release, use the local instructions below for an immutable version. For the project's default branch use:
```sh
claude plugin marketplace add rem1xzov/Tersivo
claude plugin install tersivo@tersivo-tools
claude plugin list
```
In the interactive client the corresponding commands are `/plugin marketplace add rem1xzov/Tersivo` and `/plugin install tersivo@tersivo-tools`.

**Local/offline catalog** (both CLIs): unpack Tersivo-Plugins-0.0.13.zip or navigate to the release checkout containing `.agents/plugins/marketplace.json` and `.claude-plugin/marketplace.json`; use `codex plugin marketplace add .` or `claude plugin marketplace add ./`, followed by the corresponding install command. When downloading a ZIP, extract it first. Open a new local client session, trust only an intended workspace, and keep normal tool confirmations. An installed listing alone does **not** prove the editor is connected. If a separate manually registered Tersivo server already exists, disable that duplicate in the client's own settings.

### Start in Codex or Claude Code; open the game later

In a project directory you trust, ask **“Use the Tersivo build-game skill to create a new 2D platformer named Moon Rail, with a different pickup route. Keep the editor closed. Do not overwrite any existing project.”** The skill includes two valid 2D/3D starters, a small documented model and an optional create-only helper. File-first uses the client's own authorized workspace tools, not an MCP shell or filesystem permission. Open the resulting `.tersivo` in Tersivo later and press Play. A new game file is not an exported binary, and closed-editor creation does not run physics or inspect rendered frames. Disable any duplicate manually registered server in the client.

### Verify with a real game

Open Tersivo, then ask: **“Use the Tersivo plugin to read project_state and report the current scene. Create a small 2D game with a playable objective, run a playtest, and ask Tersivo to save it.”** You should see changes in the running editor. In MCP settings the editor records the client name and latest tool (name is self-reported). A self-check only verifies the bridge. Do not send project files, credentials or logs to external websites to connect.

Project file tools accept a named operation, never an arbitrary path. Explicitly approve file actions in the editor and select the file or destination when prompted. A declined request, closed editor, or missing build output is not success. Windows native game export requires Windows; use HTML5 for cross-platform games. The plugin cannot launch a closed editor, run headlessly, access the shell, install arbitrary plugins, or access the rest of the machine. Auto-discovery from the repository requires that your client allows custom marketplaces. To remove: `codex plugin remove tersivo@tersivo-tools` or `claude plugin uninstall tersivo@tersivo-tools`.

References: [OpenAI plugin packaging](https://developers.openai.com/plugins/build/plugins), [requirements for a public local MCP listing](https://developers.openai.com/plugins/deploy/desktop-only), [Claude plugin install](https://code.claude.com/docs/en/plugins/install), [Claude manifests](https://code.claude.com/docs/en/plugins/manifest-reference).

### Exact-object edits in 0.0.13

Select the window in the viewport or hierarchy. In the inspector choose **Ask about this object**. The target strip identifies the level, object name and ID. You may first change its position, rotation or script yourself. “Add curtains to this window” can propose simple meshes parented directly to that selection; it is not permission to replace the entire level. Review the proposed actions before applying. Changing level, object or revision invalidates a reviewed plan. Coordinates may be local to a parent; use the spatial query instead of guessing screen coordinates.

Русский интерфейс: выделите окно → **Задать вопрос об объекте** → «Добавь две шторы к этому окну». Название сцены и ID объекта видны рядом с запросом. Переместите объект или отредактируйте его TypeScript вручную; новый запрос получит обновлённое состояние. Для работы без открытого редактора используйте файловый режим выше, а не живые команды MCP.

For MCP examples, [target an exact object or propose changes across levels](skills/build-game/references/live-project.md).
