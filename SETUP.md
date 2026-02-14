# SETUP.md

## Install and run OpenClaw Windows Node

### 1. Install
Choose one:
- Run installer: `OpenClaw-Windows-Node-<version>-x64.exe`
- Run portable: `OpenClaw-Windows-Node-<version>-x64-portable.exe`

### 2. Configure environment
Set user environment variables in PowerShell:
```powershell
setx OPENCLAW_GATEWAY_URL "ws://<gateway-host>:18789"
setx OPENCLAW_GATEWAY_TOKEN "<gateway-token>"
setx WIN_NODE_DISPLAY_NAME "Windows Node 01"
```

Optional:
```powershell
setx OPENCLAW_GATEWAY_PASSWORD "<gateway-password>"
setx WIN_NODE_ID "win-node-01"
setx WIN_NODE_STATE_DIR "C:\\OpenClaw\\WinNode"
setx WIN_NODE_RECONNECT_BASE_MS "1000"
setx WIN_NODE_CONNECT_DELAY_MS "500"
setx WIN_NODE_TICK_WATCH_MS "30000"
```

Open a new terminal session after `setx`.

### 3. Run
If installed app:
- Start from Start Menu: `OpenClaw Windows Node`

From source checkout:
```powershell
npm run build
npm start
```

### 4. Verify connection
- Check app window for configured gateway URL.
- Check logs at:
  - `%APPDATA%\\OpenClawWinNode\\logs\\win-node.log`
- In gateway UI/API, verify node appears with role `node` and commands:
  - `system.run`, `system.which`, `browser.proxy`, `camera`, `screen`, `location`, `notifications`, `messaging`, `node.invoke`

### 5. First capability checks
Invoke through gateway:
- `system.which` with `{ "bins": ["powershell", "cmd"] }`
- `system.run` with `{ "command": ["cmd.exe", "/c", "whoami"] }`
- `screen` with `{ "action": "capture" }`
- `notifications` with `{ "action": "send", "title": "OpenClaw", "body": "Connected" }`

Grant camera/location permissions in Windows when prompted for first use.
