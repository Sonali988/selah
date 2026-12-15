import { app, BrowserWindow, dialog, session, shell, systemPreferences, utilityProcess, type UtilityProcess } from "electron";
import fs from "fs";
import net from "net";
import path from "path";

const isDev = process.env.NODE_ENV === "development";
const appRoot = path.join(__dirname, "..");

let server: UtilityProcess | null = null;
let apiBase: string | null = null;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
}

/** Outside `npm run dev`, the app runs its own API server from the user's app-data folder. */
async function startServer(): Promise<void> {
  const home = app.getPath("userData");
  fs.mkdirSync(home, { recursive: true });
  const dbFile = path.join(home, "app.db");
  if (!fs.existsSync(dbFile)) fs.copyFileSync(path.join(appRoot, "dist-server", "template.db"), dbFile);

  const port = await freePort();
  apiBase = `http://127.0.0.1:${port}/api`;
  const logFile = path.join(home, "server.log");
  const log = fs.createWriteStream(logFile, { flags: "w" });

  server = utilityProcess.fork(path.join(appRoot, "dist-server", "server", "index.js"), [], {
    serviceName: "Sermon Assistant server",
    stdio: "pipe",
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      SELAH_DATA_DIR: home,
      SELAH_ENV_FILE: path.join(home, "settings.env"),
      DATABASE_URL: `file:${dbFile}`,
      BIBLE_DATA_DIR: app.isPackaged ? path.join(process.resourcesPath, "bibles") : path.join(appRoot, "data", "bibles"),
      EXTRA_BIBLE_DIR: path.join(home, "bibles"),
      ...(app.isPackaged ? { DEFAULT_BIBLE_VERSION: process.env.DEFAULT_BIBLE_VERSION ?? "KJV" } : {}),
    },
  });
  server.stdout?.pipe(log);
  server.stderr?.pipe(log);

  let exitCode: number | null = null;
  server.once("exit", (code) => {
    exitCode = code;
    server = null;
  });

  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (exitCode !== null) throw new Error(`The server stopped (code ${exitCode}). Details: ${logFile}`);
    try {
      const res = await fetch(`${apiBase}/health`);
      if (res.ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`The server did not start within a minute. Details: ${logFile}`);
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: "Sermon Assistant",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      additionalArguments: apiBase ? [`--selah-api=${apiBase}`] : [],
    },
  });

  if (isDev) {
    void win.loadURL("http://localhost:5173");
    win.webContents.openDevTools({ mode: "detach" });
  } else {
    void win.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
      callback(permission === "media");
    });

    if (process.platform === "darwin") {
      await systemPreferences.askForMediaAccess("microphone");
    }

    if (!isDev) {
      try {
        await startServer();
      } catch (e) {
        dialog.showErrorBox("Sermon Assistant couldn't start", e instanceof Error ? e.message : String(e));
        app.quit();
        return;
      }
    }

    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("will-quit", () => {
  server?.kill();
});
