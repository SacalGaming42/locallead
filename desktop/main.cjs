/**
 * LocalLead for Windows. Keeps the leads in the user's own app-data folder, updates the database, starts the bundled
 * server on this computer only, and shows it in a window. Built by scripts/build-desktop.mjs.
 */
const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell, utilityProcess } = require("electron");
const { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } = require("node:fs");
const { createServer } = require("node:net");
const { join } = require("node:path");
const { migrate } = require("./migrate.cjs");

const HOST = "127.0.0.1";
// The same port every time, because the browser stores the theme and filters per address
const PORT = 47831;

// for tests: use another folder than the real one
if (process.env.LOCALLEAD_DATA_DIR) app.setPath("userData", process.env.LOCALLEAD_DATA_DIR);

const dataDir = app.getPath("userData");
const settingsFile = join(dataDir, "settings.json");
const logFile = join(dataDir, "locallead.log");
const serverDir = join(process.resourcesPath, "server");
const countries = require("./countries.json");
// added by scripts/build-desktop.mjs; without a public key this copy has no trial and asks for no licence
const { licencePublicKey = "", releaseDate = "" } = require("./package.json");

let win = null;
let server = null;
let origin = "";
let quitting = false;
let opened = false;

function log(text) {
  try {
    if (existsSync(logFile) && statSync(logFile).size > 2_000_000) rmSync(logFile);
    appendFileSync(logFile, `${new Date().toISOString()} ${text}\n`);
  } catch {} // logging must never stop the app
}

function readSettings() {
  try {
    const s = JSON.parse(readFileSync(settingsFile, "utf8"));
    return countries.includes(s.country) ? { country: s.country, city: typeof s.city === "string" ? s.city : "" } : null;
  } catch {
    return null;
  }
}

function writeSettings(s) {
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(`${settingsFile}.tmp`, JSON.stringify(s, null, 2));
  renameSync(`${settingsFile}.tmp`, settingsFile);
}

function freePort(wanted) {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once("error", (e) => (wanted === 0 ? reject(e) : freePort(0).then(resolve, reject)));
    s.listen(wanted, HOST, () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

const webPreferences = { contextIsolation: true, sandbox: true, nodeIntegration: false };

/** Asks where the leads are (first start, and from the menu). Null when the window is closed without an answer. */
function askRegion(current) {
  return new Promise((resolve) => {
    const w = new BrowserWindow({
      width: 460,
      height: 370,
      useContentSize: true,
      resizable: false,
      maximizable: false,
      title: "LocalLead",
      parent: win ?? undefined,
      modal: Boolean(win),
      webPreferences: { ...webPreferences, preload: join(__dirname, "setup-preload.cjs") },
    });
    w.removeMenu();
    let answer = null;
    const names = new Intl.DisplayNames(["en"], { type: "region" });
    const list = countries.map((code) => ({ code, name: names.of(code) })).sort((a, b) => a.name.localeCompare(b.name));
    const here = app.getLocaleCountryCode();
    const country = current?.country ?? (countries.includes(here) ? here : "");
    ipcMain.handle("setup:options", () => ({ list, country, city: current?.city ?? "" }));
    ipcMain.handle("setup:save", (_e, code, city) => {
      if (!countries.includes(code)) return;
      answer = { country: code, city: String(city ?? "").trim().slice(0, 100) };
      w.close();
    });
    w.on("closed", () => {
      ipcMain.removeHandler("setup:options");
      ipcMain.removeHandler("setup:save");
      resolve(answer);
    });
    w.loadFile(join(__dirname, "setup.html"));
  });
}

async function startServer(settings) {
  const port = await freePort(PORT);
  origin = `http://${HOST}:${port}`;
  // settings on this computer that belong to something else must not change what LocalLead does
  const foreign = /^(DATABASE_URL|LEAD_|GOOGLE_PLACES|ALLOWED_HOSTS|NODE_OPTIONS)/i;
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !foreign.test(k)));
  Object.assign(env, {
    NODE_ENV: "production",
    HOSTNAME: HOST,
    PORT: String(port),
    DATABASE_URL: `file:${join(dataDir, "leads.db").replace(/\\/g, "/")}`,
    LEAD_COUNTRY: settings.country,
    LEAD_CITY: settings.city,
    LEAD_BROWSER_CHANNEL: "msedge",
    LEAD_DESKTOP: "1",
    LEAD_LICENCE_PUBLIC_KEY: licencePublicKey,
    LEAD_RELEASE_DATE: releaseDate,
    LEAD_LICENCE_FILE: join(dataDir, "licence.json"),
  });
  const child = utilityProcess.fork(join(serverDir, "server.js"), [], { cwd: serverDir, env, stdio: "pipe", serviceName: "LocalLead server" });
  server = child;
  child.stdout?.on("data", (d) => log(`[server] ${String(d).trimEnd()}`));
  child.stderr?.on("data", (d) => log(`[server] ${String(d).trimEnd()}`));
  let exited = false;
  child.once("exit", (code) => {
    exited = true;
    log(`server stopped (${code})`);
    if (server !== child) return; // stopped on purpose
    server = null;
    if (!quitting && win) fail(new Error("LocalLead stopped working. Start it again; your leads are saved."));
  });
  for (let i = 0; i < 150; i++) {
    if (exited) throw new Error("LocalLead's server didn't start.");
    try {
      if ((await fetch(`${origin}/region.js`, { signal: AbortSignal.timeout(5000) })).ok) return;
    } catch {} // not up yet
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("LocalLead's server took too long to start.");
}

function stopServer() {
  const child = server;
  server = null;
  if (!child) return Promise.resolve();
  return new Promise((resolve) => {
    child.once("exit", resolve);
    child.kill();
    setTimeout(resolve, 3000);
  });
}

/** Links that leave the app open in the user's browser or phone app. */
function openOutside(url) {
  try {
    if (["https:", "http:", "tel:", "mailto:"].includes(new URL(url).protocol)) shell.openExternal(url);
  } catch {} // not a URL
}

function buildMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "File",
        submenu: [
          { label: "Country and city…", click: changeRegion },
          { label: "Open data folder", click: () => shell.openPath(dataDir) },
          ...(licencePublicKey ? [{ label: "Licence key…", click: () => loadApp("/data") }] : []),
          { label: "Open source licences", click: () => shell.openPath(join(process.resourcesPath, "..", "THIRD-PARTY-LICENSES.txt")) },
          { type: "separator" },
          { role: "quit" },
        ],
      },
      { role: "editMenu" },
      {
        label: "View",
        submenu: [
          { role: "reload" },
          { type: "separator" },
          { role: "resetZoom" },
          { role: "zoomIn" },
          { role: "zoomOut" },
          { type: "separator" },
          { role: "togglefullscreen" },
        ],
      },
    ]),
  );
}

async function changeRegion() {
  const settings = await askRegion(readSettings());
  if (!settings) return;
  try {
    writeSettings(settings);
    await stopServer();
    await startServer(settings);
    await loadApp();
  } catch (e) {
    fail(e);
  }
}

/** Opens a page of the app. Reloading while it loads aborts the first load, which is fine. */
async function loadApp(path = "/") {
  try {
    await win?.loadURL(origin + path);
  } catch (e) {
    if (e.code !== "ERR_ABORTED") throw e;
  }
}

function openWindow() {
  win = new BrowserWindow({ width: 1440, height: 900, minWidth: 900, minHeight: 600, title: "LocalLead", show: false, webPreferences });
  opened = true;
  win.once("ready-to-show", () => win?.show());
  win.on("closed", () => (win = null));
  win.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => {
    if (new URL(e.url).origin === origin) return;
    e.preventDefault();
    openOutside(e.url);
  });
  return loadApp();
}

function fail(e) {
  log(`error: ${e?.stack ?? e}`);
  dialog.showErrorBox("LocalLead", `${e?.message ?? e}\n\nYour data is in ${dataDir}`);
  app.quit();
}

async function main() {
  let settings = readSettings();
  if (!settings) {
    settings = await askRegion(null);
    if (!settings) return app.quit();
    writeSettings(settings);
  }
  const r = migrate(join(dataDir, "leads.db"), join(serverDir, "prisma", "migrations"));
  if (r.applied.length) log(`database updates applied: ${r.applied.join(", ")}${r.backup ? `; backup: ${r.backup}` : ""}`);
  // pages may copy phone numbers, nothing else (no camera, location, notifications…)
  session.defaultSession.setPermissionRequestHandler((_wc, permission, done) => done(permission === "clipboard-sanitized-write"));
  await startServer(settings);
  buildMenu();
  await openWindow();
  log(`started ${app.getVersion()} on ${origin}`);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  // the first-start window closes before the main one opens: that must not quit the app
  app.on("window-all-closed", () => {
    if (opened) app.quit();
  });
  app.on("before-quit", () => {
    quitting = true;
    server?.kill();
  });
  app.whenReady().then(main).catch(fail);
}
