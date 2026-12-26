const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const crypto = require("node:crypto");
const {newer,verify} = require("./verify-release.cjs");
test("a stable release must advance semver", () => {
  assert(newer("0.0.10","v0.0.9"));
  assert.equal(newer("0.0.9","v0.0.10"),false);
  assert.equal(newer("0.0.10","v0.0.10"),false);
  assert.throws(() => newer("0.0.2-beta","v0.0.1"));
});
test("verify exact NSIS artifact, size and digest rather than publishing a broken update", async t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"tersivo-feed-"));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const version="0.0.6", name="Tersivo-Setup-0.0.6.exe", body="inert test file";
  const sha=crypto.createHash("sha512").update(body).digest("base64");
  const feed=`version: ${version}\nfiles:\n  - url: ${name}\n    sha512: ${sha}\n    size: ${body.length}\npath: ${name}\nsha512: ${sha}\n`;
  fs.writeFileSync(path.join(dir,name),body); fs.writeFileSync(path.join(dir,name+".blockmap"),"fixture");
  fs.writeFileSync(path.join(dir,"latest.yml"),feed);
  assert(await verify(version,"v0.0.5",dir));
  fs.writeFileSync(path.join(dir,"latest.yml"),feed+"extra: fixture\n");
  await assert.rejects(verify(version,"v0.0.5",dir),/unexpected update feed fields/);
  fs.writeFileSync(path.join(dir,"latest.yml"),feed);
  fs.writeFileSync(path.join(dir,name),body.toUpperCase()); await assert.rejects(verify(version,"v0.0.5",dir));
  fs.writeFileSync(path.join(dir,name),body);
  fs.writeFileSync(path.join(dir,"latest.yml"),feed.replace("url: "+name,"url: other.exe")); await assert.rejects(verify(version,"v0.0.5",dir));
});
