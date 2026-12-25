# Typed game logic (0.0.12)

Select a non-physical object in the hierarchy and choose **Add TypeScript** (or **Edit script**) in the Inspector. The editor shows line/column, the game API reference and independent diagnostics. The **Check script** button compiles the body, uses the TypeScript compiler to check it against the sandbox's declarations, and runs its first update without input in an isolated copy. The real scene is not changed. The check runs in a bounded worker, with a five-second timeout; it does **not** run the other project scripts, prove later branches work, check aesthetics, or resolve project/package imports. Correct compile/runtime errors before saving. For legacy TypeScript bodies that successfully execute but report type warnings, review the warnings and explicitly use **Save with type warnings**. Play the game with the actual input sequence to catch later errors; runtime errors include the authored script object's ID. Save commits the exact body in the chosen scene with the normal undo/edit guards. Stop restores all authored objects. No file/network/Node/DOM APIs exist in the game VM.

## A body, not a module

The following identifiers exist in every update: `self.id` and writable `self.p/r/s` (local XYZ arrays, rotation in YXZ Euler degrees), `dt`/`time` in seconds, `keys` (active key codes), and `game`. A `return` ends the current update only. Up to 32 scripts, 8,000 characters each. Use the script on an ordinary non-physical object, not the player or static physics body. Existing 0.0.11 scripts retain the health/inventory/event/command API. The type checker is a local editor aid; exported games still execute the compact QuickJS body and never include the compiler or editor.

```ts
// Rotate only when a new E press arrives; don't repeat while held.
if (game.pressed("KeyE")) {
  game.state.open = !game.state.open;
  self.r[1] = game.state.open ? 90 : 0;
  game.broadcast("toggle", Boolean(game.state.open));
}
```

## Inspect objects and send messages

- `game.object(id)` returns a read-only snapshot of a visible current-level object, or `null`: `{id,name,kind,parent,role,p,r,s,world}`. The three local transform arrays and world-space origin `world` use scene units. Read snapshots are taken once at the beginning of the script phase (after physics); commands in this frame become visible in the next snapshot. No asset bytes, scripts, external paths, or private credentials are exposed.
- `game.distance(id)` gives world-space origin distance from this script's object (or `null`). This is not a collider/line-of-sight test.
- `game.pressed("KeyE")` is true on a key's rising edge. `keys.includes(...)` remains available for held-key behaviors.
- `game.state` is your own JSON object, initially `{}`, persisted between updates in this run. Use plain JSON values, no functions/undefined/circular references. Serialized state: at most 2,048 characters. Play/Stop, restart and level transition reset it.
- `game.send(id,key,value?)` delivers a message to an active scripted object. `game.broadcast(key,value?)` sends to active scripted objects including self. The next frame's `game.messages` entries are `{from,key,value}` in command order. No persistent event queue: unread messages expire after that frame. Names must match `[A-Za-z][A-Za-z0-9_]{0,31}`, and values can be a finite bounded number, boolean, string ≤120 characters or `null` (default). Max 64 deliveries per frame. These messages are separate from the existing `game.events` RPG history and `game.emit(key)`.
- `game.setPosition(id,p)`, `game.setRotation(id,r)`, `game.setScale(id,s)` apply checked local transform commands only to visible ordinary **root leaf meshes**: Cube/Sphere/Model, body Off, role None, no trigger, door or RPG component. Use IDs obtained from the scene; unknown targets are errors. No player, cameras, lights, floor, hierarchy or physical body teleporting.
- Existing `game.hp`, `maxHp`, `inventory`, `playerId`, `events` (latest eight RPG events with sequence), `spawned`, `time`, `damage`, `heal`, `give`, `take`, `emit`, `finish`, `spawn` and `remove` remain as described in [RPG gameplay](gameplay-rpg.md).

For example, select two ordinary nonphysical root meshes with IDs 5 and 6. Put this script on #5:

```ts
if (game.pressed("KeyE") && game.object(6)) {
  game.send(6, "lift", 2.5);
}
```

And put this script on #6:

```ts
for (const message of game.messages) {
  if (message.key === "lift" && typeof message.value === "number") {
    self.p[1] = message.value;
  }
}
```

One E press moves #6 on the following simulation frame. Hold E to confirm it does not continually resend. A scripted lamp can similarly inspect a known actor by ID with `game.object(game.playerId ?? 0)` and switch visual logic when its `game.distance` is below a chosen radius. Prefer authored components for physics, dialogue, quests, and victory instead of duplicating them in code.

## Boundaries

Each update has 8 commands including legacy game effects and new messages/transforms. All scripts share a 64-command frame budget and 64 next-frame message delivery budget. Oversized packets, invalid transforms or operations, runaway/oversized VM code fail with a diagnostic. The same sandbox runs in editor preview, offline HTML5/Windows/Android exports and fixed input harness playtests. Scripts are user/project-level trusted logic; separate scripts are not independent hostile-tenant processes. Cross-project files/accounts and host tool APIs are absent. Review an external project's scripts before playing. Native agent authoring still needs the applicable script consent and review; no static checker result grants permission to apply code or claims a game passed a test.

## Для русскоязычных разработчиков

В инспекторе выберите объект без физики → **Добавить TypeScript**. Встроенная справка содержит доступные методы. **Проверить скрипт** проверяет синтаксис, типы и один изолированный кадр без ввода. Проверка не гарантирует работу всех игровых веток. Перед сохранением исправьте ошибки компиляции и выполнения; предупреждения о типах можно явно подтвердить для совместимости со старым кодом. `game.state` хранит локальное состояние скрипта до окончания игры, `game.send`/`game.broadcast` передают сообщения скриптам на следующий кадр. `game.object`/`game.distance` дают снимок сцены без скриншотов. После Stop все изменения игрового запуска сбрасываются. Доступа к файлам, сети, оболочке и данным других проектов нет.
