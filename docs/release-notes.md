# Tersivo 0.0.22 — Desktop security and release verification

- Electron 43.10.1 with explicit sandbox, context isolation, web security and disabled Node integration in the editor. The main process checks the active window, frame, document URL and operation before dispatch.
- OS key storage remains in place. Desktop tests now verify deletion with a separate read and check effective window settings.
- Updated dependency lock, pinned CI actions and stricter validation of the existing Windows update feed. Only declared files and their checked SHA256SUMS manifest are published.

No project migration or update-channel change. No new code-signing certificate. Windows and Linux are desktop packages. Android is the RailRunner sample game.

[Verification and limitations](https://github.com/rem1xzov/Tersivo/blob/v0.0.22/docs/hardening-0.0.22.md) · [Русский старт](https://github.com/rem1xzov/Tersivo/blob/v0.0.22/docs/start-ru.md)
