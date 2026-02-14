import os from "node:os";
import path from "node:path";

export type AppConfig = {
  gatewayUrl: string;
  gatewayToken?: string;
  gatewayPassword?: string;
  reconnectBaseMs: number;
  connectDelayMs: number;
  tickWatchMs: number;
  nodeId?: string;
  displayName: string;
  stateDir: string;
  logDir: string;
  version: string;
  caps: string[];
  commands: string[];
};

function boolEnv(name: string): boolean | undefined {
  const raw = process.env[name];
  if (!raw) {
    return undefined;
  }
  const normalized = raw.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) {
    return true;
  }
  if (["0", "false", "no", "off"].includes(normalized)) {
    return false;
  }
  return undefined;
}

function numberEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) {
    return fallback;
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) {
    return fallback;
  }
  return Math.floor(n);
}

function resolveGatewayUrl(): string {
  const explicit = process.env.OPENCLAW_GATEWAY_URL?.trim();
  if (explicit) {
    return explicit;
  }

  const host = process.env.OPENCLAW_GATEWAY_HOST?.trim() || "127.0.0.1";
  const port = process.env.OPENCLAW_GATEWAY_PORT?.trim() || "18789";
  const tls = boolEnv("OPENCLAW_GATEWAY_TLS") === true;
  const scheme = tls ? "wss" : "ws";
  return `${scheme}://${host}:${port}`;
}

function resolveStateDir(): string {
  const explicit = process.env.WIN_NODE_STATE_DIR?.trim();
  if (explicit) {
    return explicit;
  }
  if (process.platform === "win32" && process.env.APPDATA) {
    return path.join(process.env.APPDATA, "OpenClawWinNode");
  }
  return path.join(process.cwd(), ".state");
}

export function loadConfig(): AppConfig {
  const stateDir = resolveStateDir();
  const version = process.env.WIN_NODE_VERSION?.trim() || "1.0.0";
  const displayName = process.env.WIN_NODE_DISPLAY_NAME?.trim() || os.hostname();
  const nodeId = process.env.WIN_NODE_ID?.trim() || undefined;
  const gatewayToken = process.env.OPENCLAW_GATEWAY_TOKEN?.trim() || undefined;
  const gatewayPassword = process.env.OPENCLAW_GATEWAY_PASSWORD?.trim() || undefined;

  return {
    gatewayUrl: resolveGatewayUrl(),
    gatewayToken,
    gatewayPassword,
    reconnectBaseMs: numberEnv("WIN_NODE_RECONNECT_BASE_MS", 1000),
    connectDelayMs: numberEnv("WIN_NODE_CONNECT_DELAY_MS", 500),
    tickWatchMs: numberEnv("WIN_NODE_TICK_WATCH_MS", 30000),
    nodeId,
    displayName,
    stateDir,
    logDir: path.join(stateDir, "logs"),
    version,
    caps: [
      "system",
      "browser.proxy",
      "camera",
      "screen",
      "location",
      "notifications",
      "messaging",
      "node.invoke",
    ],
    commands: [
      "system.run",
      "system.which",
      "browser.proxy",
      "camera",
      "screen",
      "location",
      "notifications",
      "messaging",
      "node.invoke",
    ],
  };
}
