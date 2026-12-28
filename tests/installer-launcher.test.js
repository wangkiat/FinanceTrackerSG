"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { ensureServer, probe, stopServer } = require("../installer/launcher.js");

test("installed launcher reuses its server, preserves data, and handles a busy port", async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "finance-installer-test-"));
  t.after(async () => {
    await stopServer(dataDir);
    await fs.rm(dataDir, { recursive: true, force: true });
  });
  const options = { dataDir, appDir: path.resolve(__dirname, ".."), nodePath: process.execPath };
  const [first, second] = await Promise.all([ensureServer(options), ensureServer(options)]);
  assert.deepEqual(first, second);
  assert.equal(await probe(first), true);

  const root = `http://127.0.0.1:${first.port}`;
  assert.equal((await fetch(`${root}/api/instance`)).status, 404);
  const initial = await (await fetch(`${root}/api/data`)).json();
  assert.equal(initial.settings.setupComplete, false);
  assert.deepEqual(initial.assets, []);
  initial.settings.displayName = "Test";
  const saved = await fetch(`${root}/api/data`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(initial)
  });
  assert.equal(saved.status, 200);

  await stopServer(dataDir);
  assert.equal(await probe(first), false);
  const restarted = await ensureServer(options);
  assert.equal(restarted.port, first.port);
  assert.notEqual(restarted.token, first.token);
  assert.equal((await (await fetch(`http://127.0.0.1:${restarted.port}/api/data`)).json()).settings.displayName, "Test");
  await stopServer(dataDir);

  const blocker = net.createServer((socket) => socket.destroy());
  await new Promise((resolve, reject) => {
    blocker.once("error", reject);
    blocker.listen(first.port, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve) => blocker.close(resolve)));
  const fallback = await ensureServer(options);
  assert.notEqual(fallback.port, first.port);
  assert.equal((await (await fetch(`http://127.0.0.1:${fallback.port}/api/data`)).json()).settings.displayName, "Test");
});

test("launcher reports a missing runtime and allows a later retry", async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "finance-installer-test-"));
  t.after(async () => {
    await stopServer(dataDir);
    await fs.rm(dataDir, { recursive: true, force: true });
  });
  const options = { dataDir, appDir: path.resolve(__dirname, ".."), nodePath: path.join(dataDir, "missing-node") };
  await assert.rejects(ensureServer(options), { code: "ENOENT" });
  const instance = await ensureServer({ ...options, nodePath: process.execPath });
  assert.equal(await probe(instance), true);
});
