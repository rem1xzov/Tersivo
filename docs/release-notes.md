# Tersivo 0.0.9

Open Willow Crossing for the new low-poly scenery. In a separate scene, ask the **Agent** for a cottage and two trees; review and apply the proposal. Follow up in the same chat with “move the birch a little farther from the house”.

- **A continuous project chat.** Your message, the reply and the approval controls share a transcript with the composer. Create, switch or delete project chats. Responses appear when the provider returns them, not as simulated streamed tokens.
- **Bounded local memory.** Reopen a saved project to resume its chats. Relevant previous turns and their editor outcomes can accompany the next request, within a fixed budget. Conversations remain in the editor profile and are not written into the game or its exports. Current scene data and normal edit approval still determine what can change. Chats in an unsaved project stay in memory until the project is saved.
- **Cottage, lodge, oak, birch and landscape props.** These are original, reusable low-poly glTF models, not labels on cubes. This is a fixed authored kit, not an arbitrary text-to-3D generator.
- **Verify an external client.** In **Connect MCP**, copy the test request into Codex. The editor distinguishes a saved registration, an external handshake and a successful matching scene read. It never sends that request to a model for you.

[Windows and Linux downloads](https://github.com/rem1xzov/Tersivo/releases/tag/v0.0.9) · [Русский быстрый старт](https://github.com/rem1xzov/Tersivo/blob/v0.0.9/docs/start-ru.md) · [Plugin setup](https://github.com/rem1xzov/Tersivo/blob/v0.0.9/plugins/tersivo/README.md).

The Android APK is the exported RailRunner game, not a mobile editor. Desktop binaries remain unsigned. Compare downloads against this release’s SHA256SUMS. The sample and manual editor do not require a paid model account.
