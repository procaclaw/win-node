import crypto from "node:crypto";
import { WebSocket } from "ws";
import {
  buildDeviceAuthPayload,
  publicKeyRawBase64UrlFromPem,
  signDevicePayload,
  type DeviceIdentity,
} from "./deviceIdentity.js";
import type { Logger } from "./logger.js";
import type {
  GatewayConnectParams,
  GatewayEventFrame,
  GatewayRequestFrame,
  GatewayResponseFrame,
} from "./types.js";

const PROTOCOL_VERSION = 3;

type PendingRequest = {
  resolve: (value: any) => void;
  reject: (reason?: unknown) => void;
};

export type GatewayClientOptions = {
  url: string;
  token?: string;
  password?: string;
  reconnectBaseMs: number;
  connectDelayMs: number;
  tickWatchMs: number;
  instanceId?: string;
  displayName: string;
  version: string;
  platform: string;
  caps: string[];
  commands: string[];
  deviceIdentity: DeviceIdentity;
  logger: Logger;
  onEvent: (event: GatewayEventFrame) => void;
  onConnected?: () => void;
  onDisconnected?: (code: number, reason: string) => void;
  onConnectError?: (err: Error) => void;
};

export class GatewayClient {
  private readonly opts: GatewayClientOptions;
  private ws: WebSocket | null = null;
  private closed = false;
  private backoffMs: number;
  private connectNonce: string | null = null;
  private connectSent = false;
  private connectTimer: NodeJS.Timeout | null = null;
  private tickTimer: NodeJS.Timeout | null = null;
  private lastTickAt = 0;
  private readonly pending = new Map<string, PendingRequest>();
  private eventHandler: (event: GatewayEventFrame) => void;

  constructor(opts: GatewayClientOptions) {
    this.opts = opts;
    this.backoffMs = Math.max(250, opts.reconnectBaseMs);
    this.eventHandler = opts.onEvent;
  }

  start() {
    if (this.closed) {
      return;
    }
    this.openSocket();
  }

  stop() {
    this.closed = true;
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.flushPending(new Error("gateway client stopped"));
  }

  async request<T = unknown>(method: string, params?: unknown): Promise<T> {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      throw new Error("gateway not connected");
    }
    const id = crypto.randomUUID();
    const frame: GatewayRequestFrame = {
      type: "req",
      id,
      method,
      params,
    };
    const promise = new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
    ws.send(JSON.stringify(frame));
    return await promise;
  }

  async emitNodeEvent(event: string, payload: unknown): Promise<void> {
    await this.request("node.event", { event, payload });
  }

  setEventHandler(handler: (event: GatewayEventFrame) => void) {
    this.eventHandler = handler;
  }

  private openSocket() {
    this.opts.logger.info("opening gateway websocket", { url: this.opts.url });
    const ws = new WebSocket(this.opts.url, {
      maxPayload: 25 * 1024 * 1024,
    });
    this.ws = ws;
    this.connectSent = false;
    this.connectNonce = null;

    ws.on("open", () => {
      this.opts.logger.info("gateway websocket open");
      this.scheduleConnectFrame();
    });

    ws.on("message", (data) => {
      const raw = typeof data === "string" ? data : data.toString("utf8");
      this.handleMessage(raw);
    });

    ws.on("close", (code, reason) => {
      const reasonText = reason.toString("utf8");
      this.opts.onDisconnected?.(code, reasonText);
      this.ws = null;
      this.flushPending(new Error(`gateway closed (${code}): ${reasonText}`));
      if (this.tickTimer) {
        clearInterval(this.tickTimer);
        this.tickTimer = null;
      }
      if (!this.closed) {
        const delay = this.backoffMs;
        this.backoffMs = Math.min(this.backoffMs * 2, 30000);
        this.opts.logger.warn("gateway closed, scheduling reconnect", { code, reason: reasonText, delay });
        setTimeout(() => this.openSocket(), delay).unref();
      }
    });

    ws.on("error", (err) => {
      if (!this.connectSent) {
        this.opts.onConnectError?.(err instanceof Error ? err : new Error(String(err)));
      }
      this.opts.logger.error("gateway websocket error", { err: String(err) });
    });
  }

  private scheduleConnectFrame() {
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
    }
    this.connectTimer = setTimeout(() => {
      this.sendConnect();
    }, this.opts.connectDelayMs);
  }

  private sendConnect() {
    if (this.connectSent) {
      return;
    }
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return;
    }
    this.connectSent = true;
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }

    const signedAt = Date.now();
    const role = "node";
    const scopes: string[] = [];
    const token = this.opts.token?.trim() || undefined;
    const password = this.opts.password?.trim() || undefined;
    const nonce = this.connectNonce ?? undefined;

    const payload = buildDeviceAuthPayload({
      deviceId: this.opts.deviceIdentity.deviceId,
      clientId: "node-host",
      clientMode: "node",
      role,
      scopes,
      signedAtMs: signedAt,
      token: token ?? null,
      nonce: nonce ?? null,
    });
    const signature = signDevicePayload(this.opts.deviceIdentity.privateKeyPem, payload);

    const params: GatewayConnectParams = {
      minProtocol: PROTOCOL_VERSION,
      maxProtocol: PROTOCOL_VERSION,
      client: {
        id: "node-host",
        displayName: this.opts.displayName,
        version: this.opts.version,
        platform: this.opts.platform,
        mode: "node",
        instanceId: this.opts.instanceId,
      },
      role,
      scopes,
      caps: this.opts.caps,
      commands: this.opts.commands,
      device: {
        id: this.opts.deviceIdentity.deviceId,
        publicKey: publicKeyRawBase64UrlFromPem(this.opts.deviceIdentity.publicKeyPem),
        signature,
        signedAt,
        nonce,
      },
      auth:
        token || password
          ? {
              token,
              password,
            }
          : undefined,
    };

    void this.request("connect", params)
      .then(() => {
        this.backoffMs = Math.max(250, this.opts.reconnectBaseMs);
        this.lastTickAt = Date.now();
        this.startTickWatch();
        this.opts.onConnected?.();
      })
      .catch((err) => {
        this.opts.onConnectError?.(err instanceof Error ? err : new Error(String(err)));
        ws.close(1008, "connect failed");
      });
  }

  private startTickWatch() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
    }
    const interval = Math.max(1000, this.opts.tickWatchMs);
    this.tickTimer = setInterval(() => {
      if (this.closed || !this.ws) {
        return;
      }
      const elapsed = Date.now() - this.lastTickAt;
      if (elapsed > interval * 2) {
        this.opts.logger.warn("tick timeout, reconnecting", { elapsed, interval });
        this.ws.close(4000, "tick timeout");
      }
    }, interval);
  }

  private handleMessage(raw: string) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      this.opts.logger.warn("received non-json frame");
      return;
    }
    if (!parsed || typeof parsed !== "object") {
      return;
    }
    const obj = parsed as Record<string, unknown>;

    if (obj.type === "event" && typeof obj.event === "string") {
      const event = obj as unknown as GatewayEventFrame;
      if (event.event === "connect.challenge") {
        const payload =
          event.payload && typeof event.payload === "object"
            ? (event.payload as Record<string, unknown>)
            : undefined;
        const nonce = typeof payload?.nonce === "string" ? payload.nonce : null;
        if (nonce) {
          this.connectNonce = nonce;
          this.sendConnect();
        }
        return;
      }
      if (event.event === "tick") {
        this.lastTickAt = Date.now();
      }
      this.eventHandler(event);
      return;
    }

    if (obj.type === "res" && typeof obj.id === "string") {
      const res = obj as unknown as GatewayResponseFrame;
      const pending = this.pending.get(res.id);
      if (!pending) {
        return;
      }
      this.pending.delete(res.id);
      if (res.ok) {
        pending.resolve(res.payload);
      } else {
        pending.reject(new Error(res.error?.message ?? "gateway request failed"));
      }
    }
  }

  private flushPending(err: Error) {
    for (const pending of this.pending.values()) {
      pending.reject(err);
    }
    this.pending.clear();
  }
}
