# Tersivo 0.0.20 — Object tags and group messages

Add tags to objects in the inspector. Reuse common tags from the level without changing the parent hierarchy, gameplay roles or asset metadata.

- Find visible members with game.tagged("gate"). Deliver a message on the next simulation step with game.sendTag("gate","open"). Only matching active scripts receive it.
- Filter scene_query by tag and verify visible membership with playtest expect.tagCount. Scene edits, agent review, Play and offline builds use the same authored tags.
- Existing projects need no migration. Copies retain their tags and participate in the same groups.

[Protocol](https://github.com/rem1xzov/Tersivo/blob/v0.0.20/HARNESS.md) · [Русский старт](https://github.com/rem1xzov/Tersivo/blob/v0.0.20/docs/start-ru.md)

Windows and Linux are desktop builds. The Android APK is a sample game. Verify downloads against SHA256SUMS.
