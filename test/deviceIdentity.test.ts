import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildDeviceAuthPayload,
  loadOrCreateDeviceIdentity,
  publicKeyRawBase64UrlFromPem,
  signDevicePayload,
} from "../src/core/deviceIdentity.ts";

test("device identity is persisted and stable", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "win-node-id-"));
  const filePath = path.join(dir, "identity.json");

  const first = loadOrCreateDeviceIdentity(filePath);
  const second = loadOrCreateDeviceIdentity(filePath);

  assert.equal(first.deviceId, second.deviceId);
  assert.equal(first.publicKeyPem, second.publicKeyPem);
  assert.equal(first.privateKeyPem, second.privateKeyPem);
});

test("device payload is signed", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "win-node-sign-"));
  const filePath = path.join(dir, "identity.json");
  const identity = loadOrCreateDeviceIdentity(filePath);

  const payload = buildDeviceAuthPayload({
    deviceId: identity.deviceId,
    clientId: "node-host",
    clientMode: "node",
    role: "node",
    scopes: [],
    signedAtMs: Date.now(),
    token: "token",
    nonce: "nonce",
  });

  const sig = signDevicePayload(identity.privateKeyPem, payload);
  const rawPub = publicKeyRawBase64UrlFromPem(identity.publicKeyPem);

  assert.ok(sig.length > 32);
  assert.ok(rawPub.length > 32);
});
