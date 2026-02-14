import type { GatewayClient } from "./gatewayClient.js";
import type { Logger } from "./logger.js";
import type { GatewayEventFrame, NodeInvokeRequestPayload, NodeInvokeResultParams } from "./types.js";
import { handleSystemRun, handleSystemWhich } from "./commands/system.js";
import { BrowserManager } from "../electron/browserManager.js";
import { DesktopCapabilities } from "../electron/desktopCapabilities.js";

type NodeInvokeParams = {
  command: string;
  params?: unknown;
  timeoutMs?: number;
};

const MAX_NODE_INVOKE_DEPTH = 3;

function coerceNodeInvokePayload(payload: unknown): NodeInvokeRequestPayload | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }
  const obj = payload as Record<string, unknown>;
  const id = typeof obj.id === "string" ? obj.id.trim() : "";
  const nodeId = typeof obj.nodeId === "string" ? obj.nodeId.trim() : "";
  const command = typeof obj.command === "string" ? obj.command.trim() : "";
  if (!id || !nodeId || !command) {
    return null;
  }
  const paramsJSON =
    typeof obj.paramsJSON === "string"
      ? obj.paramsJSON
      : obj.params !== undefined
        ? JSON.stringify(obj.params)
        : null;
  const timeoutMs = typeof obj.timeoutMs === "number" ? obj.timeoutMs : null;
  const idempotencyKey = typeof obj.idempotencyKey === "string" ? obj.idempotencyKey : null;
  return { id, nodeId, command, paramsJSON, timeoutMs, idempotencyKey };
}

function parseParams(input: string | null | undefined): unknown {
  if (!input) {
    return {};
  }
  return JSON.parse(input);
}

function normalizeError(err: unknown): { code: string; message: string } {
  const message = err instanceof Error ? err.message : String(err);
  const code = message.startsWith("INVALID_REQUEST") ? "INVALID_REQUEST" : "UNAVAILABLE";
  return { code, message };
}

export class CommandRouter {
  constructor(
    private readonly gatewayClient: GatewayClient,
    private readonly logger: Logger,
    private readonly browserManager: BrowserManager,
    private readonly desktopCapabilities: DesktopCapabilities,
  ) {}

  async handleGatewayEvent(event: GatewayEventFrame): Promise<void> {
    if (event.event !== "node.invoke.request") {
      return;
    }
    const frame = coerceNodeInvokePayload(event.payload);
    if (!frame) {
      this.logger.warn("received invalid node.invoke.request payload");
      return;
    }

    const parsedParams = parseParams(frame.paramsJSON);
    const result = await this.dispatch(frame.command, parsedParams, frame.timeoutMs, 0);
    await this.sendInvokeResult({
      id: frame.id,
      nodeId: frame.nodeId,
      ok: result.ok,
      payloadJSON: result.ok ? JSON.stringify(result.payload ?? {}) : undefined,
      error: result.error,
    });
  }

  async dispatch(command: string, params: unknown, timeoutMs?: number | null, depth = 0): Promise<{
    ok: boolean;
    payload?: unknown;
    error?: { code: string; message: string };
  }> {
    try {
      if (command === "system.which") {
        return { ok: true, payload: await handleSystemWhich(params) };
      }
      if (command === "system.run") {
        return { ok: true, payload: await handleSystemRun({ ...(params as Record<string, unknown>), timeoutMs }) };
      }
      if (command === "browser.proxy") {
        return { ok: true, payload: await this.browserManager.handle(params) };
      }
      if (command === "camera") {
        return { ok: true, payload: await this.desktopCapabilities.handleCamera(params) };
      }
      if (command === "screen") {
        return { ok: true, payload: await this.desktopCapabilities.handleScreen(params) };
      }
      if (command === "location") {
        return { ok: true, payload: await this.desktopCapabilities.handleLocation(params) };
      }
      if (command === "notifications") {
        return { ok: true, payload: await this.desktopCapabilities.handleNotification(params) };
      }
      if (command === "messaging") {
        return { ok: true, payload: await this.desktopCapabilities.handleMessaging(params) };
      }
      if (command === "node.invoke") {
        if (depth >= MAX_NODE_INVOKE_DEPTH) {
          throw new Error("INVALID_REQUEST: node.invoke max depth exceeded");
        }
        const invokeParams = params as NodeInvokeParams;
        if (!invokeParams || typeof invokeParams.command !== "string") {
          throw new Error("INVALID_REQUEST: node.invoke command is required");
        }
        return await this.dispatch(
          invokeParams.command,
          invokeParams.params ?? {},
          invokeParams.timeoutMs ?? timeoutMs,
          depth + 1,
        );
      }
      return {
        ok: false,
        error: { code: "UNAVAILABLE", message: `command not supported: ${command}` },
      };
    } catch (err) {
      return { ok: false, error: normalizeError(err) };
    }
  }

  private async sendInvokeResult(result: NodeInvokeResultParams) {
    try {
      await this.gatewayClient.request("node.invoke.result", result);
    } catch (err) {
      this.logger.error("failed to send node.invoke.result", { err: String(err) });
    }
  }
}
