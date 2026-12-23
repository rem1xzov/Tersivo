// Offline debug APK packager. All commands are fixed programs/argv; no shell, Gradle downloads or signing credentials required.
const fs = require("node:fs/promises"),
  p = require("node:path"),
  os = require("node:os"),
  crypto = require("node:crypto"),
  { execFile } = require("node:child_process"),
  { promisify } = require("node:util");
const exec = promisify(execFile),
  win = process.platform === "win32";
async function tools(env = process.env) {
  const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT;
  if (!sdk || !p.isAbsolute(sdk))
    throw Error(
      "Android SDK not found. Set ANDROID_HOME to its absolute path and install platforms;android-35 and build-tools;35.0.0. Android project export does not require the SDK.",
    );
  const j = env.JAVA_HOME;
  if (!j || !p.isAbsolute(j))
    throw Error(
      "Set JAVA_HOME to a JDK 17+ directory (not a JRE). Android project export does not need Java.",
    );
  const bin = (dir, x) => p.join(dir, x + (win ? ".exe" : "")),
    b = p.join(sdk, "build-tools", "35.0.0"),
    jb = p.join(j, "bin");
  const t = {
    jar: bin(jb, "jar"),
    javac: bin(jb, "javac"),
    java: bin(jb, "java"),
    keytool: bin(jb, "keytool"),
    android: p.join(sdk, "platforms", "android-35", "android.jar"),
    aapt2: bin(b, "aapt2"),
    align: bin(b, "zipalign"),
    d8: p.join(b, "lib", "d8.jar"),
    signer: p.join(b, "lib", "apksigner.jar"),
  };
  for (const f of Object.values(t))
    try {
      await fs.access(f);
    } catch {
      throw Error(
        "Missing Android build tool: " +
          p.basename(f) +
          ". Install JDK 17+, Android platform 35 and Build Tools 35.0.0; check JAVA_HOME and ANDROID_HOME.",
      );
    }
  const ver = await exec(t.javac, ["-version"], {
    timeout: 15000,
    windowsHide: true,
  });
  if (Number(/javac\s+(\d+)/.exec(ver.stdout + ver.stderr)?.[1] || 0) < 17)
    throw Error("Android game export requires JDK 17 or newer.");
  return t;
}
async function buildDebug(dir) {
  const tool = await tools(),
    cfg = JSON.parse(
      await fs.readFile(p.join(dir, "tersivo-android.json"), "utf8"),
    );
  if (!/^io\.tersivo\.game\.g[0-9a-f]{16}$/.test(cfg.applicationId))
    throw Error("Invalid generated Android project id");
  const scratch = await fs.mkdtemp(p.join(os.tmpdir(), "tersivo-apk-")),
    src = p.join(dir, "app", "src", "main"),
    pass = crypto.randomBytes(24).toString("hex"),
    key = p.join(scratch, "debug.p12");
  const run = async (cmd, args) => {
    try {
      return await exec(cmd, args, {
        cwd: scratch,
        env: { ...process.env, TERSIVO_EPHEMERAL_PASS: pass },
        windowsHide: true,
        timeout: 180000,
        maxBuffer: 2 * 1024 * 1024,
      });
    } catch (e) {
      throw Error(
        "Android tool " +
          p.basename(cmd) +
          " failed: " +
          String(e.stderr || e.stdout || e.code)
            .slice(-1800)
            .replaceAll(pass, "[redacted]"),
      );
    }
  };
  try {
    const classes = p.join(scratch, "classes"),
      dex = p.join(scratch, "dex");
    await fs.mkdir(classes);
    await fs.mkdir(dex);
    let manifest = await fs.readFile(
      p.join(src, "AndroidManifest.xml"),
      "utf8",
    );
    manifest = manifest
      .replace(
        "<manifest ",
        '<manifest package="' +
          cfg.applicationId +
          '" android:versionCode="1" android:versionName="1.0-debug" ',
      )
      .replace("<application ", '<application android:debuggable="true" ');
    await fs.writeFile(p.join(scratch, "AndroidManifest.xml"), manifest);
    await run(tool.aapt2, [
      "link",
      "-o",
      "base.apk",
      "-I",
      tool.android,
      "--manifest",
      "AndroidManifest.xml",
      "--min-sdk-version",
      "26",
      "--target-sdk-version",
      "35",
      "-A",
      p.join(src, "assets"),
    ]);
    const pkg = p.join("io", "tersivo", "runtime"),
      srcJava = p.join(src, "java", pkg, "GameActivity.java");
    await run(tool.javac, [
      "-encoding",
      "UTF-8",
      "-source",
      "8",
      "-target",
      "8",
      "-bootclasspath",
      tool.android,
      "-d",
      classes,
      srcJava,
    ]);
    const classfiles = (await fs.readdir(p.join(classes, pkg)))
      .filter((x) => x.endsWith(".class"))
      .map((x) => p.join(classes, pkg, x));
    await run(tool.java, [
      "-cp",
      tool.d8,
      "com.android.tools.r8.D8",
      "--min-api",
      "26",
      "--lib",
      tool.android,
      "--output",
      dex,
      ...classfiles,
    ]);
    await run(tool.jar, ["uf", "base.apk", "-C", dex, "classes.dex"]);
    await run(tool.align, ["-f", "4", "base.apk", "aligned.apk"]);
    await run(tool.keytool, [
      "-genkeypair",
      "-alias",
      "tersivo-debug",
      "-keyalg",
      "RSA",
      "-keysize",
      "2048",
      "-validity",
      "3650",
      "-storetype",
      "PKCS12",
      "-keystore",
      key,
      "-storepass:env",
      "TERSIVO_EPHEMERAL_PASS",
      "-dname",
      "CN=Tersivo local debug,O=Development only",
      "-noprompt",
    ]);
    const apk = p.join(scratch, "game.apk");
    await run(tool.java, [
      "-jar",
      tool.signer,
      "sign",
      "--out",
      apk,
      "--ks",
      key,
      "--ks-pass",
      "env:TERSIVO_EPHEMERAL_PASS",
      "--ks-key-alias",
      "tersivo-debug",
      "aligned.apk",
    ]);
    await run(tool.java, ["-jar", tool.signer, "verify", "--verbose", apk]);
    const output = p.join(dir, "Game-debug.apk");
    await fs.copyFile(apk, output, require("node:fs").constants.COPYFILE_EXCL);
    return output;
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
}
module.exports = { buildDebug, tools };
if (require.main === module)
  buildDebug(__dirname)
    .then(console.log)
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    });
