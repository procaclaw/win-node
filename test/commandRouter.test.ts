import assert from "node:assert/strict";
import test from "node:test";
import { CommandRouter } from "../src/core/commandRouter.ts";

const fakeGateway = {
  request: async () => ({ ok: true }),
  emitNodeEvent: async () => undefined,
};

const fakeLogger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

const fakeBrowser = {
  handle: async () => ({ ok: true }),
};

const fakeCaps = {
  handleCamera: async () => ({ ok: true }),
  handleScreen: async () => ({ ok: true }),
  handleLocation: async () => ({ ok: true }),
  handleNotification: async () => ({ ok: true }),
  handleMessaging: async () => ({ ok: true }),
};

test("node.invoke dispatches nested commands", async () => {
  const router = new CommandRouter(
    fakeGateway as any,
    fakeLogger as any,
    fakeBrowser as any,
    fakeCaps as any,
  );

  const result = await router.dispatch("node.invoke", {
    command: "system.which",
    params: { bins: ["node"] },
  });

  assert.equal(result.ok, true);
});

test("unsupported command returns unavailable", async () => {
  const router = new CommandRouter(
    fakeGateway as any,
    fakeLogger as any,
    fakeBrowser as any,
    fakeCaps as any,
  );

  const result = await router.dispatch("unknown.command", {});
  assert.equal(result.ok, false);
  assert.equal(result.error?.code, "UNAVAILABLE");
});
