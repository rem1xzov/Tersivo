// Canonical English UI keys. These labels are never written back into projects,
// MCP messages, code, or provider requests. Product names and protocol IDs stay intact.
export const russian: Record<string, string> = {
  "Expand agent panel": "Развернуть панель агента",
  "Your request": "Ваш запрос",
  "Agent conversation": "Разговор с агентом",
  "Focus selection": "К выделенному",
  Transform: "Преобразование",
  Appearance: "Внешний вид",
  New: "Создать",
  Open: "Открыть",
  Save: "Сохранить",
  Undo: "Отменить",
  Redo: "Повторить",
  Export: "Экспорт",
  Play: "Запуск",
  Stop: "Стоп",
  "Connect MCP": "Подключить MCP",
  Hierarchy: "Иерархия",
  Cube: "Куб",
  Sphere: "Сфера",
  Floor: "Пол",
  Light: "Свет",
  Group: "Группа",
  Camera: "Камера",
  Model: "Модель",
  Add: "Добавить",
  "Import GLB / GLTF": "Импорт GLB / GLTF",
  Scene: "Сцена",
  "W Move": "W　Перемещение",
  "E Rotate": "E　Вращение",
  "R Scale": "R　Масштаб",
  "F Focus selection": "F　К выделенному",
  Move: "Перемещение",
  Rotate: "Вращение",
  Scale: "Масштаб",
  "Reset view": "Сбросить вид",
  Inspector: "Инспектор",
  Name: "Имя",
  Parent: "Родитель",
  "Game role": "Игровая роль",
  None: "Нет",
  Player: "Игрок",
  Pickup: "Предмет",
  Hazard: "Опасность",
  Speed: "Скорость",
  Color: "Цвет",
  Roughness: "Шероховатость",
  Metallic: "Металличность",
  Texture: "Текстура",
  "Import texture": "Импорт текстуры",
  Physics: "Физика",
  Off: "Выкл.",
  Static: "Статическое тело",
  Dynamic: "Динамическое тело",
  "Mass (kg)": "Масса (кг)",
  Bounce: "Упругость",
  Directional: "Направленный",
  Point: "Точечный",
  Ambient: "Рассеянный",
  Intensity: "Интенсивность",
  "Delete object": "Удалить объект",
  "Scene agent": "Агент сцены",
  "Edit scene": "Редактировать сцену",
  "Generate game": "Создать игру",
  "Retry invalid plan once": "Повторить запрос при ошибке плана",
  "If the plan is invalid, send one more model request with the diagnostic. Uses your provider quota.":
    "Если план не прошёл проверку, отправить модели ещё один запрос с описанием ошибки. Это расходует квоту провайдера.",
  "Ask for a game or describe a scene edit.":
    "Опишите игру или изменение в сцене.",
  "Make a game about collecting crystals":
    "Сделай игру, где нужно собирать кристаллы",
  Dismiss: "Отклонить",
  "Apply plan": "Применить план",
  Send: "Отправить",
  "Shares scene + prompt": "Отправляет сцену и запрос",
  Close: "Закрыть",
  "Model connection": "Подключение модели",
  "Provider settings": "Настройки подключения",
  "Provider · use the endpoint and model for your region":
    "Провайдер · укажите адрес и модель для своего региона",
  "API format": "Формат API",
  "Full endpoint URL · only use trusted servers":
    "Полный адрес API · используйте только доверенные серверы",
  "Model ID": "Идентификатор модели",
  "API key · optional for local servers":
    "API-ключ · для локальных серверов необязателен",
  "Leave empty to keep the saved key":
    "Оставьте пустым, чтобы сохранить текущий ключ",
  "Forget key": "Удалить ключ",
  "Save settings": "Сохранить настройки",
  "Interface language": "Язык интерфейса",
  "Check for updates": "Проверить обновления",
  Updates: "Обновления",
  Custom: "Другой",
  "Check the local stdio connection, or register Tersivo in your client’s user settings. Requires Node 24. Restart the client after registration.":
    "Проверьте локальное соединение через stdio или добавьте Tersivo в настройки вашего клиента. Требуется Node.js 24. После регистрации перезапустите клиент.",
  "Connected clients can read scripts and edit the active project. Only connect trusted clients.":
    "Подключённые клиенты могут читать скрипты и изменять текущий проект. Подключайте только доверенные клиенты.",
  "Test connection": "Проверить связь",
  "Copy config": "Скопировать конфигурацию",
  "Register with": "Добавить в клиент",
  "Export game": "Экспорт игры",
  "Choose a parent folder. A new game folder will be created.":
    "Выберите папку. Внутри неё появится отдельная папка с игрой.",
  "Open index.html in your browser or run Game.exe. Share the entire folder, including its licenses.":
    "Откройте index.html в браузере или запустите Game.exe. Передавайте папку целиком, вместе с лицензиями.",
  Cancel: "Отмена",
  "TypeScript · Update": "TypeScript · обновление кадра",
  "Runs each frame during Play on non-physical objects. Edit self.p, self.r or self.s. Read dt, time and keys.":
    "Выполняется каждый кадр во время игры для объектов без физики. Изменяйте self.p, self.r или self.s. Для чтения доступны dt, time и keys.",
  "Save script": "Сохранить скрипт",
  "Insert example": "Вставить пример",
  Assets: "Ресурсы",
  Console: "Консоль",
  "Click to add a model or apply a texture":
    "Нажмите, чтобы добавить модель или применить текстуру",
  "WASD · Move    Space · Jump": "WASD · движение    Пробел · прыжок",
  "Drag to orbit · Right drag to pan · Wheel to zoom":
    "Тяните для вращения · ПКМ для сдвига · Колесо для масштаба",
  Position: "Положение",
  "Rotation (°)": "Вращение (°)",
  "Scene root": "Корень сцены",
  "Edit script": "Изменить скрипт",
  "Add TypeScript": "Добавить скрипт TypeScript",
  Default: "По умолчанию",
  "Select an object": "Выберите объект",
  "Entities: {count}": "Объектов: {count}",
  "Contacts: {pairs}": "Контакты: {pairs}",
  Ready: "Готово",
  "Game · Frame {frame}": "Игра · кадр {frame}",
  Perspective: "Перспектива",
  Untitled: "Без названия",
  "Key saved in system keyring": "Ключ сохранён в системном хранилище",
  "No saved key": "Сохранённого ключа нет",
  "Designing a game…": "Проектирую игру…",
  "Reading the scene and waiting for the model…":
    "Читаю сцену и жду ответа модели…",
  "Corrected after one validation retry.":
    "План исправлен после повторной проверки.",
  "Review actions ({count})  ›": "Посмотреть действия ({count})  ›",
  "Replace scene": "Заменить сцену",
  "Applied · Undo to revert": "План применён · для возврата нажмите «Отменить»",
  "Last MCP request · {time}": "Последний запрос MCP · {time}",
  "No MCP requests this session": "В этом сеансе запросов MCP ещё не было",
  "Checking…": "Проверяю…",
  "Building…": "Сборка…",
  Cancelled: "Отменено",
  "Describe a collection game": "Опишите игру со сбором предметов",
  "Describe an edit or ask a question": "Опишите изменение или задайте вопрос",
  "Shares prompt": "Отправляет запрос",
  "Plan dismissed. No changes applied.": "План отклонён. Изменений нет.",
  "Gameplay trigger": "Игровой триггер",
  When: "Событие",
  "Player enters": "Игрок входит",
  "Player leaves": "Игрок выходит",
  Radius: "Радиус",
  "Requires flag": "Требуется флаг",
  "Set flag": "Установить флаг",
  Optional: "Необязательно",
  "e.g. have_key": "Например: have_key",
  Objective: "Цель",
  "Text shown to the player": "Текст для игрока",
  Outcome: "Результат",
  "Continue playing": "Продолжить игру",
  Win: "Победа",
  Lose: "Поражение",
  Frequency: "Частота",
  "Once per run": "Один раз за игру",
  "Every crossing": "При каждом пересечении",
  "Apply trigger": "Применить триггер",
  Remove: "Удалить",
  Removed: "Удалено",
  Saved: "Сохранено",
  "Game over": "Игра окончена",
  "You win": "Вы победили",
  "WASD · Space to jump": "WASD · Пробел для прыжка",
  "R · Restart": "R · Начать заново",
  "Loading…": "Загрузка…",
  "Tersivo Game": "Игра Tersivo",
  "Discard unsaved changes?": "Отменить несохранённые изменения?",
  Discard: "Не сохранять",
  "Choose parent folder": "Выберите родительскую папку",
  "Tersivo project": "Проект Tersivo",
  "Open project": "Открыть проект",
  "Save project": "Сохранить проект",
  "Import model": "Импорт модели",
  Import: "Импорт",
  "Choose folder": "Выбрать папку",
  File: "Файл",
  Edit: "Правка",
  View: "Вид",
  Window: "Окно",
  Quit: "Выход",
  Cut: "Вырезать",
  Copy: "Копировать",
  Paste: "Вставить",
  Delete: "Удалить",
  "Select all": "Выделить всё",
  Reload: "Перезагрузить",
  "Force reload": "Принудительная перезагрузка",
  "Developer tools": "Инструменты разработчика",
  "Actual size": "Исходный размер",
  "Zoom in": "Увеличить",
  "Zoom out": "Уменьшить",
  "Toggle full screen": "Полный экран",
  Minimize: "Свернуть",
  Create: "Создать",
  Change: "Изменить",
  "Start playback": "Запустить игру",
  "Stop playback": "Остановить игру",
  "Client reported: {name} · initialized {time}":
    "Клиент: {name} · подключён в {time}",
  "Last tool: {tool} at {time}": "Последний вызов: {tool} в {time}",
  "No external client observed this session":
    "В этом сеансе внешние клиенты ещё не подключались",
  "Repair Tersivo entry": "Исправить запись Tersivo",
  "Client reported: {name} · first seen via a tool call":
    "Клиент: {name} · обнаружен при вызове инструмента",
  "Registered. Restart your client, then request scene_query. Registration alone does not confirm a client connection.":
    "Запись добавлена. Перезапустите клиент и вызовите scene_query, чтобы проверить связь. Сама регистрация не подтверждает подключение.",
  "The current bridge is already registered. Restart your client and request scene_query to verify it.":
    "Текущий мост уже зарегистрирован. Перезапустите клиент и вызовите scene_query для проверки.",
  "A different or disabled tersivo entry already exists. Nothing changed. Review that entry in your client's MCP settings before registering again.":
    "Другая или отключённая запись tersivo уже существует. Изменений нет. Перед повторной регистрацией проверьте настройки MCP в клиенте.",
  "An older Tersivo bridge entry was found. Nothing changed. Use Repair to replace only this entry.":
    "Найдена устаревшая запись моста. Изменений нет. Нажмите «Исправить запись Tersivo», чтобы заменить только её.",
  "Repaired the Tersivo entry. Restart your client and request scene_query to verify it.":
    "Запись Tersivo исправлена. Перезапустите клиент и вызовите scene_query для проверки.",
  "Configuration changed since inspection. Nothing was written; check again.":
    "Конфигурация изменилась после проверки. Ничего не записано. Проверьте её ещё раз.",
  "This OpenCode version could not be identified. No configuration was written.":
    "Не удалось определить версию OpenCode. Конфигурация не изменена.",
  "Client configuration is not valid. Nothing changed.":
    "Некорректная конфигурация клиента. Изменений нет.",
  "Unsupported configuration file; no changes made.":
    "Файл конфигурации не поддерживается. Изменений нет.",
  "Inline OpenCode configuration is active. Edit it manually; no changes made.":
    "Действует встроенная конфигурация OpenCode. Отредактируйте её вручную. Изменений нет.",
  "Use an absolute OPENCODE_CONFIG path or edit it manually.":
    "Задайте абсолютный путь в OPENCODE_CONFIG или измените конфигурацию вручную.",
  "OpenCode configuration directory must be absolute.":
    "Для каталога конфигурации OpenCode нужен абсолютный путь.",
  "Both opencode.json and opencode.jsonc exist. Choose the active file with OPENCODE_CONFIG.":
    "Обнаружены opencode.json и opencode.jsonc. Укажите активный файл через OPENCODE_CONFIG.",
  "Unknown MCP client.": "Неизвестный MCP-клиент.",
  "{client} CLI not found. Install the client or copy the bridge configuration.":
    "CLI {client} не найден. Установите клиент или скопируйте конфигурацию моста.",
  "Could not inspect the Codex MCP entry. Nothing was changed.":
    "Не удалось прочитать запись MCP в Codex. Изменений нет.",
  "Codex registration failed. Check CLI installation and user configuration.":
    "Не удалось зарегистрировать мост в Codex. Проверьте установку CLI и настройки пользователя.",
  "Codex did not confirm the requested configuration.":
    "Codex не подтвердил заданные настройки.",
  "CLAUDE_CONFIG_DIR must be absolute.":
    "В CLAUDE_CONFIG_DIR нужен абсолютный путь.",
  "Claude Code registration failed. Check your user-scope configuration.":
    "Не удалось зарегистрировать мост в Claude Code. Проверьте пользовательскую конфигурацию.",
  "Claude Code did not confirm the user-scope configuration.":
    "Claude Code не подтвердил пользовательскую конфигурацию.",
  "Generic stdio configuration copied. OpenCode uses a different configuration format.":
    "Конфигурация stdio скопирована. В OpenCode используется другой формат.",
  "Node was not found. Install Node 24, then restart Tersivo.":
    "Node.js не найден. Установите Node.js 24 и перезапустите Tersivo.",
  "Bridge self-check failed. Check Node 24, the running editor, and the active OS profile.":
    "Самопроверка моста не удалась. Проверьте Node.js 24, запущенный редактор и активный профиль системы.",
  "Bridge self-check passed: {count} tools · live state received. No external client was verified by this test.":
    "Самопроверка моста пройдена: инструментов — {count}, текущее состояние сцены получено. Подключение внешнего клиента этот тест не проверяет.",
  "Export the active project as an Android project?":"Экспортировать текущую игру как проект Android?",
  "Tersivo plugin":"Плагин Tersivo","Create a new project?":"Создать новый проект?","Open a project?":"Открыть проект?","Save the active project?":"Сохранить текущий проект?","Export the active project as HTML5?":"Экспортировать текущий проект в HTML5?","Export the active project for Windows?":"Экспортировать текущий проект для Windows?","Continue":"Продолжить","A connected agent requested this action. You choose any file or destination.":"Подключённый агент запросил это действие. Файл или папку выбираете вы.",
  "A/D · Space to jump":"A/D · Пробел: прыжок",
  "Invalid project link":"Недопустимая связь уровней","Invalid scene mode":"Неизвестный режим сцены","2D template unavailable":"Шаблон 2D недоступен","Asset ID conflict":"Конфликт идентификаторов ресурсов","Project object limit reached":"Достигнут лимит объектов проекта","At most 24 levels per project":"В проекте может быть не более 24 уровней","Select an imported WAV":"Выберите импортированный WAV-файл","At most 64 prefabs per project":"В проекте может быть не более 64 префабов","Unknown prefab":"Префаб не найден","Unknown project operation":"Неизвестная операция с проектом",
  // Known Tersivo diagnostics, displayed locally; external provider and compiler details remain verbatim.
  "Invalid URL": "Некорректный адрес",
  "Use HTTPS or local HTTP without embedded credentials or query":
    "Используйте HTTPS или локальный HTTP без встроенного логина, пароля и параметров запроса",
  "Enter a model and request": "Укажите модель и введите запрос",
  "Model returned an invalid scene plan. Try a simpler request.":
    "Модель вернула некорректный план сцены. Попробуйте более простой запрос.",
  "Provider HTTP {code} — check endpoint, model, key and quota":
    "Провайдер вернул HTTP {code}. Проверьте адрес API, модель, ключ и квоту.",
  "Choose one player": "В сцене должен быть только один игрок",
  "Player needs a root mesh":
    "Игрок должен быть корневым объектом с геометрией",
  "Script frame budget exceeded": "Превышено время выполнения скрипта за кадр",
  "Invalid script transform": "Скрипт вернул недопустимое преобразование",
  "Stop live playback before a playtest": "Перед тестом остановите игру",
  "Expected keys array": "Ожидался массив клавиш",
  "Project asset limit reached": "Достигнут лимит ресурсов проекта",
  "Stop playback before exporting": "Остановите игру перед экспортом",
  "Windows games must be exported on Windows. Use HTML5 on Linux.":
    "Для экспорта EXE нужна Windows. В Linux используйте HTML5.",
  "Unknown target": "Неизвестный формат экспорта",
  "Scene or request changed. Request a fresh plan.":
    "Сцена или запрос изменились. Запросите новый план.",
  "Request play or stop separately from edits.":
    "Запуск и остановку игры запрашивайте отдельно от изменений.",
  "Stop playback before editing.": "Перед редактированием остановите игру.",
  "Scene changed. Request a fresh plan.":
    "Сцена изменилась. Запросите новый план.",
  "Stop playback first": "Сначала остановите игру",
  "Project exceeds 160 MB": "Размер проекта превышает 160 МБ",
  "Invalid scene": "Некорректная сцена",
  "Duplicate id": "Повторяющийся идентификатор",
  "A gameplay trigger needs a non-player root mesh":
    "Триггеру нужен корневой объект с геометрией, не игрок",
  "Missing model asset": "Модель не найдена",
  "Missing texture": "Текстура не найдена",
  "Physics requires a root mesh":
    "Физика доступна только корневым объектам с геометрией",
  "Game roles need a root cube, sphere or model":
    "Игровую роль можно назначить корневому кубу, сфере или модели",
  "Invalid parent or cycle": "Недопустимый родитель или циклическая иерархия",
  "Scene full": "Достигнут лимит объектов сцены",
  "Unknown entity": "Неизвестный объект",
  "Unknown operation": "Неизвестная операция",
  "No changes to undo": "Нечего отменять",
  "No changes to redo": "Нечего повторять",
  "Maximum file size is 48 MiB": "Максимальный размер файла — 48 МиБ",
  "Unsupported file type": "Неподдерживаемый тип файла",
  "Only local BIN, PNG and JPEG sidecars under the model folder are supported":
    "Для модели поддерживаются только локальные BIN, PNG и JPEG из её папки",
  "External sidecar rejected": "Внешний файл модели отклонён",
  "Model exceeds 48 MiB": "Размер модели превышает 48 МиБ",
  "Limit of 32 scripts": "Допускается не больше 32 скриптов",
  "Use scripts on non-physical objects":
    "Скрипты можно назначать только объектам без физики",
  "Only embedded GLTF resources are allowed":
    "Разрешены только встроенные ресурсы GLTF",
  "Missing asset": "Ресурс не найден",
  "Invalid endpoint credential id": "Некорректный идентификатор учётных данных",
  "Enter a single-line API key (at most 8192 characters).":
    "Введите API-ключ в одну строку (не более 8192 символов).",
  "Credential Manager write failed":
    "Не удалось записать ключ в системное хранилище",
  "Saving credentials is unsupported on this platform.":
    "Сохранение ключей на этой платформе не поддерживается.",
  "Secret Service is unavailable.":
    "Не удалось обратиться к системному хранилищу ключей.",
  "Install libsecret-tools and unlock a Secret Service keyring. Nothing was changed.":
    "Установите libsecret-tools и разблокируйте системную связку ключей. Изменений нет.",
  "Local configuration copied.": "Локальная конфигурация скопирована.",
  "Bridge unavailable. Install Node 24 and restart Tersivo.":
    "Локальный мост недоступен. Установите Node.js 24 и перезапустите Tersivo.",
  "OpenCode config could not be parsed.":
    "Не удалось прочитать конфигурацию OpenCode.",
  "OpenCode already has a tersivo entry. Nothing changed.":
    "В OpenCode уже есть запись tersivo. Изменений нет.",
  "Already registered. Bridge passed. Restart the client if needed.":
    "Клиент уже зарегистрирован. Мост проверен. При необходимости перезапустите клиент.",
  "Bridge verified.": "Мост проверен.",
  "Registered. Restart your client.":
    "Клиент зарегистрирован. Перезапустите его.",
  "{count} tools · live state received.":
    "Инструментов: {count} · текущее состояние сцены получено.",
  "Could not register with {client}. Check CLI installation or copy the config.":
    "Не удалось зарегистрировать Tersivo в {client}. Проверьте установку CLI или скопируйте конфигурацию.",
  "Action {index}: {message}": "Действие {index}: {message}",
  "Script: {message}": "Скрипт: {message}",
  "Error: {message}": "Ошибка: {message}",
};
