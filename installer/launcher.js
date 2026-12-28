"use strict";

const fs = require("node:fs/promises");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const { spawn } = require("node:child_process");

const HOST = "127.0.0.1";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function probe(instance) {
  if (!instance || !Number.isInteger(instance.port) || instance.port < 1 || instance.port > 65535
    || typeof instance.token !== "string" || !/^[a-f0-9]{64}$/.test(instance.token)) return false;
  return new Promise((resolve) => {
    const request = http.get({
      host: HOST,
      port: instance.port,
      path: "/api/instance",
      agent: false,
      headers: { "X-Finance-Instance": instance.token },
      timeout: 1000
    }, (response) => {
      response.resume();
      resolve(response.statusCode === 204);
    });
    request.on("timeout", () => request.destroy());
    request.on("error", () => resolve(false));
  });
}

async function readInstance(file) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT" || error instanceof SyntaxError) return null;
    throw error;
  }
}

async function freePort(preferred) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", (error) => {
      if (preferred && error.code === "EADDRINUSE") {
        freePort(0).then(resolve, reject);
      } else {
        reject(error);
      }
    });
    server.listen(preferred || 0, HOST, () => {
      const port = server.address().port;
      server.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

async function acquireLock(lockPath) {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    try {
      return await fs.open(lockPath, "wx");
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      try {
        const info = await fs.stat(lockPath);
        if (Date.now() - info.mtimeMs > 60000) await fs.unlink(lockPath);
      } catch (statError) {
        if (statError.code !== "ENOENT") throw statError;
      }
      await wait(200);
    }
  }
  throw new Error("Another Finance Tracker launch is taking too long. Wait a minute and try again.");
}

async function ensureServer({ dataDir, appDir, nodePath }) {
  await fs.mkdir(dataDir, { recursive: true });
  const instancePath = path.join(dataDir, "instance.json");
  const lockPath = path.join(dataDir, "launcher.lock");
  const lock = await acquireLock(lockPath);
  try {
    const existing = await readInstance(instancePath);
    if (await probe(existing)) return existing;

    const preferred = existing && Number.isInteger(existing.port) && existing.port > 0 && existing.port <= 65535
      ? existing.port : 0;
    const instance = { port: await freePort(preferred), token: randomBytes(32).toString("hex") };
    const temporaryPath = `${instancePath}.${process.pid}.tmp`;
    try {
      await fs.writeFile(temporaryPath, JSON.stringify(instance), { encoding: "utf8", mode: 0o600 });
      await fs.rename(temporaryPath, instancePath);
    } catch (error) {
      await fs.rm(temporaryPath, { force: true });
      throw error;
    }
    const log = await fs.open(path.join(dataDir, "server.log"), "a");
    let child;
    try {
      child = spawn(nodePath, [path.join(appDir, "finance-server.js")], {
        detached: true,
        windowsHide: true,
        stdio: ["ignore", log.fd, log.fd],
        env: {
          ...process.env,
          FINANCE_PORT: String(instance.port),
          FINANCE_DATA_FILE: path.join(dataDir, "finance-data.json"),
          FINANCE_INSTANCE_TOKEN: instance.token
        }
      });
      await new Promise((resolve, reject) => {
        child.once("spawn", resolve);
        child.once("error", reject);
      });
    } finally {
      await log.close();
    }

    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (await probe(instance)) {
        child.unref();
        return instance;
      }
      if (child.exitCode !== null || child.signalCode !== null || !child.pid) break;
      await wait(100);
    }
    if (child.pid && child.exitCode === null && child.signalCode === null) child.kill();
    throw new Error("The local server did not start. Check server.log for details.");
  } finally {
    await lock.close();
    await fs.unlink(lockPath);
  }
}

async function stopServer(dataDir) {
  const instance = await readInstance(path.join(dataDir, "instance.json"));
  if (!await probe(instance)) return;
  await new Promise((resolve, reject) => {
    const request = http.request({
      host: HOST,
      port: instance.port,
      path: "/api/instance/stop",
      method: "POST",
      agent: false,
      headers: { "X-Finance-Instance": instance.token },
      timeout: 5000
    }, (response) => {
      response.resume();
      response.on("end", () => response.statusCode === 200
        ? resolve() : reject(new Error(`Could not stop server (${response.statusCode}).`)));
    });
    request.on("timeout", () => request.destroy(new Error("Timed out stopping the server.")));
    request.on("error", reject);
    request.end();
  });
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (!await probe(instance)) return;
    await wait(100);
  }
  throw new Error("The local server did not stop.");
}

async function main() {
  if (!process.env.LOCALAPPDATA) throw new Error("Windows local application data folder is unavailable.");
  const dataDir = path.join(process.env.LOCALAPPDATA, "FinanceTrackerSG");
  try {
    if (process.argv[2] === "--stop") {
      await stopServer(dataDir);
      return;
    }
    const instance = await ensureServer({ dataDir, appDir: __dirname, nodePath: process.execPath });
    const url = `http://${HOST}:${instance.port}/`;
    const browser = spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], { windowsHide: true });
    await new Promise((resolve, reject) => {
      browser.on("error", reject);
      browser.on("exit", (code) => code === 0 ? resolve() : reject(new Error(`Could not open browser (${code}).`)));
    });
  } catch (error) {
    await fs.mkdir(dataDir, { recursive: true });
    await fs.appendFile(path.join(dataDir, "launcher.log"), `${new Date().toISOString()} ${error.stack || error}\n`);
    throw error;
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { ensureServer, probe, stopServer };
