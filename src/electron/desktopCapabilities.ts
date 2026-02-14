import { BrowserWindow, Notification, desktopCapturer, session } from "electron";
import type { GatewayClient } from "../core/gatewayClient.js";

type CameraParams = {
  action?: "capture";
  width?: number;
  height?: number;
  timeoutMs?: number;
};

type ScreenParams = {
  action?: "capture";
  displayId?: string;
  maxWidth?: number;
  maxHeight?: number;
};

type LocationParams = {
  action?: "get";
  timeoutMs?: number;
  highAccuracy?: boolean;
};

type NotificationsParams = {
  action?: "send";
  title: string;
  body?: string;
  silent?: boolean;
};

type MessagingParams = {
  action?: "send";
  event: string;
  payload?: unknown;
};

export class DesktopCapabilities {
  private helperWindow: BrowserWindow | null = null;

  constructor(private readonly gatewayClient: GatewayClient) {
    session.defaultSession.setPermissionRequestHandler((_, permission, callback) => {
      callback(["media", "geolocation", "notifications"].includes(permission));
    });
  }

  async handleCamera(raw: unknown): Promise<unknown> {
    const params = (raw && typeof raw === "object" ? raw : {}) as CameraParams;
    const action = params.action ?? "capture";
    if (action !== "capture") {
      throw new Error(`INVALID_REQUEST: unsupported camera action ${action}`);
    }
    const width = Math.max(320, Math.min(3840, params.width ?? 1280));
    const height = Math.max(240, Math.min(2160, params.height ?? 720));
    const timeoutMs = Math.max(1000, params.timeoutMs ?? 10_000);

    const script = `
      (async () => {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: ${width}, height: ${height} }, audio: false });
        try {
          const video = document.createElement('video');
          video.srcObject = stream;
          video.muted = true;
          await video.play();
          await new Promise((resolve) => setTimeout(resolve, 250));
          const canvas = document.createElement('canvas');
          canvas.width = video.videoWidth || ${width};
          canvas.height = video.videoHeight || ${height};
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('2d context unavailable');
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/png');
          return { width: canvas.width, height: canvas.height, pngBase64: dataUrl.split(',')[1] };
        } finally {
          stream.getTracks().forEach((track) => track.stop());
        }
      })();
    `;

    return await this.executeInHelperWindow(script, timeoutMs);
  }

  async handleScreen(raw: unknown): Promise<unknown> {
    const params = (raw && typeof raw === "object" ? raw : {}) as ScreenParams;
    const action = params.action ?? "capture";
    if (action !== "capture") {
      throw new Error(`INVALID_REQUEST: unsupported screen action ${action}`);
    }

    const maxWidth = Math.max(640, Math.min(7680, params.maxWidth ?? 1920));
    const maxHeight = Math.max(480, Math.min(4320, params.maxHeight ?? 1080));

    const sources = await desktopCapturer.getSources({
      types: ["screen"],
      thumbnailSize: { width: maxWidth, height: maxHeight },
      fetchWindowIcons: false,
    });

    const source = params.displayId
      ? sources.find((entry) => entry.display_id === params.displayId)
      : sources[0];
    if (!source) {
      throw new Error("UNAVAILABLE: no screen source available");
    }

    return {
      displayId: source.display_id,
      sourceId: source.id,
      width: source.thumbnail.getSize().width,
      height: source.thumbnail.getSize().height,
      pngBase64: source.thumbnail.toPNG().toString("base64"),
    };
  }

  async handleLocation(raw: unknown): Promise<unknown> {
    const params = (raw && typeof raw === "object" ? raw : {}) as LocationParams;
    const action = params.action ?? "get";
    if (action !== "get") {
      throw new Error(`INVALID_REQUEST: unsupported location action ${action}`);
    }

    const timeoutMs = Math.max(1000, params.timeoutMs ?? 8000);
    const highAccuracy = params.highAccuracy === true;

    const script = `
      (async () => {
        return await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            (position) => {
              resolve({
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
                accuracy: position.coords.accuracy,
                altitude: position.coords.altitude,
                heading: position.coords.heading,
                speed: position.coords.speed,
                timestamp: position.timestamp
              });
            },
            (err) => reject(new Error(err.message || 'Unable to resolve location')),
            { enableHighAccuracy: ${highAccuracy}, timeout: ${timeoutMs}, maximumAge: 0 }
          );
        });
      })();
    `;

    return await this.executeInHelperWindow(script, timeoutMs + 1000);
  }

  async handleNotification(raw: unknown): Promise<unknown> {
    const params = (raw && typeof raw === "object" ? raw : {}) as NotificationsParams;
    const action = params.action ?? "send";
    if (action !== "send") {
      throw new Error(`INVALID_REQUEST: unsupported notifications action ${action}`);
    }
    if (typeof params.title !== "string" || !params.title.trim()) {
      throw new Error("INVALID_REQUEST: title is required");
    }

    const notif = new Notification({
      title: params.title,
      body: params.body,
      silent: params.silent,
    });
    notif.show();
    return { delivered: true, title: params.title };
  }

  async handleMessaging(raw: unknown): Promise<unknown> {
    const params = (raw && typeof raw === "object" ? raw : {}) as MessagingParams;
    const action = params.action ?? "send";
    if (action !== "send") {
      throw new Error(`INVALID_REQUEST: unsupported messaging action ${action}`);
    }
    if (typeof params.event !== "string" || !params.event.trim()) {
      throw new Error("INVALID_REQUEST: event is required");
    }

    await this.gatewayClient.emitNodeEvent(params.event, params.payload ?? {});
    return { delivered: true, event: params.event };
  }

  dispose() {
    if (this.helperWindow && !this.helperWindow.isDestroyed()) {
      this.helperWindow.destroy();
    }
    this.helperWindow = null;
  }

  private getOrCreateHelperWindow(): BrowserWindow {
    if (this.helperWindow && !this.helperWindow.isDestroyed()) {
      return this.helperWindow;
    }

    const win = new BrowserWindow({
      show: false,
      width: 640,
      height: 480,
      webPreferences: {
        sandbox: false,
        contextIsolation: true,
      },
    });
    this.helperWindow = win;
    void win.loadURL("about:blank");
    return win;
  }

  private async executeInHelperWindow(script: string, timeoutMs: number): Promise<unknown> {
    const win = this.getOrCreateHelperWindow();
    if (win.webContents.isLoadingMainFrame()) {
      await new Promise<void>((resolve) => {
        win.webContents.once("did-finish-load", () => resolve());
      });
    }

    return await Promise.race([
      win.webContents.executeJavaScript(script, true),
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error("operation timed out")), timeoutMs).unref();
      }),
    ]);
  }
}
