# Tersivo 0.0.17 — Reliability fixes

- **Script startup.** Cold initialization of the built-in QuickJS library no longer uses the user script timer. Authored code keeps its original limits.
- **Play and export.** A collected item can no longer keep running a hidden child's script. Playtest checks no longer accept that child as a visible target. Editing a title or menu while exporting cannot mix it into the earlier scene snapshot.
- **Agent context.** Object numbers copied from the Russian inspector resolve consistently with history. Explicit references keep their order. Repair context prioritizes the failed checkpoint or final goal, including named objects.
- **Provider replies.** Valid-looking JSON paired with refusals, pending messages or requests to run tools is rejected in the tested Chat, Responses and Anthropic paths.

The project format is unchanged. A game that relied on a hidden object's child continuing to run should move that behavior to a separate visible controller.

[Audit and reproducible checks](audit-0.0.17.md) · [Русский старт](start-ru.md) · [Previous version](release-0.0.16.md)

Desktop packages are unsigned. The Android APK is a sample game.
