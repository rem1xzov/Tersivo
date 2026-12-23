import { randomUUID } from "node:crypto";
export const fileActions = [
  "new",
  "open",
  "save",
  "export_web",
  "export_win",
  "export_android_project",
] as const;
type Action = (typeof fileActions)[number];
type State = {
  status:
    "awaiting_user" | "working" | "done" | "cancelled" | "failed" | "changed";
  requestId: string;
  action: Action;
};
export function createFileRequests(opts: {
  context: () => string | null;
  confirm: (action: Action) => Promise<boolean>;
  perform: (action: Action) => Promise<"done" | "cancelled" | "failed">;
  now?: () => number;
  id?: () => string;
}) {
  const jobs = new Map<string, State>(),
    now = opts.now || Date.now;
  let active = "",
    cooldown = 0;
  return function request(input: unknown) {
    if (!input || typeof input !== "object" || Array.isArray(input))
      return { error: "Invalid file request." };
    const a = input as Record<string, unknown>,
      action = a.action as Action;
    if (a.action === "status") {
      if (
        Object.keys(a).length !== 2 ||
        typeof a.requestId !== "string" ||
        !jobs.has(a.requestId)
      )
        return { error: "Unknown file request." };
      return { ...jobs.get(a.requestId)! };
    }
    if (!fileActions.includes(action) || Object.keys(a).length !== 1)
      return {
        error: "A file operation accepts only a named action, never a path.",
      };
    const scope = opts.context();
    if (!scope)
      return {
        error:
          "Stop playback and open the editor before requesting a project file action.",
      };
    if (active)
      return {
        error:
          "A file request is already in progress. Do not retry; wait for its result.",
      };
    if (now() < cooldown)
      return { error: "Please wait before requesting another file action." };
    while (jobs.size >= 16) jobs.delete(jobs.keys().next().value!);
    const requestId = (opts.id || randomUUID)(),
      job: State = { status: "awaiting_user", action, requestId };
    jobs.set(requestId, job);
    active = requestId;
    void Promise.resolve()
      .then(async () => {
        if (!(await opts.confirm(action))) {
          job.status = "cancelled";
          return;
        }
        if (scope !== opts.context()) {
          job.status = "changed";
          return;
        }
        job.status = "working";
        job.status = await opts.perform(action);
      })
      .catch(() => {
        job.status = "failed";
      })
      .finally(() => {
        if (active === requestId) active = "";
        cooldown = now() + 1200;
      });
    return { ...job };
  };
}
