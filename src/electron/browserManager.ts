import { BrowserWindow, shell } from "electron";

type BrowserSession = {
  id: string;
  window: BrowserWindow;
};

type BrowserProxyParams = {
  action?: "open" | "navigate" | "screenshot" | "close" | "eval";
  url?: string;
  sessionId?: string;
  script?: string;
  width?: number;
  height?: number;
};

export class BrowserManager {
  private sessions = new Map<string, BrowserSession>();

  async handle(raw: unknown): Promise<unknown> {
    const params = (raw && typeof raw === "object" ? raw : {}) as BrowserProxyParams;
    const action = params.action ?? "open";
    if ((action === "open" || action === "navigate") && typeof params.url !== "string") {
      throw new Error("INVALID_REQUEST: url is required");
    }

    if (action === "open") {
      await shell.openExternal(params.url as string);
      return { ok: true, opened: params.url };
    }

    const sessionId = params.sessionId ?? "default";

    if (action === "close") {
      this.closeSession(sessionId);
      return { ok: true, sessionId };
    }

    const session = this.getOrCreateSession(sessionId, params.width, params.height);

    if (action === "navigate") {
      await session.window.loadURL(params.url as string);
      return {
        ok: true,
        sessionId,
        url: session.window.webContents.getURL(),
        title: session.window.getTitle(),
      };
    }

    if (action === "screenshot") {
      const image = await session.window.webContents.capturePage();
      return {
        ok: true,
        sessionId,
        pngBase64: image.toPNG().toString("base64"),
      };
    }

    if (action === "eval") {
      if (typeof params.script !== "string" || !params.script.trim()) {
        throw new Error("INVALID_REQUEST: script is required");
      }
      const result = await session.window.webContents.executeJavaScript(params.script, true);
      return { ok: true, sessionId, result };
    }

    throw new Error(`INVALID_REQUEST: unsupported browser action ${action}`);
  }

  closeAll() {
    for (const key of this.sessions.keys()) {
      this.closeSession(key);
    }
  }

  private closeSession(sessionId: string) {
    const existing = this.sessions.get(sessionId);
    if (!existing) {
      return;
    }
    this.sessions.delete(sessionId);
    if (!existing.window.isDestroyed()) {
      existing.window.destroy();
    }
  }

  private getOrCreateSession(sessionId: string, width?: number, height?: number): BrowserSession {
    const existing = this.sessions.get(sessionId);
    if (existing && !existing.window.isDestroyed()) {
      return existing;
    }

    const window = new BrowserWindow({
      show: false,
      width: width ?? 1200,
      height: height ?? 900,
      webPreferences: {
        sandbox: false,
        contextIsolation: true,
      },
    });

    const session: BrowserSession = { id: sessionId, window };
    this.sessions.set(sessionId, session);

    window.on("closed", () => {
      this.sessions.delete(sessionId);
    });

    return session;
  }
}
