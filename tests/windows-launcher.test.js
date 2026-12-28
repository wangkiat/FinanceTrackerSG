"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const launcher = path.resolve(__dirname, "..", "dist", "build", "FinanceTrackerSG.exe");

test("Windows launcher starts the bundled runtime without depending on the working directory", {
  skip: process.platform !== "win32" || !fs.existsSync(launcher)
}, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "finance launcher test "));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const runtime = path.join(dir, "runtime");
  fs.mkdirSync(runtime);
  fs.copyFileSync(launcher, path.join(dir, "FinanceTrackerSG.exe"));
  fs.copyFileSync(process.execPath, path.join(runtime, "node.exe"));
  fs.writeFileSync(path.join(dir, "launcher.js"),
    "require('node:fs').writeFileSync(process.env.TEST_MARKER, JSON.stringify({cwd:process.cwd(),script:process.argv[1]}));");
  const marker = path.join(dir, "marker.json");
  const result = spawnSync(path.join(dir, "FinanceTrackerSG.exe"), [], {
    cwd: os.tmpdir(),
    env: { ...process.env, TEST_MARKER: marker },
    timeout: 15000
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0);
  const launched = JSON.parse(fs.readFileSync(marker, "utf8"));
  assert.equal(launched.cwd.toLowerCase(), dir.toLowerCase());
  assert.equal(launched.script.toLowerCase(), path.join(dir, "launcher.js").toLowerCase());
});
