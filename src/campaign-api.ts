import { z } from "zod";
import {
  campaignGraph,
  campaignPlaytest,
  projectTransactions,
} from "./campaign-harness";
import {
  plannerInstructions,
  projectPlanSchema,
  proposalShape,
  testToolShape,
} from "./campaign-schema";
import { checkedConfig } from "./autonomous-provider";
export function campaignController(io: any) {
  const tx = projectTransactions(io);
  let planning = false,
    lastProbe = -Infinity;
  function state() {
    const { p, revision } = io.get();
    return { revision, ...p.info() };
  }
  function op(which: string, a: any = {}) {
    const { p, revision } = io.get();
    if (which === "project_graph") return campaignGraph(p, revision, a);
    if (which === "campaign_playtest") {
      const q = z.object(testToolShape).strict().parse(a);
      if (q.revision !== revision) throw Error("Project revision changed.");
      if (performance.now() - lastProbe < 350)
        throw Error("Wait briefly before another campaign test.");
      lastProbe = performance.now();
      return {
        revision,
        ...campaignPlaytest(p, { steps: q.steps, expect: q.expect }),
      };
    }
    if (which === "project_propose") {
      const q = z.object(proposalShape).strict().parse(a);
      if (q.statusId) {
        if (Object.keys(q).length !== 1) throw Error("Poll only by statusId");
        return tx.status(q.statusId);
      }
      return tx.propose(q, "External MCP");
    }
    throw Error("Unknown project tool");
  }
  function legacy(a: any) {
    const cur = state();
    let b: any;
    switch (a?.op) {
      case "addScene":
        b = {
          op: "addLevel",
          name: a.name,
          mode: a.mode || "3d",
          as: "$level",
        };
        break;
      case "renameScene":
        b = { op: "renameLevel", level: a.id, name: a.name };
        break;
      case "startScene":
        b = { op: "startLevel", level: a.id };
        break;
      case "linkWin":
        b = { op: "linkWin", level: a.id, to: a.to };
        break;
      case "prefabSave":
        b = {
          op: "savePrefab",
          level: cur.current,
          as: "$prefab",
          name: a.name,
          entityId: a.entityId,
        };
        break;
      case "prefabPlace":
        b = { op: "placePrefab", level: cur.current, prefab: a.id, at: a.at };
        break;
      case "music":
        b = { op: "music", level: a.id, asset: a.asset };
        break;
      case "menu":
        b = { op: "menu", enabled: a.enabled, title: a.title };
        break;
      default:
        throw Error("Unknown project edit");
    }
    return tx.propose(
      { revision: cur.revision, actions: [b] },
      "External MCP",
      b.op === "addLevel",
    );
  }
  async function plan(raw: any, session?: any) {
    if (planning || tx.info().pendingId)
      throw Error("Review or finish the current project plan first.");
    const cfg = checkedConfig(raw),
      { p, revision } = io.get();
    if (p.active.backup) throw Error("Stop playback first");
    const graph = campaignGraph(p, revision,{dependencies:{limit:8}});
    const active = p.scene
      .rows()
      .slice(0, 24)
      .map(({ id, kind, name, p, role }) => ({ id, kind, name, p, role }));
    planning = true;
    try {
      const output = await io.model(
        cfg,
        { request: cfg.prompt, graph, activeObjects: active },
        plannerInstructions,
        session,
      );
      session?.assert();
      if (io.get().revision !== revision || io.get().p !== p)
        throw Error("Project revision changed.");
      const spec = z
        .object({
          actions: projectPlanSchema.shape.actions,
          test: projectPlanSchema.shape.test,
        })
        .strict()
        .parse(output);
      return tx.propose({ ...spec, revision }, "Built-in project planner");
    } finally {
      planning = false;
    }
  }
  function local(a: any, selectedId: number | null) {
    const { p, revision } = io.get();
    if (a?.revision !== revision || a.action?.level !== p.doc.current)
      throw Error("Project revision changed.");
    if (
      !["copyObjects", "updatePrefab", "savePrefab", "placePrefab"].includes(
        a.action.op,
      )
    )
      throw Error("Invalid local project action");
    if (a.action.entityId != null && a.action.entityId !== selectedId)
      throw Error("Selection or scene changed. Select the object again.");
    const staged = tx.propose({ revision, actions: [a.action] }, "Editor");
    return tx.decision(staged.id, true);
  }
  return { ...tx, op, legacy, plan, state, local };
}
