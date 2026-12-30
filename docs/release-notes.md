# Tersivo 0.0.31 — Keep independent tests during corrections

- A rejected single-stage edit batch can now be resubmitted as actions alone. The editor keeps the complete valid scenario suite locally and reruns it on the corrected scene.
- A reply that rewrites the suite, swaps it for a single test or changes the plan structure is rejected. All corrected actions still need Review. Request limits and Undo are unchanged.
- Added native regression cases for invalid schema fields, incompatible physics components, scenario replacement and denied Review.

[Contract and measurements](https://github.com/rem1xzov/Tersivo/blob/v0.0.31/docs/autonomous-agent.md) · [Русский старт](https://github.com/rem1xzov/Tersivo/blob/v0.0.31/docs/start-ru.md)
