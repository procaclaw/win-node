import test from "node:test";

const shouldRun = process.platform === "win32" && process.env.OPENCLAW_WINDOWS_E2E === "1";

test("windows e2e setup instructions", { skip: shouldRun ? false : "Windows E2E disabled" }, async (t) => {
  await t.test("launch packaged .exe and verify gateway connect", async () => {
    // Manual procedure:
    // 1) Build installer: npm run dist:win
    // 2) Install OpenClaw-Windows-Node-*.exe on a Windows 10/11 host.
    // 3) Set OPENCLAW_GATEWAY_URL and OPENCLAW_GATEWAY_TOKEN in user env.
    // 4) Launch app and confirm node appears in Gateway nodes list.
  });

  await t.test("validate capabilities", async () => {
    // Manual procedure from Gateway console:
    // - Invoke system.which with bins ["powershell", "cmd"]
    // - Invoke system.run with command ["cmd.exe","/c","whoami"]
    // - Invoke browser.proxy {"action":"open","url":"https://example.com"}
    // - Invoke camera {"action":"capture"}
    // - Invoke screen {"action":"capture"}
    // - Invoke location {"action":"get"}
    // - Invoke notifications {"action":"send","title":"OpenClaw","body":"Node test"}
    // - Invoke messaging {"action":"send","event":"node.test","payload":{"ok":true}}
  });
});
