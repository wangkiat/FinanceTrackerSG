"use strict";

const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");

const HOST = "127.0.0.1";
const PORT = Number(process.env.FINANCE_PORT || 4177);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("FINANCE_PORT must be a valid TCP port.");
}
const ORIGIN = `http://${HOST}:${PORT}`;
const DATA_PATH = process.env.FINANCE_DATA_FILE
  ? path.resolve(__dirname, process.env.FINANCE_DATA_FILE)
  : path.join(__dirname, "finance-data.json");
const HTML_PATH = path.join(__dirname, "finance-dashboard.html");
const THEME_PACKS_PATH = path.join(__dirname, "themes", "packs");
const STATIC_ASSETS = new Map([
  ["/styles/base.css", path.join(__dirname, "styles", "base.css")],
  ["/styles/brand-icon.png", path.join(__dirname, "styles", "brand-icon.png")],
  ["/styles/seasonal-decorations.css", path.join(__dirname, "styles", "seasonal-decorations.css")],
  ["/themes/evergreen.css", path.join(__dirname, "themes", "evergreen.css")],
  ["/themes/sunrise.css", path.join(__dirname, "themes", "sunrise.css")],
  ["/themes/midnight.css", path.join(__dirname, "themes", "midnight.css")],
  ["/themes/christmas.css", path.join(__dirname, "themes", "christmas.css")]
]);
const THEME_PALETTES = new Set(["evergreen", "sunrise", "midnight", "christmas"]);
const THEME_DECORATION_SLOTS = ["snowflakes", "garland", "holly", "ornaments", "cardCorner"];
const MAX_BODY_BYTES = 1024 * 1024;
const CPF_IDS = new Set(["oa", "sa", "ma", "ra"]);
const CPF_TIERS = ["BRS", "FRS", "ERS"];

async function getThemePacks() {
  const entries = await fs.readdir(THEME_PACKS_PATH, { withFileTypes: true });
  const themes = [];
  for (const entry of entries.filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(entry.name)) {
      throw new Error(`Invalid theme pack directory: ${entry.name}`);
    }
    const configPath = path.join(THEME_PACKS_PATH, entry.name, "theme.json");
    const config = JSON.parse(await fs.readFile(configPath, "utf8"));
    if (!config || config.id !== entry.name || typeof config.name !== "string" || !config.name.trim()
      || typeof config.palette !== "string" || !THEME_PALETTES.has(config.palette)
      || !config.decorations || typeof config.decorations !== "object") {
      throw new Error(`Invalid theme pack configuration: ${configPath}`);
    }
    const decorations = {};
    for (const slot of THEME_DECORATION_SLOTS) {
      const fileName = config.decorations[slot];
      if (typeof fileName !== "string" || !/^[a-z0-9][a-z0-9._-]*\.svg$/i.test(fileName)) {
        throw new Error(`Theme pack "${entry.name}" needs a valid ${slot} SVG asset.`);
      }
      decorations[slot] = `/themes/packs/${entry.name}/${fileName}`;
    }
    if (config.decorations.runner !== undefined) {
      if (typeof config.decorations.runner !== "string" || !/^[a-z0-9][a-z0-9._-]*\.(?:svg|gif)$/i.test(config.decorations.runner)) {
        throw new Error(`Theme pack "${entry.name}" needs a valid runner SVG or GIF asset.`);
      }
      decorations.runner = `/themes/packs/${entry.name}/${config.decorations.runner}`;
    }
    themes.push({ id: config.id, name: config.name, palette: config.palette, decorations });
  }
  return themes;
}

function send(response, status, contentType, body) {
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff"
  });
  response.end(body);
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function validAmount(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function validCpfGoals(goals) {
  const projection = goals && goals.projection;
  if (!goals
    || (goals.birthYear != null && (!Number.isInteger(goals.birthYear)
      || goals.birthYear < 1900 || goals.birthYear > new Date().getFullYear()))
    || (goals.birthYear != null && goals.targetYear !== goals.birthYear + 55)
    || (goals.birthYear == null && goals.targetYear !== null && !Number.isInteger(goals.targetYear))
    || (goals.payoutAge !== undefined && (!Number.isInteger(goals.payoutAge)
      || goals.payoutAge < 65 || goals.payoutAge > 70))
    || !CPF_TIERS.includes(goals.selectedTier)
    || !projection || !Number.isInteger(projection.baseYear)
    || typeof projection.baseBRS !== "number" || !Number.isFinite(projection.baseBRS) || projection.baseBRS <= 0
    || typeof projection.annualGrowthRate !== "number" || !Number.isFinite(projection.annualGrowthRate) || projection.annualGrowthRate <= -1
    || !Number.isInteger(projection.rateStartYear) || !Number.isInteger(projection.rateEndYear)
    || projection.rateEndYear <= projection.rateStartYear
    || !Number.isInteger(projection.frsMultiplier) || projection.frsMultiplier <= 0
    || !Number.isInteger(projection.ersMultiplier) || projection.ersMultiplier <= 0
    || (goals.goalBasisPoints !== undefined && (!Number.isInteger(goals.goalBasisPoints)
      || goals.goalBasisPoints < 0 || goals.goalBasisPoints > projection.ersMultiplier * 10000
      || goals.goalBasisPoints % 10 !== 0))
    || (goals.manualGoalAmount != null && (!validAmount(goals.manualGoalAmount)
      || !Number.isSafeInteger(Math.round(goals.manualGoalAmount * 100))))) return false;
  if (goals.targetYear !== null && goals.targetYear >= projection.baseYear && !Number.isFinite(projection.baseBRS
    * Math.pow(1 + projection.annualGrowthRate, goals.targetYear - projection.baseYear))) return false;
  return true;
}

function validSettings(settings) {
  if (settings === undefined) return true;
  return Boolean(settings && typeof settings === "object" && !Array.isArray(settings)
    && typeof settings.setupComplete === "boolean"
    && typeof settings.displayName === "string" && settings.displayName.length <= 60
    && typeof settings.currency === "string" && /^[A-Z]{3}$/.test(settings.currency)
    && typeof settings.locale === "string" && settings.locale.length <= 35
    && typeof settings.cpfEnabled === "boolean");
}

function validateData(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  if (!validDate(data.snapshotDate)) return false;
  if (!Array.isArray(data.assets) || !Array.isArray(data.cpf) || !Array.isArray(data.targets)) return false;
  if (!validSettings(data.settings)) return false;
  if (data.cpfGoals !== undefined && data.cpfGoals !== null && !validCpfGoals(data.cpfGoals)) return false;
  if (!data.assets.every((item) => item && typeof item.id === "string"
    && typeof item.category === "string" && typeof item.name === "string" && validAmount(item.value))) return false;
  if (!data.cpf.every((item) => item && CPF_IDS.has(item.id) && validAmount(item.value)
    && typeof item.baseInterestRate === "number" && Number.isFinite(item.baseInterestRate) && item.baseInterestRate >= 0)) return false;
  return data.targets.every((item) => item && typeof item.id === "string"
    && typeof item.label === "string" && validDate(item.startDate) && validDate(item.endDate)
    && item.startDate <= item.endDate && validAmount(item.amount));
}

function createDefaultData() {
  return {
    snapshotDate: new Date().toISOString().slice(0, 10),
    assets: [],
    cpf: [
      { id: "oa", value: 0, baseInterestRate: 0.025 },
      { id: "sa", value: 0, baseInterestRate: 0.04 },
      { id: "ma", value: 0, baseInterestRate: 0.04 },
      { id: "ra", value: 0, baseInterestRate: 0.04 }
    ],
    cpfGoals: {
      selectedTier: "FRS",
      birthYear: null,
      targetYear: null,
      payoutAge: 65,
      goalBasisPoints: 20000,
      projection: {
        baseYear: 2027,
        baseBRS: 114100,
        annualGrowthRate: 0.0322188761440636,
        rateStartYear: 2016,
        rateEndYear: 2027,
        frsMultiplier: 2,
        ersMultiplier: 4
      }
    },
    targets: [],
    settings: {
      setupComplete: false,
      displayName: "",
      currency: "USD",
      locale: "auto",
      cpfEnabled: false
    }
  };
}

async function readRequestBody(request) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > MAX_BODY_BYTES) throw new Error("Request body exceeds 1 MiB.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function saveData(data) {
  const temporaryPath = `${DATA_PATH}.${process.pid}.tmp`;
  try {
    await fs.writeFile(temporaryPath, `${JSON.stringify(data, null, 2)}\n`, { flag: "wx" });
    await fs.rename(temporaryPath, DATA_PATH);
  } catch (error) {
    await fs.rm(temporaryPath, { force: true });
    throw error;
  }
}

async function readOrCreateData() {
  try {
    return JSON.parse(await fs.readFile(DATA_PATH, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const initialData = createDefaultData();
  try {
    await fs.writeFile(DATA_PATH, `${JSON.stringify(initialData, null, 2)}\n`, { flag: "wx" });
    return initialData;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    return JSON.parse(await fs.readFile(DATA_PATH, "utf8"));
  }
}

const server = http.createServer(async (request, response) => {
  if (request.headers.host !== `${HOST}:${PORT}`) {
    send(response, 403, "text/plain; charset=utf-8", "Host not allowed.");
    return;
  }
  if (request.headers.origin && request.headers.origin !== ORIGIN) {
    send(response, 403, "text/plain; charset=utf-8", "Origin not allowed.");
    return;
  }

  if (request.method === "GET" && request.url === "/api/instance"
    && process.env.FINANCE_INSTANCE_TOKEN
    && request.headers["x-finance-instance"] === process.env.FINANCE_INSTANCE_TOKEN) {
    send(response, 204, "text/plain; charset=utf-8", "");
    return;
  }

  if (request.method === "POST" && request.url === "/api/instance/stop"
    && process.env.FINANCE_INSTANCE_TOKEN
    && request.headers["x-finance-instance"] === process.env.FINANCE_INSTANCE_TOKEN) {
    send(response, 200, "text/plain; charset=utf-8", "Stopping.");
    server.close();
    return;
  }

  if (request.method === "GET" && (request.url === "/" || request.url === "/finance-dashboard.html")) {
    try {
      const html = await fs.readFile(HTML_PATH);
      response.writeHead(200, {
        "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
        "Content-Type": "text/html; charset=utf-8",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff"
      });
      response.end(html);
    } catch (error) {
      send(response, 500, "text/plain; charset=utf-8", `Could not read dashboard: ${error.message}`);
    }
    return;
  }

  if (request.method === "GET" && STATIC_ASSETS.has(request.url)) {
    try {
      const content = await fs.readFile(STATIC_ASSETS.get(request.url));
      const contentType = request.url === "/styles/brand-icon.png" ? "image/png" : "text/css; charset=utf-8";
      send(response, 200, contentType, content);
    } catch (error) {
      send(response, 500, "text/plain; charset=utf-8", `Could not read static asset: ${error.message}`);
    }
    return;
  }

  const themeImageMatch = /^\/themes\/packs\/([a-z0-9][a-z0-9-]*)\/([a-z0-9][a-z0-9._-]*\.(?:svg|gif))$/i.exec(request.url);
  if (request.method === "GET" && themeImageMatch) {
    try {
      const content = await fs.readFile(path.join(THEME_PACKS_PATH, themeImageMatch[1], themeImageMatch[2]));
      const contentType = path.extname(themeImageMatch[2]).toLowerCase() === ".gif"
        ? "image/gif"
        : "image/svg+xml; charset=utf-8";
      send(response, 200, contentType, content);
    } catch (error) {
      send(response, 500, "text/plain; charset=utf-8", `Could not read image: ${error.message}`);
    }
    return;
  }

  if (request.method === "GET" && request.url === "/api/themes") {
    try {
      send(response, 200, "application/json; charset=utf-8", JSON.stringify({ themes: await getThemePacks() }));
    } catch (error) {
      send(response, 500, "application/json; charset=utf-8", JSON.stringify({ error: `Could not load theme packs: ${error.message}` }));
    }
    return;
  }

  if (request.method === "GET" && request.url === "/api/data") {
    try {
      const data = await readOrCreateData();
      if (!validateData(data)) throw new Error("The data file does not match the finance tracker format.");
      send(response, 200, "application/json; charset=utf-8", JSON.stringify(data));
    } catch (error) {
      send(response, 500, "application/json; charset=utf-8", JSON.stringify({ error: `Could not load finance-data.json: ${error.message}` }));
    }
    return;
  }

  if (request.method === "PUT" && request.url === "/api/data") {
    if (!request.headers["content-type"]?.startsWith("application/json")) {
      send(response, 415, "application/json; charset=utf-8", JSON.stringify({ error: "Content-Type must be application/json." }));
      return;
    }
    try {
      const data = JSON.parse(await readRequestBody(request));
      if (!validateData(data)) {
        send(response, 400, "application/json; charset=utf-8", JSON.stringify({ error: "Data does not match the finance tracker format." }));
        return;
      }
      await saveData(data);
      send(response, 200, "application/json; charset=utf-8", JSON.stringify({ saved: true }));
    } catch (error) {
      const tooLarge = error.message === "Request body exceeds 1 MiB.";
      send(response, tooLarge ? 413 : 400, "application/json; charset=utf-8", JSON.stringify({ error: error.message }));
    }
    return;
  }

  send(response, 404, "text/plain; charset=utf-8", "Not found.");
});

server.listen(PORT, HOST, () => {
  console.log(`Finance tracker ready at ${ORIGIN}/`);
  console.log(`Data file: ${DATA_PATH}`);
  console.log("This server accepts connections only from this computer. Press Ctrl+C to stop.");
});

server.on("error", (error) => {
  console.error(`Finance tracker server failed: ${error.message}`);
  process.exitCode = 1;
});
