// Verifies electron-builder's canonical one-artifact NSIS feed before moving
// GitHub Latest. Reject unknown layouts instead of guessing at parser semantics.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

function semver(tag) {
  const match = /^(?:v)?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(tag);
  assert(match, "expected a numeric stable semver tag");
  return match.slice(1).map(BigInt);
}
function newer(newVersion, previous) {
  const next = semver(newVersion), prev = semver(previous);
  for (let i = 0; i < 3; i++) if (next[i] !== prev[i]) return next[i] > prev[i];
  return false;
}
async function verify(version, previous, dir) {
  assert(newer(version, previous), "refusing to move Latest backwards or sideways");
  const asset = `Tersivo-Setup-${version}.exe`, file = path.join(dir, asset);
  const feed = fs.readFileSync(path.join(dir, "latest.yml"), "utf8").replace(/\r/g, "");
  function one(regex, label) {
    const matches = [...feed.matchAll(regex)];
    assert.equal(matches.length, 1, `missing or ambiguous ${label}`);
    return matches[0][1].trim();
  }
  assert.equal(one(/^version: (.+)$/gm, "version"), version);
  assert.equal(one(/^path: (.+)$/gm, "path"), asset);
  assert.equal(one(/^  - url: (.+)$/gm, "URL"), asset);
  assert(fs.statSync(file + ".blockmap").size > 0, "missing or empty NSIS blockmap");
  assert(fs.statSync(file).size > 0, "empty installer");
  assert.equal(one(/^    size: (\d+)$/gm, "size"), String(fs.statSync(file).size));
  const hash = crypto.createHash("sha512");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  const expected = hash.digest("base64");
  assert.equal(one(/^sha512: (.+)$/gm, "top-level digest"), expected);
  assert.equal(one(/^    sha512: (.+)$/gm, "file digest"), expected);
  // Accept only the single-file NSIS feed emitted for this channel.
  const canonical = [`version: ${version}`,"files:",`  - url: ${asset}`,`    sha512: ${expected}`,`    size: ${fs.statSync(file).size}`,`path: ${asset}`,`sha512: ${expected}`].join("\n");
  const payload=feed.replace(/\nreleaseDate: '\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z'\n?$/, "\n");
  assert.equal(payload.replace(/\n$/, ""), canonical, "unexpected update feed fields");
  return true;
}
module.exports = { newer, verify };
if (require.main === module)
  verify(...process.argv.slice(2)).then(() => console.log("Verified stable update metadata and installer bytes.")).catch(e => { console.error(e.message); process.exitCode = 1; });
