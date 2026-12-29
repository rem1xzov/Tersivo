// Developer benchmark: real user-specified local model and native/headless Tersivo.
// No network other than the supplied loopback provider, no keys, no saved projects.
"use strict";
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url"),
  { createRequire } = require("node:module"),
  { execFileSync } = require("node:child_process");
const { cases } = require("./agent-eval-cases.cjs");
function readOptions(argv) {
  const values = {
    source: path.resolve(__dirname, ".."),
    core: process.env.TERSIVO_CORE,
    format: "Chat",
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--self-test") {
      values.selfTest = true;
      continue;
    }
    const name = arg.slice(2);
    if (
      !arg.startsWith("--") ||
      !["url", "model", "source", "core", "format", "case", "report"].includes(
        name,
      ) ||
      !argv[i + 1] ||
      argv[i + 1].startsWith("--")
    )
      throw Error(
        "Usage: node tools/local-agent-eval.cjs --url http://127.0.0.1:PORT/v1/chat/completions --model MODEL [--case ID] [--source DIR] [--core DIR] [--report FILE]. Or use --self-test with no model.",
      );
    values[name] = argv[++i];
  }
  if (!values.selfTest) {
    const u = new URL(values.url);
    if (
      u.protocol !== "http:" ||
      !["127.0.0.1", "[::1]"].includes(u.hostname) ||
      u.username ||
      u.password ||
      u.search ||
      u.hash
    )
      throw Error(
        "Only numeric HTTP loopback URLs without credentials, query, or fragment are accepted.",
      );
    if (
      !values.model ||
      !["Chat", "Responses", "Anthropic"].includes(values.format)
    )
      throw Error(
        "Pass --model, plus an optional --format Chat, Responses or Anthropic.",
      );
  }
  if (values.case && !cases.some((c) => c.id === values.case))
    throw Error("Unknown case");
  return values;
}
async function load(source, core, tmp) {
  const dep = createRequire(path.join(source, "package.json"));
  const file = path.join(tmp, "runtime.cjs"),
    es = path.join(core, "build/wasm/public/sdk");
  dep("esbuild").buildSync({
    stdin: {
      resolveDir: path.join(source, "src"),
      loader: "ts",
      contents:
        'export * from "./autonomous-agent";export * from "./autonomous-provider";export * from "./harness";export {Scene} from "./scene";export {initialize} from "./simulation";',
    },
    external: ["koffi"],
    alias: { esengine: path.join(core, "sdk/dist/index.js") },
    bundle: true,
    format: "cjs",
    platform: "node",
    outfile: file,
    logLevel: "error",
  });
  const rt = require(file);
  await rt.initialize();
  const js = path.join(tmp, "native.mjs");
  fs.copyFileSync(path.join(es, "esengine.js"), js);
  const native = await (
    await import(pathToFileURL(js).href)
  ).default({ wasmBinary: fs.readFileSync(path.join(es, "esengine.wasm")) });
  return { rt, native };
}
function verdict(rt, c, initial, rows) {
  const checks = c.scene(initial, rows),
    play = c.play.map(({ name, ...test }) => {
      const report = rt.playtest(rows, test);
      return {
        name,
        passed: report.complete === true && report.passed === true,
        frames: report.frames,
        checks: report.checks,
        result: report.result,
        score: report.score,
        ...(report.diagnostic ? { diagnostic: report.diagnostic } : {}),
      };
    });
  return {
    checks,
    play,
    passed: Object.values(checks).every(Boolean) && play.every((r) => r.passed),
  };
}
async function runCase(rt, native, c, opts) {
  const scene = new rt.Scene(native, c.initial());
  try {
    assert(scene.world.hasCpp, "Native scene registry required");
    const initial = scene.rows();
    let revision = 0;
    // Confirm test discrimination on the unmodified starter and a known-good reference.
    assert.equal(
      verdict(rt, c, initial, initial).passed,
      false,
      c.id + " accepts an unchanged starter",
    );
    const reference = new rt.Scene(native, initial);
    try {
      reference.batch(c.reference);
      assert.equal(
        verdict(rt, c, initial, reference.rows()).passed,
        true,
        c.id + " reference calibration failed",
      );
    } finally {
      reference.close();
    }
    if (opts.selfTest) return { id: c.id, calibration: true };
    const bytes = [],
      realFetch = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      if (
        String(input) !== new URL(opts.url).href ||
        typeof init?.body !== "string"
      )
        throw Error("Unexpected provider destination or unknown request body");
      bytes.push(Buffer.byteLength(init.body));
      return realFetch(input, init);
    };
    const begun = performance.now();
    try {
      const api = rt.createAutonomousAgent({
        capture: () => ({
          scene,
          revision,
          rows: scene.rows(),
          next: scene.next,
          assets: scene.assets,
        }),
        unchanged: (b) => b.scene === scene && revision === b.revision,
        context: (rows, p, options) =>
          rt.editContext(rows, p, [], [], false, { revision }, options),
        stage: (b) => {
          const s = new rt.Scene(native, b.rows, b.assets);
          s.next = b.next;
          return s;
        },
        model: (cfg, k, input, signal, onUsage) =>
          rt.requestPlan(cfg, k, input, signal, onUsage, () => undefined),
        test: rt.playtest,
        commit: (b, actions) => {
          assert.equal(revision, b.revision);
          scene.batch(actions);
          revision++;
        },
      });
      const run = api.start({
        url: opts.url,
        model: opts.model,
        format: opts.format,
        prompt: c.prompt,
        autoApply: true,
        scriptAuthoring: false,
      });
      let state, awaitingReview = false;
      const limit = rt.LIMITS.calls * rt.LIMITS.timeoutMs + 20000;
      do {
        state = api.status();
        // Human review is an outcome of an unattended run, not a model timeout.
        // Stop without approving, while retaining the observed phase in the report.
        if (state.phase === "review") {
          awaitingReview = true;
          api.stop({ id: run.id });
          break;
        }
        if (["done", "failed", "stopped"].includes(state.phase)) break;
        if (performance.now() - begun > limit) {
          api.stop({ id: run.id });
          state = api.status();
          break;
        }
        await new Promise((r) => setTimeout(r, 25));
      } while (true);
      const rows = scene.rows();
      return {
        id: c.id,
        phase: state.phase,
        ...(awaitingReview ? { awaitingReview: true } : {}),
        committed: state.committed,
        providerCalls: bytes.length,
        requestBytes: bytes,
        providerUsage: state.usage.reportedCalls
          ? {
              measuredCalls: state.usage.reportedCalls,
              input: state.usage.inputTokens,
              output: state.usage.outputTokens,
            }
          : null,
        wallMs: Math.round(performance.now() - begun),
        diagnostic: state.error || null,
        ...verdict(rt, c, initial, rows),
        unchanged: require("node:util").isDeepStrictEqual(initial, rows),
      };
    } finally {
      globalThis.fetch = realFetch;
    }
  } finally {
    scene.close();
  }
}
async function main() {
  const o = readOptions(process.argv.slice(2)),
    source = path.resolve(o.source),
    core = path.resolve(o.core || path.join(source, "engine")),
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-eval-"));
  try {
    const { rt, native } = await load(source, core, tmp);
    let revision = null;
    try {
      revision = execFileSync("git", ["-C", source, "rev-parse", "HEAD"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    } catch {}
    const results = [];
    for (const c of cases.filter((c) => !o.case || o.case === c.id)) {
      const r = await runCase(rt, native, c, o);
      results.push(r);
      console.error(
        c.id,
        o.selfTest
          ? "oracle calibrated"
          : r.passed && r.committed
            ? "PASS"
            : "FAIL",
        r.wallMs ?? "",
      );
    }
    const report = {
      schema: 1,
      kind: o.selfTest ? "oracle-calibration" : "local-model",
      sourceRevision: revision,
      model: o.model ?? null,
      format: o.format,
      results,
      ...(!o.selfTest
        ? {
            passed: results.filter((r) => r.passed && r.committed).length,
            total: results.length,
          }
        : {}),
    };
    const json = JSON.stringify(report, null, 2) + "\n";
    if (o.report) fs.writeFileSync(o.report, json, { flag: "wx", mode: 0o600 });
    process.stdout.write(json);
    if (!o.selfTest && report.passed !== report.total) process.exitCode = 2; // model failure is not infrastructure success
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
module.exports = { load, verdict };
if (require.main === module) main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
