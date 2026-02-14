import assert from "node:assert/strict";
import test from "node:test";
import { handleSystemRun, handleSystemWhich } from "../src/core/commands/system.ts";

test("system.which resolves node", async () => {
  const result = (await handleSystemWhich({ bins: ["node"] })) as { bins: Record<string, string> };
  assert.ok(result.bins.node);
});

test("system.run executes command and captures stdout", async () => {
  const params =
    process.platform === "win32"
      ? { command: ["cmd.exe", "/c", "echo", "hello"] }
      : { command: ["/bin/sh", "-lc", "echo hello"] };

  const result = (await handleSystemRun(params)) as {
    success: boolean;
    stdout: string;
    stderr: string;
  };

  assert.equal(result.success, true);
  assert.match(result.stdout.toLowerCase(), /hello/);
  assert.equal(result.stderr, "");
});
