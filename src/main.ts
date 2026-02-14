import fs from "node:fs";
import path from "node:path";
import { app, BrowserWindow } from "electron";
import { loadConfig } from "./config.js";
import { CommandRouter } from "./core/commandRouter.js";
import { loadOrCreateDeviceIdentity } from "./core/deviceIdentity.js";
import { GatewayClient } from "./core/gatewayClient.js";
import { createLogger } from "./core/logger.js";
import { BrowserManager } from "./electron/browserManager.js";
import { DesktopCapabilities } from "./electron/desktopCapabilities.js";

function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
}

function createStatusWindow(gatewayUrl: string, stateDir: string): BrowserWindow {
  const win = new BrowserWindow({
    width: 720,
    height: 420,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
    },
  });

  const html = `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <title>OpenClaw Windows Node</title>
      <style>
        body { font-family: Segoe UI, sans-serif; margin: 28px; color: #1a1f24; background: linear-gradient(160deg, #f8fbff, #f1f6fb); }
        h1 { margin: 0 0 12px; font-size: 24px; }
        p { margin: 6px 0; font-size: 14px; }
        .box { background: #ffffff; border: 1px solid #d2dce8; border-radius: 12px; padding: 18px; box-shadow: 0 8px 24px rgba(21,34,52,0.08); }
        code { background: #eef3f9; padding: 2px 6px; border-radius: 5px; }
      </style>
    </head>
    <body>
      <div class="box">
        <h1>OpenClaw Windows Node</h1>
        <p>This node runs in desktop mode and connects to the configured gateway.</p>
        <p><strong>Gateway:</strong> <code>${gatewayUrl}</code></p>
        <p><strong>State Directory:</strong> <code>${stateDir.replaceAll("\\", "\\\\")}</code></p>
        <p>Close this window to keep the node running in background. Exit from Task Manager or Ctrl+C in console mode.</p>
      </div>
    </body>
  </html>`;

  win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch(() => undefined);
  return win;
}

async function main() {
  const cfg = loadConfig();
  ensureDir(cfg.stateDir);
  ensureDir(cfg.logDir);

  const logger = createLogger(cfg.logDir);
  logger.info("starting openclaw windows node", {
    platform: process.platform,
    gatewayUrl: cfg.gatewayUrl,
    stateDir: cfg.stateDir,
    nodeId: cfg.nodeId,
  });

  const identityPath = path.join(cfg.stateDir, "device-identity.json");
  const identity = loadOrCreateDeviceIdentity(identityPath);

  await app.whenReady();
  app.setAppUserModelId("com.openclaw.windows-node");

  const browserManager = new BrowserManager();

  const client = new GatewayClient({
    url: cfg.gatewayUrl,
    token: cfg.gatewayToken,
    password: cfg.gatewayPassword,
    reconnectBaseMs: cfg.reconnectBaseMs,
    connectDelayMs: cfg.connectDelayMs,
    tickWatchMs: cfg.tickWatchMs,
    instanceId: cfg.nodeId,
    displayName: cfg.displayName,
    version: cfg.version,
    platform: process.platform,
    caps: cfg.caps,
    commands: cfg.commands,
    deviceIdentity: identity,
    logger,
    onEvent: () => {
      // assigned below after router is initialized
    },
    onConnected: () => {
      logger.info("connected to gateway", {
        displayName: cfg.displayName,
        commands: cfg.commands,
      });
    },
    onDisconnected: (code, reason) => {
      logger.warn("gateway disconnected", { code, reason });
    },
    onConnectError: (err) => {
      logger.error("gateway connect error", { err: err.message });
    },
  });

  const desktopCapabilities = new DesktopCapabilities(client);
  const router = new CommandRouter(client, logger, browserManager, desktopCapabilities);
  client.setEventHandler((event) => {
    void router.handleGatewayEvent(event);
  });

  createStatusWindow(cfg.gatewayUrl, cfg.stateDir);

  app.on("window-all-closed", () => {
    // keep process alive for node runtime
  });

  app.on("before-quit", () => {
    browserManager.closeAll();
    desktopCapabilities.dispose();
    client.stop();
  });

  process.on("SIGINT", () => {
    app.quit();
  });
  process.on("SIGTERM", () => {
    app.quit();
  });

  client.start();
}

main().catch((err) => {
  process.stderr.write(`[win-node] fatal ${String(err)}\n`);
  process.exit(1);
});
