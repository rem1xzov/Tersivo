# Puzzle components · Игровые компоненты

[Battery Vault](../samples/BatteryVault.tersivo) has no collection-game roles for the cells, no handwritten code and no external assets. Entering the briefing pad starts a 45-second clock. The violet terminal needs two energy cells; when it spends them, a copper gate disappears and stops blocking the player. Reach the mint beacon to win. Waiting for the clock loses. Restart restores the gate, cells and clock. Try walking into the gate before collecting the cells.

### Build a puzzle

- On a trigger, expand **Counters and clock**. Counter ID is a machine-readable name like `energy`. Use a display label like “Battery”, “Energy”, or «Заряд» for the in-game HUD. Positive amounts grant units, negative amounts spend them. A minimum balance is optional. If a cost cannot be paid, **none** of the effects happen. The trigger remains available on the next entry.
- A trigger with a duration and label starts **one** countdown per run, in simulation time, when its effects first succeed. Expiry loses; a second clock cannot reset it. Times are whole seconds from 1 to 3600.
- On a root mesh with no role/script, open **Door component**. Enter an unlock flag and attach. This sets the mesh's body to Static. Use a _separate_ nearby switch with a trigger that sets that flag. On unlocking, the door becomes invisible and its collider is removed. Stopping resets it; removing the component in the editor leaves an ordinary static mesh.
- Budget: 16 differently named counters per scene, each 0–9999 units. Costs on the same step reserve funds in ascending object ID order. Positive gains become spendable the next step. Counters start at zero each run; a counter's first declared HUD label is used for all references. You can rename objects and localize authored objective text without changing counter/flag IDs.

Example MCP field for the terminal (with `set`): `{"id":8,"trigger":{"when":"enter","radius":0.68,"meter":{"key":"energy","min":2,"add":-2},"set":"unlocked","message":"Vault open"}}`. On the door: `{"id":9,"body":"Static","door":{"flag":"unlocked"}}`. Set `door:null` to remove it. Objects in `scene_query` advertise `doorFlag` and trigger event. During play `state.game.meters` and `state.game.clock` report the current totals and whole seconds. A headless `playtest` can assert an exact counter with `"expect":{"meter":{"key":"energy","value":0}}`; an unknown key never passes.

### По-русски

Открой **BatteryVault.tersivo** и нажми **Запуск**. Попробуй пройти вправо: закрытые ворота физически остановят игрока. Слева лежат две золотые батарейки. Вернись с ними к фиолетовому терминалу: он спишет две единицы энергии и откроет ворота. Дойди до маяка до истечения 45 секунд. Остановка возвращает уровень в исходное состояние.

В **Игровой триггер → Счётчики и таймер** укажи ID и подпись счётчика; положительное число выдаёт ресурс, отрицательное списывает. Если средств недостаточно, остальные действия этого триггера тоже не выполняются. Для таймера укажи секунды и подпись. В **Дверь** задай флаг открытия и установи такой же флаг у переключателя. Счётчики, таймер и ворота работают одинаково в редакторе и экспортированной игре, без сервера или ИИ.
