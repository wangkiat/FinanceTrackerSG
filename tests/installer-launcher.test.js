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
  const dashboard = await (await fetch(root)).text();
  assert.equal((dashboard.match(/<img src="\/styles\/brand-icon\.png" alt="">/g) || []).length, 2);
  const logo = await fetch(`${root}/styles/brand-icon.png`);
  assert.equal(logo.status, 200);
  assert.equal(logo.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await logo.arrayBuffer()), await fs.readFile(path.join(options.appDir, "styles", "brand-icon.png")));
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

test("CPF goal birth year is validated and persists while legacy goals remain readable", async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "finance-cpf-goal-test-"));
  t.after(async () => {
    await stopServer(dataDir);
    await fs.rm(dataDir, { recursive: true, force: true });
  });
  const options = { dataDir, appDir: path.resolve(__dirname, ".."), nodePath: process.execPath };
  const instance = await ensureServer(options);
  const url = `http://127.0.0.1:${instance.port}/api/data`;
  const data = await (await fetch(url)).json();
  const save = (value) => fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value)
  });

  assert.equal(data.cpfGoals.birthYear, null);
  assert.equal(data.cpfGoals.targetYear, null);
  delete data.cpfGoals.birthYear;
  data.cpfGoals.targetYear = 2047;
  assert.equal((await save(data)).status, 200);
  assert.equal((await (await fetch(url)).json()).cpfGoals.targetYear, 2047);

  for (const birthYear of [1971, 1972, 1990]) {
    data.cpfGoals.birthYear = birthYear;
    data.cpfGoals.targetYear = birthYear + 55;
    assert.equal((await save(data)).status, 200);
  }
  const savedGoals = (await (await fetch(url)).json()).cpfGoals;
  assert.equal(savedGoals.birthYear, 1990);
  assert.equal(savedGoals.targetYear, 2045);

  for (const [birthYear, targetYear] of [[1899, 1954], [1990, 2047], [1990.5, 2045.5], [new Date().getFullYear() + 1, new Date().getFullYear() + 56]]) {
    data.cpfGoals.birthYear = birthYear;
    data.cpfGoals.targetYear = targetYear;
    assert.equal((await save(data)).status, 400);
  }
  assert.deepEqual((await (await fetch(url)).json()).cpfGoals, savedGoals);

  await stopServer(dataDir);
  const restarted = await ensureServer(options);
  assert.deepEqual((await (await fetch(`http://127.0.0.1:${restarted.port}/api/data`)).json()).cpfGoals, savedGoals);
});

test("CPF payout start age accepts 65 to 70 and preserves legacy data", async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "finance-cpf-payout-test-"));
  t.after(async () => {
    await stopServer(dataDir);
    await fs.rm(dataDir, { recursive: true, force: true });
  });
  const options = { dataDir, appDir: path.resolve(__dirname, ".."), nodePath: process.execPath };
  const instance = await ensureServer(options);
  const url = `http://127.0.0.1:${instance.port}/api/data`;
  const data = await (await fetch(url)).json();
  const save = () => fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });

  assert.equal(data.cpfGoals.payoutAge, 65);
  delete data.cpfGoals.payoutAge;
  assert.equal((await save()).status, 200);
  for (const age of [65, 66, 67, 68, 69, 70]) {
    data.cpfGoals.payoutAge = age;
    assert.equal((await save()).status, 200);
  }
  for (const age of [64, 71, 65.5, "65", null]) {
    data.cpfGoals.payoutAge = age;
    assert.equal((await save()).status, 400);
  }
  assert.equal((await (await fetch(url)).json()).cpfGoals.payoutAge, 70);

  await stopServer(dataDir);
  const restarted = await ensureServer(options);
  assert.equal((await (await fetch(`http://127.0.0.1:${restarted.port}/api/data`)).json()).cpfGoals.payoutAge, 70);
});

test("CPF slider goals validate and persist while legacy tiers remain readable", async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "finance-cpf-slider-test-"));
  t.after(async () => {
    await stopServer(dataDir);
    await fs.rm(dataDir, { recursive: true, force: true });
  });

  const options = { dataDir, appDir: path.resolve(__dirname, ".."), nodePath: process.execPath };
  const instance = await ensureServer(options);
  const url = `http://127.0.0.1:${instance.port}/api/data`;
  const data = await (await fetch(url)).json();
  const save = () => fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });

  assert.equal(data.cpfGoals.goalBasisPoints, 20000);
  delete data.cpfGoals.goalBasisPoints;
  for (const tier of ["BRS", "FRS", "ERS"]) {
    data.cpfGoals.selectedTier = tier;
    assert.equal((await save()).status, 200);
  }
  for (const points of [0, 10, 9990, 10000, 17510, 20000, 40000]) {
    data.cpfGoals.goalBasisPoints = points;
    assert.equal((await save()).status, 200);
  }
  for (const points of [-10, 40010, 20001, 20000.5, "20000", null]) {
    data.cpfGoals.goalBasisPoints = points;
    assert.equal((await save()).status, 400);
  }
  assert.equal((await (await fetch(url)).json()).cpfGoals.goalBasisPoints, 40000);

  await stopServer(dataDir);
  const restarted = await ensureServer(options);
  assert.equal((await (await fetch(`http://127.0.0.1:${restarted.port}/api/data`)).json()).cpfGoals.goalBasisPoints, 40000);
  data.cpfGoals.goalBasisPoints = 0;
  assert.equal((await fetch(`http://127.0.0.1:${restarted.port}/api/data`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  })).status, 200);
  assert.equal((await (await fetch(`http://127.0.0.1:${restarted.port}/api/data`)).json()).cpfGoals.goalBasisPoints, 0);
});

test("manual CPF retirement goals validate and persist without rounding", async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "finance-cpf-manual-test-"));
  t.after(async () => {
    await stopServer(dataDir);
    await fs.rm(dataDir, { recursive: true, force: true });
  });
  const options = { dataDir, appDir: path.resolve(__dirname, ".."), nodePath: process.execPath };
  const instance = await ensureServer(options);
  const url = `http://127.0.0.1:${instance.port}/api/data`;
  const data = await (await fetch(url)).json();
  const save = () => fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });

  data.cpfGoals.birthYear = 1992;
  data.cpfGoals.targetYear = 2047;
  for (const amount of [null, 0, 123456.78, 999999.99, 1000000, 1234567.89]) {
    data.cpfGoals.manualGoalAmount = amount;
    assert.equal((await save()).status, 200);
  }
  for (const amount of [-1, "100", {}, Number.MAX_SAFE_INTEGER]) {
    data.cpfGoals.manualGoalAmount = amount;
    assert.equal((await save()).status, 400);
  }
  assert.equal((await (await fetch(url)).json()).cpfGoals.manualGoalAmount, 1234567.89);
  data.cpfGoals.birthYear = 1967;
  data.cpfGoals.targetYear = 2022;
  data.cpfGoals.manualGoalAmount = 123456.78;
  assert.equal((await save()).status, 200);
  await stopServer(dataDir);
  const restarted = await ensureServer(options);
  assert.equal((await (await fetch(`http://127.0.0.1:${restarted.port}/api/data`)).json()).cpfGoals.manualGoalAmount, 123456.78);
});
