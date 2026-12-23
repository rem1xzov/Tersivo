// Exclusively targets a disposable emulator. Never touches a physical or ambiguous adb device.
const { execFile } = require("node:child_process"),
  { promisify } = require("node:util"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  p = require("node:path");
const exec = promisify(execFile),
  wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(task, seconds = 75) {
  let last;
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    try {
      const v = await task();
      if (v) return v;
    } catch (e) {
      last = e;
    }
    await wait(400);
  }
  throw Error(
    "Timed out waiting for emulator state: " +
      (last?.message || "condition not met"),
  );
}
async function smoke() {
  const apk = p.resolve(process.argv[2] || "");
  await fs.access(apk);
  const list = (await exec("adb", ["devices"])).stdout
    .split(/\r?\n/)
    .map((x) => /^(emulator-[0-9]+)\s+device$/.exec(x)?.[1])
    .filter(Boolean);
  assert.equal(
    list.length,
    1,
    "expected exactly one running emulator, no physical targets accepted",
  );
  const adb = async (args) =>
      (
        await exec("adb", ["-s", list[0], ...args], {
          timeout: 60000,
          maxBuffer: 2e6,
        })
      ).stdout.trim(),
    qemu = await adb(["shell", "getprop", "ro.kernel.qemu"]);
  assert(
    qemu === "1" || (await adb(["shell", "getprop", "ro.boot.qemu"])) === "1",
  );
  const { aapt2 } = await require("../src/android-builder.cjs").tools(),
    badging = (await exec(aapt2, ["dump", "badging", apk])).stdout;
  const id = /package: name='(io\.tersivo\.game\.g[0-9a-f]{16})'/.exec(
    badging,
  )?.[1];
  assert(id);
  assert(!badging.includes("uses-permission:"));
  let port,
    socket,
    installed = false,
    sequence = 0;
  const inflight = new Map();
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      inflight.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const ev = async (expression) => {
    const r = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
    });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.text);
    return r.result.value;
  };
  try {
    assert(
      !(await adb(["shell", "pm", "list", "packages", id])).includes(id),
      "emulator already contains game; refusing to replace user data",
    );
    assert.match(await adb(["install", apk]), /Success/);
    installed = true;
    await adb([
      "shell",
      "am",
      "start",
      "-W",
      "-n",
      id + "/io.tersivo.runtime.GameActivity",
    ]);
    const pid = await until(() => adb(["shell", "pidof", id]));
    port = await adb([
      "forward",
      "tcp:0",
      "localabstract:webview_devtools_remote_" + pid,
    ]);
    const tab = await until(async () => {
      const r = await fetch("http://127.0.0.1:" + port + "/json/list", {
        signal: AbortSignal.timeout(6000),
      });
      const tabs = await r.json();
      return tabs.find(
        (t) =>
          t.url === "https://appassets.androidplatform.net/game/index.html",
      );
    });
    socket = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((ok, no) => {
      socket.onopen = ok;
      socket.onerror = no;
    });
    socket.onmessage = (e) => {
      const m = JSON.parse(e.data);
      const waiter = inflight.get(m.id);
      if (!waiter) return;
      inflight.delete(m.id);
      m.error
        ? waiter.reject(Error(m.error.message))
        : waiter.resolve(m.result);
    };
    socket.onclose = () => {
      for (const r of inflight.values())
        r.reject(Error("Disconnection from WebView"));
      inflight.clear();
    };
    const text = () => ev("document.getElementById('hud')?.innerText || ''");
    try {
      await until(async () => (await text()).includes("0 / 3"));
    } catch (e) {
      throw Error(e.message + " — HUD: " + (await text()));
    }
    assert(
      await ev("!!document.querySelector('canvas')?.getContext('webgl2')"),
      "WebGL2 unavailable on emulator",
    );
    const center = (sel) =>
      ev(
        "(()=>{const r=document.querySelector(" +
          JSON.stringify(sel) +
          ").getBoundingClientRect();return r.width && r.height ? {x:r.x+r.width/2,y:r.y+r.height/2}:null})()",
      );
    const d = await until(() => center('[data-code="KeyD"]'));
    await send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ ...d, id: 1 }],
    });
    try {
      await until(
        async () =>
          (await text()).includes("3 / 3") &&
          (await text()).includes("You win"),
        45,
      );
    } finally {
      await send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    }
    const restart = await until(() => center("#touch-restart"));
    await send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ ...restart, id: 1 }],
    });
    await send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await until(async () => (await text()).includes("0 / 3"));
    console.log(
      "PASS actual Android emulator: installed verified debug APK, local-origin WebView + WebGL2; touch-controlled 3/3 win and restart, no INTERNET permission.",
    );
  } finally {
    if (socket) socket.close();
    if (port) await adb(["forward", "--remove", "tcp:" + port]).catch(() => {});
    if (installed) await adb(["uninstall", id]).catch(() => {});
  }
}
const timeout = setTimeout(() => {
  console.error("Android emulator check exceeded 4 minutes");
  process.exit(1);
}, 240000);
smoke()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => clearTimeout(timeout));
